// Copy this file to src/secrets.ts and paste your key there, for local testing only.
// src/secrets.ts is gitignored: never commit a real key, and never ship one in the iPhone app.
// Leave it empty ("") to fall back to ANTHROPIC_API_KEY or an `ant auth login` profile.
export const ANTHROPIC_API_KEY = "";

// Custom provider (a proxy or gateway that speaks the Messages API). Leave empty for api.anthropic.com.
export const ANTHROPIC_BASE_URL = ""; // e.g. "https://my-gateway.example.com"
// Sent as "Authorization: Bearer <token>". Use this OR ANTHROPIC_API_KEY, not both.
export const ANTHROPIC_AUTH_TOKEN = "";
