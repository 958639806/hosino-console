import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import path from "node:path";
import { canonicalize, resolveQqSendTo } from "./qq-target-normalize.mjs";

import { createConsoleLogs } from "./console-logs.mjs";
import { canCorrelateQqId } from "./qq-latency-tail.mjs";
const receiptBytes = 256 * 1024;
const day = 86_400_000;
const sha = value => createHash("sha256").update(value).digest("hex");
const timestamp = value => Number.isSafeInteger(value) && value >= 1_000_000_000_000 && value < 10_000_000_000_000;
const duration = value => Number.isFinite(value) && value >= 0 && value <= day;
const safeId = value => typeof value === "string" && /^[^\s\x00-\x1f"'\\[\]]{1,256}$/.test(value) && value !== "unknown";
const given = value => value != null && value !== "";
const isToolCall = block => ["toolCall", "toolcall", "tool_use", "toolUse", "functionCall"].includes(block?.type);
const isToolResult = block => ["tool_result", "toolResult"].includes(block?.type);
const toolBlocks = message => Array.isArray(message?.content) ? message.content : [];
const isToolResultRow = message => message?.role === "toolResult" ||
  (message?.role === "user" && toolBlocks(message).length > 0 && toolBlocks(message).every(isToolResult));
const isUser = message => message?.role === "user" && !isToolResultRow(message);
const isBoundary = message => isUser(message) || message?.role === "system";
const historyRunId = message => message?.__openclaw?.runId;
const transport = message => message?.__openclaw?.transport;
const qqMessageId = value => safeId(value) && canCorrelateQqId(value);
const sourceId = message => transport(message)?.channel === "qqbot" && qqMessageId(transport(message).messageId)
  ? transport(message).messageId : null;

function blank(status) {
  return {
    status,
    phases: { receivedAt: null, queueMs: null, firstTextMs: null, toolMs: null, deliveredMs: null },
    knownToolCount: 0,
    toolCount: 0,
    firstDeliveryAt: null,
    deliverySource: null,
    deliveryScope: null,
  };
}

// null means contradictory metadata. undefined means no unambiguous destination.
// Only an exact session or its canonical key can supply a missing target.
function qqRoute(sessionKey, session, trigger, replyMeta) {
  if (given(session?.key) && session.key !== sessionKey) return null;
  const dc = session?.deliveryContext, alt = session?.delivery?.context, origin = session?.origin;
  const sender = trigger.__openclaw?.senderIdentity;
  const inbound = transport(trigger), outbound = replyMeta?.transport;
  const channels = [dc?.channel, alt?.channel, origin?.channel, session?.channel, session?.lastChannel,
    inbound?.channel, outbound?.channel, sender?.pluginId];
  if (channels.some(c => given(c) && (typeof c !== "string" || c.toLowerCase() !== "qqbot"))) return null;

  const key = /^agent:[^:]+:qqbot:(?:(?!(?:group|c2c|direct|dm):)([^:]+):)?(group|c2c|direct|dm):((?:c2c:)?[^:]+)$/i.exec(sessionKey);
  if (/:qqbot:/i.test(sessionKey) && !key) return null;
  const account = key?.[1];
  const accounts = [sender?.accountId, inbound?.accountId, outbound?.accountId, dc?.accountId,
    alt?.accountId, origin?.accountId, session?.accountId, session?.lastAccountId,
    account?.toLowerCase() === "default" ? "default" : account].filter(given);
  if (accounts.some(id => !safeId(id)) || new Set(accounts).size > 1) return null;

  const scope = key?.[2].toLowerCase();
  const peer = scope === "group" ? key[3] : key?.[3].replace(/^c2c:/i, "");
  const fallback = key && canonicalize("qqbot:" + scope + ":" + peer);
  if (key && !fallback.ok) return null;
  const destination = resolveQqSendTo({ sessionKey, session });
  if (destination.ok && fallback && destination.to.toLowerCase() !== fallback.to.toLowerCase()) return null;
  const selected = destination.ok ? destination : fallback;
  // The send resolver uses the first populated field. History must also
  // validate lower-priority fields and malformed targets without a channel.
  // An old lastTo, origin or transport target alone cannot establish a route.
  for (const value of [dc?.to, alt?.to, origin?.to, session?.lastTo, inbound?.to, outbound?.to]) {
    if (!given(value)) continue;
    const candidate = canonicalize(value);
    if (!candidate.ok || (selected && candidate.to.toLowerCase() !== selected.to.toLowerCase())) return null;
  }
  if (!selected) return;
  return { to: selected.to, scope: selected.scope, targetId: selected.targetId, accountId: accounts[0] || "default" };
}

// The history page needs to decide whether a group log refresh is useful
// before rendering individual turns. No per-message checks are skipped.
export function qqHistoryScope(sessionKey, session) {
  return qqRoute(sessionKey, session, {})?.scope;
}

function differentTurn(trigger, replyMeta, inbound) {
  const runId = replyMeta?.runId, triggerRun = historyRunId(trigger);
  const replyTo = replyMeta?.transport?.replyToId, outbound = replyMeta?.transport?.messageId;
  return (given(replyTo) && replyTo !== inbound) || (given(outbound) && !qqMessageId(outbound)) ||
    (given(runId) && given(triggerRun) && runId !== triggerRun);
}

// Shared with the trace route. Only an explicit tool step may be skipped.
// Unknown blocks and attachments must not hide a possible second response.
const carriesMedia = item => [item?.attachments, item?.mediaUrl, item?.mediaUrls]
  .some(v => Array.isArray(v) ? v.length > 0 : typeof v === "string" ? !!v.trim() : v != null);
export function isQqToolPlan(row) {
  const blocks = toolBlocks(row);
  return row?.role === "assistant" && row.model !== "delivery-mirror" && !carriesMedia(row) && blocks.some(isToolCall) &&
    blocks.every(b => !carriesMedia(b) && (isToolCall(b) || isToolResult(b) || b?.type === "thinking" ||
      (b?.type === "text" && typeof b.text === "string" && !b.text.trim())));
}

function turnFor(messages, selectedIndex) {
  const selected = messages[selectedIndex];
  let start = selectedIndex - 1;
  while (start >= 0 && !isBoundary(messages[start])) start--;
  const trigger = messages[start];
  const inbound = sourceId(trigger);
  if (!isUser(trigger) || !inbound) return null;
  if (messages.some((row, i) => i !== start && isUser(row) && sourceId(row) === inbound)) return null;

  // Reject structural association when gateway metadata contradicts it.
  if (differentTurn(trigger, selected.__openclaw, inbound)) return null;

  let end = selectedIndex + 1;
  while (end < messages.length && !isBoundary(messages[end])) end++;
  const nonempty = text => typeof text === "string" && Boolean(text.trim());
  let singleReply = selected.model !== "delivery-mirror" && (nonempty(selected.content) ||
    toolBlocks(selected).some(b => b?.type === "text" ? nonempty(b.text) : ["image","audio","video","file","media"].includes(b?.type)));
  let run;
  for (let i = start; i < end && singleReply; i++) {
    const row = messages[i], rowRun = historyRunId(row);
    run ??= rowRun;
    if (row?.customType === "run-failed-before-reply" ||
        (rowRun != null && (!safeId(rowRun) || run !== rowRun))) singleReply = false;
    if (i === selectedIndex || row?.role !== "assistant" || row.model === "delivery-mirror") continue;
    if (i > selectedIndex || !isQqToolPlan(row) || differentTurn(trigger, row.__openclaw, inbound)) singleReply = false;
  }
  return { trigger, inbound, preceding: messages.slice(start + 1, selectedIndex), singleReply };
}

function measureTools(messages, runId, replyAt) {
  const calls = new Map();
  for (const message of messages) {
    if (runId && historyRunId(message) && historyRunId(message) !== runId) continue;
    const at = message?.timestamp;
    if (message?.role === "assistant") {
      for (const block of toolBlocks(message).filter(isToolCall)) {
        if (safeId(block.id)) calls.set(block.id, calls.has(block.id) ? null : { at, until: null });
      }
    }
    const results = message?.role === "toolResult" ? [message.toolCallId]
      : isToolResultRow(message) ? toolBlocks(message).map(block => block.tool_use_id || block.toolCallId)
      : [];
    for (const id of results) {
      const call = calls.get(id);
      if (call && call.until === null && timestamp(call.at) && timestamp(at) &&
          (!timestamp(replyAt) || at <= replyAt) && duration(at - call.at)) call.until = at;
    }
  }
  const intervals = [...calls.values()].filter(call => call && call.until !== null);
  intervals.sort((a, b) => a.at - b.at);
  let total = 0, end = 0;
  for (const { at, until } of intervals) {
    total += Math.max(0, until - Math.max(at, end));
    end = Math.max(end, until);
  }
  return { toolCount: calls.size, knownToolCount: intervals.length, toolMs: intervals.length ? total : null };
}

async function readBounded(file, limit) {
  let handle;
  try {
    handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > limit) return "";
    const length = Math.min(stat.size, limit);
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, stat.size - length);
    return bytesRead === length ? buffer.toString("utf8") : "";
  } catch {
    return "";
  } finally {
    await handle?.close().catch(() => {});
  }
}

