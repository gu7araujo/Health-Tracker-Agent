import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert";
import type pg from "pg";
import { PostgresStore } from "../src/store-postgres.js";
import { NotFoundError } from "../src/store.js";

const db = new PGlite();
await db.exec(`CREATE TABLE conversations (
  id text PRIMARY KEY, owner text NOT NULL, messages jsonb NOT NULL,
  message_ids jsonb NOT NULL DEFAULT '[]', tool_rounds int NOT NULL DEFAULT 0,
  lease_token text, lease_until timestamptz, updated_at timestamptz NOT NULL DEFAULT now());`);
const pool = {
  query: async (q: string, p: unknown[]) => {
    const r = await db.query(q, p);
    return { rows: r.rows, rowCount: r.rows.length || (r.affectedRows ?? 0) };
  },
} as unknown as pg.Pool;

const alice = new PostgresStore(pool, "alice");
const id = await alice.withConversation(null, (c) => {
  c.messages.push({ role: "user", content: "hi" });
  c.messageIds.push("m1");
  return Promise.resolve(c.id);
});

// Two concurrent requests on the same conversation run one after the other.
const order: string[] = [];
const slow = (tag: string) =>
  alice.withConversation(id, async (c) => {
    order.push(`${tag}:start`);
    await new Promise((r) => setTimeout(r, 300));
    c.messages.push({ role: "user", content: tag });
    order.push(`${tag}:end`);
  });
await Promise.all([slow("A"), slow("B")]);
assert.deepEqual(
  order.slice(0, 2).map((s) => s.split(":")[1]),
  ["start", "end"],
  "serialized",
);
const after = await alice.withConversation(id, (c) => Promise.resolve(c.messages.length));
assert.equal(after, 3);
assert.deepEqual(await alice.withConversation(id, (c) => Promise.resolve(c.messageIds)), ["m1"]);

// A failed fn saves nothing and releases the lease.
await assert.rejects(
  alice.withConversation(id, (c) => {
    c.messages.push({ role: "user", content: "x" });
    return Promise.reject(new Error("boom"));
  }),
);
assert.equal(await alice.withConversation(id, (c) => Promise.resolve(c.messages.length)), 3);

// Someone else's id looks like a missing one.
await assert.rejects(
  new PostgresStore(pool, "mallory").withConversation(id, () => Promise.resolve(0)),
  NotFoundError,
);
console.log("pg store OK", order.join(" "));
