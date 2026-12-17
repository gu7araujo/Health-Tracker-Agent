// Runs one case end to end: the real agent.ts, a scripted phone, and a tap on the API call that records everything.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { Messages } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { handleMessage, handleToolResults } from "../src/agent.js";
import type { ToolOutcome } from "../src/contract.js";
import { InMemoryStore } from "../src/store.js";
import { Phone, type Day } from "../tools/phone.js";
import { CONTEXT, WEEK, type Case } from "./cases.js";
import type { Variant } from "./variants.js";

export interface CallRecord {
  name: string;
  input: unknown;
  requires_confirmation: boolean;
  outcome: ToolOutcome["outcome"];
  result: unknown;
}
export interface TurnRecord {
  user: string;
  calls: CallRecord[];
  status: "done" | "error";
  reply: string;
  days: Day[];
}
type Usage = {
  model: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  };
};
export interface Trial {
  seed: Day[];
  turns: TurnRecord[];
  transcript: Anthropic.Beta.BetaMessageParam[]; // exactly what the API saw, plus its last answer
  asked: string; // model requested; compare with usage[].model, the one that answered
  usage: Usage[];
  judgeUsage: Usage[];
  stopReasons: (string | null)[];
  ms: number;
  apiError?: string; // the plumbing failed: not the agent's fault, so never scored
}

// ── The tap: agent.ts stays untouched and runs its real request ─────────────────
const current = new AsyncLocalStorage<{ trial: Trial; variant: Variant }>();

type Params = Anthropic.Beta.MessageCreateParamsNonStreaming;
type Create = (this: Messages, params: Params, options?: unknown) => Promise<Anthropic.Beta.BetaMessage>;

export function tapApi() {
  const proto = Messages.prototype as unknown as { create: Create }; // only the non-streaming form agent.ts uses
  const create = proto.create;
  proto.create = async function (params, options) {
    const ctx = current.getStore();
    if (!ctx) return create.call(this, params, options);
    const sent = { ...params, ...ctx.variant }; // a variant swaps system, tools, model…
    ctx.trial.asked = sent.model;
    try {
      const message = await create.call(this, sent, options);
      ctx.trial.usage.push({ model: message.model, usage: message.usage });
      ctx.trial.stopReasons.push(message.stop_reason);
      ctx.trial.transcript = structuredClone([
        ...sent.messages,
        { role: "assistant" as const, content: message.content },
      ]);
      return message;
    } catch (err) {
      ctx.trial.apiError = String(err);
      throw err;
    }
  };
}

// ── One trial = one case, once, from a clean phone and an empty conversation ────
export async function runCase(c: Case, variant: Variant) {
  const seed = c.seed ?? WEEK;
  const trial: Trial = {
    seed,
    turns: [],
    transcript: [],
    asked: "",
    usage: [],
    judgeUsage: [],
    stopReasons: [],
    ms: 0,
  };
  const started = Date.now();

  await current
    .run({ trial, variant }, async () => {
      const store = new InMemoryStore();
      const phone = new Phone(seed);
      let conversation_id: string | null = null;

      for (const turn of c.turns) {
        const calls: CallRecord[] = [];
        let res = await handleMessage(store, {
          conversation_id,
          message_id: randomUUID(),
          text: turn.user,
          context: CONTEXT,
        });
        conversation_id = res.conversation_id;

        while (res.status === "tool_calls") {
          const results = res.tool_calls.map((call) => {
            const declined = call.requires_confirmation && turn.tap === "decline";
            const result: ToolOutcome = declined ? { call_id: call.call_id, outcome: "declined" } : phone.run(call);
            const { name, input, requires_confirmation } = call;
            calls.push({
              name,
              input,
              requires_confirmation,
              outcome: result.outcome,
              result: result.outcome === "ok" ? result.output : result.outcome === "error" ? result.message : null,
            });
            return result;
          });
          res = await handleToolResults(store, { conversation_id, results });
        }

        trial.turns.push({
          user: turn.user,
          calls,
          status: res.status,
          reply: res.status === "done" ? res.reply : res.message,
          days: phone.snapshot(),
        });
        if (res.status === "error") break;
      }
    })
    .catch((err) => {
      trial.apiError ??= `crash: ${err}`;
    }); // one broken trial must not end the run
  trial.ms = Date.now() - started;
  return trial;
}
