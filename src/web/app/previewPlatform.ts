/**
 * Which Wallet every card preview draws (Apple or Google). Android first: Google until the owner picks Apple, and their
 * last pick is kept in this browser (localStorage) so the hub, designer, setup stepper, reward, join page and counter
 * previews all open on it. Only a preview choice: nothing is sent or saved on the server.
 */
import { useCallback, useSyncExternalStore } from 'react';

export type PreviewPlatform = 'apple' | 'google';
export const PREVIEW_PLATFORM_KEY = 'huhperks.preview-platform';
export const DEFAULT_PREVIEW_PLATFORM: PreviewPlatform = 'google';
const EVENT = 'huhperks:preview-platform';
let memory: PreviewPlatform | null = null; // storage blocked (private mode): this tab still remembers

export function readPreviewPlatform(): PreviewPlatform {
  try {
    const v = localStorage.getItem(PREVIEW_PLATFORM_KEY);
    if (v === 'apple' || v === 'google') return v;
  } catch { /* storage off */ }
  return memory ?? DEFAULT_PREVIEW_PLATFORM;
}

export function rememberPreviewPlatform(p: PreviewPlatform) {
  memory = p;
  try { localStorage.setItem(PREVIEW_PLATFORM_KEY, p); } catch { /* storage off: memory only */ }
  dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => { if (e.key === PREVIEW_PLATFORM_KEY) cb(); };
  addEventListener('storage', onStorage);
  addEventListener(EVENT, cb);
  return () => { removeEventListener('storage', onStorage); removeEventListener(EVENT, cb); };
}

/** [platform, pick]: every preview that calls this follows the same remembered choice. */
export function usePreviewPlatform(): [PreviewPlatform, (p: PreviewPlatform) => void] {
  const p = useSyncExternalStore(subscribe, readPreviewPlatform, () => DEFAULT_PREVIEW_PLATFORM);
  const pick = useCallback((v: PreviewPlatform) => rememberPreviewPlatform(v), []);
  return [p, pick];
}
