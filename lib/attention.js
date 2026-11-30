/** Session states that need a human to take over, derived from the append-only log. */

export const QUESTION_TOOL = "ask_user_question";

/** Turn end reasons that deserve an alert; a user-cancelled or seed turn does not. */
const ALERTING_TURN_END = new Set(["completed", "error", "max-tokens", "blocked", "interrupted"]);

/**
 * Classify one session event.
 * @param {unknown} event
 * @returns {import('./types.js').Attention | null}
 */
export function attentionOf(event) {
  const entry = /** @type {import('./types.js').UnknownRecord | undefined} */ (event);
  const type = entry?.type;
  const data = /** @type {import('./types.js').UnknownRecord | undefined} */ (entry?.data);
  if (typeof type !== "string" || !data || typeof data !== "object") return null;

  if (type === "tool/call" && data.name === QUESTION_TOOL) return { kind: "question", detail: QUESTION_TOOL };

  if (type === "approval/asked") return { kind: "approval", detail: String(data.id ?? "") };

  if (type === "turn/end") {
    const reason = /** @type {import('./types.js').UnknownRecord | undefined} */ (data.reason);
    const kind = typeof reason?.kind === "string" ? reason.kind : "";
    if (!ALERTING_TURN_END.has(kind)) return null;
    const failure = /** @type {import('./types.js').UnknownRecord | undefined} */ (reason?.error);
    const detail = kind === "error"
      ? String(failure?.code ?? failure?.message ?? "error")
      : kind;
    return { kind: "turn-end", detail };
  }

  return null;
}

/**
 * Session ids created as subagents must not ring the alert.
 * @param {number} [limit]
 */
export function subagentTracker(limit = 500) {
  /** @type {Set<string>} */
  const ids = new Set();
  return {
    /** @param {import('./types.js').SubagentInfo | undefined} info */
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
    /** @param {unknown} sessionId */
    has(sessionId) {
      return ids.has(String(sessionId ?? ""));
    },
    get size() {
      return ids.size;
    },
  };
}
