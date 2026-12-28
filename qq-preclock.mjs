// These records are sample-limited. A missing row is not a zero duration.
// Call only after matching the audit, session, source and gateway invocation.
const phases = [
  "sourceMs","scopeMs","workspaceMs","mediaMs","sessionMs","modelMs",
  "directivesMs","inlineMs","resolverTailMs","rebindMs","preparedMs",
  "runtimeScopeMs","admissionMs","skillsMs","thinkingMs","embeddedMs",
  "accountMs","runnerMs","queuePromptMs","routeMs","imagesMs","cronMs",
];
const frontKeys = ["v","sourceHash","wall","totalMs",...phases];
const historyKeys = ["sourceH","coldAccepted","hotAccepted","elapsedMs"];
const exactKeys = (obj,keys) => Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
const micros = value => Math.round(value*1000);
const duration = (n,max) => Number.isFinite(n) && n>=0 && n<=max && micros(n)/1000===n;
const stamp = n => Number.isFinite(n) && n>=1e12 && n<1e13 && Number.isSafeInteger(micros(n));

function front(r,at,{received,start}) {
  if (!exactKeys(r,frontKeys) || r.v!==1 || !Number.isSafeInteger(r.wall) ||
      !stamp(r.wall) || !duration(r.totalMs,120000)) return null;
  const begin=micros(r.wall), total=micros(r.totalMs), finish=begin+total;
  if (begin<micros(received)-35000 || begin>micros(start) ||
      finish>micros(start)+40000 || Math.abs(micros(at)-finish)>275000) return null;
  const parts={};
  let remaining=total;
  for (const key of phases) {
    const value=r[key];
    if (!(key==="runtimeScopeMs" && value===null)) {
      if (!duration(value,r.totalMs)) return null;
      remaining-=micros(value);
    }
    parts[key]=value;
  }
  // Only the runtime step may be skipped. Account for rounding of all 22
  // intervals in integer microseconds, without inventing a runtime measurement.
  const skipped=parts.runtimeScopeMs===null;
  if (remaining < -16 || (!skipped && remaining>16)) return null;
  return {ms:r.totalMs,parts,unsegmentedMs:skipped?Math.max(0,remaining)/1000:null};
}

function history(r,at,{received,end}) {
  if (!exactKeys(r,historyKeys) || typeof r.coldAccepted!=="boolean" || typeof r.hotAccepted!=="boolean" ||
      (r.coldAccepted && r.hotAccepted) || !duration(r.elapsedMs,180000) ||
      micros(at)<micros(received) || micros(at)>micros(end)+180000) return null;
  return {ms:r.elapsedMs,cold:r.coldAccepted,hot:r.hotAccepted};
}

// Only structured logger prefixes are allowed, never a tag embedded in an
// arbitrary log message. The emitters produce single-line canonical JSON.
const tagged = /^(?:\[(?!qq-preclock128\]|qq-history-fast-v1\])[\w./:-]{1,80}\][ \t]+){0,3}\[qq-(preclock128|history-fast-v1)\] (.*)$/;
export function readPreclock(records,scope) {
  const {runHash,process,received,start,end}=scope??{};
  if (!Array.isArray(records) || records.length>128 || typeof runHash!=="string" ||
      !/^[a-f0-9]{16}$/.test(runHash) || typeof process!=="string" || !process ||
      !stamp(received) || !stamp(start) || !stamp(end) || !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) || received>start || start>end || end-received>180000) return {};
  const result={}, seen=new Set();
  for (const rec of records) {
    if (typeof rec?.body!=="string" || rec.body.length>16384) continue;
    const match=tagged.exec(rec.body);
    if (!match) continue;
    const [,tag,raw]=match;
    const prep=tag==="preclock128", name=prep?"preclock":"historyFast";
    const hashKey=prep?"sourceHash":"sourceH";
    let r;
    if (rec.body.length<=4200) {
      try { r=JSON.parse(raw); } catch {}
    }
    // A damaged or duplicate source field must not hide an ambiguous match.
    const marker='"'+hashKey+'":"'+runHash+'"';
    if (r?.[hashKey]!==runHash && !raw.includes(marker)) continue;
    const duplicate=name+"@"+rec.at;
    if (rec.process===process && stamp(rec.at) && r?.[hashKey]===runHash &&
        !Object.hasOwn(result,name+"Invalid") && JSON.stringify(r)===raw) {
      const value=prep?front(r,rec.at,scope):history(r,rec.at,scope);
      if (value) {
        const signature=duplicate+":"+rec.body;
        if (seen.has(signature)) continue;
        if (!Object.hasOwn(result,name)) {
          result[name]=value;
          seen.add(signature);
          continue;
        }
      }
    }
    // Quarantine only the affected stream. A timestamp or a similar-looking
    // payload alone is never sufficient to join records from multiple runs.
    delete result[name];
    result[name+"Invalid"]=true;
  }
  return result;
}
