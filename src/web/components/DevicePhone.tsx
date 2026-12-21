/**
 * DevicePhone (card spec §1): the one phone every card preview sits in: an iPhone (Dynamic Island, titanium band) or a
 * Pixel (punch hole, matte band), with a real status bar, home indicator and side keys. The frame is ours (not
 * prototype code); the screen content inside stays whatever the caller ports.
 *
 *   fit="native"  the content lays out at the screen's own CSS width (ported prototype screens; parity-safe)
 *   fit="device"  the content lays out at the device viewport (iPhone 390×844, Pixel 412×915) and is scaled to fit
 *
 * Below 900 px (mobile="sheet", the default) there is no inline phone: a floating "Preview" bar opens a bottom sheet
 * holding the phone. The phone's DOM is created once and MOVED between its inline slot and the sheet (a portal into a
 * holder element), so it is never remounted: refs and listeners the page binds to the screen keep working, and edits
 * made with the sheet at half height update it live.
 *
 * Chrome (status bar, island, keys, glass) is aria-hidden and inert to the pointer; the figure carries the label.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BottomSheet } from '@astryxdesign/core/BottomSheet';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { DEVICES, STATUS_TIME, screenScale, statusInk, type PhoneDevice, type PreviewPlatform } from './devicePhoneGeometry';
import './DevicePhone.css';

export { deviceFor, platformFor, phoneGeometry, type PhoneDevice, type PreviewPlatform } from './devicePhoneGeometry';

export interface DevicePhoneProps {
  /** Default follows the preview's Wallet picker: google -> pixel, apple -> iphone (deviceFor). */
  device: PhoneDevice;
  /** native: content lays out at the screen's CSS width. device: at the device viewport, scaled down to fit. */
  fit: 'native' | 'device';
  /** Status-bar ink: light (white) on dark screens, dark on light ones; auto picks from `topColor`. Default auto. */
  tone?: 'light' | 'dark' | 'auto';
  /** The colour at the top of the screen (#RRGGBB), for tone="auto". */
  topColor?: string;
  /** The colour at the bottom of the screen (#RRGGBB): the home indicator is drawn in the ink that reads on it. Default light. */
  bottomColor?: string;
  /** Figure aria-label, e.g. "Preview: what a customer sees. Sample data." */
  label: string;
  /** data-hp-id of the figure, `<surface>.preview.phone`. The surface prefix also names the sheet buttons. */
  hpId: string;
  children: ReactNode;
  /** Controls under the phone (state chips, replay, Wallet picker). In the sheet they sit under the phone too. */
  footer?: ReactNode;
  /** A visible caption under the phone (the figure's figcaption), e.g. "Sample reward." */
  caption?: ReactNode;
  /**
   * true (default): the screen is the scroll region (focusable, role=region, `screenLabel`). false: the content scrolls
   * itself (ported screens that already are a scroll region); the screen only clips.
   */
  scroll?: boolean;
  /** Region label of the scrolling screen (scroll=true). Default "Phone screen, scroll for more". */
  screenLabel?: string;
  /** 'status-bar' (default): content starts below the status bar. 'none': the content reserves its own top space. */
  inset?: 'status-bar' | 'none';
  /** 'sheet' (default): below 900 px, a "Preview" bar opens the phone in a bottom sheet. 'inline': always inline. */
  mobile?: 'sheet' | 'inline';
  /** Sheet title and bar label. Default "Preview". */
  sheetTitle?: string;
  /** Open directly at full height for interactive forms, without the half-height detent. */
  fullSheet?: boolean;
  /** A small live picture for the "Preview" bar (e.g. the card face). Default: a phone glyph. */
  thumbnail?: ReactNode;
  className?: string;
  /** Screen background behind the content (default: the theme's card background). */
  screenColor?: string;
}

const NARROW = '(max-width: 899.98px)';
function subscribeNarrow(cb: () => void) {
  if (typeof matchMedia === 'undefined') return () => undefined;
  const m = matchMedia(NARROW);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
}
const narrowNow = () => typeof matchMedia !== 'undefined' && matchMedia(NARROW).matches;
/** True below 900 px (the bottom-sheet layout of spec §1.4). */
export function useNarrowPreview(): boolean {
  return useSyncExternalStore(subscribeNarrow, narrowNow, () => false);
}

/** `<surface>.preview.phone` -> `<surface>`. */
export const previewSurface = (hpId: string) => hpId.replace(/\.preview\.[a-z0-9-]+$/, '');

