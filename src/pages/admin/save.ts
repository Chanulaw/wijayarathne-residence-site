import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { isAdmin, sameSite } from '../../lib/auth';
import { clean } from '../../lib/content';
import defaults from '../../data/content.json';

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sameSite(request)) return new Response('Not allowed.', { status: 403 });
  if (!(await isAdmin(cookies))) return new Response('Log in again.', { status: 401 });
  if (!request.headers.get('content-type')?.startsWith('application/json')) return new Response('Bad request.', { status: 415 });
  const body = await request.json().catch(() => null);
  if (!body) return new Response('Bad request.', { status: 400 });
  await env.CONTENT.put('content', JSON.stringify(clean(defaults, body)));
  return new Response('Saved.');
};
