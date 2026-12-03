// Browser requests that always end: a timeout, a plain-English message, and a throw on failure
// so callers can show it and let the user try again.
/** fetch() with a time limit; throws a plain-English message if the server can't be reached. */
export async function send(url: string, init: RequestInit = {}, timeoutMs = 75_000): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const slow = (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError";
    throw new Error(
      slow ? "That took too long. Check your connection and try again." : "Couldn't reach the server. Check your connection and try again."
    );
  }
}

export async function request<T = Record<string, unknown>>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 75_000
): Promise<T> {
  const res = await send(url, init, timeoutMs);
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    throw new Error((data as { error?: string } | null)?.error || "Something went wrong. Please try again.");
  }
  return data as T;
}

export const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