function exactAccount(record, accountId) {
  if (record.accountId != null && record.accountId !== accountId) return false;
  const prefix = record.prefix ?? "";
  const explicit = [...prefix.matchAll(/\[qqbot(?::|\]\s*\[)([^\]]+)\]/g)];
  if (explicit.some(m => m[1] !== accountId)) return false;
  return record.accountId === accountId || explicit.length > 0 || prefix.includes("[" + accountId + "]");
}

function collectLog(records, route, inbound, includeHost = false) {
  if (!route || route.scope !== "group") return {};
  const group = route.targetId.toLowerCase().slice(0, 6);
  const messageHash = sha(inbound).slice(0, 16);
  const targetHashes = new Set(
    [route.targetId, route.targetId.toLowerCase(), route.targetId.toUpperCase(), route.to, route.to.toLowerCase()]
      .map(value => sha(value).slice(0, 16)),
  );
  const fragments = new Set(), waits = new Set(), received = new Set();
  const preflights = includeHost ? new Set() : null;
  let send = null, seen = false;
  for (const record of records) {
    if (!exactAccount(record, route.accountId)) continue;
    if (record.messageHash === messageHash && targetHashes.has(record.targetHash)) {
      waits.add(record.queueMs);
      preflights?.add(record.preflightMs);
    }
    if (record.id !== inbound || (record.group !== group && record.group !== route.targetId.toLowerCase())) continue;
    seen = true;
    if (record.phase === "received" && timestamp(record.at) && timestamp(record.at - record.elapsed)) {
      received.add(record.at - record.elapsed);
    }
    if (record.phase === "first-partial") fragments.add(record.elapsed);
    if (record.phase === "qq-send-ok" && timestamp(record.at) && (!send || record.elapsed < send.elapsed)) send = record;
  }
  // A replay of the same QQ source can produce multiple runs; keep ambiguous
  // timings unknown if the retained logs show more than one ingress.
  if (received.size > 1) return { seen: true, replayed: true };
  // Keep the public integer contract. A trace must not silently merge two
  // conflicting measurements that happened to round to the same integer.
  const rounded = waits.size === 1 ? waits.values().next().value : null;
  const precise = preflights?.size === 1 ? preflights.values().next().value : undefined;
  const conflict = preflights?.size > 1 ||
    (precise !== undefined && (!duration(precise) || Math.round(precise) !== rounded));
  return {
    receivedAt: received.size === 1 ? received.values().next().value : null,
    firstTextMs: fragments.size === 1 ? fragments.values().next().value : null,
    firstConflict: fragments.size > 1,
    queueMs: conflict ? null : rounded,
    preflightMs: conflict ? undefined : precise,
    send, seen,
  };
}

