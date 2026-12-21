// npm run eval                                  free: lists the cases and estimates the cost
// npm run eval -- --go                          real, billed calls: every case × 3, saved to evals/results/
//   --variant scope-line   --reps 5   --only args   --max-usd 2   --show-holdout
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { MODEL } from "../src/agent.js";
import { CASES, categoryOf, type Category } from "./cases.js";
import { dollars } from "./cost.js";
import { checkJudge, grade, JUDGE_MODEL, llmJudge, type Check } from "./graders.js";
import { runCase, tapApi, type Trial } from "./run-case.js";
import { VARIANTS } from "./variants.js";

export interface Result {
  case: string;
  category: Category;
  holdout: boolean;
  rep: number;
  status: "pass" | "fail" | "infra";
  checks: Check[];
  usd: number;
  judge_usd: number;
  trial: Trial;
}
export interface RunFile {
  variant: string;
  reps: number;
  judge: string;
  date: string;
  results: Result[];
}

const { values: args } = parseArgs({
  options: {
    go: { type: "boolean", default: false },
    variant: { type: "string", default: "baseline" },
    reps: { type: "string", default: "3" },
    only: { type: "string", default: "" },
    "max-usd": { type: "string", default: "5" },
    "show-holdout": { type: "boolean", default: false },
  },
});
const groupByCase = (rs: Result[]) => {
  const groups = new Map<string, Result[]>();
  for (const r of rs) groups.set(r.case, [...(groups.get(r.case) ?? []), r]);
  return [...groups];
};
const variant = VARIANTS[args.variant];
if (!variant) throw new Error(`No variant "${args.variant}". Known: ${Object.keys(VARIANTS).join(", ")}`);
const reps = Number(args.reps),
  maxUsd = Number(args["max-usd"]);
if (!Number.isInteger(reps) || reps < 1 || !(maxUsd > 0))
  throw new Error("--reps must be a whole number ≥ 1 and --max-usd a number > 0");
const cases = CASES.filter((c) => c.id.startsWith(args.only));

// Rough: 2 API calls per turn at ~3k input + ~300 output; one short judge call per criterion.
const turns = cases.flatMap((c) => c.turns),
  criteria = turns.flatMap((t) => t.expect.judge ?? []).length;
const agentModel = variant.model ?? MODEL;
const estimate =
  reps *
  (dollars([
    { model: String(agentModel), usage: { input_tokens: 6000 * turns.length, output_tokens: 600 * turns.length } },
  ]) +
    dollars([{ model: JUDGE_MODEL, usage: { input_tokens: 1500 * criteria, output_tokens: 250 * criteria } }]));
console.log(
  `${args.variant}: ${cases.length} cases × ${reps} = ${cases.length * reps} trials, roughly $${estimate.toFixed(2)} (stops at $${maxUsd})`,
);
if (!args.go) {
  for (const c of cases) console.log(`  ${c.id.padEnd(26)}${c.turns.map((t) => t.user).join(" → ")}`);
  console.log("\nNothing was sent. Add --go to make real, billed calls.");
  process.exit();
}

// ── Run: 4 trials at a time, stop launching at the spending cap ─────────────────
if (criteria) await checkJudge();
tapApi();
const queue = Array.from({ length: reps }, (_, rep) => cases.map((c) => ({ c, rep }))).flat(); // all of rep 0 first
const planned = queue.length;
const results: Result[] = [];
let spent = 0;
async function worker() {
  for (let job; spent < maxUsd && (job = queue.shift());) {
    const { c, rep } = job;
    const trial = await runCase(c, variant!);
    let checks: Check[] = [],
      status: Result["status"] = "infra";
    if (!trial.apiError) {
      try {
        checks = await grade(c, trial, llmJudge);
        status = checks.every((k) => k.pass) ? "pass" : "fail";
      } catch (err) {
        trial.apiError = `judge: ${String(err)}`;
      }
    }
    const usd = dollars(trial.usage),
      judge_usd = dollars(trial.judgeUsage);
    spent += usd + judge_usd;
    results.push({
      case: c.id,
      category: categoryOf(c),
      holdout: !!c.holdout,
      rep,
      status,
      checks,
      usd,
      judge_usd,
      trial,
    });
    process.stdout.write({ pass: ".", fail: "F", infra: "!" }[status]);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);

mkdirSync("evals/results", { recursive: true });
const date = new Date().toISOString();
const file = `evals/results/${date.slice(0, 19).replaceAll(":", "-")}-${args.variant}.json`;
writeFileSync(
  file,
  JSON.stringify({ variant: args.variant, reps, judge: JUDGE_MODEL, date, results } satisfies RunFile, null, 1),
);

// ── Report ──────────────────────────────────────────────────────────────────────
const scored = results.filter((r) => r.status !== "infra");
const line = (label: string, rs: Result[]) => {
  const passed = rs.filter((r) => r.status === "pass").length;
  const byCase = groupByCase(rs);
  const steady = byCase.filter(([, g]) => g.every((r) => r.status === "pass")).length;
  console.log(
    `  ${label.padEnd(10)}${String(rs.length ? Math.round((100 * passed) / rs.length) : "–").padStart(4)}%  ${`${passed}/${rs.length}`.padStart(7)} trials   ${steady}/${byCase.length} cases pass every time`,
  );
};
console.log("\n");
for (const cat of ["tool", "args", "clarify", "writes", "insight", "scope"]) {
  const rs = scored.filter((r) => r.category === cat);
  if (rs.length) line(cat, rs);
}
line(
  "tuning",
  scored.filter((r) => !r.holdout),
);
line(
  "holdout",
  scored.filter((r) => r.holdout),
);

console.log("\nFailures:");
for (const [id, group] of groupByCase(scored)) {
  const failed = group.filter((r) => r.status === "fail");
  if (!failed.length || (failed[0]!.holdout && !args["show-holdout"])) continue;
  console.log(`  ${id}  failed ${failed.length}/${group.length}`);
  const seen = new Set<string>();
  for (const k of failed.flatMap((r) => r.checks.filter((k) => !k.pass))) {
    if (!seen.has(k.name)) console.log(`    turn ${k.turn + 1} · ${k.name}\n      ${k.detail.slice(0, 400)}`);
    seen.add(k.name);
  }
}

const infra = results.filter((r) => r.status === "infra");
if (infra.length)
  console.log(`\n${infra.length} trials hit API errors and are NOT scored. First: ${infra[0]!.trial.apiError}`);
if (queue.length) console.log(`\nStopped at the $${maxUsd} cap: ${queue.length} of ${planned} trials never ran.`);
const served = new Set(results.flatMap((r) => r.trial.usage.map((u) => `${r.trial.asked} → ${u.model}`)));
console.log(`\nModels (asked → served): ${[...served].join(", ")}`);
const sum = (f: (r: Result) => number) => results.reduce((s, r) => s + f(r), 0);
console.log(
  `Cost: $${sum((r) => r.usd).toFixed(2)} agent + $${sum((r) => r.judge_usd).toFixed(2)} judge. Transcripts: ${file}`,
);
