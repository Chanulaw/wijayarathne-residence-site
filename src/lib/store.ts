import { Redis } from '@upstash/redis';
import { put } from '@vercel/blob';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

let _redis: Redis | null | undefined;
const mem = new Map<string, { value: unknown; expiresAt?: number }>();

const DATA_DIR = join(process.cwd(), '.data');
const KV_FILE = join(DATA_DIR, 'kv.json');
const UPLOAD_DIR = join(DATA_DIR, 'uploads');

function getRedis(): Redis | null {
  if (_redis !== undefined) return _redis;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  _redis = url && token ? new Redis({ url, token }) : null;
  return _redis;
}

function readLocalFile(): Record<string, { value: unknown; expiresAt?: number }> {
  try {
    if (!existsSync(KV_FILE)) return {};
    return JSON.parse(readFileSync(KV_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function writeLocalFile(obj: Record<string, { value: unknown; expiresAt?: number }>) {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(KV_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch {
    // Read-only filesystem (e.g. serverless without Redis configured yet) — memory fallback still works.
  }
}

export async function kvGet<T = unknown>(key: string): Promise<T | null> {
  const redis = getRedis();
  if (redis) {
    const val = await redis.get<T>(key);
    return val ?? null;
  }
  const now = Date.now();
  const inMem = mem.get(key);
  if (inMem) {
    if (inMem.expiresAt && inMem.expiresAt < now) {
      mem.delete(key);
      return null;
    }
    return inMem.value as T;
  }
  const file = readLocalFile();
  const entry = file[key];
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt < now) return null;
  mem.set(key, entry);
  return entry.value as T;
}

export async function kvSet(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  const redis = getRedis();
  if (redis) {
    if (ttlSeconds) await redis.set(key, value, { ex: ttlSeconds });
    else await redis.set(key, value);
    return;
  }
  const entry = { value, expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined };
  mem.set(key, entry);
  const file = readLocalFile();
  file[key] = entry;
  writeLocalFile(file);
}

export async function saveUpload(data: ArrayBuffer, contentType: string): Promise<string> {
  const ext = contentType === 'image/webp' ? 'webp' : 'jpg';
  const id = `${crypto.randomUUID()}.${ext}`;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`uploads/${id}`, data, { access: 'public', contentType });
    return blob.url;
  }
  mkdirSync(UPLOAD_DIR, { recursive: true });
  writeFileSync(join(UPLOAD_DIR, id), Buffer.from(data));
  return `/uploads/${id}`;
}

export function readLocalUpload(id: string): { data: Buffer; contentType: string } | null {
  if (!/^[a-f0-9-]+\.(webp|jpg)$/i.test(id)) return null;
  const full = join(UPLOAD_DIR, id);
  if (!existsSync(full)) return null;
  return {
    data: readFileSync(full),
    contentType: id.endsWith('.webp') ? 'image/webp' : 'image/jpeg',
  };
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    request.headers.get('x-real-ip') ||
    request.headers.get('cf-connecting-ip') ||
    'local'
  );
}
