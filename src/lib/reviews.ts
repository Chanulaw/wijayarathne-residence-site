import { kvGet, kvSet } from './store';

export interface GuestReview {
  id: string;
  createdAt: string;
  author: string;
  country: string;
  rating: number;
  date: string;
  quote: string;
}

export async function getGuestReviews(): Promise<GuestReview[]> {
  const saved = await kvGet<unknown>('guest_reviews');
  if (!Array.isArray(saved)) return [];
  return saved.filter((x): x is GuestReview => Boolean(x && typeof x === 'object' && typeof (x as GuestReview).id === 'string'));
}

export async function addGuestReview(input: {
  author: string;
  country: string;
  rating: number;
  quote: string;
}): Promise<GuestReview> {
  const list = await getGuestReviews();
  const now = new Date();
  const entry: GuestReview = {
    id: crypto.randomUUID(),
    createdAt: now.toISOString(),
    author: input.author,
    country: input.country,
    rating: Math.max(1, Math.min(5, Math.round(input.rating || 5))),
    date: now.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    quote: input.quote,
  };
  await kvSet('guest_reviews', [entry, ...list].slice(0, 100));
  return entry;
}

export async function deleteGuestReview(id: string): Promise<GuestReview[]> {
  const list = await getGuestReviews();
  const next = list.filter((r) => r.id !== id);
  await kvSet('guest_reviews', next);
  return next;
}
