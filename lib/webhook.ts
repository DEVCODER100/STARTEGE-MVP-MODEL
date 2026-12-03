// Razorpay webhook checks: signature over the raw body, then each event id once.
import { createHmac, timingSafeEqual } from "node:crypto";
import { getDb } from "./db";

export function validSignature(raw: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** True the first time an event id is seen. */
export async function firstDelivery(eventId: string, sql = getDb()): Promise<boolean> {
  const rows = await sql`
    INSERT INTO webhook_events (event_id) VALUES (${eventId})
    ON CONFLICT (event_id) DO NOTHING RETURNING event_id
  `;
  return rows.length > 0;
}

export async function handleWebhook(req: Request, once = firstDelivery): Promise<{ status: number; body: object }> {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return { status: 503, body: { error: "Payments are not enabled." } };
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-razorpay-signature"), secret)) {
    return { status: 401, body: { error: "Invalid signature" } };
  }
  const eventId = req.headers.get("x-razorpay-event-id");
  if (!eventId) return { status: 400, body: { error: "Missing event id" } };
  if (!(await once(eventId))) return { status: 200, body: { ok: true, duplicate: true } };
  // No payment actions yet. When added, they belong here.
  return { status: 200, body: { ok: true } };
}
