import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import {billingChanges,projectBilling} from './mysql-billing.ts';
import type { Booking, Role, State, User } from './model.ts';

const gymSlug = 'app-gym';
const siteRole: Record<Exclude<Role, 'Superadmin'>, string> = {
  Usuario: 'member', Entrenador: 'trainer', Administrativo: 'admin',
};

type AccessRow = RowDataPacket & { user_id: string; app_site_id: string; role: string };

export async function currentUsers(connection: PoolConnection, users: User[]): Promise<User[]> {
  if (!users.length) return users;
  const [rows] = await connection.execute<AccessRow[]>(
    `SELECT r.user_id, s.app_site_id, r.role
     FROM gyms g
     JOIN gym_sites s ON s.gym_id = g.id AND s.is_active = 1 AND s.app_site_id IS NOT NULL
     JOIN gym_site_roles r ON r.gym_id = g.id AND r.site_id = s.id
     JOIN gym_users u ON u.gym_id = r.gym_id AND u.user_id = r.user_id AND u.status = 'active'
     WHERE g.slug = ? AND g.status = 'active'
     UNION ALL
     SELECT a.user_id, s.app_site_id, 'superadmin'
     FROM gyms g
     JOIN gym_sites s ON s.gym_id = g.id AND s.is_active = 1 AND s.app_site_id IS NOT NULL
     JOIN gym_users u ON u.gym_id = g.id AND u.status = 'active'
     JOIN platform_superadmins a ON a.user_id = u.user_id AND a.revoked_at IS NULL
     WHERE g.slug = ? AND g.status = 'active'`,
    [gymSlug, gymSlug],
  );
  const grants = new Set(rows.map(row => `${row.user_id}:${row.app_site_id}:${row.role}`));
  return users.map(user => ({ ...user, enabled: user.enabled && grants.has(
    `${user.id}:${user.siteId}:${user.role === 'Superadmin' ? 'superadmin' : siteRole[user.role]}`,
  ) }));
}

function changed<T>(before: T[], after: T[], identity: (item: T) => string): T[] {
  const original = new Map(before.map(item => [identity(item), JSON.stringify(item)]));
  return after.filter(item => original.get(identity(item)) !== JSON.stringify(item));
}

function removed<T>(before: T[], after: T[], identity: (item: T) => string): T[] {
  const present = new Set(after.map(identity));
  return before.filter(item => !present.has(identity(item)));
}

const id = (item: {id: string}) => item.id;
const bookingIdentity = (booking: Booking) => booking.id;
type DatabaseId = RowDataPacket & { id: string; app_id: string | null };

function databaseId(ids: Map<string | null, string>, appId: string): string {
  const internalId = ids.get(appId);
  if (!internalId) throw new Error('Falta la referencia de un registro operativo de App-Gym.');
  return internalId;
}