export function DevicePhone(p: DevicePhoneProps) {
  const { device, fit, label, hpId, children, footer } = p;
  const scroll = p.scroll ?? true;
  const surface = previewSurface(hpId);
  const ink = p.tone === 'light' || p.tone === 'dark' ? p.tone : statusInk(p.topColor);
  const narrow = useNarrowPreview();
  const sheetMode = (p.mobile ?? 'sheet') === 'sheet' && narrow;
  const [open, setOpen] = useState(false);
  const title = p.sheetTitle ?? 'Preview';

  // --s: screen px per viewport px, from the measured screen (one setProperty per resize, no React state)
  const figure = useRef<HTMLElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = screen.current, fig = figure.current;
    if (!el || !fig || typeof ResizeObserver === 'undefined') return;
    const apply = () => { const s = screenScale(device, el.clientWidth); if (s > 0) fig.style.setProperty('--s', String(Math.round(s * 10000) / 10000)); };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [device]);

  // The phone lives in a holder element that is moved, never remounted (see the header)
  const [holder] = useState(() => (typeof document === 'undefined' ? null : document.createElement('div')));
  const inlineSlot = useRef<HTMLDivElement>(null);
  const toInline = useCallback(() => { if (holder && inlineSlot.current && holder.parentElement !== inlineSlot.current) inlineSlot.current.appendChild(holder); }, [holder]);
  useLayoutEffect(() => {
    if (holder) holder.className = 'hp-phone-holder';
    toInline();
  }, [holder, toInline]);
  // a sheet opened at 899 px that grows wider closes, so the phone goes back inline
  useEffect(() => { if (!sheetMode && open) setOpen(false); }, [sheetMode, open]);
  // the sheet body reports itself; one effect decides where the phone lives (sheet while open, else inline)
  const [sheetEl, setSheetEl] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!holder) return;
    if (sheetMode && open && sheetEl?.isConnected) { if (holder.parentElement !== sheetEl) sheetEl.appendChild(holder); }
    else toInline();
  }, [holder, sheetMode, open, sheetEl, toInline]);
  const openBtn = useRef<HTMLButtonElement>(null);

  const d = DEVICES[device];
  const style = {
    '--hp-vw': d.viewport.w,
    '--hp-vh': d.viewport.h,
    ...(p.screenColor ? { '--hp-phone-screen-bg': p.screenColor } : {}),
  } as CSSProperties;

  const phone = (
    <figure ref={figure} className={`hp-phone${p.className ? ` ${p.className}` : ''}`} data-device={device} data-fit={fit} data-ink={ink} data-home={statusInk(p.bottomColor ?? '#FFFFFF')} data-inset={p.inset ?? 'status-bar'} aria-label={label} data-hp-id={hpId} style={style}>
      <div className="hp-phone__body">
        <span className="hp-phone__keys" aria-hidden="true">
          {device === 'iphone'
            ? <><i className="hp-phone__key hp-phone__key--action" /><i className="hp-phone__key hp-phone__key--vol-up" /><i className="hp-phone__key hp-phone__key--vol-down" /><i className="hp-phone__key hp-phone__key--side" /></>
            : <><i className="hp-phone__key hp-phone__key--power" /><i className="hp-phone__key hp-phone__key--volume" /></>}
        </span>
        <div ref={screen} className="hp-phone__screen">
          <div
            className="hp-phone__viewport"
            {...(scroll ? { role: 'region', tabIndex: 0, 'aria-label': p.screenLabel ?? 'Phone screen, scroll for more', 'data-hp-id': `${surface}.preview.screen` } : {})}
          >
            {children}
          </div>
          <StatusBar device={device} />
          <span className="hp-phone__camera" aria-hidden="true"><i /></span>
          <span className="hp-phone__home" aria-hidden="true" />
          <span className="hp-phone__glass" aria-hidden="true" />
        </div>
      </div>
      {footer && <div className="hp-phone__footer">{footer}</div>}
      {p.caption && <figcaption className="hp-phone__caption">{p.caption}</figcaption>}
    </figure>
  );

  return (
    <>
      <div ref={inlineSlot} className="hp-phone-slot" data-sheet={sheetMode || undefined} />
      {holder && createPortal(phone, holder)}
      {sheetMode && (
        <>
          <button ref={openBtn} type="button" className="hp-phone-bar" data-hp-id={`${surface}.preview.open-sheet`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
            <span className="hp-phone-bar__thumb" aria-hidden="true">{p.thumbnail ?? <span className="hp-phone-bar__glyph" data-device={device} />}</span>
            <span className="hp-phone-bar__label">{title}</span>
          </button>
          <BottomSheet isOpen={open} onOpenChange={setOpen} label={title} height="tall" snapPoints={p.fullSheet ? undefined : [0.5]} hasScrim={false} finalFocusRef={openBtn}>
            <div className="hp-phone-sheet">
              <div className="hp-phone-sheet__head">
                <strong>{title}</strong>
                <button type="button" className="hp-phone-sheet__done" data-hp-id={`${surface}.preview.close-sheet`} onClick={() => setOpen(false)}>Done</button>
              </div>
              <div ref={setSheetEl} className="hp-phone-sheet__slot" />
            </div>
          </BottomSheet>
        </>
      )}
    </>
  );
}

