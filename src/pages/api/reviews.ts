import type { APIRoute } from 'astro';
import { sameSite } from '../../lib/auth';
import { addGuestReview } from '../../lib/reviews';
import { getClientIp, kvGet, kvSet } from '../../lib/store';

export const POST: APIRoute = async ({ request }) => {
  if (!sameSite(request)) return new Response('Not allowed.', { status: 403 });
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return new Response('Bad request.', { status: 415 });
  }

  const ip = getClientIp(request);
  const rateKey = `rev:${ip}`;
  const count = Number(await kvGet<string | number>(rateKey)) || 0;
  if (count >= 5) return new Response('Too many reviews submitted recently. Please try again later.', { status: 429 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return new Response('Bad request.', { status: 400 });

  const author = String(body.author ?? '').trim().slice(0, 80);
  const country = String(body.country ?? '').trim().slice(0, 80);
  const quote = String(body.quote ?? '').trim().slice(0, 800);
  const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating) || 5)));

  if (!author) return new Response('Please enter your name.', { status: 400 });
  if (quote.length < 5) return new Response('Please write a short review.', { status: 400 });

  const review = await addGuestReview({ author, country, rating, quote });
  await kvSet(rateKey, count + 1, 3600);

  return new Response(JSON.stringify({ ok: true, review }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
