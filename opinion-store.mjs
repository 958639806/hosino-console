// Console owns policy; the QQ gateway is the only writer of observations.
// Topic fences invalidate old evidence immediately, including in-flight turns.
import fs from "node:fs";
import path from "node:path";
import { hash, readConfig, readFile, writeFile, privateEnabled, privateScopeStatus } from "./conversation-lab.mjs";
import { TOPICS, topicsIn, observeOpinion, validOpinionState, opinionHint, listOpinions } from "./conversation-opinions.mjs";

export const POLICY_FILE = "opinion-settings.json", RECORD_FILE = "opinion-evidence.json";
const keys = new Set(TOPICS.map(t=>t.id));
const record = x => x !== null && typeof x === "object" && !Array.isArray(x);
const exact = (o,fields) => record(o) && Object.keys(o).length === fields.length && fields.every(k=>Object.hasOwn(o,k));
const nat = v => Number.isSafeInteger(v) && v >= 0;
const uid = v => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const err = (http,message) => Object.assign(new Error(message),{http});
const broken = () => err(503,"观点记录无法读取，已保留原文件");
const fresh = () => ({version:1,revision:0,enabled:false,paused:[],epochs:{}});
const goodEpochs = (epochs,max) => record(epochs) && Object.entries(epochs).every(([id,n])=>keys.has(id) && nat(n) && n<=max);
function policy(dir) {
  const cfg=readFile(path.join(dir,POLICY_FILE),null);
  if (cfg===null) return fresh();
  if (!exact(cfg,["version","revision","enabled","paused","epochs"]) || cfg.version!==1 ||
      !nat(cfg.revision) || !cfg.revision || typeof cfg.enabled!=="boolean" || !goodEpochs(cfg.epochs,cfg.revision) ||
      !Array.isArray(cfg.paused) || !cfg.paused.every(id=>keys.has(id)) || new Set(cfg.paused).size!==cfg.paused.length) throw broken();
  return cfg;
}
function evidence(dir,cfg,lab,scope) {
  const log=readFile(path.join(dir,RECORD_FILE),null);
  if (log===null) return {};
  if (!exact(log,["version","profile","epoch","epochs","state"]) || log.version!==1 || !uid(log.profile) ||
      !nat(log.epoch) || !goodEpochs(log.epochs,Number.MAX_SAFE_INTEGER) || !validOpinionState(log.state)) throw broken();
  const override=lab.overrides[log.profile];
  if ((scope && scope.id!==log.profile) || override?.optOut || (override?.epoch||0)!==log.epoch) return {};
  return Object.fromEntries(Object.entries(log.state).filter(([id])=>(log.epochs[id]||0)===(cfg.epochs[id]||0)));
}
const excluded = (state,paused) => Object.fromEntries(Object.entries(state).filter(([id])=>!paused.includes(id)));
export function opinionsInstalled(configFile,fallback) {
  try {
    const roots=JSON.parse(fs.readFileSync(configFile,"utf8"))?.plugins?.load?.paths;
    const gate=(Array.isArray(roots) && roots.find(v=>typeof v==="string" && path.isAbsolute(v) && path.basename(v)==="qq-group-followup-gate")) || fallback;
    return ["opinion-store.mjs","conversation-opinions.mjs"].every(n=>fs.statSync(path.join(gate,n)).isFile()) &&
      fs.readFileSync(path.join(gate,"conversation-runtime.mjs"),"utf8").includes("HOSINO-QQ-OPINIONS v1");
  } catch { return false; }
}

