import { z } from 'zod';

const memberPrefix = 'app-gym:user:';

export function memberQrValue(userId: string) {
  return `${memberPrefix}${z.uuid().parse(userId)}`;
}

export function parseMemberQr(value: string) {
  if (!value.startsWith(memberPrefix)) return null;
  const userId = value.slice(memberPrefix.length);
  return z.uuid().safeParse(userId).success ? userId : null;
}

export function assignedMemberFromQr<T extends { id: string }>(value: string, members: readonly T[]) {
  const userId = parseMemberQr(value);
  return userId ? members.find(member => member.id === userId) ?? null : undefined;
}
