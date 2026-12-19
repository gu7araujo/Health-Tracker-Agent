import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";

/** Everything the back-end keeps per conversation. No separate state field. */
export interface Conversation {
  id: string;
  messages: Anthropic.Beta.BetaMessageParam[]; // the exact transcript sent to the API
  messageIds: string[]; // every message_id taken, so a late retry is recognized
  toolRoundsThisTurn: number;
}

export class NotFoundError extends Error {}

export interface ConversationStore {
  /**
   * Runs `fn` with exclusive access to one conversation (null = create one),
   * then saves whatever `fn` left in it. One request per conversation at a time.
   */
  withConversation<T>(id: string | null, fn: (c: Conversation) => Promise<T>): Promise<T>;
}

/** Dev-only store: in memory, lost on restart. Swap for Redis/Postgres/DynamoDB behind the same interface. */
export class InMemoryStore implements ConversationStore {
  private conversations = new Map<string, Conversation>();
  private locks = new Map<string, Promise<unknown>>();

  async withConversation<T>(id: string | null, fn: (c: Conversation) => Promise<T>): Promise<T> {
    const key = id ?? randomUUID();
    const previous = this.locks.get(key) ?? Promise.resolve();
    const run = previous
      .catch(() => {})
      .then(async () => {
        let convo = this.conversations.get(key);
        if (!convo) {
          if (id !== null) throw new NotFoundError(`No conversation ${id}`);
          convo = { id: key, messages: [], messageIds: [], toolRoundsThisTurn: 0 };
        }
        const draft = structuredClone(convo); // a failed fn leaves the stored copy untouched
        const result = await fn(draft);
        this.conversations.set(key, draft);
        return result;
      });
    this.locks.set(key, run);
    return run;
  }
}
