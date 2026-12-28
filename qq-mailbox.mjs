// Optional diagnostic for slow same-group selections, independent of SDK
// preflight. Only runH identifies the selected turn. The holder describes a
// different input and must never be used to attribute this measurement.
import {createHash} from "node:crypto";

export const mailboxTag = "[qq-admission-passive] ";
const hash = s => createHash("sha256").update(s, "utf8").digest("hex");
const shortHash = s => typeof s === "string" && /^[a-f0-9]{16}$/.test(s);
const instance = s => typeof s === "string" && /^[a-f0-9]{32}\/[1-9]\d{0,8}\/[a-f0-9]{32}$/.test(s);
const validMs = n => Number.isSafeInteger(n) && n >= 0 && n <= 180000;
const fields = new Set(["v","phase","runH","messageH","sessionH","seq","initialHolderSeq",
  "initialHolderRunH","initialHolderMessageH","reserveToSelectMs","anotherClaimHeldMs","withoutClaimMs"]);

// A damaged record with an attributable run must not be silently outvoted by
// another row. Keep only its owner for conflict detection. No raw data escapes.
export function parseMailbox(message, at, process) {
  if (typeof message !== "string" || message.length > 1024 || !message.startsWith(mailboxTag)) return;
  const raw = message.slice(mailboxTag.length);
  let q;
  try { q = JSON.parse(raw); } catch { return; }
  if (q?.v !== 1 || q.phase !== "mailbox-selected" || !shortHash(q.runH)) return;
  const waitMs = q.reserveToSelectMs, heldMs = q.anotherClaimHeldMs, otherMs = q.withoutClaimMs;
  // All three monotonic intervals are independently rounded to whole ms.
  if (!Number.isFinite(at) || at < 1e12 || at >= 1e13 || !instance(process) ||
      !shortHash(q.sessionH) || JSON.stringify(q) !== raw || Object.keys(q).some(k => !fields.has(k)) ||
      !["messageH","initialHolderRunH","initialHolderMessageH"].every(k => q[k] == null || shortHash(q[k])) ||
      !["seq","initialHolderSeq"].every(k => q[k] == null || Number.isSafeInteger(q[k]) && q[k] >= 0) ||
      ![waitMs, heldMs, otherMs].every(validMs) || waitMs < 250 || heldMs > waitMs || otherMs > waitMs ||
      Math.abs(heldMs + otherMs - waitMs) > 1) return {runHash:q.runH, invalid:true};
  return {at, process, runHash:q.runH, sessionHash:q.sessionH, fingerprint:hash(raw), waitMs, heldMs, otherMs};
}

// Called only after the host proves a unique inbound ID and matching audit
// window. Apply the same 40 ms timestamp allowance used by the QQ sampler.
export function readMailbox(records, {runHash, sessionKey, received, start, process} = {}) {
  if (!Array.isArray(records) || !records.length || !instance(process) || !shortHash(runHash) ||
      typeof sessionKey !== "string" || !/^agent:main:qqbot:group:[a-f0-9]{32}$/i.test(sessionKey) ||
      !Number.isFinite(received) || received < 1e12 || !Number.isSafeInteger(start) ||
      start < received || start - received > 180000) return {};
  const sessionHash = hash(sessionKey).slice(0,16);
  let selected;
  for (const row of records) {
    if (row?.runHash !== runHash) continue;
    if (row.invalid || row.sessionHash !== sessionHash || row.process !== process ||
        row.at < received || row.at > start + 40 || row.waitMs > row.at - received + 40 ||
        row.waitMs > start - received + 1 || (selected &&
          (row.at !== selected.at || row.fingerprint !== selected.fingerprint))) return {mailboxInvalid:true};
    selected = row;
  }
  if (!selected) return {};
  const {waitMs, heldMs, otherMs} = selected;
  return {mailbox:{waitMs, heldMs, otherMs}};
}
