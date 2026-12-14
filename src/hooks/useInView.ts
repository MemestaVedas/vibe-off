import { useEffect, useRef, useState } from 'react';

type ObserverPoolEntry = {
  observer: IntersectionObserver;
  callbacks: WeakMap<Element, () => void>;
};

const observerPool = new Map<string, ObserverPoolEntry>();

function getSharedObserver(rootMargin: string): ObserverPoolEntry {
  const existing = observerPool.get(rootMargin);
  if (existing) {
    return existing;
  }

  const callbacks = new WeakMap<Element, () => void>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const cb = callbacks.get(entry.target);
          callbacks.delete(entry.target);
          observer.unobserve(entry.target);
          cb?.();
        }
      }
    },
    { rootMargin },
  );

  const poolEntry: ObserverPoolEntry = { observer, callbacks };
  observerPool.set(rootMargin, poolEntry);
  return poolEntry;
}

/**
 * Observes whether an element has entered (or is near) the viewport using a
 * shared IntersectionObserver per `rootMargin`. Once true, it stays true so
 * loaded cover art and palettes remain cached.
 */
export default function useInView<T extends HTMLElement = HTMLDivElement>(
  rootMargin = '280px',
): { ref: React.RefObject<T | null>; inView: boolean } {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(
    () => typeof IntersectionObserver === 'undefined',
  );

  useEffect(() => {
    if (inView) {
      return;
    }

    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const poolEntry = getSharedObserver(rootMargin);
    poolEntry.callbacks.set(node, () => setInView(true));
    poolEntry.observer.observe(node);

    return () => {
      poolEntry.callbacks.delete(node);
      poolEntry.observer.unobserve(node);
    };
  }, [inView, rootMargin]);

  return { ref, inView };
}
