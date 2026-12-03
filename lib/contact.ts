import { z } from "zod";

export const ContactBody = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  message: z.string().trim().min(10).max(4000),
  website: z.string().max(200).optional(), // hidden trap field: people leave it empty
  captchaToken: z.string().max(2048).optional(),
});
export type ContactMessage = z.infer<typeof ContactBody>;

/**
 * Delivery is not connected: the email service has not been chosen yet.
 * Return true only once the provider has accepted the message.
 */
export async function deliverContact(message: ContactMessage): Promise<boolean> {
  void message;
  return false;
}
