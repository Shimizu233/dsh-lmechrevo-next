import type { Attention, SubagentInfo, UnknownRecord } from './types.js';

/** Session states that need a human to take over, derived from the append-only log. */
export const QUESTION_TOOL = 'ask_user_question';

/** Turn end reasons that deserve an alert; a user-cancelled or seed turn does not. */
const ALERTING_TURN_END = new Set(['completed', 'error', 'max-tokens', 'blocked', 'interrupted']);

/** Classify one session event. */
export function attentionOf(event: unknown): Attention | null {
  const entry = event as UnknownRecord | undefined;
  const type = entry?.type;
  const data = entry?.data as UnknownRecord | undefined;
  if (typeof type !== 'string' || !data || typeof data !== 'object') return null;

  if (type === 'tool/call' && data.name === QUESTION_TOOL) return { kind: 'question', detail: QUESTION_TOOL };
  if (type === 'approval/asked') return { kind: 'approval', detail: String(data.id ?? '') };

  if (type === 'turn/end') {
    const reason = data.reason as UnknownRecord | undefined;
    const kind = typeof reason?.kind === 'string' ? reason.kind : '';
    if (!ALERTING_TURN_END.has(kind)) return null;
    const failure = reason?.error as UnknownRecord | undefined;
    const detail = kind === 'error'
      ? String(failure?.code ?? failure?.message ?? 'error')
      : kind;
    return { kind: 'turn-end', detail };
  }

  return null;
}

/** Session ids created as subagents must not ring the alert. */
export function subagentTracker(limit = 500) {
  const ids = new Set<string>();
  return {
    remember(info: SubagentInfo | undefined) {
      const id = info?.id ? String(info.id) : '';
      if (id === '' || ids.has(id)) return;
      if (ids.size >= limit) {
        const keep = [...ids].slice(-Math.floor(limit / 2));
        ids.clear();
        for (const item of keep) ids.add(item);
      }
      ids.add(id);
    },
    has(sessionId: unknown): boolean {
      return ids.has(String(sessionId ?? ''));
    },
    get size(): number {
      return ids.size;
    },
  };
}
