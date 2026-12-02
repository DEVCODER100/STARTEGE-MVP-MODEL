/**
 * Onboarding + first-ad server logic on mocks. No database, no paid calls.
 *   npx tsx scripts/onboarding-check.ts
 */
process.env.AD_MOCK = "1";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { readFromText, readFromUrl, supported } from "../lib/onboarding";
import { buildPlan } from "../lib/onboarding-plan";
import { AdRequest, AdState, makeFirstAd, editAdText, once } from "../lib/first-ad";

let failed = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failed++;
};

(async () => {
  const t = await readFromText("We run a cafe in Indore.\nCold coffee and fresh croissants.");
  check("2 lines → description filled, unknowns left blank", !!t.facts.product && !t.facts.name && !t.facts.location && !t.facts.customer);

  const s = supported({ name: "Brew House", product: "cold coffee and croissants", customer: "busy corporate executives", location: "Mumbai" }, "We run a cafe in Indore. Cold coffee and croissants.");
  check("invented name / place / customer are dropped", !s.name && !s.location && !s.customer && !!s.product);

  check("unreachable link → null (ask for 2 lines)", (await readFromUrl("no-such-site.invalid")) === null);
  check("private address → null", (await readFromUrl("http://127.0.0.1:3000")) === null);

  const plan = buildPlan({ name: "Brew", product: "cafe", customer: "", location: "Indore" }, "sales", { price: "₹199" });
  check("plan uses the founder's words", plan.audience.includes("Indore") && plan.message.includes("₹199"));

  const body = AdRequest.parse({
    requestId: randomUUID(), facts: { name: "Brew and Bun", product: "cafe with cold coffee", customer: "", location: "Indore" },
    goal: "sales", offer: { price: "₹199", oldPrice: "₹280", date: "Till 6 PM today" }, colors: ["#6F4E37", "#E9A23B"],
  });
  const ad = await makeFirstAd(body, "test-user");
  const file = (u: string) => path.join(process.cwd(), "public", u);
  check("mock ad stored and downloadable", ad.mock && fs.existsSync(file(ad.url)) && fs.statSync(file(ad.url)).size > 20_000);
  check("caption carries the offer exactly", ad.caption.includes("₹199") && ad.caption.includes("Till 6 PM today"));
  check("returned state passes validation", AdState.safeParse(ad.state).success);
  check("state with a path escape is rejected", !AdState.safeParse({ ...ad.state, backgroundUrl: "/generated/../../.env.local" }).success);

  const edited = await editAdText(ad.state, { price: "₹149" }, "Order now");
  check("text edit makes a new image over the same picture", edited !== ad.url && fs.existsSync(file(edited)));
  const again = await makeFirstAd({ ...body, requestId: randomUUID(), avoidStyles: [ad.state.styleId] }, "test-user");
  check("another style really is another style", again.state.styleId !== ad.state.styleId);

  let runs = 0;
  const make = () => { runs++; return Promise.resolve(ad); };
  await Promise.all([once("u:1", make), once("u:1", make)]);
  await once("u:1", make);
  check("double click / refresh with one request id generates once", runs === 1);
  let tries = 0;
  const bad = () => { tries++; return Promise.reject(new Error("boom")); };
  await once("u:2", bad).catch(() => undefined);
  await once("u:2", bad).catch(() => undefined);
  check("a failed generation can be retried", tries === 2);

  console.log(failed ? `\n${failed} FAILED` : "\nall passed · 0 paid calls");
  process.exit(failed ? 1 : 0);
})();
