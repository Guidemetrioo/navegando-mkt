export class RequestTimeoutError extends Error {
  constructor() { super('A conexão demorou mais que o esperado. Tente novamente.'); this.name = 'RequestTimeoutError'; }
}

/** Bounds the whole operation, including response-body reads; never retries a write. */
export async function withRequestTimeout<T>(operation: (signal: AbortSignal) => Promise<T>, milliseconds = 30000): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new RequestTimeoutError()); }, milliseconds);
  });
  try { return await Promise.race([Promise.resolve().then(() => operation(controller.signal)), deadline]); }
  finally { clearTimeout(timer); }
}

export function fetchJsonWithTimeout(url: string, init: RequestInit = {}, milliseconds = 30000) {
  return withRequestTimeout(async signal => {
    const response = await fetch(url, { ...init, signal });
    const data = response.status === 304 ? null : await response.json();
    return { response, data };
  }, milliseconds);
}
