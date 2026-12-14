const resetCallbacks = new Set<() => void>();

/**
 * Registers an in-memory cache reset handler to run during clearAllAppCaches().
 */
export function registerCacheReset(fn: () => void): void {
  resetCallbacks.add(fn);
}

/**
 * Invokes every registered in-memory cache reset handler.
 */
export function runAllCacheResets(): void {
  for (const fn of resetCallbacks) {
    fn();
  }
}
