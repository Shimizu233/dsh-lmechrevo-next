window.__ModuleLoader__.load({
  id: "dsh-lmechrevo-next",
  factory(require) {
    /** @typedef {import('./types/client-globals.d.ts').ClientSnapshot} ClientSnapshot */
    /** @typedef {import('./types/client-globals.d.ts').ClientResponse} ClientResponse */
    /** @typedef {import('./types/client-globals.d.ts').ClientNotice} ClientNotice */
    /** @typedef {import('./types/client-globals.d.ts').Translator} Translator */

    const module = { exports: /** @type {import('./types/client-globals.d.ts').ClientExports} */ ({}) };
    const exports = module.exports;
    const React = /** @type {typeof import('react')} */ (require("react"));
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;
    const NS = "lmechrevo";
    const NOTICE_MS = 4000;

    const MODES = [
      { id: "office", label: "mode.office", short: "W" },
      { id: "balanced", label: "mode.balanced", short: "B" },
      { id: "turbo_silent", label: "mode.turboSilent", short: "J" },
      { id: "turbo_extreme", label: "mode.turboExtreme", short: "M" },
    ];

    /** @type {Record<string, string>} */
    const zh = {
      "group.label": "性能模式",
      "mode.preset": "预设",
      "lighting.label": "键盘灯",
      "lighting.on": "键盘灯：多彩模式，最大亮度",
      "lighting.off": "键盘灯：关闭",
      "lighting.unsupported": "此键盘不支持灯效控制",
      "mode.office": "办公",
      "mode.balanced": "均衡",
      "mode.turboSilent": "静音狂暴",
      "mode.turboExtreme": "高能狂暴",
      "mode.custom": "自定义",
      "mode.unknown": "未知档位",
      "state.connecting": "连接中",
      "state.offline": "离线",
      "state.switching": "切换中",
      "state.unconfirmed": "未确认",
      "state.failed": "失败",
      "state.unknown": "档位未知",
      "state.current": "当前档位",
      "state.offlineDetail": "控制中心离线，请启动 GCUBridge 与 GCUService",
      "result.switched": "控制中心已确认切换",
      "result.unchanged": "已经处于该档位",
      "result.busy": "另一个切换请求正在执行",
      "result.offline": "控制中心离线，未发送切换命令",
      "result.unconfirmed": "命令已下发，但回读未确认；未确认不等于未执行，请检查实际档位",
      "result.invalid": "该档位不受支持",
      "result.timeout": "请求超时，请检查控制中心后重试",
      "result.transport": "无法连接插件宿主，请稍后重试",
      "result.error": "切换失败",
    };
    /** @type {Record<string, string>} */
    const en = {
      "group.label": "Performance mode",
      "mode.preset": "Preset",
      "lighting.label": "Keyboard lighting",
      "lighting.on": "Keyboard lighting: rainbow, maximum brightness",
      "lighting.off": "Keyboard lighting: off",
      "lighting.unsupported": "Keyboard lighting is not supported on this device",
      "mode.office": "Office",
      "mode.balanced": "Balanced",
      "mode.turboSilent": "Silent turbo",
      "mode.turboExtreme": "Extreme turbo",
      "mode.custom": "Custom",
      "mode.unknown": "Unknown mode",
      "state.connecting": "Connecting",
      "state.offline": "Offline",
      "state.switching": "Switching",
      "state.unconfirmed": "Unconfirmed",
      "state.failed": "Failed",
      "state.unknown": "Mode unknown",
      "state.current": "Current mode",
      "state.offlineDetail": "Control Center is offline; start GCUBridge and GCUService",
      "result.switched": "Switch confirmed by Control Center",
      "result.unchanged": "Already in this mode",
      "result.busy": "Another mode switch is in progress",
      "result.offline": "Control Center is offline; no command was sent",
      "result.unconfirmed": "Command sent but not confirmed; this does not prove it was not applied",
      "result.invalid": "Unsupported mode",
      "result.timeout": "Request timed out; check Control Center and retry",
      "result.transport": "Cannot reach the plugin host; retry shortly",
      "result.error": "Switch failed",
    };

    /** @type {{ t: Translator }} */
    const runtime = { t: (key) => zh[key] ?? key };

    /**
     * @param {string} path
     * @param {import('./types/client-globals.d.ts').ClientRequestOptions} [options]
     * @returns {Promise<ClientResponse>}
     */
    async function request(path, options = {}) {
      const { timeoutMs = 5000, ...init } = options;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(path, { cache: "no-store", ...init, signal: controller.signal });
        const data = /** @type {ClientResponse} */ (await response.json().catch(() => ({ ok: false, code: "invalid_response" })));
        if (!response.ok && data?.ok !== false) {
          return { ok: false, code: "http_error", lastError: `HTTP ${response.status}` };
        }
        return data;
      } catch (/** @type {unknown} */ error) {
        const aborted = typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
        return {
          ok: false,
          code: aborted ? "timeout" : "transport",
          lastError: errorText(error),
        };
      } finally {
        clearTimeout(timer);
      }
    }

    /** @param {unknown} error */
    function errorText(error) {
      if (typeof error === "object" && error !== null && "message" in error) {
        return String(error.message ?? error);
      }
      return String(error);
    }

    /**
     * @param {ClientSnapshot} old
     * @param {ClientResponse} data
     */
    function mergeSnapshot(old, data) {
      const transportFailure = ["transport", "timeout", "http_error", "invalid_response"].includes(String(data.code ?? ""));
      return {
        ...old,
        ...data,
        connected: transportFailure ? false : (data.connected ?? old.connected),
        lastCode: transportFailure ? String(data.code) : (data.lastCode ?? old.lastCode),
      };
    }

    /**
     * @param {Translator} t
     * @param {ClientResponse | undefined} result
     */
    function resultText(t, result) {
      if (result?.code === "switched" || result?.code === "keyboard_switched") return t("result.switched");
      if (result?.code === "unchanged") return t("result.unchanged");
      if (result?.code === "busy") return t("result.busy");
      if (result?.code === "offline") return t("result.offline");
      if (result?.code === "unconfirmed") return t("result.unconfirmed");
      if (result?.code === "invalid_mode") return t("result.invalid");
      if (result?.code === "timeout") return t("result.timeout");
      if (result?.code === "transport") return t("result.transport");
      return result?.lastError || t("result.error");
    }

    /**
     * @param {Translator} t
     * @param {{ short: string }} item
     * @param {boolean} active
     */
    function modeButtonText(t, item, active) {
      if (!active) return item.short;
      return t("mode.preset") === "预设" ? `预设${item.short}` : `${t("mode.preset")} ${item.short}`;
    }

    /**
     * @param {Translator} t
     * @param {ClientSnapshot | undefined} snapshot
     */
    function currentText(t, snapshot) {
      const hit = MODES.find((item) => item.id === snapshot?.mode);
      if (hit) return `${t("state.current")}: ${t(hit.label)}`;
      if (snapshot?.mode === "custom") return `${t("state.current")}: ${t("mode.custom")}`;
      return t("mode.unknown");
    }

    function ModeButtons() {
      const t = runtime.t;
      const [snapshot, setSnapshot] = useState(/** @type {ClientSnapshot} */ ({ connected: false, busy: false, mode: "unknown", lastCode: "starting" }));
      const [pending, setPending] = useState(/** @type {string | null} */ (null));
      const [notice, setNotice] = useState(/** @type {ClientNotice | null} */ (null));
      const inflight = useRef(false);
      const stopped = useRef(false);

      const refresh = useCallback(async () => {
        if (inflight.current) return;
        inflight.current = true;
        try {
          const data = await request("/lmechrevo/status", { timeoutMs: 4000 });
          if (!stopped.current && data) setSnapshot((old) => mergeSnapshot(old, data));
        } catch (/** @type {unknown} */ error) {
          if (!stopped.current) {
            setSnapshot((old) => ({ ...old, connected: false, lastError: errorText(error) }));
          }
        } finally {
          inflight.current = false;
        }
      }, []);

      useEffect(() => {
        stopped.current = false;
        refresh();
        const timer = setInterval(refresh, 1000);
        return () => {
          stopped.current = true;
          clearInterval(timer);
        };
      }, [refresh]);

      useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => setNotice(null), NOTICE_MS);
        return () => clearTimeout(timer);
      }, [notice]);

      useEffect(() => {
        if (!snapshot.connected) setNotice(null);
      }, [snapshot.connected]);

      /** @param {string} mode */
      async function selectMode(mode) {
        if (pending || snapshot.busy || !snapshot.connected) return;
        setPending(mode);
        setNotice(null);
        try {
          const result = await request("/lmechrevo/mode", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ mode }),
            timeoutMs: 12000,
          });
          setSnapshot((old) => mergeSnapshot(old, result));
          setNotice({ ok: result.ok === true, code: result.code, text: resultText(t, result) });
        } catch (/** @type {unknown} */ error) {
          setNotice({ ok: false, code: "transport", text: errorText(error) });
        } finally {
          setPending(null);
          refresh();
        }
      }

      async function selectLighting() {
        const supported = snapshot.keyboard?.supported === true;
        const enabled = (snapshot.keyboard?.brightness ?? 0) > 0;
        if (pending || snapshot.busy || !snapshot.connected || !supported) return;
        setPending("lighting");
        setNotice(null);
        try {
          const result = await request("/lmechrevo/lighting", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ enabled: !enabled }),
            timeoutMs: 12000,
          });
          setSnapshot((old) => mergeSnapshot(old, result));
          setNotice({ ok: result.ok === true, code: result.code, text: resultText(t, result) });
        } catch (/** @type {unknown} */ error) {
          setNotice({ ok: false, code: "transport", text: errorText(error) });
        } finally {
          setPending(null);
          refresh();
        }
      }

      const busy = pending !== null || snapshot.busy === true;
      const activeMode = snapshot.connected ? snapshot.mode : "unknown";
      const lightingOn = snapshot.connected && snapshot.keyboard?.supported === true && (snapshot.keyboard?.brightness ?? 0) > 0;
      const lightingTitle = snapshot.keyboard?.supported !== true
        ? t("lighting.unsupported")
        : lightingOn ? t("lighting.on") : t("lighting.off");
      const visibleState = busy
        ? t("state.switching")
        : !snapshot.connected
          ? (snapshot.lastCode === "starting" ? t("state.connecting") : t("state.offline"))
          : notice?.ok === false
            ? (notice.code === "unconfirmed" ? t("state.unconfirmed") : t("state.failed"))
            : snapshot.mode === "unknown" || snapshot.mode === "turbo_unknown"
              ? t("state.unknown")
              : null;
      const statusTitle = busy
        ? t("state.switching")
        : !snapshot.connected
          ? (snapshot.lastCode === "starting" ? t("state.connecting") : snapshot.lastError || t("state.offlineDetail"))
          : notice?.text ?? currentText(t, snapshot);
      const dotState = busy ? "busy" : !snapshot.connected || notice?.ok === false ? "error" : "online";

      return h(React.Fragment, null,
        h("style", { "data-lmechrevo-style": true }, `
          .lmr-global-anchor{position:absolute;top:10px;right:64px;z-index:2;display:flex;align-items:center}
          .lmr-group{display:inline-flex;align-items:center;gap:2px;min-width:0;max-width:100%;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-primary);vertical-align:middle;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin}
          .lmr-button{appearance:none;flex:0 0 auto;border:0;border-radius:var(--dsw-radius-md,6px);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;font-size:12px;font-weight:500;line-height:20px;min-height:28px;padding:4px 7px;white-space:nowrap}
          .lmr-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary)}
          .lmr-button[data-active="true"]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l2);font-weight:600}
          .lmr-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
          .lmr-button:disabled{cursor:not-allowed;opacity:.62}
          .lmr-group[aria-busy="true"] .lmr-button{cursor:wait}
          .lmr-dot{flex:0 0 auto;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-idle-primary);margin:0 3px}
          .lmr-dot[data-state="online"]{background:var(--dsw-alias-state-success-primary)}
          .lmr-dot[data-state="busy"]{background:var(--dsw-alias-state-warn-primary)}
          .lmr-dot[data-state="error"]{background:var(--dsw-alias-state-error-primary)}
          .lmr-state{flex:0 0 auto;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;padding:0 4px;white-space:nowrap}
          .lmr-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
          @media (max-width:900px){.lmr-global-anchor{right:48px}.lmr-group{max-width:280px}.lmr-button{font-size:11px;padding-left:6px;padding-right:6px}}
          @media (prefers-reduced-motion:no-preference){.lmr-button{transition:background-color .12s,color .12s,border-color .12s}}
        `),
        h("div", {
          className: "lmr-group",
          role: "group",
          "aria-label": t("group.label"),
          "aria-busy": busy,
          "data-testid": "lmechrevo-group",
          title: statusTitle,
        },
          h("span", {
            className: "lmr-dot",
            "data-state": dotState,
            "data-testid": "lmechrevo-connection",
            "aria-hidden": true,
          }),
          visibleState ? h("span", { className: "lmr-state", "data-testid": "lmechrevo-visible-state" }, visibleState) : null,
          MODES.map((item) => h("button", {
            key: item.id,
            type: "button",
            className: "lmr-button",
            "data-active": activeMode === item.id ? "true" : "false",
            "data-testid": `lmechrevo-${item.id}`,
            "aria-pressed": activeMode === item.id,
            "aria-label": t(item.label),
            title: statusTitle,
            disabled: busy || !snapshot.connected,
            onClick: () => selectMode(item.id),
          }, modeButtonText(t, item, activeMode === item.id))),
          h("button", {
            type: "button",
            className: "lmr-button",
            "data-active": lightingOn ? "true" : "false",
            "data-testid": "lmechrevo-lighting",
            "aria-pressed": lightingOn,
            "aria-label": t("lighting.label"),
            title: lightingTitle,
            disabled: busy || !snapshot.connected || snapshot.keyboard?.supported !== true,
            onClick: selectLighting,
          }, "L"),
          h("span", { className: "lmr-sr-only", role: "status", "aria-live": "polite" }, statusTitle),
        ),
      );
    }

    /** @param {import('./types/client-globals.d.ts').GlobalHeaderProps} props */
    function GlobalModeButtons(props) {
      const active = props.useSessions?.((state) =>
        Object.values(state?.byId ?? {}).find((session) => (session?.retainedBy?.mainView ?? 0) > 0),
      );
      if (active && active.blank !== true) return null;
      return h("div", {
        className: "lmr-global-anchor",
        "data-testid": "lmechrevo-global-anchor",
        "data-position": "before-existing-controls",
      }, h(ModeButtons));
    }

    /** @param {import('./types/client-globals.d.ts').ClientContext} ctx */
    exports.apply = function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), "lmechrevo: locale");
      runtime.t = ctx.locale.bind(NS);
      ctx.effect(() => ctx.slots.inject("conversation.session.header.utilities", () =>
        ctx.slots.register({
          name: "conversation.session.header.utilities",
          id: "lmechrevo-modes",
          order: -1000,
          label: () => runtime.t("group.label"),
        }, ModeButtons),
      ), "lmechrevo: leftmost session utility");

      ctx.effect(() => ctx.slots.inject("conversation.header.leading", () =>
        ctx.slots.register({
          name: "conversation.header.leading",
          id: "lmechrevo-global-modes",
        }, GlobalModeButtons),
      ), "lmechrevo: blank and no-session buttons");
      ctx.effect(() => () => { runtime.t = (key) => zh[key] ?? key; }, "lmechrevo: reset locale");
    };
    exports.inject = ["slots", "locale"];
    exports.__test = { ModeButtons, GlobalModeButtons, MODES, modeButtonText, resultText, currentText, request };
    return module.exports;
  },
});
