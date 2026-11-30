/** Session states that need a human to take over, derived from the append-only log. */

export const QUESTION_TOOL = "ask_user_question";

/** Turn end reasons that deserve an alert; a user-cancelled or seed turn does not. */
const ALERTING_TURN_END = new Set(["completed", "error", "max-tokens", "blocked", "interrupted"]);

/**
 * Classify one session event.
 * @returns {{ kind: 'question' | 'approval' | 'turn-end', detail: string } | null}
 */
export function attentionOf(event) {
  const type = event?.type;
  const data = event?.data;
  if (typeof type !== "string" || !data || typeof data !== "object") return null;

  if (type === "tool/call" && data.name === QUESTION_TOOL) return { kind: "question", detail: QUESTION_TOOL };

  if (type === "approval/asked") return { kind: "approval", detail: String(data.id ?? "") };

  if (type === "turn/end") {
    const reason = typeof data.reason?.kind === "string" ? data.reason.kind : "";
    if (!ALERTING_TURN_END.has(reason)) return null;
    const detail = reason === "error"
      ? String(data.reason?.error?.code ?? data.reason?.error?.message ?? "error")
      : reason;
    return { kind: "turn-end", detail };
  }

  return null;
}

/** Session ids created as subagents must not ring the alert. */
export function subagentTracker(limit = 500) {
  const ids = new Set();
  return {
    remember(info) {
      const id = info?.id ? String(info.id) : "";
      if (id === "" || ids.has(id)) return;
      if (ids.size >= limit) {
        const keep = [...ids].slice(-Math.floor(limit / 2));
        ids.clear();
        for (const item of keep) ids.add(item);
      }
      ids.add(id);
    },
    has(sessionId) {
      return ids.has(String(sessionId ?? ""));
    },
    get size() {
      return ids.size;
    },
  };
}