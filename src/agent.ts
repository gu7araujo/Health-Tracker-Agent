import Anthropic from "@anthropic-ai/sdk";
import type { ChatContext, ChatResponse, PostMessageBody, PostToolResultsBody, ToolOutcome } from "./contract.js";
import type { Conversation, ConversationStore } from "./store.js";
import { ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ANTHROPIC_BASE_URL } from "./secrets.js";
import { SYSTEM, TOOLS, WRITE_TOOLS } from "./tools.js";

// Credentials from src/secrets.ts (local testing). Empty values fall back to the SDK's defaults:
// ANTHROPIC_BASE_URL, ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN, or an `ant auth login` profile.
// apiKey and authToken are mutually exclusive, so pass at most one.
// The SDK already retries 408/409/429/5xx/529 with backoff.
export const client = new Anthropic({
  baseURL: ANTHROPIC_BASE_URL || undefined,
  ...(ANTHROPIC_AUTH_TOKEN ? { authToken: ANTHROPIC_AUTH_TOKEN } : { apiKey: ANTHROPIC_API_KEY || undefined }),
  maxRetries: 3,
});

export const MODEL = "claude-sonnet-5";
const MAX_TOOL_ROUNDS = 8;
const DECLINED = "The user declined this change. Do not retry unless they ask.";
const CANCELLED = "Cancelled: the user moved on.";

type Block = Anthropic.Beta.BetaContentBlockParam;
type ToolUse = Anthropic.Beta.BetaToolUseBlockParam;

// ── State is read off the transcript's tail ─────────────────────────────────────
type State = { kind: "needs_api_call" } | { kind: "awaiting"; calls: ToolUse[] } | { kind: "idle"; reply: string };

function blocksOf(m: Anthropic.Beta.BetaMessageParam): Block[] {
  if (m.role === "system") return []; // we never send mid-conversation system messages
  return typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content;
}

function state(c: Conversation): State {
  const last = c.messages.at(-1);
  if (!last || last.role !== "assistant") return { kind: "needs_api_call" };
  const blocks = blocksOf(last);
  const calls = blocks.filter((b): b is ToolUse => b.type === "tool_use");
  if (calls.length > 0) return { kind: "awaiting", calls };
  const reply = blocks.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
  return { kind: "idle", reply };
}

// ── The only place the API is called ────────────────────────────────────────────
async function callClaude(c: Conversation, onText?: (delta: string) => void) {
  const params = {
    model: MODEL,
    max_tokens: onText ? 64000 : 16000, // thinking counts against it
    thinking: { type: "adaptive" }, // always on for this model; "disabled" is a 400
    output_config: { effort: "medium" }, // this model's default; "low" for snappier chat
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // a classifier refusal is retried on Anthropic's recommended model
    system: SYSTEM, // byte-identical on every call
    tools: TOOLS, // byte-identical on every call
    messages: c.messages,
  } satisfies Anthropic.Beta.MessageCreateParamsNonStreaming;

  if (!onText) return client.beta.messages.create(params);
  const stream = client.beta.messages.stream(params);
  stream.on("text", onText); // forward deltas; tool calls still go out only at the end
  return stream.finalMessage();
}

async function respond(c: Conversation, onText?: (delta: string) => void): Promise<ChatResponse> {
  const id = c.id;
  if (state(c).kind === "needs_api_call") {
    // Checked here, not where results arrive, so a retry can't get past the cap.
    if (c.toolRoundsThisTurn > MAX_TOOL_ROUNDS) {
      return { conversation_id: id, status: "error", message: "That took too many steps. Try a simpler request." };
    }
    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await callClaude(c, onText);
    } catch (err) {
      // After the SDK's own retries. Nothing appended: state stays "needs an API call",
      // so GET /chat/state retries. Most specific class first.
      if (err instanceof Anthropic.RateLimitError)
        return { conversation_id: id, status: "error", message: "Busy right now. Try again in a moment." };
      if (err instanceof Anthropic.APIConnectionError)
        return { conversation_id: id, status: "error", message: "Couldn't reach the assistant. Try again." };
      if (err instanceof Anthropic.APIError) {
        console.error(`Messages API ${err.status ?? "stream"} ${err.type ?? ""}: ${err.message}`);
        return { conversation_id: id, status: "error", message: "Something went wrong. Try again." };
      }
      throw err;
    }
    if (message.stop_reason === "max_tokens" || message.stop_reason === "refusal") {
      // Never run tool calls from a cut-off or declined turn. Append nothing.
      return { conversation_id: id, status: "error", message: "I can't help with that one. Try rephrasing." };
    }
    c.messages.push({ role: "assistant", content: message.content }); // verbatim: thinking, fallback blocks, all of it
  }

  const s = state(c);
  switch (s.kind) {
    case "awaiting":
      return {
        conversation_id: id,
        status: "tool_calls",
        tool_calls: s.calls.map((call) => ({
          call_id: call.id,
          name: call.name,
          input: call.input,
          requires_confirmation: WRITE_TOOLS.has(call.name), // the policy lives here
        })),
      };
    case "idle":
      return { conversation_id: id, status: "done", reply: s.reply };
    case "needs_api_call":
      throw new Error("unreachable: an assistant turn was just appended");
  }
}

