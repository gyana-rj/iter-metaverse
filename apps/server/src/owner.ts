import { createHmac, timingSafeEqual } from 'node:crypto';

export const REMEMBER_MS = 30 * 24 * 3_600_000;

const sign = (key: string, who: string, until: string) => createHmac('sha256', key).update(`guardian:${who}:${until}`).digest('hex');

/** Lets one browser log in again without the key. `who` is that browser's hashed secret, so a copy is useless anywhere else, and another OWNER_KEY makes every old one wrong. */
export function makePass(ownerKey: string, who: string, now: number) {
  const until = String(now + REMEMBER_MS);
  return `${until}.${sign(ownerKey, who, until)}`;
}
export function passHolds(pass: string, ownerKey: string | undefined, who: string | undefined, now: number): boolean {
  const [until = '', given = ''] = pass.split('.');
  if (!ownerKey || !who || !/^\d{13}$/.test(until) || !/^[0-9a-f]{64}$/.test(given)) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(sign(ownerKey, who, until))) && Number(until) > now;
}
