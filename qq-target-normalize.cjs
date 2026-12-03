/* QQ-TARGET-NORMALIZE v1
 * Canonical send targets are only qqbot:c2c:<id> and qqbot:group:<id>.
 * ID bytes are kept as written (no case rewrite). Session keys are rejected.
 */
"use strict";

const OPENID_HEX_RE = /^[0-9a-fA-F]{32}$/;
const OPENID_UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const GROUP_ID_RE = /^[A-Za-z0-9_-]{6,80}$/;

const C2C_PREFIXES = [
  "qqbot:channel:c2c:",
  "channel:c2c:",
  "qqbot:user:c2c:",
  "user:c2c:",
  "user:direct:",
  "user:dm:",
  "qqbot:direct:",
  "qqbot:dm:",
  "qqbot:user:",
  "qqbot:c2c:",
  "direct:",
  "dm:",
  "user:",
  "c2c:",
];
const GROUP_PREFIXES = [
  "qqbot:group:",
  "group:",
];

function fail(reason) {
  return { ok: false, reason };
}

function looksLikeSessionKey(value) {
  const s = String(value || "");
  if (/^agent:/i.test(s)) return true;
  if (/\|/.test(s)) return true;
  if (/:(?:main|qqbot|direct|group):.*:(?:main|qqbot|direct|group):/i.test(s)) return true;
  return false;
}

function isC2cId(id) {
  return OPENID_HEX_RE.test(id) || OPENID_UUID_RE.test(id);
}

function isGroupId(id) {
  if (!GROUP_ID_RE.test(id)) return false;
  if (id.includes(":")) return false;
  return true;
}

function stripKnownPrefix(raw, prefixes) {
  const lower = raw.toLowerCase();
  for (const prefix of prefixes) {
    if (lower.startsWith(prefix)) return raw.slice(prefix.length);
  }
  return null;
}

function canonicalize(input) {
  if (typeof input !== "string") return fail("missing-to");
  const raw = input.trim();
  if (!raw) return fail("missing-to");
  if (looksLikeSessionKey(raw)) return fail("session-key-not-allowed");
  if (/\s/.test(raw)) return fail("invalid-to");

  // Malformed group:c2c:<id> must not be treated as a group send.
  const lowered = raw.toLowerCase();
  if (lowered.startsWith("qqbot:group:c2c:") || lowered.startsWith("group:c2c:")) {
    return fail("invalid-to");
  }

  const c2cRest = stripKnownPrefix(raw, C2C_PREFIXES);
  if (c2cRest != null) {
    if (!isC2cId(c2cRest)) return fail("invalid-to");
    return { ok: true, to: `qqbot:c2c:${c2cRest}`, scope: "c2c", targetId: c2cRest };
  }

  const groupRest = stripKnownPrefix(raw, GROUP_PREFIXES);
  if (groupRest != null) {
    if (!isGroupId(groupRest) || isC2cPrefixId(groupRest)) return fail("invalid-to");
    return { ok: true, to: `qqbot:group:${groupRest}`, scope: "group", targetId: groupRest };
  }

  // Official normalizeTarget2: bare openid => c2c. Never take a suffix out of a session key.
  if (isC2cId(raw)) {
    return { ok: true, to: `qqbot:c2c:${raw}`, scope: "c2c", targetId: raw };
  }
  return fail("invalid-to");
}

function isC2cPrefixId(id) {
  return /^c2c:/i.test(id);
}

function parse(input) {
  const r = canonicalize(input);
  if (!r.ok) return r;
  return r;
}

function deliveryTo(session) {
  if (!session || typeof session !== "object") return "";
  const dc = session.deliveryContext || session.delivery?.context || {};
  const to = dc.to || session.origin?.to || session.lastTo || "";
  return typeof to === "string" ? to : "";
}

function resolveQqSendTo({ sessionKey, target, session } = {}) {
  if (sessionKey) {
    if (!session || session.key !== sessionKey) {
      return fail("session-not-found");
    }
    const channel = session.deliveryContext?.channel || session.delivery?.context?.channel || session.channel || "";
    if (String(channel).toLowerCase() !== "qqbot") return fail("not-qq-session");
    const raw = deliveryTo(session);
    if (!raw) return fail("missing-to");
    const r = canonicalize(raw);
    if (!r.ok) return r;
    const accountId = session.deliveryContext?.accountId || session.delivery?.context?.accountId || session.accountId || "default";
    return { ok: true, to: r.to, scope: r.scope, targetId: r.targetId, accountId, sessionKey };
  }
  if (target) {
    const r = canonicalize(target);
    if (!r.ok) return r;
    return { ok: true, to: r.to, scope: r.scope, targetId: r.targetId, accountId: "default" };
  }
  return fail("need-session-or-target");
}

function publicSessionDelivery(s) {
  if (!s || typeof s !== "object") return {};
  const dc = s.deliveryContext || s.delivery?.context;
  const originTo = s.origin && typeof s.origin.to === "string" ? { to: s.origin.to } : undefined;
  return {
    deliveryContext: dc && (dc.to || dc.channel || dc.accountId)
      ? { channel: dc.channel, to: dc.to, accountId: dc.accountId }
      : undefined,
    origin: originTo,
    lastTo: typeof s.lastTo === "string" ? s.lastTo : undefined,
  };
}

module.exports = {
  canonicalize,
  parse,
  deliveryTo,
  resolveQqSendTo,
  publicSessionDelivery,
  OPENID_HEX_RE,
  OPENID_UUID_RE,
};
