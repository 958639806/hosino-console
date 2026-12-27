import test from "node:test";
import assert from "node:assert/strict";
import {setImmediate as tick} from "node:timers/promises";
import {parseHTML} from "linkedom";
import {hbPanel,hbModeHint,hbLogSummary,hbWeek,bindHeartbeat} from "../public/heartbeat-view.js";

const key="group:"+"a".repeat(32), time=Date.UTC(2026,5,16,16,1);
const settings={enabled:true,updatedAt:time-500,proactive:{mode:"heartbeat"},c2c:{enabled:true},c2cProactive:{enabled:true}};
const view=(overrides={})=>{
  const item={key,name:"示例群 <img>",inScope:true,enabled:true,fresh:true,current:true,
    scannedAt:time,checkedAt:time,available:true,reason:"delivered",executed:true,hinted:true,platformAttempted:true,sent:true,...overrides};
  return {c2c:{ownerConfigured:true},heartbeat:{version:1,settingsAt:settings.updatedAt,groups:[item],private:{...item}}};
};
const output=patch=>hbPanel(view(patch),settings);

test("a receipt is distinct from a scan, delivery attempt, old decision and contradictory outcome",()=>{
  assert.match(output({}),/平台已确认发送/);
  assert.match(output({}),/06-17 00:01/);
  assert.match(output({reason:"completed",platformAttempted:undefined}),/平台已确认发送/);
  for(const patch of [{fresh:false},{current:false},{inScope:false},{checkedAt:null},{sent:false},
    {sent:null},{reason:"completed"},{executed:false},{platformAttempted:false},{reason:"failed"},{available:false}]){
    const html=output(patch);
    assert.doesNotMatch(html,/平台已确认|data-hb-tone="ok"/);
    assert.match(html,/QQ 送达<\/dt><dd>未确认/);
  }
  assert.match(output({checkedAt:time-1000}),/早于保存时间，结果仅作历史参考/);
  assert.match(output({checkedAt:null,legacyCheckAt:time-2000}),/旧检查字段/);
  assert.match(output({reason:"unconfirmed",sent:null,retryHold:true}),/今天不再自动尝试/);
  assert.match(output({reason:"unconfirmed",sent:null}),/已进入发送环节/);
});

test("silent, unsent completion and failure before submission stay distinct",()=>{
  const row=(reason,overrides)=>output({reason,platformAttempted:false,sent:false,...overrides});
  assert.match(row("silent"),/本次选择不说话/);
  assert.match(row("failed"),/提交 QQ 前失败/);
  assert.match(row("failed",{platformAttempted:true}),/发送失败，未发出/);
  assert.match(row("completed"),/已执行，未发出.*|具体原因未确认/);
  assert.match(row("completed"),/具体原因未确认/);
  assert.doesNotMatch(row("completed"),/失败|选择不说话/);
  assert.match(row("quiet_hours",{executed:false,hinted:false}),/安静时段/);
  assert.match(row("unknown"),/原因未确认/);
  assert.match(row("unknown"),/示例群 &lt;img&gt;/);
  assert.doesNotMatch(row("<img>"),/<img>/);
});

test("a private panel requires saved switches and does not report delivery for an unconfigured owner",()=>{
  const rt=view();
  assert.match(hbPanel(rt,settings,true),/主人私聊/);
  for(const off of [{enabled:false},{c2c:{enabled:false}},{c2cProactive:{enabled:false}}])
    assert.equal(hbPanel(rt,{...settings,...off},true),"");
  rt.c2c.ownerConfigured=false;
  assert.match(hbPanel(rt,settings,true),/未配置私聊对象/);
  assert.doesNotMatch(hbPanel(rt,settings,true),/平台已确认/);
  assert.match(hbPanel(rt,settings),/平台已确认/);
});

test("week totals preserve missing evidence and do not mix outcomes with scan counts",()=>{
  assert.equal(hbWeek({checks:null}),"");
  const html=hbWeek({checks:7,execution:{yes:4},hint:{yes:3},delivery:{yes:null,unknown:2},
    outcomes:{covered:6,silent:1,failed:1,unsent:1,held:1,unconfirmed:1}});
  assert.match(html,/检查 7 次/);
  assert.match(html,/只读到 6 条/);
  assert.match(html,/QQ 确认送达<\/dt><dd>—<\/dd><small>待确认 2/);
  for(const word of ["保持安静","失败","已执行未发出","未执行待核对","结果待核对"])assert.ok(html.includes(word));
  assert.match(hbWeek({checks:2,delivery:{yes:0}}),/QQ 确认送达<\/dt><dd>0/);
  assert.match(hbLogSummary({logSource:{source:"state",status:"partial",complete:false}}),/只有部分记录.*统计可能不完整/);
  assert.match(hbLogSummary({live:{logSource:{source:"configured",reason:"catching_up"}}}),/正在读取旧记录/);
  assert.doesNotMatch(hbLogSummary({logSource:{source:"constructor",status:"toString"}}),/function|native code/);
  assert.match(hbModeHint({heartbeat:{reason:"mixed"}}),/分群核对/);
});

test("refresh replaces only the read-only panel and keeps drafts on conflicts or errors",async()=>{
  const {document}=parseHTML('<html><body><main><input id="draft" value="42">'+output({})+'</main></body></html>');
  const root=document.querySelector("main"),draft=root.querySelector("#draft"),reads=[];
  let response=view({sent:false,reason:"silent",platformAttempted:false});
  bindHeartbeat(root,settings,async()=>{if(!response)throw Error("offline");return response},rt=>reads.push(rt));
  const refresh=async()=>{root.querySelector("[data-hb-refresh]").click();await tick()};
  const old=root.querySelector("[data-hbev]");
  response.heartbeat.settingsAt++;
  await refresh();
  assert.match(root.textContent,/设置已在其他页面修改/);
  assert.equal(reads.length,0);
  assert.equal(root.querySelector("[data-hbev]"),old);
  response=null;
  await refresh();
  assert.match(root.textContent,/刷新失败/);
  response=view({sent:false,reason:"silent",platformAttempted:false});
  await refresh();
  assert.deepEqual(reads,[response]);
  assert.notEqual(root.querySelector("[data-hbev]"),old);
  assert.match(root.textContent,/本次选择不说话/);
  assert.equal(root.querySelector("#draft"),draft);
  assert.equal(draft.value,"42");
});
