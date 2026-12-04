import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
const sharp: typeof import('sharp').default = require('sharp');

export const MEDIA_BYTES_LIMIT = 20 * 1024 * 1024;
const IMAGE_BYTES_LIMIT = 5 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 12_000_000;

export type MediaFacts = {
  mimeType: string;
  format: 'jpg' | 'png' | 'webp' | 'mp4';
  resourceType: 'image' | 'video';
  width: number;
  height: number;
  durationMs?: number;
};

@Injectable()
export class LocalMediaProvider {
  private root() {
    return resolve(process.env.FORGE_MEDIA_STORAGE_DIR ||
      (process.env.NODE_ENV === 'test' ? '.media_private_test' : '.media_private'));
  }

  private path(key: string) {
    if (!/^[a-z0-9]{20,32}$/.test(key)) throw new Error('Invalid media storage key.');
    return join(this.root(), key);
  }

  async store(key: string, buffer: Buffer, expectedHash: string) {
    await fs.mkdir(this.root(), { recursive: true, mode: 0o700 });
    const target = this.path(key);
    const temporary = join(this.root(), randomUUID());
    try {
      await fs.writeFile(temporary, buffer, { flag: 'wx', mode: 0o600 });
      await fs.link(temporary, target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (createHash('sha256').update(await fs.readFile(target)).digest('hex') !== expectedHash) {
        throw new Error('Stored media checksum mismatch.');
      }
    } finally {
      await fs.rm(temporary, { force: true });
    }
  }

  read(key: string) {
    return fs.readFile(this.path(key));
  }

  async remove(key: string) {
    try {
      await fs.unlink(this.path(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}

export async function inspectMedia(buffer: Buffer, videoAllowed: boolean): Promise<MediaFacts> {
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    if (!videoAllowed) throw new UnprocessableEntityException('This upload requires an image.');
    const dir = await fs.mkdtemp(join(tmpdir(), 'forge-video-'));
    try {
      const file = join(dir, 'asset.mp4');
      await fs.writeFile(file, buffer, { flag: 'wx', mode: 0o600 });
      const { stdout } = await promisify(execFile)('ffprobe', [
        '-v', 'error', '-protocol_whitelist', 'file', '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2',
        '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height', '-of', 'json', file,
      ], { timeout: 4000, maxBuffer: 32_768 });
      const metadata = JSON.parse(stdout);
      const video = metadata.streams?.find((stream: { codec_type: string }) => stream.codec_type === 'video');
      const durationMs = Math.round(Number(metadata.format?.duration) * 1000);
      if (video?.codec_name !== 'h264' || !Number.isInteger(video.width) ||
          !Number.isInteger(video.height) || video.width < 1 || video.height < 1 ||
          video.width * video.height > 3840 * 2160 || !(durationMs > 0 && durationMs <= 180_000)) {
        throw new Error('Unsupported video format.');
      }
      return { mimeType: 'video/mp4', format: 'mp4', resourceType: 'video',
        width: video.width, height: video.height, durationMs };
    } catch {
      throw new UnprocessableEntityException('An inspectable H.264 MP4 of up to three minutes is required.');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
  if (buffer.length > IMAGE_BYTES_LIMIT) {
    throw new UnprocessableEntityException('Images must be no larger than 5 MiB.');
  }
  // Restrict inputs before decoding. Vector images and animated formats are excluded.
  const jpeg = buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const png = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  if (!jpeg && !png && !webp) throw new UnprocessableEntityException('JPEG, PNG or WebP is required.');
  try {
    const image = sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: 'warning' });
    const { width, height, format, pages } = await image.metadata();
    if (!width || !height || (pages ?? 1) !== 1 ||
      (format !== 'jpeg' && format !== 'png' && format !== 'webp')) throw new Error('Unsupported image.');
    await image.stats(); // Force decode rather than trusting a header or MIME claim.
    return { mimeType: `image/${format}`, format: format === 'jpeg' ? 'jpg' : format,
      resourceType: 'image', width, height };
  } catch {
    throw new UnprocessableEntityException('Invalid image or unsupported dimensions.');
  }
}
