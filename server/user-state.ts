import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { unavailable } from './http.ts';

export const USER_STATUS_TTL_MS = 24 * 60 * 60 * 1000;
export const userStatusInput = z.strictObject({
  status: z.enum(['active', 'away', 'offline']),
  metadata: z.record(z.string().max(80), z.string().max(240)).default({}),
});

type UserStatusClient = Pick<SupabaseClient, 'from' | 'rpc'>;

export function userStatusService(client?: UserStatusClient) {
  async function purge() {
    if (!client) return;
    const { error } = await client.rpc('purge_expired_user_statuses');
    if (error) throw unavailable('El estado temporal no está disponible');
  }

  async function upsert(userId: string, input: z.infer<typeof userStatusInput>, at = new Date()) {
    if (!client) return;
    const updatedAt = at.toISOString();
    const expiresAt = new Date(at.getTime() + USER_STATUS_TTL_MS).toISOString();
    const { error } = await client.from('user_statuses').upsert({
      user_id: userId,
      status: input.status,
      metadata: input.metadata,
      updated_at: updatedAt,
      expires_at: expiresAt,
    }, { onConflict: 'user_id' });
    if (error) throw unavailable('El estado temporal no está disponible');
    await purge();
  }

  async function get(userId: string) {
    if (!client) return null;
    const at = new Date().toISOString();
    const { data, error } = await client.from('user_statuses')
      .select('status, metadata, created_at, updated_at, expires_at')
      .eq('user_id', userId)
      .gt('expires_at', at)
      .maybeSingle();
    if (error) throw unavailable('El estado temporal no está disponible');
    await purge();
    return data;
  }

  async function remove(userId: string) {
    if (!client) return;
    const { error } = await client.from('user_statuses').delete().eq('user_id', userId);
    if (error) throw unavailable('El estado temporal no está disponible');
  }

  return { upsert, get, remove };
}
