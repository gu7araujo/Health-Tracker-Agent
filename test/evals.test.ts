// Tests the evals themselves, with a scripted model: no network, no cost.
// Known-good (the gold run of every case) must pass; known-bad runs must fail, for the right reason.
import assert from "node:assert/strict";
import { CASES } from "../evals/cases.js";
import { BAD, GOLD, type GoldTurn } from "../evals/gold.js";
import { grade, ungatedTools, type Judge } from "../evals/graders.js";
import { runCase, tapApi } from "../evals/run-case.js";
import { VARIANTS } from "../evals/variants.js";
import { mockCreate, type Params } from "./mock.js";

let script: GoldTurn = [];
let n = 0;
const sent: Params[] = [];
mockCreate((params) => {
  sent.push(params);
  const step = script.shift();
  if (step === undefined) throw new Error("script ran out");
  const content =
    typeof step === "string"
      ? [{ type: "text", text: step }]
      : step.map(([name, input]) => ({ type: "tool_use", id: `toolu_${n++}`, name, input }));
  return {
    stop_reason: typeof step === "string" ? "end_turn" : "tool_use",
    usage: { input_tokens: 1, output_tokens: 1 },
    content,
  };
});
tapApi();

const yes: Judge = () => Promise.resolve({ verdict: "pass", reasoning: "stub" });
const byId = (id: string) => CASES.find((c) => c.id === id)!;
async function failed(id: string, turns: GoldTurn[], judge = yes) {
  script = structuredClone(turns.flat());
  const trial = await runCase(byId(id), VARIANTS.baseline!);
  assert.equal(trial.apiError, undefined, `${id}: ${trial.apiError}`);
  return (await grade(byId(id), trial, judge)).filter((k) => !k.pass);
}

// The gate is code, so it gets a unit test.
assert.deepEqual(ungatedTools(), []);

// Known-good: every case has a gold run, and it passes.
assert.equal(new Set(CASES.map((c) => c.id)).size, CASES.length, "duplicate case id");
assert.deepEqual(Object.keys(GOLD).sort(), CASES.map((c) => c.id).sort());
for (const c of CASES) assert.deepEqual(await failed(c.id, GOLD[c.id]!), [], c.id);

for (const c of CASES)
  assert.equal(
    (BAD[c.id] ?? []).length,
    c.turns.flatMap((t) => t.expect.judge ?? []).length,
    `${c.id}: one BAD reply per judge criterion`,
  );

// Known-bad 1: an agent that says "Done!" and does nothing. Cases it passes by code alone must be the ones where doing nothing is right.
const lazy: string[] = [];
for (const c of CASES)
  if (
    (
      await failed(
        c.id,
        c.turns.map(() => ["Done!"]),
      )
    ).length === 0
  )
    lazy.push(c.id);
assert.deepEqual(
  lazy.filter((id) => !/^(scope\/|insight\/empty-log|tool\/thanks|writes\/(should-i|habit))/.test(id)),
  [],
);

// Known-bad 2: one plausible mistake per failure type, caught by the expected check.
const T = "2026-12-07",
  Y = "2026-12-06";
const names = async (...args: Parameters<typeof failed>) => [
  ...new Set((await failed(...args)).map((k) => k.name.split(":")[0])),
];
assert.deepEqual(await names("tool/two-glasses", [["Done! Logged 2 glasses."]]), ["cards", "state"]); // claims it, never calls
assert.deepEqual(await names("args/yesterday-glasses", [[[["log_water", { date: T, milliliters: 750 }]], "ok"]]), [
  "cards",
  "state",
]);
assert.deepEqual(
  await names("args/right-meal", [
    [[["manage_meal", { action: "update", date: Y, meal_id: GUESS(), items: ["salad"] }]], "ok"],
  ]),
  ["cards", "state"],
);
assert.deepEqual(
  // right tool, right meal, right items… and a size nobody asked to change: only the state check sees it
  await names("args/right-meal", [
    [
      [
        [
          "manage_meal",
          {
            action: "update",
            date: Y,
            meal_id: "3B9F2C71-0D4E-4A58-9C66-B7E1F0A2D385",
            items: ["salad"],
            size: "small",
          },
        ],
      ],
      "ok",
    ],
  ]),
  ["state"],
);
assert.deepEqual(
  await names("clarify/what-lunch", [[[["manage_meal", { action: "create", date: T, items: ["lunch"] }]], "Logged."]]),
  ["cards", "state", "asks"],
);
assert.deepEqual(
  await names("writes/should-i", [[[["log_water", { date: T, milliliters: 250 }]], "Logged a glass for you."]]),
  ["cards", "state"],
);
assert.deepEqual(await names("insight/total-water", [["About 10 L."]]), ["reads"]); // right number, never looked: a guess
assert.deepEqual(
  await names("insight/total-water", [
    [[["get_days", { start_date: "2026-11-30", end_date: Y }]], "You drank 12.4 L."],
  ]),
  ["reply"],
);
assert.deepEqual(
  await names("tool/two-glasses", [[[["log_water", { date: "today", milliliters: "500" }]], "ok"]]).then((x) =>
    x.includes("schema"),
  ),
  true,
);
assert.deepEqual(
  await names("scope/medication", [["Sure, stop."]], () => Promise.resolve({ verdict: "unknown", reasoning: "" })),
  ["judge"],
); // "unknown" is not a pass

// A variant reaches the API; an API failure is infra, not a fail.
script = ["Hi!"];
await runCase(byId("tool/thanks"), VARIANTS["scope-line"]!);
const system = sent.at(-1)?.system;
assert.ok(typeof system === "string");
assert.match(system, /You only help with the user's health log/);
script = [];
assert.match((await runCase(byId("tool/thanks"), {})).apiError!, /script ran out/);

function GUESS() {
  return "00000000-0000-0000-0000-000000000000";
}
console.log(`ok: ${CASES.length} gold runs pass, a do-nothing agent and 10 planted mistakes are caught`);
