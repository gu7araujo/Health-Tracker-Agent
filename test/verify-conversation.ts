// Exhaustive check of the conversation loop: runs the REAL handlers in src/agent.ts through every
// order of requests × API outcomes up to DEPTH requests. No network, no API key, no cost.
// How to read and maintain it: .claude/skills/verify-conversation-loop/SKILL.md
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import type { ChatResponse } from "../src/contract.js";
import type { Conversation } from "../src/store.js";
import { mockCreate } from "./mock.js";

// ── Scope ───────────────────────────────────────────────────────────────────────
const DEPTH = 6; // requests per run
const SENDS = 2; // distinct user messages per run
const ROUNDS = 2; // MAX_TOOL_ROUNDS (8 in src/agent.ts) is shrunk to this, so short runs reach the cap
const OUTCOMES = ["text", "1 call", "2 calls", "API error", "cut off", "crash"] as const;

// ── Properties ──────────────────────────────────────────────────────────────────
const PROPERTIES = {
  ResultsMatchCalls: "Every transcript sent to the API answers each tool_use exactly once, first in the next turn.",
  NoEmptyTurn: "No transcript sent to the API has an empty turn (the API rejects it, on every retry).",
  CallsAreStored: "Every tool call shown to the app is pending in the saved transcript.",
  SendTakenOnce: "One Send (message_id) enters the transcript at most once, however often it is retried.",
  OutcomeKept: "When the server accepts a tool outcome, the transcript holds that outcome.",
  RoundCap: "One Send gets at most 1 + MAX_TOOL_ROUNDS assistant turns.",
};
type Property = keyof typeof PROPERTIES;

/** Open findings in the current code: property → violations at full DEPTH. Empty: every property holds. */
const KNOWN: Partial<Record<Property, number>> = {};

// ── Variants: source edits that prove each property can fail ────────────────
interface Variant {
  name: string;
  property: Property;
  edits: [from: string, to: string][]; // in src/agent.ts; each `from` must occur exactly once
}
const VARIANTS: Variant[] = [
  {
    name: "moving on does not cancel the pending calls",
    property: "ResultsMatchCalls",
    edits: [['if (s.kind === "awaiting") {', 'if (false as boolean && s.kind === "awaiting") {']],
  },
  {
    name: "cancelled results come after the text",
    property: "ResultsMatchCalls",
    edits: [
      ["for (const call of s.calls) blocks.push(", "for (const call of s.calls) late.push("],
      ["const blocks: Block[] = [];", "const blocks: Block[] = [], late: Block[] = [];"],
      ['{ type: "text", text: body.text });', '{ type: "text", text: body.text }, ...late);'],
    ],
  },
  {
    name: "any results are accepted without matching the pending calls",
    property: "ResultsMatchCalls",
    edits: [
      ["if (!matches) {", "if (!matches && ids.length === 0) {"],
      ["pending.map((p) => toToolResult(byId.get(p)!))", "ids.map((p) => toToolResult(byId.get(p)!))"],
    ],
  },
  {
    name: "only the last message_id is remembered",
    property: "SendTakenOnce",
    edits: [["c.messageIds.includes(body.message_id)", "c.messageIds.at(-1) === body.message_id"]],
  },
  {
    name: "empty results match when nothing is pending",
    property: "NoEmptyTurn",
    edits: [["const matches = ids.length > 0 && pending", "const matches = pending"]],
  },
  {
    name: "a conflict calls the API, then discards the reply",
    property: "CallsAreStored",
    edits: [['s.kind === "needs_api_call"\n          ?', "s.kind !== s.kind\n          ?"]],
  },
  {
    name: "late outcomes for cancelled calls are dropped",
    property: "OutcomeKept",
    edits: [["if (answer?.content === CANCELLED)", "if (false as boolean && answer)"]],
  },
  {
    name: "retries get past the cap",
    property: "RoundCap",
    edits: [
      [
        "if (c.toolRoundsThisTurn > MAX_TOOL_ROUNDS)",
        "if (c.toolRoundsThisTurn === MAX_TOOL_ROUNDS + 1 && c.toolRoundsThisTurn++)",
      ],
    ],
  },
];

