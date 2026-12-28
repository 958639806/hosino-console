import { createHash } from "node:crypto";
import { canCorrelateQqId } from "./qq-latency-tail.mjs";

// Only the gateway response has a short raw cache. Everything reusable across
// gateway reads is a detached, redacted string, keyed by its complete input.
const digest = value => createHash("sha256").update(value, "utf16le").digest("base64url");
const jsonHash = value => digest(JSON.stringify(value));
const idOf = row => row.m.__openclaw?.id;
const present = id => (typeof id === "string" && id !== "") || Number.isFinite(id);
const invalid = (http, message) => Object.assign(new Error(message), { http });

// Charge for strings as UTF-16 plus conservative object/property overhead.
// Stop counting on oversize responses. Never stringify the entire transcript.
function estimate(value, remaining, depth = 0) {
  if (typeof value === "string") return 32 + value.length * 2;
  if (!value || typeof value !== "object") return 16;
  if (depth > 48) return Infinity;
  let size = 96;
  if (Array.isArray(value)) {
    size += value.length * 16;
    for (const child of value) {
      size += estimate(child, remaining - size, depth + 1);
      if (size > remaining) return Infinity;
    }
    return size;
  }
  // The gateway's JSON.parse gives us plain objects without accessors.
  for (const name in value) {
    const child = value[name];
    size += 64 + name.length * 2;
    if (typeof child === "string") size += 32 + child.length * 2;
    else if (child && typeof child === "object") size += estimate(child, remaining - size, depth + 1);
    else size += 16;
    if (size > remaining) return Infinity;
  }
  return size;
}

// Internal consumers (interaction counts, digests, stickers) read different
// fields. Keep the synchronous contract without redacting every unused result.
function lazyField(object, name, derive) {
  Object.defineProperty(object, name, { enumerable: true, configurable: true, get() {
    const value = derive();
    Object.defineProperty(object, name, { value, enumerable: true, writable: true, configurable: true });
    return value;
  } });
}

function boundedStore(entries, bytes, ttl, now, sliding = false) {
  const values = new Map();
  let charged = 0, timer;
  function remove(key) {
    const old = values.get(key);
    if (old) { charged -= old.cost; values.delete(key); }
  }
  function sweep() {
    const stamp = now();
    for (const [key, item] of values) {
      if (item.until > stamp) break;
      remove(key);
    }
  }
  function schedule() {
    if (timer || !values.size) return;
    const delay = Math.max(1, values.values().next().value.until - now());
    timer = setTimeout(() => { timer = null; sweep(); schedule(); }, delay);
    timer.unref?.();
  }
  return {
    get(key) {
      const item = values.get(key);
      if (!item) return;
      const stamp = now();
      if (item.until <= stamp) { remove(key); return; }
      if (sliding) {
        item.until = stamp + ttl;
        values.delete(key);
        values.set(key, item);
      }
      return item.value;
    },
    put(key, owner, sessionKey, value, cost) {
      remove(key);
      if (cost > bytes || entries < 1) return;
      while (charged + cost > bytes || values.size >= entries) remove(values.keys().next().value);
      values.set(key, { owner, sessionKey, cost, value, until: now() + ttl });
      charged += cost;
      schedule();
    },
    drop(match) { for (const [k, v] of values) if (match(v)) remove(k); },
    stats() { sweep(); return { entries: values.size, estimatedBytes: charged }; }
  };
}

