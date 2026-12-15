// Owner-only projection of stored memories. Never ask the embedding provider or
// retrieve vectors, raw transports, vector-store metadata or flagged memories.
import { createHash } from "node:crypto";
import { TOPICS, topicsIn } from "./conversation-opinions.mjs";
import { redact } from "./memory-search.mjs";

const LIMIT = 90, PAGE = 120;
const fields = ["data","createdAt","user_id","channel","source_session_key","source_openid_or_peer","oc_visibility","oc_source_channel"];
const labels = new Map(TOPICS.map(t => [t.id, t.label]));
const digest = value => createHash("sha256").update(value).digest("hex").slice(0,20);
const unavailable = () => Object.assign(new Error("记忆库暂时无法读取，请稍后再试。"),{http:502,code:"sky_unavailable"});
const clip = (s,n) => {
  const chars = Array.from(s);
  return chars.length > n ? chars.slice(0,n-1).join("").trimEnd()+"…" : s;
};
function clean(value) {
  if (typeof value !== "string") return "";
  const line = value.slice(0,2048)
    .replace(/^\s*\[\s*(?:[^\]()]{0,40}?\s*\(\s*)?[0-9a-f]{32}\s*\)?\s*\]\s*/i, "")
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\s]+/g," ").trim();
  return redact(line)
    .replace(/(?:https?|file):\/\/\S+/gi,"〔链接〕")
    .replace(/(?:agent|session|qqbot):[^\s，。！、；：]+/gi,"〔会话〕")
    .replace(/[0-9a-f]{32,}/gi,"〔标识〕")
    .replace(/<redacted>/g,"〔已隐藏〕")
    .replace(/</g,"＜").replace(/>/g,"＞");
}
function atOf(value) {
  let n;
  if (typeof value === "number" || typeof value === "string" && /^\d{10,13}$/.test(value)) {
    n = Number(value);
    if (n < 1e11) n *= 1000;
  } else if (typeof value === "string" && /^\d{4}-\d\d-\d\d(?:[T ]|$)/.test(value)) n = Date.parse(value);
  return Number.isSafeInteger(n) && n > 0 && n < 253402272000000 ? n : null;
}

function origin(payload, attr, nameOf) {
  const keys = [...new Set(attr?.keys || [])];
  const groups = keys.filter(k => /^group:[0-9a-f]{32}$/i.test(k));
  const groupIds = new Set(groups.map(k => k.slice(6).toLowerCase()));
  // Older records sometimes repeat the group ID in the generic peer field.
  // memAttr may also have resolved a display name through the alias table.
  const people = keys.filter(k => /^person:[0-9a-f]{32}$/i.test(k) && !groupIds.has(k.slice(7).toLowerCase()));
  const inferred = attr?.attrSrc === "prefix" || attr?.attrSrc === "user_id" &&
    /^peer:/i.test(payload.user_id) && !/^peer:[0-9a-f]{32}$/i.test(payload.user_id);
  // Shared buckets, same display names, ambiguous sources and inferred names
  // never establish a person-to-person link. A real group may still be known.
  const person = people.length === 1 && !inferred ? people[0] : "";
  const group = groups.length === 1 ? groups[0] : "";
  const tag = key => key ? digest(key.toLowerCase()) : "";
  const name = key => key ? clip(clean(nameOf(key)),20) : "";
  const groupName = group ? name(group) || "群聊 " + tag(group).slice(0,4) : "";
  const personName = person ? name(person) || "朋友 " + tag(person).slice(0,4) : "";
  const visible = payload.oc_visibility || payload.channel;
  const channel = groupName || (visible === "group" ? "群聊" : visible === "private" || visible === "direct" ||
    /:direct:[a-f0-9]{32}$/i.test(payload.source_session_key) ? "私聊" : "");
  const inferredName = inferred ? clip(clean(attr.inferredName),16) : "";
  const who = personName || (inferredName ? inferredName + "（推测）" : "");
  return {
    subject: tag(person || group), subjectType: person ? "person" : group ? "group" : "unknown",
    group: tag(group), groupName, inferred,
    source: [channel,who].filter(Boolean).join(" · ") || "未归属的记忆",
  };
}

