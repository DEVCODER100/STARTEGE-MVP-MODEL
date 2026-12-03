import { LegalPage, type Section } from "@/components/legal/LegalPage";
import { pageMeta } from "@/lib/site";

// Noindex and left out of the sitemap while this is a draft.
export const metadata = pageMeta("/privacy", "Privacy policy (draft) | Stratège", "Draft: what Stratège collects, why, who receives it and your rights.", false);

const sections: Section[] = [
  ["Who we are", ["Stratège is run by [TO CONFIRM: legal name and entity type], [TO CONFIRM: registered address]. Privacy and grievance contact: [TO CONFIRM: name and email]."]],
  ["What we collect", ["Account: name, email address, password (stored only as a hash) and, with Google sign-in, your Google profile name and picture.", "Your work: brand details, website address, writing samples, chats, briefs, uploaded photos, logos and screenshots, and the text and images created for you.", "Use and security: usage counts, actions such as sign-in or download, IP address for limiting abuse, and the text of requests our safety check blocks."]],
  ["Why we use it", ["To run your account, create the content you ask for, keep the service within its limits and protect it. Analytics run only if you accept them. We do not sell personal data or use it for advertising."]],
  ["Who receives it", ["OpenRouter and Anthropic (text generation): your messages, brand details, writing samples, website text and images you attach.", "Ideogram (image generation): image instructions, including brand and offer details, and reference images.", "Vercel (hosting and file storage) and Neon (database). Google (only for Google sign-in). Cloudflare (bot check on forms, when switched on).", "PostHog and Google Analytics, only after you accept analytics: an internal account number, pages visited and actions taken.", "Some of these providers process data outside India. [TO CONFIRM: provider terms, regions and any remote browser service used to read websites]."]],
  ["Public image links", ["Uploaded and generated images are stored at hard-to-guess web addresses that anyone with the link can open. Do not upload anything confidential or any ID document."]],
  ["How long we keep it", ["Until you delete it or your account. [TO CONFIRM: retention periods for chats, uploads, logs, backups and inactive accounts]."]],
  ["Your rights", ["Under the Digital Personal Data Protection Act, 2023 you may ask for access, correction, completion or erasure of your data, withdraw consent, nominate someone to act for you and raise a grievance. You can delete your account on the Account page. Withdraw analytics consent with Cookie settings at the foot of public pages. For anything else contact [TO CONFIRM: email]; we reply within [TO CONFIRM: number] days.", "If we do not resolve your grievance you may complain to the Data Protection Board of India."]],
  ["Children", ["[TO CONFIRM: minimum age. Under Indian law people under 18 need verifiable parental consent.]"]],
  ["Security and breaches", ["We use access checks, password hashing, encrypted connections and rate limits. No system is fully secure. If a breach affects your data we will tell you and the Data Protection Board as the law requires."]]
];

export default function Page() {
  return <LegalPage title="Privacy policy" sections={sections} />;
}