// ── Loading src/ (optionally edited) from a scratch copy with stub secrets ───────
const ROOT = join(import.meta.dirname, "..");

async function load(edits: Variant["edits"]) {
  const cache = join(ROOT, "node_modules/.cache");
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(join(cache, "verify-"));
  try {
    cpSync(join(ROOT, "src"), dir, { recursive: true, filter: (f) => !f.endsWith("secrets.ts") });
    const stub = ["API_KEY", "AUTH_TOKEN", "BASE_URL"].map((k) => `export const ANTHROPIC_${k} = "";`);
    stub[0] = 'export const ANTHROPIC_API_KEY = "stub";';
    writeFileSync(join(dir, "secrets.ts"), stub.join("\n"));
    writeFileSync(join(dir, "package.json"), '{"type":"module"}');
    const file = join(dir, "agent.ts");
    let code = readFileSync(file, "utf8");
    for (const [from, to] of [
      ["const MAX_TOOL_ROUNDS = 8;", `const MAX_TOOL_ROUNDS = ${ROUNDS};`],
      ...edits,
    ] as const) {
      assert.equal(code.split(from).length, 2, `src/agent.ts changed, update this edit: ${from}`);
      code = code.replace(from, () => to);
    }
    writeFileSync(file, code);
    const agent = (await import(pathToFileURL(file).href)) as typeof import("../src/agent.js");
    const { InMemoryStore } = (await import(
      pathToFileURL(join(dir, "store.ts")).href
    )) as typeof import("../src/store.js");
    return { agent, InMemoryStore };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ── State: what the server saved + what the app has seen ────────────────────────
interface State {
  saved: Omit<Conversation, "id">;
  sends: number; // m1..mN were sent at least once
  shown: string[][]; // call ids of each tool_calls response the app received
  minted: number; // call ids the API has used so far
}
type Request =
  | { kind: "message"; n: number; retry: boolean }
  | { kind: "results"; ids: string[]; full: boolean }
  | { kind: "state" };
interface Node {
  state: State;
  parent?: Node;
  step?: string;
}

const output = (id: string) => ({ outcome_of: id });
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

function requests(s: State): Request[] {
  const list: Request[] = [];
  if (s.sends < SENDS) list.push({ kind: "message", n: s.sends + 1, retry: false });
  for (let n = 1; n <= s.sends; n++) list.push({ kind: "message", n, retry: true }); // late ones too
  if (s.saved.messages.length === 0) return list; // the app has no conversation_id yet
  for (const ids of s.shown) {
    list.push({ kind: "results", ids, full: true });
    if (ids.length > 1) {
      list.push({ kind: "results", ids: [...ids].reverse(), full: true });
      list.push({ kind: "results", ids: ids.slice(0, 1), full: false });
      list.push({ kind: "results", ids: [ids[0]!, ids[0]!], full: false });
    }
  }
  list.push({ kind: "results", ids: [], full: false }, { kind: "results", ids: ["unknown"], full: false });
  list.push({ kind: "state" });
  return list;
}

// ── Transcript readers, independent of src/agent.ts ─────────────────────────────
type Message = Anthropic.Beta.BetaMessageParam;
const blocks = (m: Message | undefined) => (Array.isArray(m?.content) ? m.content : []);
const callIds = (m: Message | undefined) =>
  m?.role === "assistant" ? blocks(m).flatMap((b) => (b.type === "tool_use" ? [b.id] : [])) : [];
const resultIds = (m: Message | undefined) =>
  m?.role === "user" ? blocks(m).flatMap((b) => (b.type === "tool_result" ? [b.tool_use_id] : [])) : [];

function resultsMatchCalls(messages: Message[]) {
  if (messages[0]?.role !== "user" || messages.at(-1)?.role !== "user") return false;
  return messages.every((m, i) => {
    if (m.role !== "user") return true;
    const calls = callIds(messages[i - 1]);
    const results = resultIds(m);
    const first = blocks(m).slice(0, results.length);
    return (
      same(calls, results) && new Set(results).size === results.length && first.every((b) => b.type === "tool_result")
    );
  });
}

function assistantTurnsSinceSend(messages: Message[]) {
  const send = messages.map((m) => m.role === "user" && blocks(m).some((b) => b.type === "text")).lastIndexOf(true);
  return messages.slice(send + 1).filter((m) => m.role === "assistant").length;
}

// ── The search: breadth first, so the first violation is a shortest one ─────────
async function check(edits: Variant["edits"], stopAt?: Property) {
  const { agent, InMemoryStore } = await load(edits);
  const found = new Map<Property, { count: number; trace: string[] }>();
  let transitions = 0;

  async function step(node: Node, req: Request, outcome: (typeof OUTCOMES)[number]) {
    const before = node.state;
    const broken = new Set<Property>();
    let apiCalls = 0;
    let rejected = false;
    let minted = before.minted;
    mockCreate((params) => {
      apiCalls++;
      if (!resultsMatchCalls(params.messages)) broken.add("ResultsMatchCalls");
      if (params.messages.some((m) => m.content?.length === 0)) {
        broken.add("NoEmptyTurn");
        rejected = true;
        throw new Anthropic.APIConnectionError({ message: "stands in for a 400, handled the same way but logged" });
      }
      if (outcome === "crash") throw new Error("crash"); // process died or save failed: 500, nothing saved
      if (outcome === "API error") throw new Anthropic.APIConnectionError({ message: "down" });
      const n = outcome === "text" ? 0 : outcome === "2 calls" ? 2 : 1;
      const content = Array.from({ length: n }, () => ({
        type: "tool_use",
        id: `call${++minted}`,
        name: "log_water",
        input: {},
      }));
      if (n === 0) return { stop_reason: "end_turn", content: [{ type: "text", text: "ok" }] };
      return { stop_reason: outcome === "cut off" ? "max_tokens" : "tool_use", content };
    });

    // Seed a real store with the saved state, then send the request to the real handler.
    const store = new InMemoryStore();
    const exists = before.saved.messages.length > 0;
    const id = exists
      ? await store.withConversation(null, (c) => Promise.resolve(Object.assign(c, structuredClone(before.saved)).id))
      : null;
    let reply: ChatResponse | undefined;
    let status = 200;
    try {
      if (req.kind === "message") {
        const context = { today: "2026-12-07", weekday: "Monday", time_zone: "UTC" };
        const body = { conversation_id: id, message_id: `m${req.n}`, text: `text of m${req.n}`, context };
        reply = await agent.handleMessage(store, body);
      } else if (req.kind === "results") {
        const results = req.ids.map((call_id) => ({ call_id, outcome: "ok" as const, output: output(call_id) }));
        reply = await agent.handleToolResults(store, { conversation_id: id!, results });
      } else reply = await agent.handleState(store, id!);
    } catch (err) {
      status = err instanceof agent.ConflictError ? 409 : 500;
      if (err instanceof agent.ConflictError) reply = err.current;
      else if (!(err instanceof Error && err.message === "crash")) throw err; // the checker's or the code's own bug
    }
    assert.ok(apiCalls <= 1, "a request made more than one API call");

    let saved = before.saved;
    const savedId = id ?? reply?.conversation_id;
    if (savedId) {
      saved = await store.withConversation(savedId, ({ id: _, ...rest }) => Promise.resolve(structuredClone(rest)));
    }
    const shownNow = reply?.status === "tool_calls" ? reply.tool_calls.map((c) => c.call_id) : undefined;

    if (shownNow && !same(shownNow, callIds(saved.messages.at(-1)))) broken.add("CallsAreStored");
    const texts = saved.messages.flatMap(blocks).flatMap((b) => (b.type === "text" ? [b.text] : []));
    if (req.kind === "message" && texts.filter((t) => t === `text of m${req.n}`).length > 1)
      broken.add("SendTakenOnce");
    if (req.kind === "results" && req.full && status === 200) {
      const held = new Map(
        saved.messages.flatMap(blocks).flatMap((b) => (b.type === "tool_result" ? [[b.tool_use_id, b.content]] : [])),
      );
      if (req.ids.some((i) => held.get(i) !== JSON.stringify(output(i)))) broken.add("OutcomeKept");
    }
    if (saved !== before.saved && saved.messages.length > before.saved.messages.length)
      if (assistantTurnsSinceSend(saved.messages) > 1 + ROUNDS) broken.add("RoundCap");

    const sent =
      req.kind === "message"
        ? `POST /chat/messages m${req.n}${req.retry ? " (same message_id again)" : ""}`
        : req.kind === "results"
          ? `POST /chat/tool-results [${req.ids.join(", ")}]`
          : "GET /chat/state";
    const got = shownNow ? `tool_calls [${shownNow.join(", ")}]` : (reply?.status ?? "internal error");
    const next: Node = {
      parent: node,
      step: `${sent} → ${apiCalls ? `API: ${rejected ? "400" : outcome}` : "no API call"} → ${status} ${got}`,
      state: {
        saved,
        sends: req.kind === "message" ? Math.max(before.sends, req.n) : before.sends,
        shown:
          shownNow && !before.shown.some((ids) => same(ids, shownNow)) ? [...before.shown, shownNow] : before.shown,
        minted,
      },
    };
    transitions++;
    for (const p of broken) {
      const f = found.get(p);
      if (f) f.count++;
      else {
        const trace: string[] = [];
        for (let n: Node | undefined = next; n?.step; n = n.parent) trace.unshift(n.step);
        found.set(p, { count: 1, trace });
      }
    }
    return { next, usedApi: apiCalls > 0 && !rejected };
  }

  const empty: State = {
    saved: { messages: [], messageIds: [], toolRoundsThisTurn: 0 },
    sends: 0,
    shown: [],
    minted: 0,
  };
  const keyOf = (s: State) => createHash("sha1").update(JSON.stringify(s)).digest("base64");
  const seen = new Set([keyOf(empty)]);
  let frontier: Node[] = [{ state: empty }];
  for (let d = 0; d < DEPTH; d++) {
    const nextFrontier: Node[] = [];
    for (const node of frontier) {
      if (stopAt && found.has(stopAt)) return { found, transitions, states: seen.size };
      await new Promise(setImmediate); // let Node settle its rejection bookkeeping, or memory grows
      for (const req of requests(node.state)) {
        for (const outcome of OUTCOMES) {
          const { next, usedApi } = await step(node, req, outcome);
          const key = keyOf(next.state);
          if (d + 1 < DEPTH && !seen.has(key)) {
            seen.add(key);
            nextFrontier.push(next);
          }
          if (!usedApi) break; // the outcome didn't matter
        }
      }
    }
    frontier = nextFrontier;
  }
  return { found, transitions, states: seen.size };
}

// ── Report ──────────────────────────────────────────────────────────────────────
let ok = true;
const names = Object.keys(PROPERTIES) as Property[];

if (process.argv.includes("--variants")) {
  for (const v of VARIANTS) {
    const caught = (await check(v.edits, v.property)).found.has(v.property);
    if (!caught) ok = false;
    console.log(`${caught ? "caught" : "MISSED"} ${v.property}: ${v.name}`);
  }
} else {
  const { found, transitions, states } = await check([]);
  for (const p of names) {
    const f = found.get(p);
    const known = KNOWN[p] ?? 0;
    const expected = (f?.count ?? 0) === known;
    if (!expected) ok = false;
    const note = expected ? (f ? " (known finding)" : "") : ` (CHANGED: ${known} violations recorded in KNOWN)`;
    console.log(`${f ? "FAIL" : "PASS"} ${p}${note}: ${PROPERTIES[p]}`);
    if (f)
      console.log(`     ${f.count} violations. Shortest:\n${f.trace.map((t, i) => `     ${i + 1}. ${t}`).join("\n")}`);
  }
  console.log(`${transitions} requests checked from ${states} states, up to ${DEPTH} requests deep`);
}
process.exitCode = ok ? 0 : 1;
