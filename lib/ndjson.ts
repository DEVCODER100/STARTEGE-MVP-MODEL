import { LimitError } from "./limit-error";

// One JSON object per line, sent as each real stage finishes. The status is already 200
// once streaming starts, so failures travel as {type:"error"} lines.
export function ndjson(
  run: (emit: (event: Record<string, unknown>) => void) => Promise<void>,
  fallback: string
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      // If the browser has gone away the work still finishes; a retry picks the result up.
      const emit = (event: Record<string, unknown>) => {
        try { controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)); } catch { /* closed */ }
      };
      try {
        await run(emit);
      } catch (e) {
        if (!(e instanceof LimitError)) console.error("[api-error]", e instanceof Error ? e.stack ?? e.message : e);
        emit({ type: "error", error: e instanceof LimitError ? e.message : fallback });
      }
      try { controller.close(); } catch { /* closed */ }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
