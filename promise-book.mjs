// Private, owner-entered commitments. No chat inputs, model calls or outbound jobs.
// Dates entered in the form are fixed at UTC+8 regardless of browser or host TZ.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const MIN = 60_000, DAY = 1_440 * MIN, OFFSET = 480 * MIN;
const LIMIT = 120, MAX_BYTES = 256 * 1024;
const LEADS = [0, 10, 30, 60, 180, 1440, 4320, 10080];
const LATER = [10, 60, 1440];
const states = ["open","done","cancelled"];
const dateString = ms => new Date(ms + OFFSET).toISOString().slice(0,16);
const dayStart = t => Math.floor((t + OFFSET) / DAY) * DAY - OFFSET;
const stamp = n => Number.isSafeInteger(n) && n >= 0 && n < 8_640_000_000_000_000 - DAY * 2;
const uuid = s => typeof s === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
const record = x => x && typeof x === "object" && !Array.isArray(x);
const exact = (x, keys) => record(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
const error = (http,message) => Object.assign(new Error(message), {http,status:http});
const conflict = () => error(409,"约定簿已经变了，请更新列表再核对。");
const badRequest = () => error(400,"这次操作的信息不完整，请重新核对。");
const validDue = ms => stamp(ms) && ms % MIN === 0 && ms >= Date.UTC(2000,0,1) - OFFSET && ms < Date.UTC(2200,0,1) - OFFSET;

function validText(s, title) {
  return typeof s === "string" && s.length <= (title ? 64 : 240) && s === s.trim() && s.isWellFormed()
    && !/[\x00-\x09\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/.test(s)
    && (!title || (/[^\s\p{Cf}]/u.test(s) && !s.includes("\n")));
}
function fields({title,note,when,leadMinutes}) {
  if (typeof title==="string") title=title.trim();
  if (typeof note==="string") note=note.replace(/\r\n?/g,"\n").trim();
  if (!validText(title,true)) throw error(400,"请用一行写下约定，最多 64 个字符。");
  if (!validText(note,false)) throw error(400,"备注最多 240 个字符，请检查格式。");
  if (!LEADS.includes(leadMinutes)) throw error(400,"请选择提前多久提醒。");
  const dueAt = typeof when==="string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(when) ? Date.parse(when+":00+08:00") : NaN;
  if (!validDue(dueAt) || dateString(dueAt)!==when) throw error(400,"请检查约定日期与时间，年份为 2000 至 2199。");
  return {title,note,dueAt,leadMinutes};
}

function validItem(x) {
  return exact(x,["id","title","note","dueAt","leadMinutes","state","snoozedUntil","createdAt","updatedAt"])
    && uuid(x.id) && validText(x.title,true) && validText(x.note,false)
    && validDue(x.dueAt) && LEADS.includes(x.leadMinutes) && states.includes(x.state)
    && (x.snoozedUntil===null || (x.state==="open" && stamp(x.snoozedUntil)))
    && stamp(x.createdAt) && stamp(x.updatedAt);
}
function valid(db) {
  return exact(db,["v","revision","items"]) && db.v===1 && Number.isSafeInteger(db.revision) && db.revision>=0
    && Array.isArray(db.items) && db.items.length<=LIMIT && db.items.every(validItem)
    && new Set(db.items.map(x=>x.id)).size===db.items.length;
}
function load(file) {
  let fd;
  try {
    const before=fs.lstatSync(file);
    if (!before.isFile() || before.nlink!==1 || before.size>MAX_BYTES) throw new Error();
    fd=fs.openSync(file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
    const info=fs.fstatSync(fd);
    if (!info.isFile() || info.nlink!==1 || info.size>MAX_BYTES || info.ino!==before.ino || info.dev!==before.dev) throw new Error();
    const db=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(fs.readFileSync(fd)));
    if (!valid(db)) throw new Error();
    return db;
  } catch (e) {
    if (e.code==="ENOENT" && fd===undefined) return {v:1,revision:0,items:[]};
    throw error(503,"约定簿暂时打不开，原文件已保留。");
  } finally {
    if (fd!==undefined) try { fs.closeSync(fd); } catch {}
  }
}
function persist(file,db) {
  const tmp=file+"."+randomUUID()+".tmp";
  let fd,created=false;
  try {
    if (!valid(db)) throw new Error();
    const text=JSON.stringify(db);
    if (Buffer.byteLength(text)>MAX_BYTES) throw new Error();
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    fd=fs.openSync(tmp,"wx",0o600);
    created=true;
    fs.writeFileSync(fd,text);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd=undefined;
    fs.renameSync(tmp,file);
  } catch {
    if (fd!==undefined) try { fs.closeSync(fd); } catch {}
    if (created) try { fs.unlinkSync(tmp); } catch {}
    throw error(503,"这次没能保存，原来的约定还在。");
  }
}

function view(db,at,compact=false) {
  const start=dayStart(at), end=start+DAY;
  const summary={pending:0,done:0,cancelled:0,today:0,overdue:0,due:0,lead:0,alert:0,nextAt:null,nextDueAt:null};
  const items=[];
  let nextChangeAt=end;
  const sooner=(key,t)=>{ if(t>at && (summary[key]==null || t<summary[key])) summary[key]=t; };
  for (const x of db.items) {
    const {dueAt,state}=x;
    const reminderAt=Math.max(dueAt-x.leadMinutes*MIN,x.snoozedUntil || 0);
    const today=dueAt>=start && dueAt<end, snoozed=x.snoozedUntil>at;
    let badge=state;
    if (state==="open") {
      summary.pending++;
      if (today) summary.today++;
      if (dueAt<start) summary.overdue++;
      if (reminderAt<=at) {
        summary.alert++;
        if (dueAt<=at) summary.due++;
        else summary.lead++;
      }
      sooner("nextAt",reminderAt);
      sooner("nextDueAt",dueAt);
      if (dueAt>at) nextChangeAt=Math.min(nextChangeAt,dueAt);
      if (reminderAt>at) nextChangeAt=Math.min(nextChangeAt,reminderAt);
      badge=snoozed ? "snoozed" : dueAt<start ? "overdue" : dueAt<=at ? "due"
        : reminderAt<=at ? "lead" : today ? "today" : "later";
    } else summary[state]++;
    if (!compact) items.push({...x,when:dateString(dueAt),today,badge,reminderAt:state==="open"?reminderAt:null,
      snoozedUntil:snoozed?x.snoozedUntil:null});
  }
  const result={now:at,today:dateString(at).slice(0,10),nextChangeAt,revision:db.revision,limit:LIMIT,summary};
  if (!compact) result.items=items.sort((a,b)=>{
    if ((a.state==="open")!==(b.state==="open")) return a.state==="open"?-1:1;
    return a.state==="open" ? a.dueAt-b.dueAt || a.createdAt-b.createdAt : b.updatedAt-a.updatedAt;
  });
  return result;
}

const common=["action","confirm","revision"];
const editKeys=["title","note","when","leadMinutes"];
function mutate(db,b,at) {
  if (!record(b) || b.confirm!==true || !Number.isSafeInteger(b.revision) || b.revision<0) throw badRequest();
  if (b.revision!==db.revision) throw conflict();
  const {action}=b;
  if (action==="add") {
    if (!exact(b,[...common,...editKeys])) throw badRequest();
    if (db.items.length>=LIMIT) throw error(400,"约定簿写满了，请先清理已完成或已撤回的约定。");
    db.items.push({id:randomUUID(),...fields(b),state:"open",snoozedUntil:null,createdAt:at,updatedAt:at});
    return;
  }
  const extra=action==="edit" ? editKeys : action==="snooze" ? ["minutes"] : [];
  if (!exact(b,[...common,"id",...extra]) || !uuid(b.id)) throw badRequest();
  const item=db.items.find(x=>x.id===b.id);
  if (!item) throw conflict();
  if (action==="delete") {
    if (item.state==="open") throw error(400,"请先完成或撤回这条约定。");
    db.items.splice(db.items.indexOf(item),1);
    return;
  }
  if (action==="reopen") {
    if (item.state==="open") throw conflict();
    item.state="open";
  } else {
    if (item.state!=="open") throw conflict();
    if (action==="edit") {
      const next=fields(b);
      if (item.dueAt!==next.dueAt || item.leadMinutes!==next.leadMinutes) item.snoozedUntil=null;
      Object.assign(item,next);
    } else if (action==="done" || action==="cancel") {
      item.state=action==="done" ? "done" : "cancelled";
      item.snoozedUntil=null;
    } else if (action==="snooze") {
      if (!LATER.includes(b.minutes)) throw badRequest();
      if (item.dueAt-item.leadMinutes*MIN>at || item.snoozedUntil>at) throw error(400,"提醒还没到，请在提醒时选择稍后提醒。");
      item.snoozedUntil=at+b.minutes*MIN;
    } else if (action==="resume") {
      if (!(item.snoozedUntil>at)) throw conflict();
      item.snoozedUntil=null;
    } else throw badRequest();
  }
  item.updatedAt=at;
}

export function createPromiseBook({file,assertCurrent,now=Date.now}) {
  if (!file || typeof assertCurrent!=="function") throw new TypeError("约定簿需要私有存储路径和主人登录校验。");
  const authorize=(req,write)=>{
    // The host guard is synchronous and throws on expiry or a quiet window.
    const ok=assertCurrent(req,write);
    if (ok===false || ok?.then) throw error(401,"请重新登录。");
  };
  function get(req,params=new URLSearchParams()) {
    authorize(req,false);
    const query=[...params.entries()];
    if (query.length && (query.length!==1 || query[0][0]!=="summary" || query[0][1]!=="1")) throw badRequest();
    return view(load(file),now(),query.length===1);
  }
  function change(req,body) {
    // Single console process, no await from the fresh revision read through atomic replacement.
    authorize(req,true);
    const db=load(file), at=now();
    mutate(db,body,at);
    ++db.revision;
    authorize(req,true);
    persist(file,db);
    return view(db,at);
  }
  return {get,change};
}
