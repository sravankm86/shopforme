// Dec 29: his try-ons failed with "unsupported media type ... image/avif". Stores like Shopify send AVIF when asked,
// and the try-on model (Muse) reads only JPEG, PNG, GIF and WebP (Gemini doesn't read AVIF either). Every photo that goes
// to a model passes through here first, and any other kind is turned into a JPEG. The saved photo is left as it is.

export const MODEL_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

/** The real kind of image, read from its first bytes, or null when the bytes don't say. */
export function sniffImageType(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('latin1');
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return 'image/heic';
  }
  return null;
}

/** True when a model can read the photo as it is: its bytes, or else its label, name a kind models take. */
export function modelReadable(img: { buffer: Buffer; mimeType: string }): boolean {
  const kind = sniffImageType(img.buffer) ?? (img.mimeType || '').toLowerCase();
  return MODEL_IMAGE_TYPES.has(kind);
}

/** The photo as a model can read it: unchanged when it already can, else a JPEG. Labels follow the real bytes. */
export async function modelImage(img: { buffer: Buffer; mimeType: string }): Promise<{ buffer: Buffer; mimeType: string }> {
  const kind = sniffImageType(img.buffer);
  if (kind && MODEL_IMAGE_TYPES.has(kind)) return kind === img.mimeType ? img : { buffer: img.buffer, mimeType: kind };
  if (!kind && MODEL_IMAGE_TYPES.has((img.mimeType || '').toLowerCase())) return img;
  try {
    const sharp = (await import('sharp')).default;
    const buffer = await sharp(img.buffer, { failOn: 'none' }).rotate().flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer();
    return { buffer, mimeType: 'image/jpeg' };
  } catch {
    return img;
  }
}
