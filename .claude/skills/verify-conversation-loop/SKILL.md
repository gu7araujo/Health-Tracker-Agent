---
name: verify-conversation-loop
description: "Exhaustively check the chat agent's conversation loop: tool_use/tool_result pairing, retries, conflicts, cancelled calls and the tool-round cap. Use before and after any change to src/agent.ts, src/store.ts, or the retry rules in src/contract.ts, and when debugging a 409, a duplicated message, a stuck conversation or a lost tool outcome."
---

# Verify the conversation loop

```bash
npx tsx test/verify-conversation.ts             # the check, ~5 s
npx tsx test/verify-conversation.ts --variants  # proves each property can fail, ~2 s
```

`npm run verify` is short for the first command; `npm run verify -- --variants` for the second.

Free: the API is mocked, so no key is needed. `npm ci` pins the tools. There is no separate verifier to install.

The checker runs the real `handleMessage`, `handleToolResults` and `handleState` on the real `InMemoryStore`. It tries every order of requests, and every API outcome for each, and checks the properties after each request. It is breadth first, so each counterexample is a shortest one.

## Does my change need this?

| Code                                                                                                                             | Covered by       |
| -------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `src/agent.ts`: `state`, `respond`, `handleMessage`, `handleToolResults`, `handleState`, `answersOf`, `toToolResult` (`ok` only) | all properties   |
| `src/store.ts`: `InMemoryStore.withConversation` (saves on success, discards when the handler throws)                            | `CallsAreStored` |

Last confirmed against commit `a9ee271`, which has these file versions:

```bash
git hash-object src/agent.ts src/store.ts src/contract.ts
# 2a456916aba0a78dfc37f946cf52c0cdc9e46818
# 4bee05076a6d25011ee485d1724b20cc2e393d59
# e6570169be525255ce0c5163df060316b16a4e6a
```

A different hash means the covered code changed since then. Run the check, and follow "After an intended change".

## Properties

All pass today.

| Property                                                                                                           | Harm when it breaks                                                                  |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `ResultsMatchCalls`: every transcript sent to the API answers each `tool_use` exactly once, first in the next turn | The API rejects the transcript on every retry, so the conversation is dead           |
| `NoEmptyTurn`: no transcript has an empty turn                                                                     | Same                                                                                 |
| `CallsAreStored`: every tool call shown to the app is pending in the saved transcript                              | The app runs a write whose result the server then refuses, so it can be logged twice |
| `SendTakenOnce`: one `message_id` enters the transcript at most once                                               | A late retry repeats "log 2 glasses"                                                 |
| `OutcomeKept`: an accepted tool outcome is in the transcript                                                       | Claude believes a logged change was cancelled, and may log it again                  |
| `RoundCap`: one Send gets at most 1 + `MAX_TOOL_ROUNDS` assistant turns                                            | Unbounded billed calls                                                               |

## Why the code looks like this

The check found these bugs, now fixed. Do not simplify the fixes away:

- **Empty results** never match, even when no call is pending. Otherwise they append an empty user turn.
- **A conflict never calls the API.** Throwing `ConflictError` discards the draft, so a new reply would show the app tool calls that were never saved.
- **Every `message_id` is kept** in `messageIds`, not only the last, because a retry of m1 can arrive after m2.
- **A late outcome replaces "Cancelled: the user moved on."** in the transcript, because the app did run the call.
- **The round cap is checked in `respond`**, before the API call, so a retry cannot get past it.

## Read the result

- Exit 0: every property holds, apart from any open finding recorded in `KNOWN`. A line that says `FAIL … (known finding)` is still a real bug.
- Exit 1 with `CHANGED`: follow the printed steps through `src/agent.ts`. A property that used to pass now fails, so your change broke it. Fix the code, not the property. If you cannot fix it now, tell the user, and record its count in `KNOWN`.
- An assertion `src/agent.ts changed, update this edit`: a line that the checker or a variant edits was reworded. Update its `from` text in `test/verify-conversation.ts`.
- Any other exception comes from a handler or from the checker. Handlers must only throw `ConflictError` here.

To tell a real bug from a modeling error, replay the steps as a test in the style of `test/edges.test.ts`. If the handlers do the same there, the bug is real. If a step is something the app or the API cannot do, correct `requests()` or `OUTCOMES`, and write the reason next to it.

## After an intended change

1. Update `requests()`, `OUTCOMES` or the properties if the contract changed. Never loosen a property to make it pass.
2. Run both commands. Every variant must print `caught`. Each property needs at least one variant that breaks it.
3. Update `KNOWN` and the coverage table.
4. Update the commit and the hashes above only after you confirm that the check describes the code at that version.

## Scope

A pass covers every run inside these bounds, not the whole system:

- 6 requests and 2 distinct messages per run (3 messages also passed once, in 25 s: set `SENDS`). `MAX_TOOL_ROUNDS` is shrunk from 8 to 2 so that short runs reach it.
- API outcomes: a text reply, one or two tool calls, an API error, a cut-off turn (`max_tokens`), and a crash before saving.
- Requests: new messages, retries of any earlier message, results for any calls ever shown (full, reversed, partial, duplicated), empty or unknown results, and `GET /chat/state`.
- Assumed: one request per conversation at a time. `withConversation` promises this, and overlapping requests then equal some order of requests.

Not covered: `PostgresStore` leases and expiry, `src/server.ts`, streaming, `declined`/`error` outcomes, retries of the first message without a `conversation_id`, tool inputs, and what the model says. `NoEmptyTurn` relies on the API rejecting empty turns, which the mock imitates.
