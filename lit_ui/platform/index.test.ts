import { describe, expect, it } from 'vitest';
import { detectPlatform } from './index';

describe('detectPlatform', () => {
  it('is Tauri only in a top-level window the shell bridged', () => {
    const top = { __TAURI_INTERNALS__: {} } as { __TAURI_INTERNALS__?: unknown; top: unknown };
    top.top = top;
    expect(detectPlatform(top as never)).toBe('tauri');
    // A bridge injected into a frame belongs to whoever framed the page.
    const framed = { __TAURI_INTERNALS__: {}, top: {} };
    expect(detectPlatform(framed as never)).toBe('headless');
    const browser = { top: null as unknown };
    browser.top = browser;
    expect(detectPlatform(browser as never)).toBe('headless');
  });
});
