/**
 * Checks for the path-escape and SSRF fixes. No database access, no paid calls.
 *   npx tsx scripts/security-check.ts
 */
import { isAllowedImageUrl, loadImageBuffer } from "../lib/storage";
import { isBlockedAddress } from "../lib/net-guard";
import { isRequestAllowed, renderPage } from "../lib/dna-render";

let failed = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failed++;
};
const rejects = (p: Promise<unknown>) => p.then(() => false, () => true);

(async () => {
  for (const u of ["/generated/../../.env.local", "/generated/..", "/generated/a/b.png", "/generated/..\\..\\.env.local", "/generated/%2e%2e", "https://evil.example/x.png"]) {
    check(`isAllowedImageUrl rejects ${u}`, !isAllowedImageUrl(u));
  }
  check("isAllowedImageUrl keeps a normal stored file", isAllowedImageUrl("/generated/stratege-1a2b-3c.jpg"));
  check("isAllowedImageUrl keeps a Blob URL", isAllowedImageUrl("https://abc.public.blob.vercel-storage.com/images/x.jpg"));
  check("loadImageBuffer refuses ../ escape", await rejects(loadImageBuffer("/generated/../../.env.local")));
  check("loadImageBuffer refuses bare ../ escape", await rejects(loadImageBuffer("../package.json")));
  check("loadImageBuffer refuses a loopback URL", await rejects(loadImageBuffer("http://127.0.0.1:3000/x.png")));
  check("loadImageBuffer refuses the metadata address", await rejects(loadImageBuffer("http://169.254.169.254/latest/")));
  for (const ip of ["127.0.0.1", "10.0.0.5", "::1", "::ffff:7f00:1", "fe90::1"]) check(`blocked address ${ip}`, isBlockedAddress(ip));
  check("public address allowed", !isBlockedAddress("93.184.216.34"));
  for (const u of ["http://127.0.0.1/", "http://localhost:3000/", "http://[::1]/", "file:///etc/passwd", "ws://example.com/"]) {
    check(`renderer blocks request ${u}`, !(await isRequestAllowed(u)));
  }
  check("renderer allows a public request", await isRequestAllowed("https://example.com/"));
  check("renderPage refuses a loopback page", !(await renderPage("http://127.0.0.1:3000/")).ok);
  const real = await renderPage("https://example.com/");
  check(`renderPage still renders a public page ${real.ok ? "" : `(${real.error})`}`, real.ok && !!real.screenshot);
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();
