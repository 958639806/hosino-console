// An obscured value can recur on unrelated turns. It never identifies a
// sender, a request or a platform acknowledgement. Callers retain their own
// syntax checks for each kind of identifier.
export function canCorrelateQqId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 256 &&
    !/(?:\*{2,}|\.{3}|[<>…\[\]]|^(?:ROBOT)?(?:redacted|censored|truncated|masked|null|unknown|undefined|\*)$)/i.test(value);
}

// QQ timing lines may end with space-separated diagnostics. They cannot
// redefine the measured event or turn an error into a successful observation.
export function validQqLatencyTail(text, phase) {
  if (text==="") return true;
  if (typeof text!=="string" || /[\r\n\0]/.test(text)) return false;
  const seen=new Set(["id","group","phase","elapsedms"]);
  for (const token of text.split(/[ \t]+/)) {
    const match=/^([a-zA-Z][\w.-]*)=([^\s=,]+)$/.exec(token);
    if (!match) return false;
    const key=match[1].toLowerCase(), value=match[2];
    // A duplicate optional duration cannot invalidate the independently
    // confirmed send. Only a single well-formed duration will be displayed.
    if (phase==="qq-send-ok" && key==="sendms") continue;
    if (seen.has(key)) return false;
    seen.add(key);
    if (key==="status" && !["ok","success","succeeded"].includes(value)) return false;
    if (key==="error" && !["false","0","null","none"].includes(value)) return false;
  }
  return true;
}