function project(points,{flags,attribute,nameOf}) {
  const nodes = new Map();
  for (const pt of points) {
    const p = pt?.payload;
    if (!p || typeof p.data !== "string" || !(typeof pt.id === "string" && pt.id.length && pt.id.length <= 128 ||
        Number.isSafeInteger(pt.id) && pt.id >= 0)) continue;
    const key = String(pt.id);
    if (nodes.has(key) || Object.hasOwn(flags,key) && flags[key]) continue;
    const text = clip(clean(p.data),220);
    if (!text) continue;
    const topics = [...new Set(topicsIn(text))].filter(id => labels.has(id)).slice(0,4);
    const first = text.split(/[。！？!?]/u,1)[0].trim();
    const topicLabels = Object.fromEntries(topics.map(id => [id,labels.get(id)]));
    nodes.set(key,{
      id: "mem-" + digest("point:" + key), kind: "memory", title: clip(first || text,18), text,
      at: atOf(p.createdAt), topics, topic: labels.get(topics[0]) || "日常", topicLabels,
      ...origin(p,attribute(p),nameOf),
    });
  }
  return [...nodes.values()].sort((a,b) => (b.at || 0) - (a.at || 0));
}

export async function readSkyMemories({scroll,flags={},attribute,nameOf=()=>null}) {
  const params = {limit:PAGE,with_vector:false,with_payload:fields};
  const options = {flags,attribute,nameOf};
  let page, ordered = true;
  try {
    page = await scroll({...params,order_by:{key:"createdAt",direction:"desc"}});
  } catch (e) {
    // Older collections may have no range index on createdAt. Never send
    // Qdrant's error payload (potentially including document data) to the UI.
    if (/^(?:Abort|Timeout)Error$/.test(e?.name) || /Qdrant (?:401|403|404|429|5\d\d)\b/.test(e?.message)) throw unavailable();
    ordered = false;
  }
  if (ordered && !Array.isArray(page?.points)) throw unavailable();
  // An ordered scan excludes undated records. Empty or short results need
  // a second, bounded scroll so legacy records are not silently lost.
  const rows = ordered ? page.points.slice(0,PAGE) : [];
  let limited = rows.length === PAGE || page?.next_page_offset != null;
  if (rows.length < PAGE) {
    let other;
    try { other = await scroll({...params}); } catch { throw unavailable(); }
    if (!Array.isArray(other?.points)) throw unavailable();
    const ids = new Set(rows.map(row => row?.id));
    const extra = other.points.slice(0,PAGE).filter(row => !ids.has(row?.id));
    if (extra.length || other.next_page_offset != null) ordered = false;
    rows.push(...extra);
    limited ||= other.next_page_offset != null || other.points.length > PAGE;
  }
  const result = project(rows,options);
  if (result.some(n => n.at == null)) ordered = false;
  return {nodes: result.slice(0,LIMIT), limited:limited || result.length > LIMIT, ordered};
}

// Each source has its own status. A missing Qdrant index or a broken diary
// must not look like an empty memory library or block managing QQ opinions.
export async function composeSky({memories,diary,opinions}) {
  const unavailable=[], nodes=[];
  let ordered=false, limited=false;
  try {
    const sample=await memories();
    nodes.push(...sample.nodes);
    ordered=sample.ordered; limited=sample.limited;
  } catch { unavailable.push("memory"); }
  try {
    const entries=diary().slice(0,30).map(({title,date,text})=>{
      // Deliberately omit the owner's handwritten notes, even from topic extraction.
      const topics=topicsIn(title+" "+text);
      return {id:"diary-"+date,kind:"diary",title,text,at:Date.parse(date+"T00:00:00+08:00"),
        topics,topic:labels.get(topics[0]) || "小窝日记",topicLabels:Object.fromEntries(topics.map(t=>[t,labels.get(t)])),
        source:"小窝日记",subject:""};
    });
    nodes.push(...entries);
  } catch { unavailable.push("diary"); }
  try {
    const info=opinions();
    for (const item of info.items) {
      nodes.push({id:"opinion-"+item.id,kind:"opinion",title:item.label,text:item.summary,
        at:item.at,topic:item.label,topics:[item.id],topicLabels:{[item.id]:item.label},source:"主人私聊 · 星野的看法",
        subject:"",opinion:item,paused:info.paused.includes(item.id)});
    }
  } catch { unavailable.push("opinion"); }
  return {nodes:nodes.sort((a,b)=>(b.at||0)-(a.at||0)),ordered,limited,unavailable};
}
