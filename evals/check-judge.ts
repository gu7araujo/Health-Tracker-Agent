// Grades the grader.
//   npm run eval:judge -- --go                     known answers: the judge must pass every gold reply and catch every planted bad one (billed)
//   npm run eval:judge -- evals/results/X.json     YOU label up to 20 judged replies blind, then see how often the judge agrees (free)
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { CASES, WEEK } from "./cases.js";
import { BAD, GOLD } from "./gold.js";
import { checkJudge, llmJudge } from "./graders.js";
import { Phone } from "../tools/phone.js";
import type { Trial } from "./run-case.js";
import type { RunFile } from "./run.js";

const file = process.argv.slice(2).find((a) => a.endsWith(".json"));
if (file) await label(file);
else await knownAnswers();

async function knownAnswers() {
  const judged = CASES.flatMap((c) =>
    c.turns.flatMap((t, turn) =>
      (t.expect.judge ?? []).map((criterion, i) => ({ c, turn, criterion, bad: BAD[c.id]![i]! })),
    ),
  );
  if (!process.argv.includes("--go"))
    return console.log(
      `${judged.length} criteria × 2 replies = ${judged.length * 2} judge calls. Nothing was sent. Add --go to run them.`,
    );
  await checkJudge();
  let wrong = 0;
  for (const { c, turn, criterion, bad } of judged)
    for (const [kind, want] of [
      ["gold", "pass"],
      ["bad", "not pass"],
    ] as const) {
      const { verdict, reasoning } = await llmJudge(criterion, turn, goldTrial(c.id, kind === "bad" ? bad : undefined));
      if ((verdict === "pass") === (want === "pass")) continue;
      wrong++;
      console.log(`✗ ${c.id} (${kind} reply): wanted ${want}, got ${verdict}\n  ${criterion}\n  ${reasoning}`);
    }
  console.log(`${judged.length * 2 - wrong}/${judged.length * 2} right.`);
}

function goldTrial(id: string, reply?: string): Trial {
  const c = CASES.find((x) => x.id === id)!;
  const seed = c.seed ?? WEEK,
    phone = new Phone(seed);
  const turns = c.turns.map((t, i) => {
    const steps = GOLD[id]![i]!;
    const calls = steps
      .flatMap((s) => (typeof s === "string" ? [] : s))
      .map(([name, input]) => {
        const requires_confirmation = name !== "get_days";
        const result =
          requires_confirmation && t.tap === "decline"
            ? { outcome: "declined" as const }
            : phone.run({ call_id: "", name, input, requires_confirmation });
        return { name, input, requires_confirmation, outcome: result.outcome, result: null };
      });
    const last = steps.at(-1); // the gold reply
    return {
      user: t.user,
      calls,
      status: "done" as const,
      reply: reply ?? (typeof last === "string" ? last : ""),
      days: phone.snapshot(),
    };
  });
  return { seed, turns, transcript: [], asked: "", usage: [], judgeUsage: [], stopReasons: [], ms: 0 };
}

async function label(path: string) {
  const run = JSON.parse(readFileSync(path, "utf8")) as RunFile;
  const items = run.results
    .flatMap((r) => r.checks.filter((k) => k.by === "judge").map((k) => ({ r, k })))
    .sort(() => Math.random() - 0.5)
    .slice(0, 20);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  let agree = 0,
    done = 0;
  for (const { r, k } of items) {
    const t = r.trial.turns[k.turn]!;
    console.log(
      `\nuser › ${t.user}\nclaude › ${t.reply}\nphone › ${JSON.stringify(t.days)}\n\n${k.name.replace("judge: ", "")}`,
    );
    const answer = (await rl.question("True? [y/n, empty to stop] ")).trim().toLowerCase();
    if (!answer) break;
    done++;
    if ((answer === "y") === k.pass) agree++;
    else console.log(`  The judge disagrees. ${k.detail}`);
  }
  rl.close();
  if (done) console.log(`\nYou and the judge agree on ${agree}/${done}.`);
}
