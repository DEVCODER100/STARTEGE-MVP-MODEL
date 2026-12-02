// Lightweight counters for test runs and cost tracking. Zero-cost when unused.
// `ideogramLimit` is a hard guard: once the count reaches it, the NEXT Ideogram call
// throws instead of spending money (used by scripts/poster-matrix.ts).
export const runStats = {
  ideogramCalls: 0,
  visionCalls: 0,
  ideogramLimit: Infinity as number,
};

export class IdeogramBudgetError extends Error {
  constructor(limit: number) {
    super(`Ideogram generation budget reached (${limit})`);
    this.name = "IdeogramBudgetError";
  }
}

// Called right before every paid Ideogram request.
export function countIdeogramCall(): void {
  if (runStats.ideogramCalls >= runStats.ideogramLimit) throw new IdeogramBudgetError(runStats.ideogramLimit);
  runStats.ideogramCalls += 1;
}
