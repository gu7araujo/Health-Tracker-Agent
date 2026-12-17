import { randomUUID } from "node:crypto";
import type pg from "pg";
import { NotFoundError, type Conversation, type ConversationStore } from "./store.js";

export class BusyError extends Error {}

type Row = { id: string; messages: Conversation["messages"]; last_message_id: string | null; tool_rounds: number };

const LEASE_SECONDS = 300; // ≥ the platform's request timeout, so a live request never loses its lease

/** One instance per request: `owner` is the authenticated principal. */
export class PostgresStore implements ConversationStore {
  constructor(
    private readonly pool: pg.Pool,
    private readonly owner: string,
  ) {}

  async withConversation<T>(id: string | null, fn: (c: Conversation) => Promise<T>): Promise<T> {
    const token = randomUUID(); // this request's lease
    const convo = id === null ? await this.create(token) : await this.acquire(id, token);
    try {
      const result = await fn(convo);
      const saved = await this.pool.query(
        `UPDATE conversations
            SET messages = $3, last_message_id = $4, tool_rounds = $5,
                lease_token = NULL, lease_until = NULL, updated_at = now()
          WHERE id = $1 AND lease_token = $2`, // fencing: only the lease holder may save
        [convo.id, token, JSON.stringify(convo.messages), convo.lastMessageId, convo.toolRoundsThisTurn],
      );
      if (saved.rowCount !== 1) throw new Error(`Lost the lease on ${convo.id}`);
      return result;
    } catch (err) {
      // A failed fn leaves the stored copy untouched; just release the lease.
      await this.pool.query(
        `UPDATE conversations SET lease_token = NULL, lease_until = NULL WHERE id = $1 AND lease_token = $2`,
        [convo.id, token],
      );
      throw err;
    }
  }

  private async acquire(id: string, token: string): Promise<Conversation> {
    for (let attempt = 0; attempt < 20; attempt++) {
      const { rows } = await this.pool.query<Row>(
        `UPDATE conversations
            SET lease_token = $3, lease_until = now() + make_interval(secs => $4)
          WHERE id = $1 AND owner = $2
            AND (lease_until IS NULL OR lease_until < now())
        RETURNING id, messages, last_message_id, tool_rounds`,
        [id, this.owner, token, LEASE_SECONDS],
      );
      const row = rows[0];
      if (row) {
        return {
          id: row.id,
          messages: row.messages,
          lastMessageId: row.last_message_id,
          toolRoundsThisTurn: row.tool_rounds,
        };
      }
      const exists = await this.pool.query(`SELECT 1 FROM conversations WHERE id = $1 AND owner = $2`, [
        id,
        this.owner,
      ]);
      if (exists.rowCount === 0) throw new NotFoundError(`No conversation ${id}`); // also: someone else's id
      await new Promise((r) => setTimeout(r, 250)); // busy: another request holds the lease
    }
    throw new BusyError(id); // → 409; the app retries with GET /chat/state
  }

  private async create(token: string): Promise<Conversation> {
    const id = randomUUID();
    await this.pool.query(
      `INSERT INTO conversations (id, owner, messages, lease_token, lease_until)
       VALUES ($1, $2, '[]', $3, now() + make_interval(secs => $4))`,
      [id, this.owner, token, LEASE_SECONDS],
    );
    return { id, messages: [], lastMessageId: null, toolRoundsThisTurn: 0 };
  }
}
