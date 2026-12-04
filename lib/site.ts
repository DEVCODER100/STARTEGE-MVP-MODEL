import type { Metadata } from "next";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://stratege.in";
export const SITE_NAME = "Stratège";
// TODO before deploying: set the public contact email. Empty shows a visible TODO on the site.
export const CONTACT_EMAIL: string = "";
const OG_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: "Stratège: turn your business link into ad images" };

/** Title, description, canonical and social tags for one public page. */
export function pageMeta(path: string, title: string, description: string, index = true): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE_NAME, url: path, title, description, images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE.url] },
    ...(index ? {} : { robots: { index: false, follow: true } }),
  };
}

export const NOINDEX: Metadata = { robots: { index: false, follow: false } };
