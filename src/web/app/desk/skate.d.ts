export const hpSkateTime: number;
export function hpSkatePrepare(svg: SVGSVGElement): void;
export function hpSkateDraw(character: Element, streak: Element, t: number): void;
export function hpSkateMakeGif(original: SVGSVGElement, continueExport?: () => boolean): Promise<Blob>;
