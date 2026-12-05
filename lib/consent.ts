// Analytics consent, kept in the visitor's browser. No answer means no analytics.
export const CONSENT_KEY = "stratege.consent";
export const CONSENT_EVENT = "stratege:consent";
export const OPEN_EVENT = "stratege:consent-open";
export type Consent = "granted" | "denied" | null;

export function readConsent(): Consent {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

/** A copy of the choice that the server can read, so it can respect it too. */
export function mirrorConsent(value: "granted" | "denied") {
  document.cookie = `${CONSENT_KEY}=${value}; Max-Age=31536000; path=/; SameSite=Lax`;
}

export function saveConsent(value: "granted" | "denied") {
  mirrorConsent(value);
  const before = readConsent();
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    /* private browsing: ask again next time */
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: value }));
  if (before === "granted" && value === "denied") {
    // Remove analytics cookies and storage, then reload so loaded scripts stop.
    const host = location.hostname.replace(/^www\./, "");
    for (const name of document.cookie.split(";").map((c) => c.split("=")[0].trim())) {
      if (!/^(_ga|_gid|ph_)/.test(name)) continue;
      for (const domain of ["", `; domain=.${host}`]) document.cookie = `${name}=; Max-Age=0; path=/${domain}`;
    }
    for (const key of Object.keys(localStorage)) if (/^(ph_|__ph)/.test(key)) localStorage.removeItem(key);
    location.reload();
  }
}
