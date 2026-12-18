/**
 * design-2 viewport fit (the reference app style). On a desktop-sized screen (FIT_QUERY) the studio pages fill exactly the
 * screen below the nav with no page scroll; a preview inside <FitBox> is scaled to the space its grid row leaves.
 * On phones and short or narrow screens the box is inert and the page stacks with normal scrolling.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Keep in sync with the @media rule in fit.css. */
export const FIT_QUERY = '(min-width: 900px) and (min-height: 700px)';

/** Routes that fit the screen: the setup stepper and posters. The card hub, designer, kind picker and reward page scroll like Ram's prototype (cards pass). */
export const FIT_ROUTES = [/^\/app\/card\/setup(?:\/.*)?$/, /^\/app\/poster$/, /^\/app\/reward\/studio$/];
export const fitsScreen = (path: string) => FIT_ROUTES.some((r) => r.test(path.replace(/\/$/, '')));

export function useFitMode(): boolean {
  const [on, setOn] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(FIT_QUERY).matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const m = matchMedia(FIT_QUERY);
    const h = () => setOn(m.matches);
    h();
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, []);
  return on;
}

/**
 * Scales its content to fit the box (never above `max`). `fill` keeps the content as wide as the box and fits by
 * height only (for previews whose layout follows the column width).
 */
export function FitBox({ children, className, max = 1.12, min = 0.35, fill = false }: { children: ReactNode; className?: string; max?: number; min?: number; fill?: boolean }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const on = useFitMode();
  useLayoutEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    if (!on) { o.style.removeProperty('--fit-s'); return; }
    const apply = () => {
      const ow = o.clientWidth, oh = o.clientHeight, iw = i.offsetWidth, ih = i.offsetHeight;
      if (!iw || !ih || !oh || !ow) return;
      const s = Math.max(min, Math.min(max, fill ? 1 : ow / iw, oh / ih));
      o.style.setProperty('--fit-s', s.toFixed(4));
    };
    apply();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(apply);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, [on, max, min, fill]);
  return (
    <div ref={outer} className={`hp-fitbox${className ? ` ${className}` : ''}`} data-fit-on={on || undefined} data-fit-fill={fill || undefined}>
      <div ref={inner} className="hp-fitbox-in">{children}</div>
    </div>
  );
}