// ── Endpoint handlers ───────────────────────────────────────────────────────────
const contextBlock = (ctx: ChatContext): Block => ({
  type: "text",
  text: `<context>today=${ctx.today} (${ctx.weekday}), time_zone=${ctx.time_zone}</context>`,
});

export function handleMessage(store: ConversationStore, body: PostMessageBody, onText?: (d: string) => void) {
  return store.withConversation(body.conversation_id, async (c): Promise<ChatResponse> => {
    if (c.messageIds.includes(body.message_id)) return respond(c, onText); // a retry, maybe a late one: already taken

    const s = state(c);
    const blocks: Block[] = [];
    if (s.kind === "awaiting") {
      // Every tool_use needs a result, and results come first.
      for (const call of s.calls) blocks.push({ type: "tool_result", tool_use_id: call.id, content: CANCELLED });
    }
    blocks.push(contextBlock(body.context), { type: "text", text: body.text });

    const last = c.messages.at(-1);
    if (s.kind === "needs_api_call" && last?.role === "user") {
      last.content = [...blocksOf(last), ...blocks]; // that trailing user turn never got an answer
    } else {
      c.messages.push({ role: "user", content: blocks });
    }
    c.messageIds.push(body.message_id);
    c.toolRoundsThisTurn = 0;
    return respond(c, onText);
  });
}

export class ConflictError extends Error {
  constructor(public readonly current: ChatResponse) {
    super("Tool results don't match the pending calls");
  }
}

function toToolResult(r: ToolOutcome): Anthropic.Beta.BetaToolResultBlockParam {
  switch (r.outcome) {
    case "ok":
      return { type: "tool_result", tool_use_id: r.call_id, content: JSON.stringify(r.output) };
    case "error":
      return { type: "tool_result", tool_use_id: r.call_id, content: r.message, is_error: true };
    case "declined":
      return { type: "tool_result", tool_use_id: r.call_id, content: DECLINED }; // not an error
  }
}

const answersOf = (c: Conversation) =>
  new Map(
    c.messages
      .filter((m) => m.role === "user")
      .flatMap(blocksOf)
      .flatMap((b) => (b.type === "tool_result" ? [[b.tool_use_id, b] as const] : [])),
  );

export function handleToolResults(store: ConversationStore, body: PostToolResultsBody, onText?: (d: string) => void) {
  return store.withConversation(body.conversation_id, async (c): Promise<ChatResponse> => {
    const s = state(c);
    const ids = body.results.map((r) => r.call_id);
    const pending = s.kind === "awaiting" ? s.calls.map((call) => call.id) : [];
    const matches = ids.length > 0 && pending.length === ids.length && pending.every((p) => ids.includes(p));

    if (!matches) {
      const answers = answersOf(c);
      if (ids.length > 0 && ids.every((i) => answers.has(i))) {
        // A retry. Or the user moved on while the app ran the call: the real outcome replaces "cancelled".
        for (const r of body.results) {
          const answer = answers.get(r.call_id);
          if (answer?.content === CANCELLED) Object.assign(answer, toToolResult(r));
        }
        return respond(c, onText);
      }
      // Throwing discards the draft, so don't call the API here: its tool calls would never be saved.
      throw new ConflictError(
        s.kind === "needs_api_call"
          ? { conversation_id: c.id, status: "error", message: "Something went wrong. Try again." }
          : await respond(c),
      );
    }

    const byId = new Map(body.results.map((r) => [r.call_id, r]));
    c.messages.push({ role: "user", content: pending.map((p) => toToolResult(byId.get(p)!)) }); // call order
    c.toolRoundsThisTurn++;
    return respond(c, onText);
  });
}

export function handleState(store: ConversationStore, conversationId: string) {
  return store.withConversation(conversationId, (c) => respond(c));
}
