// NextAuth v5 config — JWT sessions, credentials + optional Google.
// Users live in our `users` table. OAuth links in `auth_accounts`.

import NextAuth, { type DefaultSession, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { mayCreateAccount } from "@/lib/age";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { logEvent } from "@/lib/events";
import { allow, clientIp, logSecurity, tag } from "@/lib/rate-limit";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      provider?: string;
    } & DefaultSession["user"];
  }
}

const Creds = z.object({
  email: z.string().email().max(200),
  password: z.string().min(6).max(200),
});

// A fixed hash of a throwaway string; only its cost matters. (Not computed here: this module also loads in middleware.)
const DUMMY_HASH = "$2b$11$xzqapvgrGN1rQO4yyUWzpuiCFf2a/QwSMQXRiiqU5MKY4bWL4vQg.";

const providers: NextAuthConfig["providers"] = [
  Credentials({
    name: "Email",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(raw, request) {
      const parsed = Creds.safeParse(raw);
      if (!parsed.success) return null;
      const { email, password } = parsed.data;

      // Per account and address, then per account across addresses.
      const account = await tag(email.toLowerCase());
      const ip = await tag(clientIp(request));
      if (
        !(await allow(`login:pair:${account}:${ip}`, 10, 900)) ||
        !(await allow(`login:account:${account}`, 50, 900))
      ) {
        logSecurity("login_throttled", { account, ip });
        return null;
      }
      const failed = () => {
        logSecurity("login_failed", { account, ip });
        return null;
      };

      const sql = getDb();
      const rows = await sql`
        SELECT id, email, name, image, password_hash
        FROM users WHERE email = ${email.toLowerCase()} LIMIT 1
      `;
      const user = rows[0];
      // Unknown email still costs one bcrypt compare, so timing doesn't reveal accounts.
      if (!user || !user.password_hash) {
        await bcrypt.compare(password, DUMMY_HASH);
        return failed();
      }
      const ok = await bcrypt.compare(password, user.password_hash);
      if (!ok) return failed();
      return {
        id: user.id,
        email: user.email,
        name: user.name ?? null,
        image: user.image ?? null,
      };
    },
  }),
];

// Only register Google provider when configured — keeps signup page clean otherwise.
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    })
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  providers,
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      // For OAuth sign-ins, ensure a users row exists and remember the link.
      if (account?.provider && account.provider !== "credentials") {
        const sql = getDb();
        const email = user.email?.toLowerCase();
        if (!email) return false;
        // Accounts are matched by email, so the provider must vouch for it.
        if (profile?.email_verified !== true) return false;

        // A link made earlier wins over the email match.
        const linked = await sql`
          SELECT user_id FROM auth_accounts
          WHERE provider = ${account.provider} AND provider_account_id = ${account.providerAccountId}
          LIMIT 1
        `;
        const existing = linked.length
          ? []
          : await sql`SELECT id FROM users WHERE email = ${email} LIMIT 1`;
        let userId = (linked[0]?.user_id ?? existing[0]?.id) as string | undefined;

        // A new account needs the age check first. Nothing from Google is stored without it.
        if (!userId && !(await mayCreateAccount(cookies()))) return "/signup?age=required";

        // FIRST Google sign-in onto an existing email account: passwords here were never
        // email-verified, so whoever set it may not own the address. Google just proved
        // ownership → drop the password so a squatter can't keep access.
        if (!linked.length && userId) {
          await sql`UPDATE users SET password_hash = NULL WHERE id = ${userId}`;
        }
        if (!userId) {
          const inserted = await sql`
            INSERT INTO users (email, name, image, age_band, age_checked_at)
            VALUES (${email}, ${user.name ?? null}, ${user.image ?? null}, '18_plus', now())
            RETURNING id
          `;
          userId = inserted[0].id as string;
        }
        // Link this OAuth account (idempotent via UNIQUE).
        await sql`
          INSERT INTO auth_accounts (user_id, provider, provider_account_id)
          VALUES (${userId}, ${account.provider}, ${account.providerAccountId})
          ON CONFLICT (provider, provider_account_id) DO NOTHING
        `;
        user.id = userId;
      }
      if (user?.id) {
        await logEvent(user.id, "login", {
          provider: account?.provider ?? "credentials",
        });
      }
      return true;
    },
    async jwt({ token, user, account }) {
      if (user) token.uid = user.id;
      if (account) token.provider = account.provider;
      // For credentials sign-in the id is already on user; OAuth path sets it above.
      return token;
    },
    async session({ session, token }) {
      if (token.uid && session.user) {
        session.user.id = token.uid as string;
        session.user.provider = token.provider as string | undefined;
      }
      return session;
    },
  },
});
