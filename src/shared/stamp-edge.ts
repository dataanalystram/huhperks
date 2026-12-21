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

/**
 * The same outline as points (cubic lobes sampled), for the Worker's Wallet hero raster (hero-gen.ts), which cannot
 * draw an SVG path. Centred on 0,0, starting at the top, clockwise in screen space like stampEdgePath.
 */
export function stampEdgePoints(edge: StampEdge, radius: number, perLobe = 12): [number, number][] {
  if (edge === 'round') return [];
  const count = edge === 'scalloped' ? 14 : 16;
  const arc = 2 * Math.PI / count;
  const net = (angle: number, scale: number): [number, number] => [Math.cos(angle) * radius * scale, Math.sin(angle) * radius * scale];
  const start = -Math.PI / 2;
  const pts: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const a = start + i * arc;
    if (edge === 'scalloped') {
      const p0 = net(a, .87), p1 = net(a + .12 * arc, 1.04), p2 = net(a + .88 * arc, 1.04), p3 = net(a + arc, .87);
      for (let k = 0; k < perLobe; k++) {
        const t = k / perLobe, u = 1 - t;
        pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
      }
    } else {
      pts.push(net(a, .84), net(a + .4 * arc, 1), net(a + .6 * arc, 1));
    }
  }
  return pts;
}
