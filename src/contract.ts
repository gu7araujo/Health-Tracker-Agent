// The back-end ↔ app contract (blueprint §5). These are YOUR types, not the SDK's:
// the app never sees Anthropic's message format.

export interface ChatContext {
  today: string; // "2026-12-07", the phone's local date
  weekday: string; // "Monday"
  time_zone: string; // "America/Sao_Paulo"
}

export interface PostMessageBody {
  conversation_id: string | null; // null starts a new conversation
  message_id: string; // created once when the user taps Send, reused on retry
  text: string;
  context: ChatContext;
}

export type ToolOutcome =
  | { call_id: string; outcome: "ok"; output: unknown }
  | { call_id: string; outcome: "error"; message: string }
  | { call_id: string; outcome: "declined" };

export interface PostToolResultsBody {
  conversation_id: string;
  results: ToolOutcome[];
}

export interface ToolCall {
  call_id: string;
  name: string;
  input: unknown;
  requires_confirmation: boolean;
}

export type ChatResponse =
  | { conversation_id: string; status: "tool_calls"; tool_calls: ToolCall[] }
  | { conversation_id: string; status: "done"; reply: string }
  | { conversation_id: string; status: "error"; message: string };
