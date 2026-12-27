// Sealed messages for the introduction of two phones.
// The host's QR code holds a random secret after the # sign, a part of the address that browsers never send to a website.
// Both phones work out the same two things from it: a room number for the website and a key that the website never sees.
// So room.php passes on text it can't read, and it can't swap the connection details without being noticed.
const te = new TextEncoder(), td = new TextDecoder('utf-8', { fatal: true });
const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export const canSeal = () => !!globalThis.crypto?.subtle; // only on https and localhost
export const newSecret = () => b64(crypto.getRandomValues(new Uint8Array(16)));
export async function makeBox(secret) {
  const base = await crypto.subtle.importKey('raw', unb64(secret), 'HKDF', false, ['deriveBits', 'deriveKey']), h = info => ({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('carpet-horses'), info: te.encode(info) });
  const id = [...new Uint8Array(await crypto.subtle.deriveBits(h('room'), base, 80))].map(b => b.toString(16).padStart(2, '0')).join('');
  const key = await crypto.subtle.deriveKey(h('seal'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { // what: the purpose of the message, so that one can't be passed off as another
    id,
    async seal(what, text, size = 0) { const d = te.encode(text), p = new Uint8Array(Math.max(size, d.length)).fill(32), iv = crypto.getRandomValues(new Uint8Array(12)); p.set(d); const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(what) }, key, p)), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return b64(o); },
    async open(what, s) { const u = unb64(s); return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: te.encode(what) }, key, u.subarray(12))).trimEnd(); },
  };
}
