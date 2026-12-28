// Parts of a page whose code is fetched only when they are needed. `preload` fetches it earlier.
import {
  lazy,
  Suspense,
  type ComponentType,
  type LazyExoticComponent,
  type ReactNode,
} from "react";

const RELOADED = "lazy-part.reloaded";

const pause = (ms: number) => new Promise<void>((res) => window.setTimeout(res, ms));

/** After a new version is published the old files are gone: open the page again, once. */
async function orReload<M>(load: () => Promise<M>): Promise<M> {
  try {
    // a phone network drops a file now and then: ask a few times before anything else
    const m = await load()
      .catch(() => pause(600).then(load))
      .catch(() => pause(1_800).then(load));
    window.sessionStorage.removeItem(RELOADED);
    return m;
  } catch (e) {
    if (navigator.onLine === false || window.sessionStorage.getItem(RELOADED)) throw e;
    window.sessionStorage.setItem(RELOADED, "1");
    window.location.reload();
    return new Promise<M>(() => undefined);
  }
}

export function lazyPart<M, P>(
  load: () => Promise<M>,
  pick: (m: M) => ComponentType<P>,
): LazyExoticComponent<ComponentType<P>> {
  return lazy(() => orReload(load).then((m) => ({ default: pick(m) })));
}

/** Runs when the page has nothing better to do (Safari has no requestIdleCallback). */
export function whenIdle(fn: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout: 4_000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 1_500);
  return () => window.clearTimeout(id);
}

/** Like lazyPart, but waits in its own place: what is around it stays on screen meanwhile. */
export function ownPart<M, P extends object>(
  load: () => Promise<M>,
  pick: (m: M) => ComponentType<P>,
  waiting: ReactNode = <p className="p-2 text-sm text-muted-foreground">Đang tải…</p>,
): ComponentType<P> {
  const Part = lazyPart(load, pick) as unknown as ComponentType<P>;
  return function OwnPart(props: P) {
    return (
      <Suspense fallback={waiting}>
        <Part {...props} />
      </Suspense>
    );
  };
}
