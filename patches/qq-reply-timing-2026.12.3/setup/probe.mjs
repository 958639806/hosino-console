// 由补丁器把函数注入两个独立模块。只读启动参数，两个模块各自限次。
// 只观察宿主已允许的调用，不参与路由、权限、模型或工具选择。
export function createQqSampler() {
  try {
    const raw = process.env.HOSINO_QQ_SETUP;
    if (!raw || raw.length > 512) return;
    // 不让正则引擎的静态输入属性保留群标识或原始运行标识。
    function validGroup(g) {
      if (typeof g !== "string" || g.length !== 32) return false;
      for (let i = 0; i < g.length; i++) {
        const c = g.charCodeAt(i);
        if (!(c >= 48 && c <= 57 || c >= 97 && c <= 102)) return false;
      }
      return true;
    }
    function validId(id) {
      if (typeof id !== "string" || id.length < 6 || id.length > 256 || !id.startsWith("ROBOT")) return false;
      for (let i = 5; i < id.length; i++) {
        const c = id.charCodeAt(i);
        if (c < 33 || c > 126) return false;
      }
      return true;
    }
    const cfg = JSON.parse(raw);
    if (!cfg || Object.keys(cfg).sort().join() !== "accountId,agentId,groups,limit,until" ||
        cfg.agentId !== "main" || cfg.accountId !== "default" ||
        !Array.isArray(cfg.groups) || ![1, 2].includes(cfg.groups.length) ||
        !cfg.groups.every(validGroup) ||
        new Set(cfg.groups).size !== cfg.groups.length ||
        !Number.isInteger(cfg.limit) || cfg.limit < 1 || cfg.limit > 20) return;
    const loaded = Date.now(), initial = performance.now(), ttl = cfg.until - loaded;
    if (!Number.isSafeInteger(cfg.until) || ttl <= 0 || ttl > 86400000) return;
    const sessions = new Set(cfg.groups.map(g => "agent:" + cfg.agentId + ":qqbot:group:" + g));
    const { isProxy } = process.getBuiltinModule("node:util/types");
    const { createHash } = process.getBuiltinModule("node:crypto");
    let left = cfg.limit;
    const active = (wall, tick) => wall >= loaded && wall < cfg.until &&
      tick >= initial && tick - initial < ttl;
    // 不读取消息、工具实参或用户资料，不执行额外的访问器。
    function read(o, key) {
      if (o == null) return;
      if (typeof o !== "object" || isProxy(o)) throw Error();
      const d = Object.getOwnPropertyDescriptor(o, key);
      if (d && !Object.hasOwn(d, "value")) throw Error();
      return d?.value;
    }
    function plain(o, session, id) {
      if (o == null) return true;
      // 宿主不同阶段保留的字段不同，明确出现的标识与来源必须一致。
      if ((read(o, "runId") ?? id) !== id || (read(o, "sessionKey") ?? session) !== session ||
          (read(o, "agentId") ?? cfg.agentId) !== cfg.agentId ||
          (read(o, "trigger") ?? "user") !== "user") return false;
      for (const key of ["accountId", "agentAccountId", "AccountId", "originatingAccountId"]) {
        if ((read(o, key) ?? cfg.accountId) !== cfg.accountId) return false;
      }
      for (const key of ["messageChannel", "messageProvider", "Provider", "OriginatingChannel", "originatingChannel"]) {
        if ((read(o, key) ?? "qqbot") !== "qqbot") return false;
      }
      for (const key of ["chatType", "ChatType", "originatingChatType"]) {
        if ((read(o, key) ?? "group") !== "group") return false;
      }
      for (const k of ["scheduledAutomation", "internalEventExecution", "trustedInternalHandoff",
          "spawnedBy", "incognito", "isIncognito", "currentInboundAudio", "sessionEventOrigin"]) {
        if (read(o, k)) return false;
      }
      if (read(o, "currentInboundEventKind") === "room_event") return false;
      const source = read(o, "inputProvenance");
      if (source != null && (read(source, "kind") !== "external_user" ||
          (read(source, "sourceChannel") ?? "qqbot") !== "qqbot")) return false;
      for (const k of ["media", "images", "inputAttachmentMedia", "MediaPaths", "MediaUrls", "MediaPath", "MediaUrl"]) {
        const a = read(o, k);
        if (a != null && a !== "" && !(Array.isArray(a) && read(a, "length") === 0)) return false;
      }
      return true;
    }

    return function sample(request, ctx, tools) {
      try {
        if (!left || !active(Date.now(), performance.now())) return;
        const session = read(ctx, "sessionKey"), id = read(tools ? ctx : request, "runId");
        if (!sessions.has(session) || !validId(id) ||
            read(ctx, "messageProvider") !== "qqbot" || read(ctx, "chatType") !== "group" ||
            read(ctx, "agentId") !== cfg.agentId || !plain(ctx, session, id) || !plain(request, session, id)) return;
        if (tools) {
          if (read(request, "profilerEnabled") !== true || read(ctx, "trigger") !== "user") return;
        } else {
          const state = read(request, "run");
          if (!state || !plain(state, session, id) || !plain(read(request, "sessionCtx"), session, id) ||
              !plain(read(request, "replyRoute"), session, id)) return;
        }
        const run = tools ? null : createHash("sha256").update(id, "utf8").digest("hex").slice(0, 16);
        const wall = Date.now(), start = performance.now();
        let done = false;
        const points = [0];
        left--;
        return function mark(part) {
          const fallback = part === "suffix" ? "" : undefined;
          try {
            if (done) return fallback;
            const now = performance.now(), time = Date.now(), elapsed = now - start;
            if (!active(time, now) || !(elapsed >= 0 && elapsed < 120000) ||
                Math.abs(time - wall - elapsed) > 150) {
              done = true;
              return fallback;
            }
            if (part !== "suffix") points[part] = tools ? Math.floor(elapsed) : elapsed;
            if (!tools && part === 4) {
              done = true;
              const [, a, b, c, d] = points;
              if ((a == null) !== (b == null) || !((a ?? 0) <= (b ?? 0) && (b ?? 0) <= c && c <= d)) return;
              const round = n => Math.round(n * 1000) / 1000;
              const result = console.info("[qq-setup119] " + JSON.stringify({v:1,run,wall,ms:round(d),
                module:a == null ? null : round(a),catalog:b == null ? null : round(b-a),
                policy:round(c-(b ?? 0)),vision:round(d-c)}));
              if (result != null) Promise.resolve(result).catch(() => {});
            }
            if (tools && part === "suffix") {
              done = true;
              const [, schema, profile, begin, end, shell] = points;
              const called = begin != null;
              if (called !== (end != null) || !(schema <= profile && profile <= shell && shell <= elapsed) ||
                  (called && !(profile <= begin && begin <= end && end <= shell))) return "";
              return " qqFilterSchemaMs=" + schema + " qqFilterProfileMs=" + (profile-schema) +
                " qqFilterShellMs=" + (shell-profile) + " qqFilterAliasCalled=" + Number(called) +
                " qqFilterAliasMs=" + (called ? end-begin : 0);
            }
          } catch {
            done = true;
            return fallback;
          }
        };
      } catch { /* 采样失败不影响原调用。 */ }
    };
  } catch { /* 环境缺失或解析异常时禁用。 */ }
}
