const KEY = 'iter-token';
const make = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
let token = '';

/** A random 128-bit secret that stands in for a login. Lives only in this browser and in the join message. */
export function myToken(): string {
  if (token) return token;
  try {
    token = localStorage.getItem(KEY) ?? '';
    if (!/^[0-9a-f]{32}$/.test(token)) localStorage.setItem(KEY, (token = make()));
  } catch {
    token ||= make(); // storage is off: progress lasts until the page closes
  }
  return token;
}
