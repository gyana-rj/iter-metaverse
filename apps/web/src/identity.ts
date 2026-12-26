const KEY = 'iter-token', OWNER = 'iter-owner';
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

/** The pass that logs the owner in again on this device: signed by the server, useless in any other browser, and never the key itself. */
export function ownerPass(): string { try { return localStorage.getItem(OWNER) ?? ''; } catch { return ''; } }
export function keepOwnerPass(pass: string) { try { if (pass) localStorage.setItem(OWNER, pass); else localStorage.removeItem(OWNER); } catch { /* then it lasts until the page closes */ } }