// Never use an array offset to resolve a search hit. New id-less cursors are
// anchored to the record so a moving 1,000-message tail cannot silently shift them.
function select(rows, { limit, before, around, after }, scope) {
  const length = rows.length;
  if ([before, around, after].filter(Boolean).length > 1) throw invalid(400, "请只指定一个历史游标");
  const anchor = row => "~history:" + jsonHash([scope, row.m]);
  const cursor = i => present(idOf(rows[i])) ? String(idOf(rows[i])) : anchor(rows[i]);
  function locate(value, exact = false) {
    let index = -1;
    for (let i = 0; i < length; i++) {
      const id = idOf(rows[i]);
      if (present(id) && String(id) === value) {
        if (index !== -1) throw invalid(exact ? 404 : 400, "历史窗口内的消息标识重复，请刷新");
        index = i;
      }
    }
    if (index !== -1) return index;
    if (!exact && /^~history:[\w-]{43}$/.test(value)) {
      for (let i = 0; i < length; i++) {
        if (!present(idOf(rows[i])) && anchor(rows[i]) === value) {
          if (index !== -1) throw invalid(400, "历史游标重复，请刷新");
          index = i;
        }
      }
      if (index !== -1) return index;
    }
    // The old client can send an index only when the corresponding row has no ID.
    if (!exact && /^\d+$/.test(value) && +value < length && !present(idOf(rows[+value]))) return +value;
    throw invalid(exact ? 404 : 400, "消息不在当前历史窗口内");
  }
  let end = before ? locate(before) : length, start = Math.max(0, end - limit);
  if (around) {
    const hit = locate(around, true);
    start = Math.max(0, Math.min(hit - Math.floor(limit / 2), length - limit));
    end = Math.min(length, start + limit);
  } else if (after) {
    start = Math.min(length, locate(after) + 1);
    end = Math.min(length, start + limit);
  }
  return { start, end, windowCount: length,
    nextBefore: start > 0 && start < end ? cursor(start) : null,
    nextAfter: end < length && start < end ? cursor(end - 1) : null };
}

