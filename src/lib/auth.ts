import { env } from 'cloudflare:workers';
import type { AstroCookies } from 'astro';

const NAME = 'admin';
const HOURS = 8;
const enc = new TextEncoder();

const password = () => (env as unknown as { ADMIN_PASSWORD?: string }).ADMIN_PASSWORD ?? '';
export const passwordIsSet = () => password().length >= 10;

async function sign(text: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function same(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return diff === 0;
}

export async function isAdmin(cookies: AstroCookies) {
  if (!passwordIsSet()) return false;
  const [expires, mac] = (cookies.get(NAME)?.value ?? '').split('.');
  if (!mac || Number(expires) < Date.now()) return false;
  return same(mac, await sign(expires));
}

/** Returns an error message, or null after setting the session cookie. */
export async function logIn(attempt: string, ip: string, cookies: AstroCookies, secure: boolean) {
  if (!passwordIsSet()) return 'Set the ADMIN_PASSWORD secret (10 characters or more) first.';
  const key = `tries:${ip}`;
  const tries = Number(await env.CONTENT.get(key)) || 0;
  if (tries >= 8) return 'Too many tries. Wait 15 minutes and try again.';
  if (!same(await sign(attempt), await sign(password()))) {
    await env.CONTENT.put(key, String(tries + 1), { expirationTtl: 900 });
    return 'That password is not right.';
  }
  const expires = String(Date.now() + HOURS * 3600_000);
  cookies.set(NAME, `${expires}.${await sign(expires)}`, {
    path: '/', httpOnly: true, sameSite: 'strict', secure, maxAge: HOURS * 3600,
  });
  return null;
}

export const logOut = (cookies: AstroCookies) => cookies.delete(NAME, { path: '/' });

/** Changes are only accepted from pages on this site. */
export const sameSite = (request: Request) => request.headers.get('origin') === new URL(request.url).origin;
