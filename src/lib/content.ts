import { env } from 'cloudflare:workers';
import defaults from '../data/content.json';

export type Content = typeof defaults;

/** Saved content from the admin page, falling back to the file in src/data. */
export async function getContent(): Promise<Content> {
  const saved = await env.CONTENT.get<Partial<Content>>('content', 'json');
  return saved ? clean(defaults, saved) : defaults;
}

const URL_KEYS = /^(image|heroImage2?|riverImage|doorsImage|link|mapUrl|mapEmbedUrl|reviewsUrl)$/;

/**
 * Copy `input` into the shape of `shape`: unknown keys are dropped, wrong types
 * fall back to the default, and links must be http(s) or a path on this site.
 */
export function clean<T>(shape: T, input: unknown, key = ''): T {
  if (Array.isArray(shape)) {
    if (!Array.isArray(input)) return shape;
    const item = blank(shape[0]);
    return input.slice(0, 80).map((v) => clean(item, v)) as T;
  }
  if (shape && typeof shape === 'object') {
    const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(shape).map(([k, v]) => [k, clean(v, src[k], k)]),
    ) as T;
  }
  if (typeof input !== 'string') return shape;
  let s = input.slice(0, 1500).trim();
  if (URL_KEYS.test(key) && s && !/^(https?:\/\/|\/(?!\/))/.test(s)) s = '';
  if (key === 'whatsapp') s = s.replace(/\D/g, '');
  return s as T;
}

const blank = (v: any): any =>
  v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).map((k) => [k, '']))
    : '';
