// The private mailbox stores week keys and source fingerprints, never snapshots.
// Consult the same three owner views on every open, preview and save.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { TOPICS } from "./conversation-opinions.mjs";

const DAY = 86_400_000, LIMIT = 24;
const error = (http, message) => Object.assign(new Error(message), { http });
const object = x => x && typeof x === "object" && !Array.isArray(x);
const exact = (x, keys) => object(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
const nat = n => Number.isSafeInteger(n) && n >= 0;
const iso = ms => new Date(ms).toISOString().slice(0,10);
const dateOf = ms => iso(ms + 8 * 3600_000);
const midnight = key => Date.parse(key + "T00:00:00Z");
const validDate = key => typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key)
  && Number.isFinite(midnight(key)) && iso(midnight(key)) === key;
const monday = day => iso(midnight(day) - (new Date(midnight(day)).getUTCDay()+6)%7 * DAY);
const validWeek = key => validDate(key) && key >= "1970-01-05" && monday(key) === key;
const validRefs = refs => Array.isArray(refs) && refs.length > 0 && refs.length <= LIMIT
  && refs.every(v => typeof v === "string" && /^[a-f0-9]{64}$/.test(v)) && new Set(refs).size === refs.length;
const validPhoto = id => typeof id === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const topics = new Map(TOPICS.map(t => [t.id,t.label]));

function load(file) {
  try {
    const info = fs.lstatSync(file);
    if (!info.isFile() || info.size > 2*1024*1024) throw new Error();
    const db = JSON.parse(fs.readFileSync(file,"utf8"));
    if (!exact(db,["v","revision","weeks"]) || db.v !== 1 || !nat(db.revision) || !object(db.weeks) ||
      !Object.entries(db.weeks).every(([week, row]) => validWeek(week) && exact(row,["at","refs"]) &&
        nat(row.at) && validRefs(row.refs))) throw new Error();
    return db;
  } catch (e) {
    if (e.code === "ENOENT") return { v:1, revision:0, weeks:{} };
    throw error(503,"信箱暂时打不开，已保留原文件。");
  }
}

function store(file, db) {
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    const text = JSON.stringify(db);
    if (!nat(db.revision) || Buffer.byteLength(text) > 2*1024*1024) throw new Error();
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    fs.writeFileSync(tmp,text,{flag:"wx",mode:0o600});
    fs.renameSync(tmp,file);
  } catch {
    try { fs.unlinkSync(tmp); } catch {}
    throw error(503,"这次没能保存，原来的信还在。");
  }
}

// The date of a settled view is the second matching observation, not its
// most recent repetition. Match the 30-day break in conversation-opinions.
function formedAt(item) {
  if (item.stage !== "settled" || !Array.isArray(item.evidence) || !topics.has(item.id)) return;
  let prior, stable, at;
  for (const ev of item.evidence.slice().reverse()) {
    if (!nat(ev?.at) || ![1,-1].includes(ev.stance)) return;
    if (!prior || ev.at - prior.at >= 30*DAY) stable = at = undefined;
    else if (ev.stance !== stable && prior.stance === ev.stance) { stable=ev.stance; at=ev.at; }
    prior = ev;
  }
  if (prior && stable === item.stance && stable === prior.stance) return at;
}

export function createWeeklyLetters({ file, diary, opinions, photos, now=Date.now, assertCurrent=()=>{} }) {
  async function consult(req, week, edit, change) {
    const at=now(), today=dateOf(at), current=monday(today);
    if (!change && week == null) week=current;
    if (!validWeek(week) || week > current) throw error(400,"请选本周或更早的周一。");
    const end=iso(midnight(week)+6*DAY);
    const items = new Map(), unavailable=[];
    function add(row) {
      if (row.date < week || row.date > end || row.date > today) return;
      const ref=createHash("sha256").update(JSON.stringify(row)).digest("hex");
      items.set(ref,{...row,ref});
    }
    // Only the existing album metadata read is async. No await between the
    // revision check and rename. Deletion must also work during source outages.
    const removing = change?.action === "remove";
    if (!removing) {
      try {
        for (const photo of await photos(req)) {
          if (photo?.favorite !== true || !validPhoto(photo.id) || !nat(photo.createdAt) || photo.createdAt > at) continue;
          add({kind:"photo",date:dateOf(photo.createdAt),id:photo.id,
            title:typeof photo.caption==="string" && photo.caption.trim() ? photo.caption.slice(0,180) : "收藏照片"});
        }
      } catch (e) {
        if (e.http === 401 || e.http === 403) throw e;
        unavailable.push("photo");
      }
      try {
        for (const entry of diary()) {
          if (!validDate(entry?.date) || typeof entry.title!=="string" || typeof entry.text!=="string") continue;
          // Explicit projection. A handwritten note is never part of a letter.
          add({kind:"diary",date:entry.date,title:entry.title,text:entry.text});
        }
      } catch { unavailable.push("diary"); }
      try {
        const state=opinions();
        if (state.enabled && !["optOut","excluded","unknown"].includes(state.reason)) {
          for (const opinion of state.items) {
            const formed=formedAt(opinion);
            if (!nat(formed) || formed>at || state.paused?.includes(opinion.id)) continue;
            // Only a closed topic vocabulary and its settled sign reach the client.
            add({kind:"opinion",date:dateOf(formed),id:opinion.id,
              title:(opinion.stance===1 ? "我喜欢" : "我不太喜欢")+topics.get(opinion.id)});
          }
        }
      } catch { unavailable.push("opinion"); }
    }
    assertCurrent(req,!!change);
    const db=load(file);
    if (change) {
      if (change.revision!==db.revision) throw error(409,"信箱在别处更新了，请重新打开核对。");
      if (removing) {
        if (!db.weeks[week]) throw error(409,"这封信已经移除了。");
        delete db.weeks[week];
      } else {
        if (db.weeks[week] && unavailable.length) throw error(503,"有些原件暂时无法核对，稍后再改这封信。");
        if (!change.refs.every(ref=>items.has(ref))) throw error(409,"原件有变化，请重新打开后再勾选。");
        db.weeks[week]={at,refs:[...change.refs]};
      }
      ++db.revision;
      store(file, db);
      if (removing) return { removed:true };
    }
    const saved=db.weeks[week], kept=new Set(saved?.refs);
    const rows=[...items.values()].filter(row=>edit || !saved || kept.has(row.ref));
    rows.sort((a,b)=>a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
    const selected=rows.filter(row=>kept.has(row.ref)).map(row=>row.ref);
    return {week,end,current,revision:db.revision,limit:LIMIT,archive:Object.keys(db.weeks).sort().reverse(),
      savedAt:saved?.at ?? null,items:rows,unavailable,selected,missing:kept.size-selected.length};
  }
  return {
    get(req,params) {
      const mode=params.get("edit");
      if ((mode!==null && mode!=="1") || [...params.keys()].some(k=>!["week","edit"].includes(k) || params.getAll(k).length!==1))
        throw error(400,"请检查信箱日期和操作。");
      return consult(req,params.get("week"),mode==="1");
    },
    change(req,b) {
      const keys=["action","week","revision"];
      if (!nat(b?.revision) || !(
        b.action==="save" && exact(b,[...keys,"refs"]) && validRefs(b.refs) ||
        b.action==="remove" && exact(b,[...keys,"confirm"]) && b.confirm===true
      )) throw error(400,"请勾选 1 至 24 项，移除来信需要确认。");
      return consult(req,b.week,false,b);
    },
  };
}
