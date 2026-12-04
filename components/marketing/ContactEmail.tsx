import { CONTACT_EMAIL } from "@/lib/site";

export function ContactEmail() {
  if (!CONTACT_EMAIL) return <span className="font-medium text-ink">TODO: contact email</span>;
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} className="tap break-all text-ink underline decoration-accent decoration-2 underline-offset-4">
      {CONTACT_EMAIL}
    </a>
  );
}