export function createHistoryWindow({
  isResBlock, isToolBlock, clip, resultText, redactText, redact, senderOf, messageUsage,
  publicModelId = value => value, now = Date.now, rawEntries = 4, rawBytes = 8 * 1024 * 1024, rawTtl = 3000,
  renderEntries = 1536, renderBytes = 3 * 1024 * 1024, renderTtl = 120000
}) {
  const rawCache = boundedStore(rawEntries, rawBytes, rawTtl, now);
  const rendered = boundedStore(renderEntries, renderBytes, renderTtl, now, true);
  const pending = new Map();
  const ownerOf = sid => sid ? digest(sid) : "internal";
  const counts = { hits: 0, misses: 0 };

  async function read(key, sid, load) {
    const owner = ownerOf(sid), cacheKey = jsonHash([owner, key]);
    const prior = rawCache.get(cacheKey);
    if (prior) return prior;
    if (pending.has(cacheKey)) return pending.get(cacheKey).promise;
    // Bound the single-flight registry too. A displaced reader may still
    // complete its own request, but can no longer populate the cache.
    if (pending.size >= Math.max(1, rawEntries * 2)) pending.delete(pending.keys().next().value);
    const item = { owner, sessionKey: key, promise: Promise.resolve().then(load) };
    pending.set(cacheKey, item);
    try {
      const raw = await item.promise;
      // A send, regenerate or logout may invalidate an in-flight read.
      if (pending.get(cacheKey) === item)
        rawCache.put(cacheKey, owner, key, raw, 256 + key.length * 2 + estimate(raw, rawBytes));
      return raw;
    } finally {
      if (pending.get(cacheKey) === item) pending.delete(cacheKey);
    }
  }
  function dropRaw(match) {
    rawCache.drop(match);
    for (const [k, v] of pending) if (match(v)) pending.delete(k);
  }
  function invalidate(prefixes) {
    const keys = prefixes.filter(p => p.startsWith("hist:"));
    if (keys.length) dropRaw(v => keys.some(p => ("hist:" + v.sessionKey).startsWith(p)));
  }
  function logout(sid) {
    const owner = ownerOf(sid), match = v => v.owner === owner;
    dropRaw(match);
    rendered.drop(match);
  }

  // A single cheap pass associates results BEFORE paging. The rows keep raw
  // references only for the lifetime of this request. Duplicate tool IDs obey
  // gateway order. A result without an ID must never attach to an anonymous call.
  function index(raw) {
    const rows = [], calls = new Map(), runs = new Map(), inputs = new Map();
    let turn = 0, trigger = null;
    function result(id, content, error, source, run = source?.__openclaw?.runId) {
      // The same tool ID can recur on a retry. Route a late result back to
      // its recorded run and never join two explicitly different runs.
      const c = (run && runs.get(run)?.get(id)) || calls.get(id);
      if (!c || (run && c.run && run !== c.run)) return;
      c.result = { content, error: !!error, truncated: !!source?.__openclaw?.truncated };
      if (source?.timestamp && c.ts) c.durationMs = Math.max(0, source.timestamp - c.ts);
    }
    for (const m of raw.messages || []) {
      const blocks = Array.isArray(m.content) ? m.content : null;
      if (m.role === "toolResult") { result(m.toolCallId, m.content, m.isError, m); continue; }
      if (m.role === "user" && blocks?.length) {
        let results = 0;
        for (const b of blocks) if (isResBlock(b)) {
          result(b.tool_use_id || b.toolCallId, b.content, b.is_error ?? b.isError, m);
          results++;
        }
        if (results === blocks.length) continue;
      }
      if (m.role === "user" || m.role === "system") { trigger = m; turn++; }
      if (!turn) turn = 1;
      const row = { m, turn, trigger };
      // senderOf also learns names for the profile page in chronological order.
      if (m.role === "user") {
        row.sender = senderOf(m.__openclaw || {});
        const tr = m.__openclaw?.transport;
        if (tr?.channel === "qqbot" && tr.messageId) {
          inputs.set(tr.messageId, (inputs.get(tr.messageId) || 0) + 1);
        }
      }
      if (m.role === "assistant" && blocks) {
        for (const b of blocks) {
          if (isToolBlock(b)) {
            const c = { b, ts: m.timestamp, durationMs: null, run: m.__openclaw?.runId };
            (row.tools ??= []).push(c);
            if (present(b.id)) {
              calls.set(b.id, c);
              if (c.run) {
                if (!runs.has(c.run)) runs.set(c.run, new Map());
                runs.get(c.run).set(b.id, c);
              }
            }
          } else if (isResBlock(b)) result(b.tool_use_id || b.toolCallId, b.content, b.is_error ?? b.isError,
            null, m.__openclaw?.runId);
        }
      }
      rows.push(row);
    }
    return { rows, inputs };
  }

  function project(raw, page) {
    const { rows, inputs } = index(raw);
    const owner = ownerOf(page?.sid);
    const scope = page && jsonHash([owner, page.key, raw.sessionKey, raw.sessionId, page.sessionId, page.account]);
    const range = page ? select(rows, page, scope) : { start: 0, end: rows.length };
    const { start, end } = range;
    function memo(kind, value, transform) {
      if (!scope || value == null) return transform(value);
      // An inline media block can dwarf an entire history page. Never create
      // an extra JSON copy when it cannot be retained as a converted value.
      if (kind === "content" && (typeof value === "string" ? value.length > 32768
        : estimate(value, 65536) > 65536)) return transform(value);
      const input = typeof value === "string" ? value : JSON.stringify(value);
      const key = scope + ":" + kind + (typeof value === "string" ? ":s:" : ":j:") + digest(input);
      const cached = rendered.get(key);
      if (cached !== undefined) { counts.hits++; return JSON.parse(cached); }
      counts.misses++;
      const output = transform(value);
      const encoded = JSON.stringify(output);
      // Detach a short clipped prefix from its possibly multi-megabyte parent.
      if (encoded !== undefined && encoded.length <= 32768)
        rendered.put(key, owner, "", encoded, 512 + 2 * encoded.length);
      return output;
    }
    function tools(list, visible) {
      return (list || []).map(({ b, result, durationMs }) => {
        if (!visible) return { name: b.name };
        const args = b.arguments ?? b.input ?? b.args ?? {};
        const renderArgs = () => memo("args", args, x => clip(page && typeof x === "object" ? redact(x) : x, 2048));
        const renderResult = () => {
          if (!result) return null;
          const response = memo("result", result.content, x => clip(resultText(page && typeof x === "object" ? redact(x) : x), 4096));
          if (result.truncated) response.gatewayTruncated = true;
          return response;
        };
        const tool = { id: b.id, name: b.name, isError: !!result?.error,
          status: result ? (result.error ? "error" : "ok") : "pending", durationMs };
        if (page) { tool.args = renderArgs(); tool.result = renderResult(); }
        else { lazyField(tool, "args", renderArgs); lazyField(tool, "result", renderResult); }
        return tool;
      });
    }

    // Delivery is computed from complete boundary turns even when only one
    // message of a turn is visible. Never retain a receipt or a guessed status.
    let left = start, right = end;
    if (start < end) {
      while (left > 0 && rows[left - 1].turn === rows[start].turn) left--;
      while (right < rows.length && rows[right].turn === rows[end - 1].turn) right++;
    }
    const out = [], trigs = new Map(), deliveryMeta = new WeakMap(), sourceRows = new WeakMap();
    for (let i = left; i < right; i++) {
      const { m, turn, trigger, tools: list } = rows[i], o = m.__openclaw || {};
      const turnId = "t" + turn, visible = i >= start && i < end;
      trigs.set(turnId, trigger);
      const e = { id: o.id, role: m.role, content: m.content, ts: m.timestamp,
        model: m.model, provider: m.provider, toolName: m.toolName, isError: m.isError,
        owner: o.senderIsOwner, senderId: o.senderId, senderName: o.senderName,
        kind: o.kind || m.customType, turnId };
      if (m.role === "user") {
        if (o.idempotencyKey || m.idempotencyKey) e.idempotencyKey = o.idempotencyKey || m.idempotencyKey;
        if (o.runId) e.runId = o.runId;
        e.sender = rows[i].sender;
        if (o.transport != null) {
          const {channel,accountId,messageId}=o.transport;
          e.qqInbound=channel==="qqbot" && accountId==="default" && (o.runId==null || o.runId===messageId) &&
            canCorrelateQqId(messageId) && /^ROBOT[!-~]{1,251}$/.test(messageId) && !/["'\\]/.test(messageId);
        }
        if (Array.isArray(m.content) && m.content.some(isResBlock)) e.content = m.content.filter(b => !isResBlock(b));
      }
      if (m.role === "assistant") {
        deliveryMeta.set(e, o);
        sourceRows.set(e, m);
        if (!page) lazyField(e, "tokenUsage", () => messageUsage(m));
        else if (visible) {
          e.tokenUsage = messageUsage(m);
          const source = trigger?.__openclaw, replyTo = o.transport?.replyToId;
          const inbound = source?.transport?.messageId;
          if ((o.runId && source?.runId && o.runId !== source.runId) ||
              (replyTo && inbound && replyTo !== inbound) || inputs.get(inbound) > 1) e.turnConflict = true;
        }
        if (Array.isArray(m.content)) {
          e.content = m.content.filter(b => !isToolBlock(b) && !isResBlock(b));
          e.tools = tools(list, visible);
        }
      }
      out.push(e);
    }
    function cleanContent(value) {
      if (typeof value === "string") return redactText(value);
      if (Array.isArray(value)) return value.map(cleanContent);
      if (value && typeof value === "object")
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanContent(v)]));
      return value;
    }
    function expose(merge) {
      if (!page) return out;
      const visible = out.slice(start - left, end - left);
      // Attachment matching uses the original text, before redaction. An
      // attachment or avatar change does not invalidate cached tool output.
      const matched = merge(visible, () => ({
        start, messages: rows.map(({ m }) => {
          if (m.role !== "user") return m;
          const o = m.__openclaw || {};
          return { role: m.role, ts: m.timestamp, content: m.content,
            idempotencyKey: o.idempotencyKey || m.idempotencyKey, runId: o.runId };
        })
      }));
      // Repeated sender/model/tool names need one scrub per request, not per row.
      const labels = new Map();
      const label = value => {
        if (!labels.has(value)) labels.set(value, redactText(value));
        return labels.get(value);
      };
      return matched.map((m, i) => {
        const message = { ...m, index: start + i, content: memo("content", m.content, v => cleanContent(redact(v))) };
        if (message.sender?.name) message.sender = { ...message.sender, name: label(message.sender.name) };
        for (const key of ["model", "provider"])
          if (typeof message[key] === "string") message[key] = publicModelId(message[key]);
        for (const key of ["senderName", "toolName", "kind", "model", "provider"])
          if (typeof message[key] === "string") message[key] = label(message[key]);
        if (m.attachments) message.attachments = m.attachments.map(a => a.name ? { ...a, name: label(a.name) } : a);
        for (const c of message.tools || []) if (typeof c.name === "string") c.name = label(c.name);
        return message;
      });
    }
    return { out, trigs, deliveryMeta, sourceRows, inputs, range, expose };
  }

  return { read, project, invalidate, logout, clearRendered: () => rendered.drop(() => true),
    stats: () => ({ raw: rawCache.stats(), rendered: rendered.stats(), pending: pending.size, ...counts }) };
}