async function firstReceipt(dir, route, inbound, selected, turnScoped) {
  if (!dir || !route) return null;
  const key = sha(JSON.stringify([route.accountId.trim(), route.to.toLowerCase(), inbound]));
  try {
    const ledger = JSON.parse(await readBounded(path.join(dir, key + ".json"), receiptBytes));
    if (ledger?.v !== 1 || ledger.key !== key || !ledger.operations ||
        typeof ledger.operations !== "object" || Array.isArray(ledger.operations)) return null;
    const operations = Object.entries(ledger.operations);
    if (operations.length > 256) return null;
    // A reply may omit its channel while carrying a specific outbound ID.
    // Its channel, account and parent have already been checked above.
    const outbound = transport(selected)?.messageId;
    const exact = outbound && outbound !== inbound;
    if (!exact && !turnScoped) return null;
    const valid = operations
      .filter(([op, record]) => /^[a-f0-9]{64}$/.test(op) && record?.type === "delivery" &&
        record.state === "confirmed" && qqMessageId(record.messageId) && (!exact || record.messageId === outbound) &&
        timestamp(record.preparedAt) && timestamp(record.confirmedAt) && duration(record.confirmedAt - record.preparedAt));
    // Keep preparation tied to the earliest confirmation. A tied pair with
    // contradictory starts must not support a journal-based duration.
    let first;
    for (const [, record] of valid) {
      if (!first || record.confirmedAt < first.confirmedAt ||
          (record.confirmedAt === first.confirmedAt && record.preparedAt < first.preparedAt)) first = record;
    }
    if (!first) return null;
    return { at: first.confirmedAt, preparedAt:first.preparedAt, scope: exact ? "reply" : "turn" };
  } catch {
    return null;
  }
}

