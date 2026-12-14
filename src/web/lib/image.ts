/**
 * D5 (v5): shrink a photo in the browser before upload: longest side <= 1600 px, WebP (JPEG fallback), quality
 * stepped down until the file is <= 200 KB. The server validates again (magic bytes, size, dimensions).
 */
export const MAX_UPLOAD_BYTES = 204_800;
export const MAX_SIDE = 1600;

export async function shrinkImage(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(16, Math.round(bmp.width * scale)), h = Math.max(16, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  for (const type of ['image/webp', 'image/jpeg']) {
    for (let q = 0.86; q >= 0.4; q -= 0.08) {
      const b = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
      if (b && b.type === type && b.size <= MAX_UPLOAD_BYTES) return b;
    }
  }
  throw new Error('This photo is too detailed to fit in 200 KB. Try a smaller one.');
}
