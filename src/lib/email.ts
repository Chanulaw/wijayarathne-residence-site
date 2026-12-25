import type { Inquiry } from './bookings';

function getEnv(key: string): string {
  return (process.env[key] ?? (import.meta.env as Record<string, string | undefined>)[key] ?? '').trim();
}

export function isEmailConfigured(fallbackEmail = ''): boolean {
  return Boolean(getEnv('RESEND_API_KEY') && (getEnv('NOTIFY_EMAIL') || fallbackEmail.trim()));
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

/**
 * Sends a booking alert email via Resend if RESEND_API_KEY and a recipient email are configured.
 * Returns true if sent, false if skipped or failed (never throws).
 */
export async function sendBookingAlert(
  inquiry: Inquiry,
  siteName: string,
  fallbackEmail: string,
  siteOrigin: string,
): Promise<boolean> {
  const apiKey = getEnv('RESEND_API_KEY');
  const to = getEnv('NOTIFY_EMAIL') || fallbackEmail.trim();
  if (!apiKey || !to) return false;

  const from = getEnv('NOTIFY_FROM') || `${siteName} <onboarding@resend.dev>`;
  const adminUrl = `${siteOrigin}/admin`;
  const subject = `New booking enquiry: ${inquiry.name} (${inquiry.checkIn} to ${inquiry.checkOut})`;

  const lines = [
    `New booking enquiry for ${siteName}`,
    '',
    `Guest: ${inquiry.name}`,
    inquiry.contact ? `Contact: ${inquiry.contact}` : '',
    `Dates: ${inquiry.checkIn} to ${inquiry.checkOut} (${inquiry.nights} ${inquiry.nights === 1 ? 'night' : 'nights'})`,
    `Guests: ${inquiry.guests}`,
    `Room: ${inquiry.room}`,
    inquiry.estimate ? `Estimate: ${inquiry.estimate}` : '',
    inquiry.note ? `Note: ${inquiry.note}` : '',
    '',
    `Manage this booking: ${adminUrl}`,
  ].filter(Boolean);

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#3b1d10;line-height:1.5">
      <h2 style="margin:0 0 12px">New booking enquiry</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
        <tr><td style="padding:6px 0;font-weight:600;width:110px">Guest</td><td>${esc(inquiry.name)}</td></tr>
        ${inquiry.contact ? `<tr><td style="padding:6px 0;font-weight:600">Contact</td><td>${esc(inquiry.contact)}</td></tr>` : ''}
        <tr><td style="padding:6px 0;font-weight:600">Dates</td><td>${esc(inquiry.checkIn)} &rarr; ${esc(inquiry.checkOut)} (${inquiry.nights} ${inquiry.nights === 1 ? 'night' : 'nights'})</td></tr>
        <tr><td style="padding:6px 0;font-weight:600">Guests</td><td>${inquiry.guests}</td></tr>
        <tr><td style="padding:6px 0;font-weight:600">Room</td><td>${esc(inquiry.room)}</td></tr>
        ${inquiry.estimate ? `<tr><td style="padding:6px 0;font-weight:600">Estimate</td><td>${esc(inquiry.estimate)}</td></tr>` : ''}
      </table>
      ${inquiry.note ? `<p style="background:#f7f2e7;padding:10px 12px;border-left:3px solid #f0a421;margin:0 0 16px">${esc(inquiry.note)}</p>` : ''}
      <p><a href="${esc(adminUrl)}" style="display:inline-block;background:#0d6480;color:#fff;padding:10px 16px;border-radius:4px;text-decoration:none;font-weight:600">Open Booking Inbox</a></p>
    </div>
  `.trim();

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [to], subject, text: lines.join('\n'), html }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
