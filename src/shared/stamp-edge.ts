import type { StampEdge } from './schemas/design';

export const normaliseStampEdge = (value: unknown): StampEdge => value === 'scalloped' || value === 'rosette' ? value : 'round';

/** The boundary of a filled stamp, independent of its layout and centre mark.
 * Both cuts fit within the round original, including at the smallest slot size. */
export function stampEdgePath(edge: StampEdge, radius: number): string {
  if (edge === 'round') return '';
  const count = edge === 'scalloped' ? 14 : 16;
  const arc = 2 * Math.PI / count;
  const net = (angle: number, scale: number) => [Math.cos(angle) * radius * scale, Math.sin(angle) * radius * scale].map((n) => Math.round(n * 100) / 100).join(' ');
  const start = -Math.PI / 2;
  if (edge === 'scalloped') {
    // Smooth round lobes, joined at the rim's shallow valleys.
    return 'M' + net(start, .87) + Array.from({ length: count }, (_, i) => {
      const a = start + i * arc;
      return 'C' + net(a + .12 * arc, 1.04) + ' ' + net(a + .88 * arc, 1.04) + ' ' + net(a + arc, .87);
    }).join('') + 'Z';
  }
  // An angled petal with a clipped tip keeps the rosette crisp at 24–32px.
  return 'M' + net(start, .84) + Array.from({ length: count }, (_, i) => {
    const a = start + i * arc;
    return 'L' + net(a + .4 * arc, 1) + 'L' + net(a + .6 * arc, 1) + 'L' + net(a + arc, .84);
  }).join('') + 'Z';
}
