/** Key-value storage that never throws: blocked or full storage just means nothing is remembered. */
export interface SafeStorage {
  get(key: string): string | null;
  /** False when the value couldn't be saved. */
  set(key: string, value: string): boolean;
  remove(key: string): void;
}

/**
 * Wraps a Storage. Some browsers throw on the `localStorage` property itself (blocked third-party
 * storage in iframes) or on writes (quota, private mode), so even the lookup happens inside the guard.
 */
export function safeStorage(getStorage: () => Storage): SafeStorage {
  return {
    get(key) {
      try {
        return getStorage().getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        getStorage().setItem(key, value);
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      try {
        getStorage().removeItem(key);
      } catch {
        // Nothing stored means nothing to remove.
      }
    },
  };
}

/** This device's localStorage, safely. */
export const localStore = safeStorage(() => window.localStorage);
