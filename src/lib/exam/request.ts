// Requests of the exam screen on a phone network: one that never comes back must not leave the
// screen waiting, so each has a time limit and is then tried again like a lost connection.
export class SlowNetworkError extends Error {
  constructor() {
    super("Mạng chậm, đang thử lại…");
    this.name = "SlowNetworkError";
  }
}

export function withTimeout<T>(request: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new SlowNetworkError()), ms);
    request.then(resolve, reject).finally(() => clearTimeout(t));
  });
}

/**
 * The app itself said no (its messages are Vietnamese), as opposed to a request that got lost or
 * a server that was too busy to answer: only the latter are worth trying again as they are.
 */
export function isRefusal(e: unknown): boolean {
  return (
    e instanceof Error &&
    !isNetworkError(e) &&
    /[à-ỹđ]/i.test(e.message) &&
    !/^Không (lưu|nộp|tải)/.test(e.message)
  );
}

/** The request never got an answer (as opposed to the server refusing it). */
export function isNetworkError(e: unknown): boolean {
  return (
    e instanceof SlowNetworkError ||
    e instanceof TypeError ||
    (e instanceof Error && /failed to fetch|load failed|network/i.test(e.message))
  );
}
