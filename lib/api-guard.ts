// Checks applied to every /api request, from middleware.
import { allow, clientIp, logSecurity, tag } from "./rate-limit";

type Rule = { name: string; max: number; seconds: number };

const AI = /^\/api\/(chat$|image\/|campaign\/generate$|post\/|brief\/|onboarding\/|brand\/(scrape|dna)$|upload$|brand-assets\/upload$)/;
const WEBHOOK = "/api/payment/webhook";

export function ruleFor(method: string, path: string): Rule {
  if (method === "POST" && path === "/api/contact") return { name: "contact", max: 5, seconds: 900 };
  if (method === "POST" && path === "/api/auth/age") return { name: "age", max: 20, seconds: 3600 };
  if (method === "POST" && path === "/api/auth/register") return { name: "signup", max: 5, seconds: 900 };
  if (method === "POST" && /^\/api\/auth\/(callback|signin)/.test(path)) return { name: "login", max: 10, seconds: 900 };
  if (method === "POST" && AI.test(path)) return { name: "ai", max: 40, seconds: 600 };
  return { name: "api", max: 120, seconds: 60 };
}

/** A browser request from another site. NextAuth routes carry their own CSRF token. */
export function crossSite(req: Request, path: string): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return false;
  if (path === WEBHOOK || (path.startsWith("/api/auth/") && path !== "/api/auth/register" && path !== "/api/auth/age")) return false;
  const origin = req.headers.get("origin");
  if (!origin) return false; // not a browser cross-site request
  try {
    return new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return true;
  }
}

// Onboarding resends the same request id on purpose; uploads may legitimately repeat.
const dedupes = (path: string) => AI.test(path) && !/upload$|^\/api\/onboarding\/ad$/.test(path);

/** null = allowed; otherwise the status and message to send. */
export async function guardApi(
  req: Request,
  path: string,
  userId: string | undefined,
  limit: typeof allow = allow
): Promise<{ status: number; error: string } | null> {
  const ip = await tag(clientIp(req));
  const deny = (event: string, status: number, error: string) => {
    logSecurity(event, { path, method: req.method, ip, ...(userId ? { userId } : {}) });
    return { status, error };
  };
  if (crossSite(req, path)) return deny("cross_site_blocked", 403, "Request blocked.");

  const rule = ruleFor(req.method, path);
  const keys = [`${rule.name}:ip:${ip}`, ...(userId ? [`${rule.name}:user:${userId}`] : [])];
  for (const key of keys) {
    if (!(await limit(key, rule.max, rule.seconds))) return deny("rate_limited", 429, "Too many requests. Try again shortly.");
  }

  if (req.method === "POST" && userId && dedupes(path)) {
    const body = await tag(await req.clone().text());
    if (!(await limit(`dup:${userId}:${path}:${body}`, 1, 5))) {
      return deny("duplicate_blocked", 409, "That request is already being handled.");
    }
  }
  return null;
}
