import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Clipboard from './clipboard';

interface FakePage {
  /** What `allowsFeature('clipboard-write')` answers; undefined: the browser has no policy API. */
  policy?: boolean;
  /** How `navigator.clipboard.writeText` behaves; undefined: there's no async API. */
  writeText?: 'ok' | 'reject';
  /** What `document.execCommand('copy')` returns, or 'throw'. */
  exec: boolean | 'throw';
}

/** Stands in for the page's navigator and document; `copied` is what reached the clipboard and how. */
function fakePage({ policy, writeText, exec }: FakePage) {
  const copied: { via: 'clipboard' | 'exec'; text: string }[] = [];
  const order: string[] = [];
  let selected = '';
  const area = {
    value: '',
    style: { cssText: '' },
    setAttribute: vi.fn(),
    select: () => {
      selected = area.value;
    },
    setSelectionRange: vi.fn(),
    remove: vi.fn(() => order.push('removed')),
  };
  const button = { closest: () => null, focus: vi.fn() };
  vi.stubGlobal('document', {
    activeElement: button,
    body: { append: vi.fn(() => order.push('appended')) },
    createElement: () => area,
    permissionsPolicy: policy === undefined ? undefined : { allowsFeature: (f: string) => f === 'clipboard-write' && policy },
    execCommand: vi.fn((command: string) => {
      order.push(command);
      if (exec === 'throw') throw new Error('not allowed');
      if (exec) copied.push({ via: 'exec', text: selected });
      return exec;
    }),
  });
  vi.stubGlobal('navigator', {
    clipboard:
      writeText &&
      ({
        writeText: vi.fn(async (text: string) => {
          if (writeText === 'reject') throw new DOMException('Write permission denied.', 'NotAllowedError');
          copied.push({ via: 'clipboard', text });
        }),
      } as const),
  });
  return { copied, order, area, button };
}

let clipboard: typeof Clipboard;

beforeEach(async () => {
  // A fresh copy of the module each time: it remembers the policy and a failed fallback for the whole page session.
  vi.resetModules();
  clipboard = await import('./clipboard');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('copyText', () => {
  it('uses the async clipboard API where it works', async () => {
    const page = fakePage({ policy: true, writeText: 'ok', exec: true });
    expect(await clipboard.copyText('rok-CBXB')).toBe(true);
    expect(page.copied).toEqual([{ via: 'clipboard', text: 'rok-CBXB' }]);
    expect(page.order).toEqual([]);
  });

  it('falls back to a selected textarea when the async API is refused', async () => {
    const page = fakePage({ writeText: 'reject', exec: true });
    expect(await clipboard.copyText('rok-CBXB')).toBe(true);
    expect(page.copied).toEqual([{ via: 'exec', text: 'rok-CBXB' }]);
    expect(page.order).toEqual(['appended', 'copy', 'removed']);
    expect(page.button.focus).toHaveBeenCalled();
  });

  it('goes straight to the fallback, before any await, where the policy forbids the async API', async () => {
    const page = fakePage({ policy: false, writeText: 'ok', exec: true });
    const copying = clipboard.copyText('link');
    // Still inside the click: the copy already happened.
    expect(page.copied).toEqual([{ via: 'exec', text: 'link' }]);
    expect(await copying).toBe(true);
    expect(clipboard.canCopy()).toBe(true);
  });

  it('reports failure and hides copying once the policy forbids it and the fallback failed', async () => {
    const page = fakePage({ policy: false, writeText: 'ok', exec: false });
    expect(clipboard.canCopy()).toBe(true);
    expect(await clipboard.copyText('link')).toBe(false);
    expect(page.copied).toEqual([]);
    expect(page.area.remove).toHaveBeenCalled();
    expect(clipboard.canCopy()).toBe(false);
  });

  it('keeps copy buttons when the browser cannot tell, even after a failure', async () => {
    fakePage({ writeText: 'reject', exec: 'throw' });
    expect(await clipboard.copyText('link')).toBe(false);
    expect(clipboard.canCopy()).toBe(true);
  });

  it('works without the async API at all (plain http)', async () => {
    const page = fakePage({ exec: true });
    expect(await clipboard.copyText('pgn')).toBe(true);
    expect(page.copied).toEqual([{ via: 'exec', text: 'pgn' }]);
  });
});
