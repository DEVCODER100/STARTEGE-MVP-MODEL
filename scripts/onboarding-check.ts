/**
 * Onboarding + first-ad server logic on mocks. No database, no paid calls.
 *   npx tsx scripts/onboarding-check.ts
 */
process.env.AD_MOCK = "1";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { readFromText, readFromUrl, supported } from "../lib/onboarding";
import { ctaForGoal, dateLabel, descriptionProblem, formatOffer, inferGoal, linkProblem, nameProblem, productProblem, restoreStep } from "../lib/first-ad-input";
import { drawPosterExtras } from "../lib/poster-extras";
import { AD_STYLES } from "../lib/ad-styles";
import sharp from "sharp";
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

  for (const good of ["We run a cafe in Indore. Cold coffee and croissants.", "We sell handmade soap", "Maths coaching classes for class 10", "हम इंदौर में चाय बेचते हैं"])
    check(`good description accepted: ${good}`, descriptionProblem(good) === null);
  for (const thin of ["my business is good", "we sell things", "cafe"])
    check(`thin description asks for detail: ${thin}`, !!descriptionProblem(thin));
  for (const junk of ["asdfgh qwerty zxcvbn", "!!!! ???? 12345", "aaaaaaaa bbbbbbb", "sdkjfh kjsdhf lkjhg"])
    check(`meaningless description rejected: ${junk}`, !!descriptionProblem(junk));
  check("links", !linkProblem("yourbusiness.com") && !linkProblem("https://a.co.in/x") && !!linkProblem("hello there") && !!linkProblem("cafe"));
  check("name and product", !nameProblem("Brew and Bun") && !!nameProblem("asdf") && !!nameProblem("?") && !productProblem("cold coffee") && !!productProblem("stuff"));

  check("product that is only the name asks for detail", !!productProblem("Example Domain", "example domain") && !productProblem("bakery", "Mumbai Bakery"));

  const f = (o: Parameters<typeof formatOffer>[0]) => formatOffer(o).offer;
  check("199 → ₹199", f({ price: "199" }).price === "₹199" && f({ price: "Rs. 1299" }).price === "₹1,299" && f({ price: "₹199" }).price === "₹199");
  check("30 → 30% off", f({ discount: "30" }).discount === "30% off" && f({ discount: "30% off" }).discount === "30% off");
  check("date picker → words", dateLabel("2026-01-05", "Till") === "Till 5 Jan" && f({ date: "Till 5 Jan" }).date === "Till 5 Jan" && f({ date: "till Sunday" }).date === "Till Sunday");
  const unclear = [{ price: "0" }, { price: "199abc" }, { price: "cheap" }, { discount: "0" }, { discount: "100" }, { discount: "half" }, { date: "30" }, { date: "soon" }];
  check("unclear offers are rejected and never printed", unclear.every((o) => { const r = formatOffer(o); return Object.keys(r.errors).length === 1 && Object.keys(r.offer).length === 0; }));

  check("goal is inferred", inferGoal("cold coffee") === "sales" && inferGoal("maths coaching") === "enquiries" && inferGoal("soap", "We just launched") === "launch");
  check("every goal gets a button", (["sales", "launch", "enquiries"] as const).every((g) => ctaForGoal(g, "soap").length > 0));
  check("old saved steps resume", restoreStep("goal") === "confirm" && restoreStep("plan") === "confirm" && restoreStep("ad") === "ad" && restoreStep("junk") === "business");

  // An offer up to ₹99,999 added later must fit the room reserved at generation (0.2 = the smallest).
  const blank = await sharp({ create: { width: 1792, height: 2240, channels: 3, background: "#222222" } }).jpeg().toBuffer();
  const worst = { price: "₹99,999", discount: "99% off", urgency: "From 28 Sept", cta: "See what's new" };
  for (const presetId of Array.from(new Set(Object.values(AD_STYLES).map((x) => x.presetId)))) {
    const r = await drawPosterExtras(blank, { extras: worst, presetId, zoneFrac: 0.2 });
    check(`usual longest offer fits: ${presetId}`, !r.warnings.some((w) => /does not fit/i.test(w)));
  }

  const body = AdRequest.parse({
    requestId: randomUUID(), facts: { name: "Brew and Bun", product: "cafe with cold coffee", customer: "", location: "Indore" },
    offer: { price: "199", date: "Till Sunday" }, colors: ["#6F4E37", "#E9A23B"],
  });
  const ad = await makeFirstAd(body, "test-user");
  const file = (u: string) => path.join(process.cwd(), "public", u);
  check("mock ad stored and downloadable", ad.mock && fs.existsSync(file(ad.url)) && fs.statSync(file(ad.url)).size > 20_000);
  check("caption carries the offer exactly", ad.caption.includes("₹199") && ad.caption.includes("Till Sunday"));
  check("returned state passes validation", AdState.safeParse(ad.state).success);
  check("state with a path escape is rejected", !AdState.safeParse({ ...ad.state, backgroundUrl: "/generated/../../.env.local" }).success);

  const { url: edited } = await editAdText(ad.state, { price: "₹149" }, "Order now");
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
