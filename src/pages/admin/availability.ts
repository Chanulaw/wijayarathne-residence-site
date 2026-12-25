import type { APIRoute } from 'astro';
import { isAdmin, sameSite } from '../../lib/auth';
import { saveAvailability } from '../../lib/bookings';

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sameSite(request)) return new Response('Not allowed.', { status: 403 });
  if (!(await isAdmin(cookies))) return new Response('Log in again.', { status: 401 });
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return new Response('Bad request.', { status: 415 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return new Response('Bad request.', { status: 400 });
  const saved = await saveAvailability(body as Record<string, string[]>);
  return new Response(JSON.stringify({ availability: saved }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
