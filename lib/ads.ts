import { getDb } from "./db";

export interface SavedAd {
  url: string;
  headline: string | null;
}

// Studio creations + every chat-generated image, newest first.
export async function listAds(userId: string, limit = 300): Promise<SavedAd[]> {
  const sql = getDb();
  return (await sql`
    SELECT url, headline, created_at FROM generated_images WHERE user_id = ${userId}
    UNION ALL
    SELECT m.image_url AS url,
           COALESCE(m.image_meta->'copy'->>'headline', m.image_meta->>'headline') AS headline,
           m.created_at
    FROM chat_messages m
    JOIN chats c ON c.id = m.chat_id
    WHERE c.user_id = ${userId} AND m.image_url IS NOT NULL
    ORDER BY created_at DESC
    LIMIT ${limit}
  `) as SavedAd[];
}
