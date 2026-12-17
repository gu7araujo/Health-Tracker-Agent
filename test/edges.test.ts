// Mocked edge cases: user moves on while a card shows; API overloaded then retried.
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { Messages } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { handleMessage, handleState } from "../src/agent.js";
import { InMemoryStore } from "../src/store.js";

const calls: any[] = [];
const script: Array<() => any> = [
  () => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_A", name: "log_water", input: { date: "2026-12-07", milliliters: 500 } }] }),
  () => { throw new Anthropic.APIError(529, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, "Overloaded", new Headers()); },
  () => ({ stop_reason: "end_turn", content: [{ type: "text", text: "OK, 750 mL instead?" }] }),
];
(Messages.prototype as any).create = async function (params: any) {
  calls.push(structuredClone(params));
  return { id: "msg", type: "message", role: "assistant", model: params.model, usage: {}, ...script.shift()!() };
};

const store = new InMemoryStore();
const ctx = { today: "2026-12-07", weekday: "Monday", time_zone: "America/Sao_Paulo" };
const r1 = await handleMessage(store, { conversation_id: null, message_id: "m1", text: "log 2 glasses", context: ctx });
const id = r1.conversation_id;

const r2 = await handleMessage(store, { conversation_id: id, message_id: "m2", text: "actually 3", context: ctx });
assert.equal(r2.status, "error"); // 529 after retries
const sent = calls[1].messages.at(-1).content;
assert.deepEqual(sent.map((b: any) => b.type), ["tool_result", "text", "text"]);
assert.equal(sent[0].content, "Cancelled: the user moved on.");

const r3 = await handleState(store, id); // Retry button
assert.equal(r3.status, "done"); assert.equal(calls.length, 3);
assert.equal(calls[2].messages.length, 3); // nothing duplicated by the failed attempt
console.log("ok: cancelled result first, failed call left state as needs-an-API-call, retry succeeded");
