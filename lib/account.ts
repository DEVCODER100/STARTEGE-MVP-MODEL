import { getDb } from "./db";
import { deleteImage, isAllowedImageUrl } from "./storage";

type Sql = ReturnType<typeof getDb>;
const URL_IN_TEXT = /(https:\/\/[^\s"'\\]+|\/generated\/[^\s"'\\]+)/g;

/**
 * Permanently removes one account: stored images referenced by its records, flagged-prompt
 * rows (no foreign key), then the user row, which cascades to the rest.
 */
export async function deleteAccount(userId: string, sql: Sql = getDb(), remove: (url: string) => Promise<void> = deleteImage) {
  const rows = [
    ...(await sql`SELECT row_to_json(t)::text AS j FROM brand_profiles t WHERE user_id = ${userId}`),
    ...(await sql`SELECT row_to_json(t)::text AS j FROM brand_assets t WHERE user_id = ${userId}`),
    ...(await sql`SELECT row_to_json(t)::text AS j FROM generated_images t WHERE user_id = ${userId}`),
    ...(await sql`SELECT row_to_json(t)::text AS j FROM posts t WHERE user_id = ${userId}`),
    ...(await sql`SELECT row_to_json(t)::text AS j FROM campaigns t WHERE user_id = ${userId}`),
    ...(await sql`SELECT row_to_json(m)::text AS j FROM chat_messages m JOIN chats c ON c.id = m.chat_id WHERE c.user_id = ${userId}`),
  ] as { j: string }[];
  const urls = new Set(rows.flatMap((r) => r.j.match(URL_IN_TEXT) ?? []).filter(isAllowedImageUrl));
  for (const url of Array.from(urls)) await remove(url);
  await sql`DELETE FROM security_logs WHERE user_id = ${userId}`;
  await sql`DELETE FROM users WHERE id = ${userId}`;
  return { images: urls.size };
}
