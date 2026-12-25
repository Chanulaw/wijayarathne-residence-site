import { env } from 'cloudflare:workers';

export type Availability = Record<string, string[]>;
export type InquiryStatus = 'new' | 'confirmed' | 'declined';

export interface Inquiry {
  id: string;
  createdAt: string;
  name: string;
  contact: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  room: string;
  estimate: string;
  note: string;
  status: InquiryStatus;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES: InquiryStatus[] = ['new', 'confirmed', 'declined'];

export function isIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Returns each night from checkIn (inclusive) to checkOut (exclusive), max 90 nights. */
export function expandNights(checkIn: string, checkOut: string): string[] {
  if (!isIsoDate(checkIn) || !isIsoDate(checkOut) || checkOut <= checkIn) return [];
  const start = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  const nights: string[] = [];
  for (let t = start.getTime(); t < end.getTime() && nights.length < 90; t += 86_400_000) {
    nights.push(new Date(t).toISOString().slice(0, 10));
  }
  return nights;
}

export function cleanAvailability(input: unknown): Availability {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: Availability = {};
  for (const [room, dates] of Object.entries(input as Record<string, unknown>)) {
    const name = room.slice(0, 80).trim();
    if (!name || !Array.isArray(dates)) continue;
    const valid = [...new Set(dates.filter(isIsoDate))].sort();
    if (valid.length) out[name] = valid.slice(0, 730);
  }
  return out;
}

export async function getAvailability(): Promise<Availability> {
  const saved = await env.CONTENT.get<unknown>('availability', 'json');
  return cleanAvailability(saved);
}

export async function saveAvailability(data: Availability): Promise<Availability> {
  const cleaned = cleanAvailability(data);
  await env.CONTENT.put('availability', JSON.stringify(cleaned));
  return cleaned;
}

export async function blockRoomDates(
  room: string,
  checkIn: string,
  checkOut: string,
  allRoomNames: string[],
): Promise<Availability> {
  const nights = expandNights(checkIn, checkOut);
  if (!nights.length) return getAvailability();
  const avail = await getAvailability();
  const targets = room === 'All rooms'
    ? allRoomNames
    : allRoomNames.includes(room)
      ? [room]
      : [];
  for (const r of targets) {
    avail[r] = [...new Set([...(avail[r] ?? []), ...nights])].sort();
  }
  return saveAvailability(avail);
}

export async function getInquiries(): Promise<Inquiry[]> {
  const saved = await env.CONTENT.get<unknown>('inquiries', 'json');
  if (!Array.isArray(saved)) return [];
  return saved.filter((x): x is Inquiry => Boolean(x && typeof x === 'object' && typeof (x as Inquiry).id === 'string'));
}

export async function saveInquiries(list: Inquiry[]): Promise<Inquiry[]> {
  const trimmed = list.slice(0, 200);
  await env.CONTENT.put('inquiries', JSON.stringify(trimmed));
  return trimmed;
}

export async function addInquiry(input: Omit<Inquiry, 'id' | 'createdAt' | 'status'>): Promise<Inquiry> {
  const list = await getInquiries();
  const entry: Inquiry = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    status: 'new',
  };
  await saveInquiries([entry, ...list]);
  return entry;
}

export async function updateInquiryStatus(id: string, status: InquiryStatus): Promise<{ inquiry: Inquiry | null; inquiries: Inquiry[] }> {
  if (!STATUSES.includes(status)) return { inquiry: null, inquiries: await getInquiries() };
  const list = await getInquiries();
  let found: Inquiry | null = null;
  const next = list.map((item) => {
    if (item.id !== id) return item;
    found = { ...item, status };
    return found;
  });
  if (found) await saveInquiries(next);
  return { inquiry: found, inquiries: next };
}

export async function deleteInquiry(id: string): Promise<Inquiry[]> {
  const list = await getInquiries();
  const next = list.filter((item) => item.id !== id);
  return saveInquiries(next);
}

/** Parse a nightly price like "$45", "LKR 15,000", "45 USD" into amount + currency label. */
export function parseNightlyPrice(raw: string): { amount: number; prefix: string; suffix: string } | null {
  const s = (raw || '').trim();
  const m = s.match(/^([^\d]*)(\d[\d,]*(?:\.\d{1,2})?)(.*)$/);
  if (!m) return null;
  const amount = Number(m[2].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const prefix = m[1].trim();
  const suffix = m[3].replace(/\/?\s*(per\s*)?night/i, '').trim();
  return { amount, prefix, suffix };
}

export function formatMoney(amount: number, prefix: string, suffix: string): string {
  const num = amount.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (prefix) return `${prefix}${prefix.length > 1 ? ' ' : ''}${num}`;
  if (suffix) return `${num} ${suffix}`;
  return num;
}
