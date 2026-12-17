// npm run eval:compare -- evals/results/A.json evals/results/B.json
// Side by side: pass rate per category, the cases that moved, and whether the difference beats the noise.
import { readFileSync } from "node:fs";
import type { Result, RunFile } from "./run.js"; // types only: nothing runs

const [a, b] = process.argv.slice(2, 4).map((f) => JSON.parse(readFileSync(f, "utf8")) as RunFile);
if (!a || !b) throw new Error("Usage: npm run eval:compare -- A.json B.json");
if (a.judge !== b.judge) console.log("⚠ Different judges: the judged cases are not comparable.");

/** case id → pass rate over its scored trials */
const rates = (run: RunFile) => {
  const by = new Map<string, number[]>();
  for (const r of run.results)
    if (r.status !== "infra") by.set(r.case, [...(by.get(r.case) ?? []), r.status === "pass" ? 1 : 0]);
  return new Map([...by].map(([id, xs]) => [id, mean(xs)]));
};
function mean(xs: number[]) {
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}
const A = rates(a),
  B = rates(b);
const ids = [...A.keys()].filter((id) => B.has(id)); // only cases both runs scored
if (!ids.length) throw new Error("The two runs share no scored cases.");
const holdout = new Set(a.results.filter((r: Result) => r.holdout).map((r) => r.case));
const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(5);
const row = (label: string, group: string[]) =>
  group.length &&
  console.log(
    `${label.padEnd(28)}${pct(mean(group.map((id) => A.get(id)!)))}  →${pct(mean(group.map((id) => B.get(id)!)))}`,
  );

console.log(`\nA = ${a.variant}   B = ${b.variant}   (${ids.length} shared cases)\n`);
for (const cat of new Set(ids.map((id) => id.split("/")[0]!)))
  row(
    cat,
    ids.filter((id) => id.startsWith(`${cat}/`)),
  );
row(
  "tuning cases",
  ids.filter((id) => !holdout.has(id)),
);
row(
  "holdout cases",
  ids.filter((id) => holdout.has(id)),
);

const moved = ids
  .filter((id) => !holdout.has(id) && A.get(id) !== B.get(id))
  .sort((x, y) => B.get(x)! - A.get(x)! - (B.get(y)! - A.get(y)!));
console.log(moved.length ? "\nCases that moved (worst first):" : "\nNo tuning case moved.");
for (const id of moved)
  console.log(`  ${B.get(id)! < A.get(id)! ? "▼" : "▲"} ${id.padEnd(26)}${pct(A.get(id)!)}  →${pct(B.get(id)!)}`);

// Bootstrap over cases: re-draw the case list 10,000 times and see how much the difference wobbles.
const diffs = ids.map((id) => B.get(id)! - A.get(id)!);
const draws = Array.from({ length: 10_000 }, () =>
  mean(diffs.map(() => diffs[Math.floor(Math.random() * diffs.length)]!)),
).sort((x, y) => x - y);
const points = (x: number) => `${x >= 0 ? "+" : ""}${Math.round(x * 100)}`;
const low = draws[250]!,
  high = draws[9750]!;
console.log(`\nB − A: ${points(mean(diffs))} points, 95% interval ${points(low)} to ${points(high)}.`);
console.log(
  low > 0
    ? "B is better on this set."
    : high < 0
      ? "B is worse on this set."
      : "Not distinguishable from noise on this set: read the cases that moved.",
);