// A send marker is scoped to one inbound QQ turn. Never attach it to a
// different account, chat, retry, or a specific fragment of a multipart reply.
export function qqDeliveryFromLogs(logs, trigger, sessionKey, session, replyMeta) {
  const inbound = sourceId(trigger);
  if (!isUser(trigger)) return null;
  const route = qqRoute(sessionKey, session, trigger, replyMeta);
  if (route === null || differentTurn(trigger, replyMeta, inbound)) return "conflict";
  if (!inbound) return given(transport(trigger)?.messageId) ? "conflict" : "unresolved";
  if (!route) return "unresolved";
  if (route.scope !== "group" || !timestamp(trigger.timestamp)) return null;
  const log = collectLog(logs.recordsFor(inbound, trigger.timestamp), route, inbound);
  if (log.replayed) return "conflict";
  return log.send ? "sent" : log.seen ? "seen" : null;
}

export function createQqReplyTiming({ logDir, logs, configFile, receiptsDir, hostPhases, now = Date.now } = {}) {
  // Standalone callers must opt in to filesystem access. The console injects its shared reader.
  const reader = logs || (logDir || configFile ? createConsoleLogs({ logDir, configFile, now }) : null);
  return async function qqReplyTiming({ sessionKey, messageId, raw, session, includeHost = false, refresh = false, receiptOrigin }) {
    if (typeof sessionKey !== "string" || !sessionKey) return blank("not_qq");
    if (!/:qqbot:/i.test(sessionKey || "") && !(session?.key === sessionKey &&
        [session.deliveryContext?.channel, session.delivery?.context?.channel, session.channel, session.lastChannel]
          .some(c => typeof c === "string" && c.toLowerCase() === "qqbot"))) {
      return blank("not_qq");
    }
    const selectedId = Number.isSafeInteger(messageId) ? String(messageId) : messageId;
    if (!safeId(selectedId) || (raw?.sessionKey && raw.sessionKey !== sessionKey) ||
        (raw?.sessionId && session?.sessionId && raw.sessionId !== session.sessionId) || !Array.isArray(raw?.messages)) {
      return blank("not_found");
    }
    const messages = raw.messages.slice(-1000);
    let selectedIndex = -1;
    for (const [i, message] of messages.entries()) {
      const id = message?.__openclaw?.id;
      if ((Number.isSafeInteger(id) ? String(id) : id) !== selectedId) continue;
      if (selectedIndex !== -1) return blank("unknown");
      selectedIndex = i;
    }
    const selected = messages[selectedIndex];
    if (selected?.role !== "assistant") return blank("not_found");
    const turn = turnFor(messages, selectedIndex);
    if (!turn) return blank("unknown");

    const { trigger, inbound, preceding, singleReply } = turn;
    const route = qqRoute(sessionKey, session, trigger, selected.__openclaw);
    if (route === null) return blank("unknown");
    const date = trigger.timestamp;
    const { toolCount, knownToolCount, toolMs } = measureTools(preceding, historyRunId(selected) || historyRunId(trigger), selected.timestamp);
    const group = reader && singleReply && route?.scope === "group" && timestamp(date);
    const manual = includeHost === true && refresh === true;
    const [logSource, candidate] = await Promise.all([
      group ? (manual ? reader.refresh({manual:true}) : reader.refresh()) : null,
      firstReceipt(receiptsDir, route, inbound, selected, singleReply),
    ]);
    const log = collectLog(group ? reader.recordsFor(inbound, date) : [], route, inbound, includeHost === true);
    const firstConflict = includeHost === true && log.firstConflict;
    const receipt = (log.replayed || firstConflict) && candidate?.scope !== "reply" ? null : candidate;
    // Only a user-opened trace can request the extra read. An absent host
    // source must never erase independent QQ timing or receipt evidence.
    let hostTiming;
    if (firstConflict) hostTiming = {version:1, state:"ambiguous"};
    else if (includeHost === true && singleReply && !log.replayed && route?.scope === "group" && timestamp(date) && hostPhases) {
      try {
        const stale = logSource?.status === "stale" || logSource?.status === "missing";
        hostTiming = await hostPhases({sessionKey, session, rawSessionId:raw.sessionId,
          trigger, selected, route, inbound,
          ...(stale ? {} : {receivedAt:log.receivedAt, firstTextMs:log.firstTextMs}),
          refresh:manual, allowReceivedHint:logSource?.status === "ready" || logSource?.status === "partial"});
      } catch { /* optional source */ }
    }
    const useSendLog = !firstConflict && !receipt && singleReply && log.send;
    const firstDeliveryAt = receipt?.at ?? (useSendLog ? log.send.at : null);
    const deliveredMs = useSendLog ? log.send.elapsed
      : !firstConflict && receipt && log.receivedAt && duration(receipt.at - log.receivedAt) ? receipt.at - log.receivedAt : null;
    const phases = {
      receivedAt: log.receivedAt ?? null,
      queueMs: log.queueMs ?? null,
      ...(includeHost === true && duration(log.preflightMs) ? {preflightMs:log.preflightMs} : {}),
      firstTextMs: log.firstTextMs ?? null,
      toolMs,
      deliveredMs,
      ...(useSendLog && duration(log.send.sendMs) ? { firstSendMs:log.send.sendMs } : {}),
    };
    const status = firstDeliveryAt !== null || Object.values(phases).some(value => value !== null) ? "observed" : "unknown";
    // An incoming-message lookup can already have verified the journal. Its
    // internal origin may only invalidate a duration, never create a receipt,
    // weaken an existing host observation or trigger another journal query.
    const hostOrigin = includeHost === true && hostTiming?.state === "matched" &&
      timestamp(hostTiming.receivedAt) ? hostTiming.receivedAt : null;
    const verifiedOrigin = timestamp(receiptOrigin) ? Math.max(receiptOrigin, hostOrigin ?? 0) : hostOrigin;
    return {
      status, phases, knownToolCount, toolCount, firstDeliveryAt, logSource,
      ...(hostTiming ? {hostTiming} : {}),
      ...(receipt && verifiedOrigin !== null && (receipt.preparedAt < verifiedOrigin ||
          ((logSource?.status === "ready" || logSource?.status === "partial") &&
            timestamp(log.receivedAt) && receipt.preparedAt < log.receivedAt))
        ? {journalReceiptConflict:true} : {}),
      deliverySource: receipt ? "receipt" : useSendLog ? "qq_send_log" : null,
      deliveryScope: receipt?.scope ?? (useSendLog ? "turn" : null),
    };
  };
}
