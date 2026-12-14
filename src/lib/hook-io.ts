import { readFileSync } from "node:fs";

/** Lee el JSON que el sistema entrega al hook por la entrada estándar. */
export function readHookInput(): Record<string, unknown> {
  if (process.stdin.isTTY) return {};
  try {
    const text = readFileSync(0, "utf8").trim();
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Claude Code (y el formato compatible de VS Code) usa claves en snake_case;
 * Copilot CLI, en camelCase. Así sabe el manejador en qué formato responder.
 */
export function isCopilotFormat(input: Record<string, unknown>): boolean {
  if ("hook_event_name" in input || "tool_name" in input || "session_id" in input) return false;
  return "toolName" in input || "sessionId" in input || "timestamp" in input;
}
