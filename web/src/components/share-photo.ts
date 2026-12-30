/** Dec 30 (his words): "add a share button from the outfits and the try on images. I should be able to share each
 *  image from phone". Photos go to the phone's own share sheet as a JPEG; a computer without one downloads it. */

/** A file name from an outfit or item name. */
export function shareName(name: string): string {
  const base = name.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').toLowerCase().slice(0, 60);
  return (base || 'photo') + '.jpg';
}

/** Where each item photo sits in a shared collage: 1 item fills it, 2 sit side by side, 3-4 make a 2 by 2 grid. */
export function collageCells(n: number, w: number, h: number, pad = 24): { x: number; y: number; w: number; h: number }[] {
  const k = Math.max(0, Math.min(n, 4));
  const cols = k <= 1 ? 1 : 2, rows = k <= 2 ? 1 : 2;
  const cw = w / cols, ch = h / rows;
  return Array.from({ length: k }, (_, i) => ({ x: (i % cols) * cw + pad, y: Math.floor(i / cols) * ch + pad, w: cw - pad * 2, h: ch - pad * 2 }));
}

const loadImage = (src: string) => new Promise<HTMLImageElement | null>((resolve) => {
  const im = new Image();
  im.onload = () => resolve(im);
  im.onerror = () => resolve(null);
  im.src = src;
});

const toJpeg = (c: HTMLCanvasElement) => new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/jpeg', 0.92));

/** One photo, as a JPEG (any stored format, AVIF included). */
export async function photoBlob(src: string): Promise<Blob | null> {
  const im = await loadImage(src);
  if (!im) return null;
  const c = document.createElement('canvas');
  c.width = im.naturalWidth; c.height = im.naturalHeight;
  const x = c.getContext('2d');
  if (!x) return null;
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(im, 0, 0);
  return toJpeg(c);
}

/** The outfit's collage drawn as one picture: each item photo whole, on the app's paper colour. */
export async function collageBlob(srcs: string[]): Promise<Blob | null> {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  if (!x) return null;
  x.fillStyle = '#f4f2ee'; x.fillRect(0, 0, W, H);
  const cells = collageCells(srcs.length, W, H);
  const ims = await Promise.all(srcs.slice(0, 4).map(loadImage));
  ims.forEach((im, i) => {
    if (!im) return;
    const cell = cells[i], s = Math.min(cell.w / im.naturalWidth, cell.h / im.naturalHeight);
    const w = im.naturalWidth * s, h = im.naturalHeight * s;
    x.drawImage(im, cell.x + (cell.w - w) / 2, cell.y + (cell.h - h) / 2, w, h);
  });
  return toJpeg(c);
}

/** Opens the share sheet with the photo. Returns 'shared', 'saved' (downloaded), 'cancelled' or 'failed'. */
export async function shareBlob(blob: Blob | null, name: string): Promise<'shared' | 'saved' | 'cancelled' | 'failed'> {
  if (!blob) return 'failed';
  const file = new File([blob], shareName(name), { type: 'image/jpeg' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return 'shared'; }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
  }
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    return 'saved';
  } catch { return 'failed'; }
}
