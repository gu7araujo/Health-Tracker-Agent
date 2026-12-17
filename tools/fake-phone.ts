// A fake iPhone app for trying the back-end from the terminal: you chat, it runs the tools on an
// in-memory copy of the health log, and asks you to confirm every write, like the real confirm card.
// Usage: npm run dev   (in one terminal)   then   npm run phone   (in another)
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import type { ChatResponse, ToolOutcome } from "../src/contract.js";
import { Phone } from "./phone.js";

const BASE = process.env.BACKEND_URL ?? "http://localhost:8787";
const rl = createInterface({ input: process.stdin, output: process.stdout });

// ── The "phone's" data: yesterday already has something logged ─────────────────
const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local time
const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString("en-CA");
const phone = new Phone([
  {
    date: yesterday,
    water_liters: 1.75,
    mood: "good",
    workouts: [],
    meals: [
      { id: randomUUID().toUpperCase(), items: ["eggs", "toast"], size: "small", satisfaction: "fifty" },
      { id: randomUUID().toUpperCase(), items: ["rice", "beans", "chicken"], size: "medium", satisfaction: "eighty" },
    ],
  },
]);

// ── The app's loop: send, run tool rounds, show the reply ──────────────────────
async function post(path: string, body: unknown) {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await res.json()) as ChatResponse;
}

let conversationId: string | null = null;
console.log(`Fake phone → ${BASE}. Today is ${today}. Empty line quits.\n`);
for (;;) {
  const text = (await rl.question("you › ")).trim();
  if (!text) break;
  let response = await post("/chat/messages", {
    conversation_id: conversationId,
    message_id: randomUUID(),
    text,
    context: {
      today,
      weekday: new Date().toLocaleDateString("en-US", { weekday: "long" }),
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  });
  conversationId = response.conversation_id;

  while (response.status === "tool_calls") {
    const results: ToolOutcome[] = [];
    for (const call of response.tool_calls) {
      console.log(`  ⚙ ${call.name} ${JSON.stringify(call.input)}`);
      if (call.requires_confirmation) {
        const answer = (await rl.question("  Confirm this change? [y/n] ")).trim().toLowerCase();
        if (answer !== "y") {
          results.push({ call_id: call.call_id, outcome: "declined" });
          continue;
        }
      }
      results.push(phone.run(call));
    }
    response = await post("/chat/tool-results", { conversation_id: conversationId, results });
  }
  console.log(response.status === "done" ? `claude › ${response.reply}\n` : `⚠ ${response.message}\n`);
}
rl.close();