export async function applyProjection(connection: PoolConnection, before: State, after: State, forceUserIds = new Set<string>()): Promise<void> {
  const sites = changed(before.sites, after.sites, id);
  const closedSites = removed(before.sites, after.sites, id);
  const changedUsers = changed(before.users, after.users, id);
  const changedUserIds = new Set(changedUsers.map(user => user.id));
  const users = [...changedUsers, ...after.users.filter(user => forceUserIds.has(user.id) && !changedUserIds.has(user.id))];
  const closedUsers = removed(before.users, after.users, id);
  const slots = changed(before.slots, after.slots, id);
  const closedSlots = removed(before.slots, after.slots, id);
  const bookings = changed(before.bookings, after.bookings, bookingIdentity);
  const closedBookings = removed(before.bookings, after.bookings, bookingIdentity);
  const noticeKey = (notice: State['notices'][number]) => `${notice.userId}:${notice.key}`;
  const notices = changed(before.notices, after.notices, noticeKey);
  const deletedNotices = removed(before.notices, after.notices, noticeKey);
  const jobs = changed(before.jobs, after.jobs, id);
  const deletedJobs = removed(before.jobs, after.jobs, id);
  const audits = changed(before.audit, after.audit, id);
  const billing=billingChanges(before,after);
  if (![...Object.values(billing),sites, closedSites, users, closedUsers, slots, closedSlots, bookings, closedBookings, notices,
    deletedNotices, jobs, deletedJobs, audits].some(rows => rows.length)) return;

  const [gyms] = await connection.execute<DatabaseId[]>('SELECT CAST(id AS CHAR) AS id FROM gyms WHERE slug = ?', [gymSlug]);
  if (!gyms.length) {
    await connection.execute('INSERT INTO gyms (slug, name, timezone, currency) VALUES (?, ?, ?, ?)',
      [gymSlug, after.sites[0]?.name ?? 'App-Gym', after.sites[0]?.timezone ?? 'Europe/Madrid', after.sites[0]?.currency ?? 'EUR']);
  }
  const gymId = gyms[0]?.id ?? (await connection.execute<DatabaseId[]>(
    'SELECT CAST(id AS CHAR) AS id FROM gyms WHERE slug = ?', [gymSlug],
  ))[0][0].id;

  for (const site of sites) {
    const contact = site.contact ? JSON.stringify(site.contact) : null;
    const details = JSON.stringify({ text: site.openingHours, timezone: site.timezone, currency: site.currency,
      country: site.country, storyHours: site.storyHours, cancellationHours: site.cancellationHours, theme: site.theme });
    await connection.execute(
      `INSERT INTO gym_sites (gym_id, app_site_id, name, address, contact, opening_hours)
       VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = ?, address = ?, contact = ?, opening_hours = ?`,
      [gymId, site.id, site.name, site.address, contact, details, site.name, site.address, contact, details],
    );
  }
  for (const site of closedSites) {
    await connection.execute('UPDATE gym_sites SET is_active = 0 WHERE gym_id = ? AND app_site_id = ?', [gymId, site.id]);
  }
  const [siteRows] = await connection.execute<DatabaseId[]>(
    'SELECT CAST(id AS CHAR) AS id, app_site_id AS app_id FROM gym_sites WHERE gym_id = ?', [gymId],
  );
  const siteIds = new Map(siteRows.map(row => [row.app_id, row.id]));

  const previousUsers = new Map(before.users.map(user => [user.id, user]));
  const closedUserIds = new Set(closedUsers.map(id));
  for (const user of [...users, ...closedUsers.map(user => ({ ...user, enabled: false }))]) {
    const previous = previousUsers.get(user.id);
    // Los cambios de nombre o correo no modifican permisos vigentes en MySQL.
    if (previous?.enabled === user.enabled && previous.role === user.role && previous.siteId === user.siteId
      && !closedUserIds.has(user.id) && !forceUserIds.has(user.id)) continue;
    if (previous && (!user.enabled || previous.role !== user.role || previous.siteId !== user.siteId)) {
      if (previous.role === 'Superadmin') {
        await connection.execute('UPDATE platform_superadmins SET revoked_at = UTC_TIMESTAMP(6) WHERE user_id = ? AND revoked_at IS NULL', [user.id]);
      } else {
        await connection.execute('DELETE FROM gym_site_roles WHERE gym_id = ? AND site_id = ? AND user_id = ? AND role = ?',
          [gymId, databaseId(siteIds, previous.siteId), user.id, siteRole[previous.role]]);
      }
    }
    const status = user.enabled ? 'active' : closedUserIds.has(user.id) ? 'closed' : 'suspended';
    await connection.execute('INSERT INTO gym_users (gym_id, user_id, status) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE status = ?',
      [gymId, user.id, status, status]);
    if (!user.enabled) continue;
    if (user.role === 'Superadmin') {
      await connection.execute('INSERT INTO platform_superadmins (user_id) VALUES (?) ON DUPLICATE KEY UPDATE revoked_at = NULL', [user.id]);
    } else {
      await connection.execute(
        `INSERT INTO gym_site_roles (gym_id, site_id, user_id, role) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE user_id = user_id`, [gymId, databaseId(siteIds, user.siteId), user.id, siteRole[user.role]],
      );
    }
  }

  await projectBilling(connection,gymId,id=>databaseId(siteIds,id),billing);

  for (const slot of slots) {
    const values = [databaseId(siteIds, slot.siteId), slot.trainerId, new Date(slot.start), new Date(slot.end)];
    await connection.execute(
      `INSERT INTO training_slots (gym_id, app_slot_id, kind, title, site_id, trainer_id, starts_at, ends_at)
       VALUES (?, ?, 'personal', 'Entrenamiento personal', ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE site_id = ?, trainer_id = ?, starts_at = ?, ends_at = ?`, [gymId, slot.id, ...values, ...values],
    );
  }
  for (const slot of closedSlots) {
    await connection.execute("UPDATE training_slots SET status = 'cancelled' WHERE gym_id = ? AND app_slot_id = ?", [gymId, slot.id]);
  }
  if (bookings.length || closedBookings.length) {
    const changedBookings=[...closedBookings.map(booking=>({...booking,status:'cancelled' as const})),...bookings];
    for (const booking of changedBookings) {
      const eventStatus=booking.status==='cancelled'?'cancelled':'open';
      await connection.execute(
        `INSERT INTO training_slots (gym_id, app_slot_id, kind, title, site_id, trainer_id, starts_at, ends_at, status)
         VALUES (?, ?, 'personal', 'Cita de entrenamiento', ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE site_id = ?, trainer_id = ?, starts_at = ?, ends_at = ?, status = ?`,
        [gymId,booking.id,databaseId(siteIds,booking.siteId),booking.trainerId,new Date(booking.start),new Date(booking.end),eventStatus,
          databaseId(siteIds,booking.siteId),booking.trainerId,new Date(booking.start),new Date(booking.end),eventStatus],
      );
    }
    const [slotRows] = await connection.execute<DatabaseId[]>(
      'SELECT CAST(id AS CHAR) AS id, app_slot_id AS app_id FROM training_slots WHERE gym_id = ?', [gymId],
    );
    const slotIds = new Map(slotRows.map(row => [row.app_id, row.id]));
    for (const booking of changedBookings) {
      const status = booking.status === 'pending_trainer' || booking.status === 'pending_member' ? 'waitlisted' : booking.status;
      const legacySlotId=databaseId(slotIds,booking.slotId);
      const eventSlotId=databaseId(slotIds,booking.id);
      if(legacySlotId!==eventSlotId) {
        await connection.execute('DELETE FROM bookings WHERE gym_id = ? AND slot_id = ? AND member_id = ?',
          [gymId,legacySlotId,booking.userId]);
      }
      await connection.execute(
        `INSERT INTO bookings (gym_id, slot_id, member_id, status) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = ?`,
        [gymId,eventSlotId,booking.userId,status,status],
      );
    }
  }

  for (const notice of notices) {
    const eventCode = notice.key.split(':')[0].slice(0, 80);
    const readAt = notice.read ? new Date() : null;
    await connection.execute(
      `INSERT INTO notifications (gym_id, user_id, event_code, event_key, created_at, read_at) VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE read_at = ?`,
      [gymId, notice.userId, eventCode, notice.key, new Date(notice.at), readAt, readAt],
    );
  }
  for (const notice of deletedNotices) {
    await connection.execute('DELETE FROM notifications WHERE gym_id = ? AND user_id = ? AND event_key = ?', [gymId, notice.userId, notice.key]);
  }

  for (const job of jobs) {
    const status = job.status === 'ready' ? (job.claim ? 'processing' : 'pending') : job.status;
    const values = [JSON.stringify(job.payload), status, new Date(job.due), status === 'processing' ? new Date(job.lease) : null,
      status === 'processing' ? job.claim : null, job.attempts];
    await connection.execute(
      `INSERT INTO job_outbox (gym_id, kind, dedupe_key, payload, status, scheduled_at, lease_until, lease_token, attempts)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE payload = ?, status = ?, scheduled_at = ?, lease_until = ?, lease_token = ?, attempts = ?`,
      [gymId, job.kind, job.key, ...values, ...values],
    );
  }
  for (const job of deletedJobs) {
    await connection.execute('DELETE FROM job_outbox WHERE gym_id = ? AND dedupe_key = ?', [gymId, job.key]);
  }

  for (const entry of audits) {
    await connection.execute(
      `INSERT INTO audit_events (gym_id, actor_id, action_code, resource_type, resource_id, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [gymId, entry.actorId, entry.action, entry.action.split(':')[0].slice(0, 80), entry.targetId, new Date(entry.at)],
    );
  }
}
