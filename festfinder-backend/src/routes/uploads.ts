import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError, badRequest, notFound } from '../lib/errors.ts';
import { L } from '../lib/i18n.ts';
import { parse } from '../lib/validate.ts';
import { requireUser } from '../http/guards.ts';
import { storeImage } from '../services/image-store.ts';

/** What can still be uploaded: event media only. */
export const UPLOAD_PURPOSES = ['cover', 'logo', 'recap'] as const;
const MIME_BY_EXT: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export default async function uploadRoutes(app: FastifyInstance) {
  const ctx = app.ctx;

  app.post('/uploads', async (req, reply) => {
    const s = requireUser(req);
    const { purpose: asked } = parse(z.object({ purpose: z.string().max(40) }), req.query);
    // Only an event's own media is uploaded (its cover and logo, and the photos fans take at it).
    // Every other picture is a link: see services/remote-images.ts. Files uploaded before stay served.
    if (!(UPLOAD_PURPOSES as readonly string[]).includes(asked)) {
      throw badRequest('upload_not_allowed', L('Paste an image link instead', 'Hãy dán link ảnh thay vì tải lên'));
    }
    const purpose = asked as (typeof UPLOAD_PURPOSES)[number];
    if (!req.isMultipart()) throw badRequest('multipart_required', L('Send the image as multipart/form-data', 'Gửi ảnh dạng multipart/form-data'));
    const file = await req.file();
    if (!file) throw badRequest('file_required', L('Choose an image', 'Chọn một ảnh'));
    const buf = await file.toBuffer();
    if (file.file.truncated) throw new AppError(413, 'file_too_large', L('Images can be up to 8 MB', 'Ảnh tối đa 8 MB'));
    return reply.code(201).send(await storeImage(ctx, buf, purpose, s.user.id));
  });

  app.get<{ Params: { '*': string } }>('/files/*', async (req, reply) => {
    const key = req.params['*'];
    if (!/^(cover|logo|avatar|recap|moment)\/[0-9a-f]{2}\/[0-9a-f]{64}\.(png|jpg|webp)$/.test(key)) throw notFound();
    const data = await ctx.storage.get(key);
    if (!data) throw notFound();
    // Content-addressed, so browsers and the CDN in front of the API keep it for good.
    return reply
      .type(MIME_BY_EXT[key.split('.').pop()!])
      .header('cache-control', 'public, max-age=31536000, s-maxage=31536000, immutable')
      .send(data);
  });
}
