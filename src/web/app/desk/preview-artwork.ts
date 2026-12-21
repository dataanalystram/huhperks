/** Merchant artwork only. All vector art is drawn on the shared 480 × 185 canvas.
 * Its outer 8 units are decorative; the safe window leaves all stamp targets,
 * gift badges and Challenge day labels inside. The Wallet assets keep their full canvas. */
const ARTWORK_VIEWBOX = '0 8 480 169';
export function previewVector(svg: string) {
  return svg.replace('viewBox="0 0 480 185"', `data-preview-artwork="vector" viewBox="${ARTWORK_VIEWBOX}"`);
}
