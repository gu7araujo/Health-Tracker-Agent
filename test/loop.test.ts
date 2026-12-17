// Mocked run of "log 2 glasses of water": no network, no API key, no cost.
import assert from "node:assert/strict";
import { Messages } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { handleMessage, handleState, handleToolResults, ConflictError } from "../src/agent.js";
import { InMemoryStore } from "../src/store.js";

const calls: any[] = [];
const replies: any[] = [
  { stop_reason: "tool_use", content: [
    { type: "thinking", thinking: "", signature: "sig1" },
    { type: "tool_use", id: "toolu_A", name: "log_water", input: { date: "2026-12-07", milliliters: 500 } } ] },
  { stop_reason: "end_turn", content: [{ type: "text", text: "Done! You're at 1.25 L today." }] },
];
(Messages.prototype as any).create = async function (params: any) {
  calls.push(structuredClone(params));
  return { id: "msg", type: "message", role: "assistant", model: params.model, usage: {}, ...replies.shift() };
};

const store = new InMemoryStore();
const ctx = { today: "2026-12-07", weekday: "Monday", time_zone: "America/Sao_Paulo" };

const r1 = await handleMessage(store, { conversation_id: null, message_id: "m1", text: "log 2 glasses of water", context: ctx });
assert.equal(r1.status, "tool_calls");
const id = r1.conversation_id;
if (r1.status !== "tool_calls") throw 0;
assert.equal(r1.tool_calls[0]!.requires_confirmation, true);

// Retry of the same Send: no new API call.
const r1b = await handleMessage(store, { conversation_id: id, message_id: "m1", text: "log 2 glasses of water", context: ctx });
assert.equal(r1b.status, "tool_calls"); assert.equal(calls.length, 1);

const results = { conversation_id: id, results: [{ call_id: "toolu_A", outcome: "ok" as const, output: { water_liters: 1.25 } }] };
const r2 = await handleToolResults(store, results);
assert.deepEqual(r2, { conversation_id: id, status: "done", reply: "Done! You're at 1.25 L today." });

// Second call carried 3 messages, thinking block verbatim, same system/tools.
assert.equal(calls[1].messages.length, 3);
assert.equal(calls[1].messages[1].content[0].signature, "sig1");
assert.equal(calls[1].system, calls[0].system);
assert.equal(calls[1].fallbacks, "default");

// Retry of the results POST: no new call, same reply.
const r2b = await handleToolResults(store, results);
assert.equal(r2b.status, "done"); assert.equal(calls.length, 2);

// Results for unknown ids: 409.
await assert.rejects(handleToolResults(store, { conversation_id: id, results: [{ call_id: "toolu_X", outcome: "declined" }] }), ConflictError);

const r3 = await handleState(store, id);
assert.equal(r3.status, "done"); assert.equal(calls.length, 2);
console.log("ok: 2 API calls, retries were no-ops, transcript", calls[1].messages.map((m: any) => m.role).join(" → "));
