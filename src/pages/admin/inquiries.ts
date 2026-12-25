import type { APIRoute } from 'astro';
import { isAdmin, sameSite } from '../../lib/auth';
import { blockRoomDates, deleteInquiry, getAvailability, updateInquiryStatus, type InquiryStatus } from '../../lib/bookings';
import { getContent } from '../../lib/content';

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sameSite(request)) return new Response('Not allowed.', { status: 403 });
  if (!(await isAdmin(cookies))) return new Response('Log in again.', { status: 401 });
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return new Response('Bad request.', { status: 415 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.id !== 'string') return new Response('Bad request.', { status: 400 });

  if (body.action === 'delete') {
    const inquiries = await deleteInquiry(body.id);
    return new Response(JSON.stringify({ inquiries }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (body.action === 'status') {
    const status = body.status as InquiryStatus;
    const { inquiry, inquiries } = await updateInquiryStatus(body.id, status);
    if (!inquiry) return new Response('Inquiry not found.', { status: 404 });

    let availability = await getAvailability();
    if (status === 'confirmed' && body.blockDates) {
      const { rooms } = await getContent();
      const roomToBlock = typeof body.room === 'string' && body.room ? body.room : inquiry.room;
      availability = await blockRoomDates(
        roomToBlock,
        inquiry.checkIn,
        inquiry.checkOut,
        rooms.map((r) => r.name),
      );
    }

    return new Response(JSON.stringify({ inquiries, availability }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response('Bad request.', { status: 400 });
};
