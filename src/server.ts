// Minimal HTTP server for the contract, on node:http (no framework).
// Not authenticated yet: required before shipping (docs/plan.md).
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { ConflictError, handleMessage, handleState, handleToolResults } from "./agent.js";
import type { ChatResponse, PostMessageBody, PostToolResultsBody } from "./contract.js";
import { InMemoryStore, NotFoundError } from "./store.js";

const PORT = Number(process.env.PORT ?? 8787);
const store = new InMemoryStore();

async function readJson<T>(req: IncomingMessage): Promise<T> {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw) as T;
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

/** Streams text deltas as SSE when the app asks for it; the final event is the normal response. */
async function run(
  req: IncomingMessage,
  res: ServerResponse,
  work: (onText?: (d: string) => void) => Promise<ChatResponse>,
) {
  if (req.headers.accept !== "text/event-stream") return sendJson(res, 200, await work());
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  const result = await work((delta) => res.write(`event: text\ndata: ${JSON.stringify({ delta })}\n\n`));
  res.end(`event: result\ndata: ${JSON.stringify(result)}\n\n`);
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  try {
    if (req.method === "POST" && url.pathname === "/chat/messages") {
      const body = await readJson<PostMessageBody>(req);
      return await run(req, res, (onText) => handleMessage(store, body, onText));
    }
    if (req.method === "POST" && url.pathname === "/chat/tool-results") {
      const body = await readJson<PostToolResultsBody>(req);
      return await run(req, res, (onText) => handleToolResults(store, body, onText));
    }
    if (req.method === "GET" && url.pathname === "/chat/state") {
      return sendJson(res, 200, await handleState(store, url.searchParams.get("conversation_id") ?? ""));
    }
    sendJson(res, 404, { error: "not found" });
  } catch (err) {
    if (err instanceof NotFoundError) return sendJson(res, 404, { error: err.message });
    if (err instanceof ConflictError) return sendJson(res, 409, err.current);
    console.error(err);
    if (!res.headersSent) sendJson(res, 500, { error: "internal error" });
    else res.end();
  }
}

createServer((req, res) => void handle(req, res)).listen(PORT, () =>
  console.log(`Health-Tracker agent back-end on http://localhost:${PORT}`),
);