/** The status bar: static clock (Apple 9:41, Google 12:30), signal, Wi-Fi and battery, drawn as the platform does. */
function StatusBar({ device }: { device: PhoneDevice }) {
  return (
    <span className="hp-phone__status" aria-hidden="true">
      <span className="hp-phone__time">{STATUS_TIME[device]}</span>
      {device === 'iphone' ? (
        <span className="hp-phone__icons">
          <svg viewBox="0 0 18 12" className="hp-phone__signal"><rect x="0" y="8" width="3" height="4" rx=".8" /><rect x="5" y="5.5" width="3" height="6.5" rx=".8" /><rect x="10" y="3" width="3" height="9" rx=".8" /><rect x="15" y="0" width="3" height="12" rx=".8" /></svg>
          <svg viewBox="0 0 16 12" className="hp-phone__wifi"><path d="M8 2.4c2.5 0 4.8 1 6.5 2.6l1.2-1.3C13.7 1.8 11 .7 8 .7S2.3 1.8.3 3.7L1.5 5C3.2 3.4 5.5 2.4 8 2.4Z" /><path d="M8 5.9c1.5 0 2.9.6 3.9 1.5l1.2-1.3C11.8 4.9 10 4.2 8 4.2S4.2 4.9 2.9 6.1l1.2 1.3c1-.9 2.4-1.5 3.9-1.5Z" /><path d="M8 9.3c.6 0 1.2.2 1.6.6L8 11.6 6.4 9.9c.4-.4 1-.6 1.6-.6Z" /></svg>
          <svg viewBox="0 0 27 13" className="hp-phone__battery"><rect x=".5" y=".5" width="23" height="12" rx="3.6" fill="none" stroke="currentColor" opacity=".38" /><rect x="2" y="2" width="16.4" height="9" rx="2.2" /><path d="M25 4.4v4.2a2.1 2.1 0 0 0 0-4.2Z" opacity=".4" /></svg>
        </span>
      ) : (
        <span className="hp-phone__icons">
          <svg viewBox="0 0 16 13" className="hp-phone__wifi"><path d="M8 12.5.2 3.7A11.6 11.6 0 0 1 8 .7c3 0 5.7 1.1 7.8 3L8 12.5Z" /></svg>
          <svg viewBox="0 0 13 13" className="hp-phone__signal"><path d="M12.5.5v12H.5L12.5.5Z" /></svg>
          <svg viewBox="0 0 8 14" className="hp-phone__battery"><rect x="2.4" y="0" width="3.2" height="1.6" rx=".5" /><rect x=".4" y="1.2" width="7.2" height="12.4" rx="1.6" fill="none" stroke="currentColor" strokeWidth=".9" /><rect x="1.6" y="4.3" width="4.8" height="8.1" rx=".7" /></svg>
        </span>
      )}
    </span>
  );
}

/**
 * The device toggle under a phone (spec §1.7): "Google Wallet" | "Apple Wallet". Switching it switches the device,
 * the Wallet rendering and the status-bar style together (the caller keeps one platform value). Default Google.
 */
export function DeviceToggle({ value, onChange, surface, label = 'Wallet preview' }: { value: PreviewPlatform; onChange: (v: PreviewPlatform) => void; surface: string; label?: string }) {
  return (
    <SegmentedControl label={label} value={value} onChange={(v) => onChange(v === 'apple' ? 'apple' : 'google')} size="sm">
      <SegmentedControlItem value="google" label="Google Wallet" data-hp-id={`${surface}.preview.device-pixel`} />
      <SegmentedControlItem value="apple" label="Apple Wallet" data-hp-id={`${surface}.preview.device-iphone`} />
    </SegmentedControl>
  );
}
