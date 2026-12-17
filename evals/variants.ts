// Versions to compare. A variant replaces fields of the request agent.ts sends; baseline = what's in src/.
// Won? Copy the change into src/tools.ts, then delete the variant.
import type Anthropic from "@anthropic-ai/sdk";
import { SYSTEM, TOOLS } from "../src/tools.js";

export type Variant = Partial<
  Pick<Anthropic.Beta.MessageCreateParamsNonStreaming, "model" | "system" | "tools" | "output_config">
>;

/** Throws when the text isn't there, so a variant can't silently equal the baseline. */
function swap(text: string, from: string, to: string) {
  if (!text.includes(from)) throw new Error(`Variant is out of date, text not found: "${from}"`);
  return text.replace(from, to);
}

export const VARIANTS: Record<string, Variant> = {
  baseline: {},

  // The prompt never says what to do with off-topic requests.
  "scope-line": {
    system: swap(
      SYSTEM,
      "You are not a doctor; do not diagnose.",
      "You are not a doctor; do not diagnose. You only help with the user's health log: for anything else, say so in one sentence and offer something you can do.",
    ),
  },

  // Tool change: the unit rule moves next to the field it governs.
  "glass-in-tool": {
    tools: TOOLS.map((t) =>
      t.name === "log_water"
        ? { ...t, description: swap(t.description!, "in milliliters.", "in milliliters (one glass = 250 mL).") }
        : t,
    ),
  },

  // Model and effort changes.
  "opus-5-5": { model: "claude-opus-5-5" },
  "effort-low": { output_config: { effort: "low" } },
};
