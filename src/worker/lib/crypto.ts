// Small WebCrypto helpers. Works in Workers and Node 20+.

const B32 = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // no 0/O/1/I/L/U: safe to read aloud and type

export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

export function b64url(bytes: Uint8Array | ArrayBuffer): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]!);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function hex(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(u, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Opaque URL-safe token, 32 bytes of entropy by default. */
export function token(bytes = 32): string {
  return b64url(randomBytes(bytes));
}

/** Prefixed id, e.g. id('mbr') -> mbr_x7k... (16 random bytes) */
export function id(prefix: string): string {
  return `${prefix}_${b64url(randomBytes(16))}`;
}

/** Human-typable code from an unbiased alphabet, e.g. for the Wallet barcode/manual entry. */
export function humanCode(len = 10): string {
  const out: string[] = [];
  while (out.length < len) {
    const b = randomBytes(len * 2);
    for (const x of b) {
      if (x < 240 && out.length < len) out.push(B32[x % 30]!); // 240 = 8*30: rejection sampling
    }
  }
  return out.join('');
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  return hex(await crypto.subtle.digest('SHA-256', data as BufferSource));
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Password hashing: PBKDF2-SHA256. 100k iterations is the Workers runtime maximum.
const PBKDF2_ITER = 100_000;

export async function hashPassword(password: string, iterations = PBKDF2_ITER): Promise<string> {
  const salt = randomBytes(16);
  const bits = await pbkdf2(password, salt, iterations);
  return `pbkdf2-sha256$${iterations}$${b64url(salt)}$${b64url(bits)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return false;
  const iter = Number(parts[1]);
  if (!Number.isInteger(iter) || iter < 1000 || iter > PBKDF2_ITER) return false;
  const bits = await pbkdf2(password, b64urlDecode(parts[2]!), iter);
  return timingSafeEqual(b64url(bits), parts[3]!);
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, [
    'deriveBits',
  ]);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
}
