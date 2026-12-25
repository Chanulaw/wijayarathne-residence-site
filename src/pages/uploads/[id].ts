import type { APIRoute } from 'astro';
import { readLocalUpload } from '../../lib/store';

export const GET: APIRoute = async ({ params }) => {
  const file = params.id ? readLocalUpload(params.id) : null;
  if (!file) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      'Content-Type': file.contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
