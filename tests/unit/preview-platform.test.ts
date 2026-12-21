// Every card preview opens on Google (Android first) until the owner picks Apple; the last pick is kept per browser.
import { beforeEach, describe, expect, it } from 'vitest';

const store = new Map<string, string>();
const bus = new EventTarget();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) },
  addEventListener: bus.addEventListener.bind(bus),
  removeEventListener: bus.removeEventListener.bind(bus),
  dispatchEvent: bus.dispatchEvent.bind(bus),
});
const { DEFAULT_PREVIEW_PLATFORM, PREVIEW_PLATFORM_KEY, readPreviewPlatform, rememberPreviewPlatform } = await import('../../src/web/app/previewPlatform');

describe('preview platform', () => {
  beforeEach(() => store.clear());
  it('defaults to Google', () => {
    expect(DEFAULT_PREVIEW_PLATFORM).toBe('google');
    expect(readPreviewPlatform()).toBe('google');
  });
  it('remembers the last pick and tells every open preview', () => {
    let told = 0;
    addEventListener('huhperks:preview-platform', () => told++);
    rememberPreviewPlatform('apple');
    expect(store.get(PREVIEW_PLATFORM_KEY)).toBe('apple');
    expect(readPreviewPlatform()).toBe('apple');
    rememberPreviewPlatform('google');
    expect(readPreviewPlatform()).toBe('google');
    expect(told).toBe(2);
  });
  it('ignores a stored value it does not know', () => {
    store.set(PREVIEW_PLATFORM_KEY, '<img src=x>');
    expect(readPreviewPlatform()).toBe('google');
  });
});
