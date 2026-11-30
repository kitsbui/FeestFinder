import type { Ctx } from '../context.ts';
import { one } from '../db/index.ts';
import { badRequest } from '../lib/errors.ts';
import { L } from '../lib/i18n.ts';
import { sha256 } from '../lib/crypto.ts';
import { imageInfo } from '../lib/image.ts';
import { checkDimensions } from '../lib/image-rules.ts';
import { loadSharp } from './remote-images.ts';

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as const;

/** An event's own picture, stored and recorded: an upload, or a poster the Instagram import brought. */
export async function storeImage(ctx: Ctx, bytes: Buffer, purpose: 'cover' | 'logo' | 'recap', ownerId: string) {
  const info = imageInfo(bytes);
  if (!info) throw badRequest('unsupported_image', L('Use a PNG, JPEG or WebP image', 'Dùng ảnh PNG, JPEG hoặc WebP'));
  checkDimensions(purpose, info.width, info.height);
  const hash = sha256(bytes);
  const key = `${purpose}/${hash.slice(0, 2)}/${hash}.${EXT[info.mime]}`;
  const url = await ctx.storage.put(key, bytes, info.mime);
  const row = await one<{ id: string }>(ctx.db,
    `insert into uploads (owner_id, purpose, mime, bytes, width, height, sha256, url) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [ownerId, purpose, info.mime, bytes.length, info.width, info.height, hash, url]);
  return { id: row!.id, url, width: info.width, height: info.height, sha256: hash, mime: info.mime };
}

/** A poster (4:5, square) as a 16:9 cover: the whole poster, centred over a blurred, darker copy of itself. */
export async function posterCover(bytes: Buffer): Promise<Buffer> {
  const sharp = await loadSharp();
  const ground = await sharp(bytes).resize(1920, 1080, { fit: 'cover' }).blur(40).modulate({ brightness: 0.45 }).toBuffer();
  const poster = await sharp(bytes).resize(1920, 1080, { fit: 'inside' }).toBuffer();
  return sharp(ground).composite([{ input: poster, gravity: 'center' }]).webp({ quality: 82 }).toBuffer();
}
