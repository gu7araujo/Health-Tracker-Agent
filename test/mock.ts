// Replaces the SDK's beta messages.create with a fake: no network, no API key, no cost.
import type Anthropic from "@anthropic-ai/sdk";
import { Messages } from "@anthropic-ai/sdk/resources/beta/messages/messages";

export type Params = Anthropic.Beta.MessageCreateParamsNonStreaming;

/** `reply` returns the message fields to send back (content, stop_reason…), or throws an API error. */
export function mockCreate(reply: (params: Params) => object) {
  const proto = Messages.prototype as unknown as { create: (params: Params) => Promise<unknown> };
  proto.create = (params) =>
    Promise.resolve(params).then((p) => ({
      id: "msg",
      type: "message",
      role: "assistant",
      model: p.model,
      usage: {},
      ...reply(p),
    }));
}
