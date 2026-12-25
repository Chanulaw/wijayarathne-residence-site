import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { isAdmin, sameSite } from '../../lib/auth';

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sameSite(request)) return new Response('Not allowed.', { status: 403 });
  if (!(await isAdmin(cookies))) return new Response('Log in again.', { status: 401 });
  const type = request.headers.get('content-type') ?? '';
  if (!['image/webp', 'image/jpeg'].includes(type)) return new Response('Choose a photo.', { status: 415 });
  const data = await request.arrayBuffer();
  if (data.byteLength > 5_000_000) return new Response('That photo is too large.', { status: 413 });
  const id = crypto.randomUUID();
  await env.CONTENT.put(`img:${id}`, data, { metadata: { type } });
  return Response.json({ url: `/uploads/${id}` });
};
