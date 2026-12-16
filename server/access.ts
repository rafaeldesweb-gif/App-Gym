import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { Temporal } from '@js-temporal/polyfill';
import { z } from 'zod';
import type { Config } from './config.ts';
import type { Auth } from './auth.ts';
import { ApiError, conflict, forbidden, id, iso, missing, scopedUser, text, uuidParam } from './http.ts';
import { audit, now } from './model.ts';
import type { AccessCredential, AccessEvent, AccessEventKind, AttendanceRecord, Role, State, User } from './model.ts';
import type { Store } from './store.ts';

const credentialPrefix = 'app-gym:access:v1:';
const accessKinds = ['member_entry', 'member_exit', 'staff_entry', 'staff_exit'] as const;
const accessKind = z.enum(accessKinds);
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  try { Temporal.PlainDate.from(value); return true; } catch { return false; }
}, 'Fecha no válida');

function signatureFor(credentialId: string, key: string) {
  return createHmac('sha256', key).update(`${credentialPrefix}${credentialId}`).digest('base64url');
}

function valueFor(credentialId: string, key: string) {
  return `${credentialPrefix}${credentialId}.${signatureFor(credentialId, key)}`;
}

function credentialIdFrom(value: string, key: string) {
  const match = /^app-gym:access:v1:([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/.exec(value.trim());
  if (!match || !z.uuid().safeParse(match[1]).success) return undefined;
  const supplied = Buffer.from(match[2], 'utf8');
  const expected = Buffer.from(signatureFor(match[1], key), 'utf8');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected) ? match[1] : undefined;
}

function createCredential(state: State, user: User, label = 'Credencial principal') {
  const credential: AccessCredential = { id: randomUUID(), userId: user.id, siteId: user.siteId, label, active: true, createdAt: now() };
  state.accessCredentials.push(credential);
  return credential;
}

function activeCredential(state: State, user: User) {
  return state.accessCredentials.find(item => item.userId === user.id && item.siteId === user.siteId && item.active)
    ?? createCredential(state, user);
}

function credentialView(credential: AccessCredential, key: string) {
  return { id: credential.id, label: credential.label, active: credential.active, createdAt: credential.createdAt, value: valueFor(credential.id, key) };
}

function personView(state: State, userId: string) {
  const user = state.users.find(item => item.id === userId);
  return user ? { id: user.id, name: user.name, role: user.role } : { id: userId, name: 'Usuario', role: 'Usuario' as Role };
}

function isStaff(user: User) {
  return user.role !== 'Usuario';
}

function membershipAllowsEntry(state: State, user: User) {
  if (state.demo) return true;
  return state.memberships.some(item => item.userId === user.id && item.siteId === user.siteId && ['active', 'trialing'].includes(item.status));
}

function dateRange(siteTimezone: string, from: string, to: string) {
  const start = Temporal.PlainDateTime.from(`${from}T00:00`).toZonedDateTime(siteTimezone).toInstant().epochMilliseconds;
  const end = Temporal.PlainDateTime.from(`${to}T00:00`).toZonedDateTime(siteTimezone).toInstant().epochMilliseconds + 86_400_000;
  return { start, end };
}

function inRange(value: string, range: { start: number; end: number }) {
  const time = Date.parse(value);
  return time >= range.start && time < range.end;
}

type AccessContext = { actor: User; state: State };

export function accessRoutes(config: Config, store: Store, auth: Auth) {
  const router = Router();
  const operatorRoles: Role[] = ['Administrativo', 'Superadmin'];

  async function operator(req: Parameters<typeof auth.access>[0], res: Parameters<typeof auth.access>[1]): Promise<AccessContext> {
    const { user, current, state } = await auth.access(req, res);
    if (!operatorRoles.includes(user.role) || !current.assured) throw forbidden();
    return { actor: user, state };
  }

  function userInScope(state: State, userId: string, siteId: string) {
    const user = state.users.find(item => item.id === userId && item.siteId === siteId && item.enabled);
    if (!user) throw missing();
    return user;
  }

  function recordEvent(state: State, actor: User, target: User, kind: AccessEventKind, method: 'qr' | 'manual', options: { credentialId?: string; deviceId?: string; note?: string; idempotencyKey?: string } = {}) {
    if (target.siteId !== actor.siteId) throw missing();
    const memberEvent = kind === 'member_entry' || kind === 'member_exit';
    if (memberEvent && target.role !== 'Usuario') throw new ApiError(422, 'El código no corresponde a un socio', 'ACCESS_ROLE_MISMATCH');
    if (!memberEvent && !isStaff(target)) throw new ApiError(422, 'El código no corresponde a personal autorizado', 'ACCESS_ROLE_MISMATCH');
    if (memberEvent && !membershipAllowsEntry(state, target)) throw new ApiError(403, 'La membresía del socio no está activa', 'MEMBERSHIP_INACTIVE');

    const existingByKey = options.idempotencyKey && state.accessEvents.find(item => item.siteId === actor.siteId && item.idempotencyKey === options.idempotencyKey);
    if (existingByKey) return { event: existingByKey, duplicate: true, attendance: state.attendance.find(item => item.id === existingByKey.id) };

    const recent = state.accessEvents
      .filter(item => item.siteId === actor.siteId && item.userId === target.id && item.kind === kind)
      .sort((a, b) => b.at.localeCompare(a.at))[0];
    if (recent && Date.now() - Date.parse(recent.at) < 120_000) {
      return { event: recent, duplicate: true, attendance: state.attendance.find(item => item.id === recent.id) };
    }

    const at = now();
    let attendance: AttendanceRecord | undefined;
    if (kind === 'staff_entry') {
      if (state.attendance.some(item => item.siteId === actor.siteId && item.userId === target.id && !item.exitAt)) throw conflict('El trabajador ya tiene una jornada abierta');
      attendance = { id: randomUUID(), userId: target.id, siteId: actor.siteId, entryAt: at, entryMethod: method, updatedAt: at };
      state.attendance.push(attendance);
    } else if (kind === 'staff_exit') {
      attendance = state.attendance.filter(item => item.siteId === actor.siteId && item.userId === target.id && !item.exitAt).sort((a, b) => b.entryAt.localeCompare(a.entryAt))[0];
      if (!attendance) throw conflict('No hay una jornada abierta para registrar la salida');
      attendance.exitAt = at;
      attendance.exitMethod = method;
      attendance.updatedAt = at;
    }
    const event: AccessEvent = {
      id: attendance?.id ?? randomUUID(), userId: target.id, siteId: actor.siteId, kind, method, at,
      ...(options.credentialId ? { credentialId: options.credentialId } : {}),
      ...(options.deviceId ? { deviceId: options.deviceId } : {}),
      ...(options.note ? { note: options.note } : {}),
      ...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
      ...(method === 'manual' ? { actorId: actor.id } : {}),
    };
    state.accessEvents.push(event);
    return { event, duplicate: false, attendance };
  }

  function response(state: State, result: ReturnType<typeof recordEvent>) {
    const person = personView(state, result.event.userId);
    const label = result.event.kind === 'member_entry' ? 'Entrada del socio registrada.'
      : result.event.kind === 'member_exit' ? 'Salida del socio registrada.'
        : result.event.kind === 'staff_entry' ? 'Entrada del personal registrada.' : 'Salida del personal registrada.';
    return { accepted: true, duplicate: result.duplicate, message: result.duplicate ? 'Este registro ya se había recibido.' : label, person, at: result.event.at, attendance: result.attendance ?? null };
  }

  router.get('/access/credential', async (req, res) => {
    const { user } = await auth.access(req, res);
    const credential = await store.mutate(state => activeCredential(state, scopedUser(state, user.id)));
    res.json(credentialView(credential, config.accessQrSigningKey));
  });

  router.post('/access/credential/rotate', async (req, res) => {
    const { user, current } = await auth.access(req, res);
    if (!current.assured && user.role !== 'Usuario') throw forbidden();
    const credential = await store.mutate(state => {
      const actor = scopedUser(state, user.id);
      for (const item of state.accessCredentials.filter(item => item.userId === actor.id && item.siteId === actor.siteId && item.active)) {
        item.active = false;
        item.revokedAt = now();
      }
      const created = createCredential(state, actor);
      audit(state, actor, 'access.credential.rotate', created.id);
      return created;
    });
    res.status(201).json(credentialView(credential, config.accessQrSigningKey));
  });

  router.get('/access/people', async (req, res) => {
    const { actor, state } = await operator(req, res);
    res.json({ people: state.users.filter(user => user.siteId === actor.siteId && user.enabled).map(user => ({
      id: user.id, name: user.name, role: user.role,
      credentialActive: state.accessCredentials.some(item => item.userId === user.id && item.siteId === actor.siteId && item.active),
    })) });
  });

  router.post('/access/scan', async (req, res) => {
    const body = z.strictObject({ value: z.string().trim().min(1).max(512), kind: accessKind, deviceId: z.string().trim().max(80).optional(), idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/).optional() }).parse(req.body);
    const { actor } = await operator(req, res);
    const result = await store.mutate(state => {
      const credentialId = credentialIdFrom(body.value, config.accessQrSigningKey);
      const credential = credentialId && state.accessCredentials.find(item => item.id === credentialId && item.active && item.siteId === actor.siteId);
      if (!credential) throw new ApiError(404, 'La credencial no es válida o está revocada', 'ACCESS_CREDENTIAL_INVALID');
      const target = userInScope(state, credential.userId, actor.siteId);
      return recordEvent(state, actor, target, body.kind, 'qr', { credentialId, deviceId: body.deviceId, idempotencyKey: body.idempotencyKey });
    });
    res.status(result.duplicate ? 200 : 201).json(response(await store.read(), result));
  });

  router.post('/access/manual', async (req, res) => {
    const body = z.strictObject({ userId: id, kind: accessKind, note: text(240) }).parse(req.body);
    const { actor } = await operator(req, res);
    const result = await store.mutate(state => recordEvent(state, actor, userInScope(state, body.userId, actor.siteId), body.kind, 'manual', { note: body.note }));
    res.status(result.duplicate ? 200 : 201).json(response(await store.read(), result));
  });

  router.get('/access/report', async (req, res) => {
    const { actor, state } = await operator(req, res);
    const site = state.sites.find(item => item.id === actor.siteId);
    if (!site) throw missing();
    const today = Temporal.Now.zonedDateTimeISO(site.timezone).toPlainDate();
    const from = calendarDate.parse(typeof req.query.from === 'string' ? req.query.from : today.subtract({ days: 30 }).toString());
    const to = calendarDate.parse(typeof req.query.to === 'string' ? req.query.to : today.toString());
    const range = dateRange(site.timezone, from, to);
    if (from > to) throw new ApiError(422, 'El intervalo de fechas no es válido');
    const userId = typeof req.query.userId === 'string' ? id.parse(req.query.userId) : undefined;
    if (userId) userInScope(state, userId, actor.siteId);
    const events = state.accessEvents.filter(item => item.siteId === actor.siteId && (!userId || item.userId === userId) && inRange(item.at, range))
      .sort((a, b) => b.at.localeCompare(a.at)).map(item => ({ ...item, person: personView(state, item.userId) }));
    const attendance = state.attendance.filter(item => item.siteId === actor.siteId && (!userId || item.userId === userId) && (inRange(item.entryAt, range) || item.exitAt && inRange(item.exitAt, range)))
      .sort((a, b) => b.entryAt.localeCompare(a.entryAt)).map(item => ({ ...item, person: personView(state, item.userId) }));
    res.json({ from, to, events, attendance });
  });

  router.patch('/access/attendance/:id', async (req, res) => {
    const body = z.strictObject({ entryAt: iso, exitAt: iso.nullish(), reason: text(240) }).parse(req.body);
    const { actor } = await operator(req, res);
    const attendance = await store.mutate(state => {
      const item = state.attendance.find(entry => entry.id === uuidParam(req) && entry.siteId === actor.siteId);
      if (!item) throw missing();
      if (!isStaff(userInScope(state, item.userId, actor.siteId))) throw forbidden();
      if (body.exitAt && Date.parse(body.exitAt) < Date.parse(body.entryAt)) throw new ApiError(422, 'La salida no puede ser anterior a la entrada');
      item.entryAt = body.entryAt;
      if (body.exitAt === null || body.exitAt === undefined) delete item.exitAt;
      else item.exitAt = body.exitAt;
      item.correctedBy = actor.id;
      item.correctionReason = body.reason;
      item.updatedAt = now();
      audit(state, actor, 'access.attendance.correct', item.id);
      return item;
    });
    res.json({ ...attendance, person: personView(await store.read(), attendance.userId) });
  });

  router.post('/access/credentials/:userId/rotate', async (req, res) => {
    const { actor } = await operator(req, res);
    const targetId = z.uuid().parse(req.params.userId);
    const credential = await store.mutate(state => {
      const target = userInScope(state, targetId, actor.siteId);
      for (const item of state.accessCredentials.filter(item => item.userId === target.id && item.siteId === actor.siteId && item.active)) {
        item.active = false;
        item.revokedAt = now();
      }
      const created = createCredential(state, target);
      audit(state, actor, 'access.credential.rotate', created.id);
      return created;
    });
    res.status(201).json(credentialView(credential, config.accessQrSigningKey));
  });

  router.post('/access/credentials/:userId/revoke', async (req, res) => {
    const { actor } = await operator(req, res);
    const targetId = z.uuid().parse(req.params.userId);
    await store.mutate(state => {
      const target = userInScope(state, targetId, actor.siteId);
      const active = state.accessCredentials.filter(item => item.userId === target.id && item.siteId === actor.siteId && item.active);
      if (!active.length) throw missing();
      for (const item of active) { item.active = false; item.revokedAt = now(); }
      audit(state, actor, 'access.credential.revoke', target.id);
    });
    res.status(204).end();
  });

  return router;
}

