import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { sameSite } from '../../lib/auth';
import { addInquiry, expandNights, isIsoDate } from '../../lib/bookings';
import { getContent } from '../../lib/content';
import { sendBookingAlert } from '../../lib/email';

export const POST: APIRoute = async ({ request }) => {
  if (!sameSite(request)) return new Response('Not allowed.', { status: 403 });
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return new Response('Bad request.', { status: 415 });
  }

  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  const rateKey = `inq:${ip}`;
  const count = Number(await env.CONTENT.get(rateKey)) || 0;
  if (count >= 10) return new Response('Too many requests. Please try again later.', { status: 429 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return new Response('Bad request.', { status: 400 });

  const name = String(body.name ?? '').trim().slice(0, 100);
  const contact = String(body.contact ?? '').trim().slice(0, 120);
  const checkIn = String(body.checkIn ?? '').trim();
  const checkOut = String(body.checkOut ?? '').trim();
  const room = String(body.room ?? 'Any room').trim().slice(0, 80) || 'Any room';
  const estimate = String(body.estimate ?? '').trim().slice(0, 120);
  const note = String(body.note ?? '').trim().slice(0, 1000);
  const guests = Math.max(1, Math.min(20, Math.round(Number(body.guests) || 1)));

  if (!name) return new Response('Please enter your name.', { status: 400 });
  if (!isIsoDate(checkIn) || !isIsoDate(checkOut) || checkOut <= checkIn) {
    return new Response('Choose a departure date after your arrival date.', { status: 400 });
  }

  const nights = expandNights(checkIn, checkOut).length;
  if (!nights) return new Response('Invalid date range.', { status: 400 });

  const entry = await addInquiry({ name, contact, checkIn, checkOut, nights, guests, room, estimate, note });
  await env.CONTENT.put(rateKey, String(count + 1), { expirationTtl: 3600 });

  const { site } = await getContent();
  const emailed = await sendBookingAlert(entry, site.name, site.email, new URL(request.url).origin);

  return new Response(JSON.stringify({ ok: true, id: entry.id, emailed }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
