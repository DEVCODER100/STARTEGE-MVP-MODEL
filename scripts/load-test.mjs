// Concurrent requests against a LOCAL server only.   node scripts/load-test.mjs [concurrency] [total]
const base = "http://localhost:3999";
const [concurrency = 50, total = 500] = process.argv.slice(2).map(Number);

async function run(path) {
  const times = [];
  const status = {};
  let next = 0;
  const started = Date.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next++ < total) {
        const t = performance.now();
        // a different address each time, so this measures the server, not the limiter
        const res = await fetch(base + path, { headers: { "x-real-ip": `10.0.${next % 250}.${next % 7}` } }).catch(() => null);
        await res?.arrayBuffer();
        times.push(performance.now() - t);
        const s = res?.status ?? "error";
        status[s] = (status[s] ?? 0) + 1;
      }
    })
  );
  times.sort((a, b) => a - b);
  const pct = (p) => Math.round(times[Math.floor((times.length - 1) * p)]);
  console.log(path, JSON.stringify(status), `p50 ${pct(0.5)}ms p95 ${pct(0.95)}ms ${Math.round((total * 1000) / (Date.now() - started))} req/s`);
}

for (const path of ["/", "/pricing", "/login", "/api/chats"]) await run(path);