export function createOpinionService({dir,installed=()=>false,humanlike=()=>({}),now=Date.now}) {
  function view(cfg=policy(dir)) {
    const lab=readConfig(dir), h=humanlike(), state=evidence(dir,cfg,lab);
    const privateKeys=Object.entries(lab.settings.features)
      .filter(([key,f])=>key!=="selective" && key!=="audience" && f.enabled && f.probability>0)
      .map(([key])=>key);
    let enabledLab=lab.settings.enabled && lab.settings.private && privateKeys.length>0;
    const moduleReady=installed();
    const common=h?.enabled===true && privateEnabled(h) && h.perGroup?.["private:owner"]?.enabled!==false;
    // Report only a reason, never a sender ID, relationship record or opt-out list.
    let reason=null;
    if (!moduleReady) reason="module";
    else if (!common) reason="private";
    else if (!enabledLab) reason="lab";
    else {
      try {
        const scope=privateScopeStatus(dir,h,lab);
        enabledLab=privateKeys.some(k=>!scope.privateBlockedFeatures.includes(k));
        if (scope.privateOptOut===true) reason="optOut";
        else if (scope.privateBlocked || scope.privateBlockedFeatures?.includes("opinion")) reason="excluded";
        else if (!enabledLab) reason="lab";
        else if (cfg.paused.length===keys.size) reason="topics";
        else if (scope.privateOptOut===null) reason="unknown";
      } catch { reason="unknown"; }
    }
    return {revision:cfg.revision,enabled:cfg.enabled,paused:cfg.paused,installed:moduleReady,
      lab:enabledLab,privateEnabled:common,reason,available:cfg.enabled && reason==="unknown" ? null : cfg.enabled && !reason,
      items:listOpinions(state,now()),topics:TOPICS};
  }
  function change(b) {
    if (!record(b) || b.confirm!==true || !nat(b.revision)) throw err(400,"请确认观点设置");
    const cfg=policy(dir);
    if (cfg.revision!==b.revision) throw err(409,"观点设置已变化，请刷新后再试");
    const fields=["action","revision","confirm"];
    if (b.action==="enable" && exact(b,[...fields,"enabled"]) && typeof b.enabled==="boolean") cfg.enabled=b.enabled;
    else if (b.action==="pause" && exact(b,[...fields,"id","paused"]) && keys.has(b.id) && typeof b.paused==="boolean") {
      cfg.paused=cfg.paused.filter(k=>k!==b.id);
      if (b.paused) cfg.paused.push(b.id);
    } else if (b.action==="forget" && exact(b,[...fields,"id"]) && keys.has(b.id)) {
      cfg.epochs[b.id]=cfg.revision+1;
    } else throw err(400,"请检查观点设置和话题");
    if (!nat(++cfg.revision)) throw broken();
    const result=view(cfg);
    writeFile(path.join(dir,POLICY_FILE),cfg);
    return result;
  }
  return { view:()=>view(), change };
}

// Only called for a verified, single, plain-text owner message in the primary
// account. This module never reads the vector store, diary or another chat.
export function createOpinionTracker({dir,now=Date.now}) {
  function begin(scope,input) {
    if (!scope?.owner || scope.kind!=="private" || !uid(scope.id) || scope.blocked?.has("opinion")) return;
    const topic=topicsIn(input);
    if (topic.length!==1) return;
    const cfg=policy(dir);
    if (!cfg.enabled || cfg.paused.includes(topic[0])) return;
    const lab=readConfig(dir);
    if (lab.revision!==scope.revision || lab.overrides[scope.id]?.optOut) return;
    const state=evidence(dir,cfg,lab,scope);
    const hint=opinionHint(excluded(state,cfg.paused),input,now());
    const prior=hint && listOpinions(state,now()).find(o=>o.id===topic[0]);
    return {revision:cfg.revision,topic:topic[0],hint,prior:prior?.stance};
  }
  function delivered(ticket,scope,{input,reply,key}) {
    if (!ticket || scope.kind!=="private" || !scope.owner || scope.blocked.has("opinion")) return;
    const cfg=policy(dir), lab=readConfig(dir);
    if (!cfg.enabled || cfg.revision!==ticket.revision || cfg.paused.includes(ticket.topic) ||
        lab.revision!==scope.revision || lab.overrides[scope.id]?.optOut || (lab.overrides[scope.id]?.epoch||0)!==scope.epoch) return;
    const state=evidence(dir,cfg,lab,scope);
    const next=observeOpinion(state,{input,reply,at:now(),turnId:hash(key)});
    if (next===state || !next[ticket.topic] || !validOpinionState(next)) return;
    // Repeating an injected opinion cannot keep it alive indefinitely. A
    // contrary answer is evidence and temporarily suspends the old hint.
    if (ticket.prior && ticket.prior===next[ticket.topic].at(-1).stance) return;
    writeFile(path.join(dir,RECORD_FILE),{version:1,profile:scope.id,epoch:scope.epoch,epochs:cfg.epochs,state:next});
  }
  return {begin,delivered};
}
