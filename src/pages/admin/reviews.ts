import type { APIRoute } from 'astro';
import { isAdmin, sameSite } from '../../lib/auth';
import { deleteGuestReview } from '../../lib/reviews';

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sameSite(request)) return new Response('Not allowed.', { status: 403 });
  if (!(await isAdmin(cookies))) return new Response('Log in again.', { status: 401 });
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return new Response('Bad request.', { status: 415 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || body.action !== 'delete' || typeof body.id !== 'string') {
    return new Response('Bad request.', { status: 400 });
  }
  const reviews = await deleteGuestReview(body.id);
  return new Response(JSON.stringify({ reviews }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
