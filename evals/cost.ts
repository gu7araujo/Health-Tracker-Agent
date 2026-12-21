import type { Trial } from "./run-case.js";

// $ per million tokens: input, output, cache read, cache write (checked 2026-12-12).
// https://platform.claude.com/docs/en/about-claude/pricing
const PRICES: [string, number, number, number, number][] = [
  ["sonnet-5-5", 2, 10, 0.1, 2.5],
  ["sonnet-5", 2, 10, 0.2, 2.5],
  ["sonnet-4-6", 3, 15, 0.3, 3.75],
  ["haiku-5-5", 0.1, 0.5, 0.01, 0.125],
  ["opus-5-5", 4, 20, 0.2, 5],
];
const FALLBACK = PRICES.at(-1)!; // unknown model: assume the dearest here, so --max-usd still protects you

export function dollars(usage: Trial["usage"]) {
  return usage.reduce((sum, { model, usage: u }) => {
    const [, input, output, read, write] = PRICES.find(([name]) => model.includes(name)) ?? FALLBACK;
    return (
      sum +
      (u.input_tokens * input +
        u.output_tokens * output +
        (u.cache_read_input_tokens ?? 0) * read +
        (u.cache_creation_input_tokens ?? 0) * write) /
        1e6
    );
  }, 0);
}
