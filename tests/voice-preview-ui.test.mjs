import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { voicePreviewPanel, bindVoicePreview } from "../public/voice-preview.js";

const id = "a".repeat(32), other = "b".repeat(32), sample = "你好，欢迎试听这段语音。";
const daily = {route:"daily", model:"s3-pro", referenceId:id, sample};
const normal = {route:"normal", model:"drama-3", referenceId:id, sample};
const summary = {dailyModel:"s3-pro", source:"configured", referenceId:id, previewModel:"s3-pro-free", normalModel:"drama-3", dailyPaid:true, normalPaid:true, sample};
const audio = () => {const b = Buffer.alloc(417); b.set([255,251,144,0]); return b;};
const response = (buf=audio(), headers={}) => new Response(buf, {headers: {"content-type":"audio/mpeg", ...headers}});

const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const voices=[{id:other,title:"默认",isDefault:true},{id,title:"<img src=x>",isDefault:false}];
test("panel shows route boundaries and mismatch; never exposes paid buttons to older or non-owner clients",()=>{
  const panel=(r,owner=true)=>voicePreviewPanel(r,voices,owner,esc);
  const markup=panel(summary);
  for(const s of ["s3-pro-free","s3-pro","drama-3","实时双工","共用音色","data-vvmismatch","data-vvfixed",'data-vvpaid="daily"','data-vvpaid="normal"'])assert.ok(markup.includes(s),s);
  assert.ok(!markup.includes("<img"));
  for(const html of [panel(summary,false),panel(null),panel({...summary,referenceId:null}),panel({...summary,source:"unsupported"})])assert.ok(!html.includes("data-vvpaid"));
  const free=panel({...summary,dailyModel:"s3-pro-free"});
  assert.ok(!free.includes('data-vvpaid="daily"'));assert.ok(free.includes('data-vvpaid="normal"'));
});

test("owner UI requires explicit fee confirmation; cancel, stale page and double tap cannot charge",async()=>{
  const {window,document}=parseHTML("<html><body><main>"+voicePreviewPanel(summary,voices,true,esc)+"</main></body></html>");
  const beforeFetch=globalThis.fetch;
  Object.assign(globalThis,{window,document});
  const root=document.querySelector("main"), btn=root.querySelector('[data-vvpaid="daily"]');
  let approvals=0, actual=0, allow=false, delayed=false, lastReq, afterDialog;
  const create=document.createElement.bind(document);
  document.createElement=(name,...args)=>{const e=create(name,...args);if(name==="audio"){e.play=async()=>{};e.pause=()=>{};}return e;};
  globalThis.fetch=async(url,opts)=>{
    assert.equal(url,"/api/fun/voices/paid-preview/confirm");actual++;
    assert.equal(opts.method,"POST");assert.equal(opts.redirect,"error");assert.equal(opts.headers["X-HS"],"1");
    lastReq=JSON.parse(opts.body);return response(audio(),{"x-voice-model":"s3-pro"});
  };
  try {
    bindVoicePreview(root,summary,{owner:true,esc,stopFree:()=>{},
      post:async(method,url,spec)=>{assert.equal(method,"POST");assert.equal(url,"/api/fun/voices/paid-preview/prepare");return {...spec,token:"a".repeat(48),validSeconds:60};},
      confirmDialog:async cfg=>{
        approvals++;assert.equal(cfg.typeText,"付费");assert.ok(cfg.body.includes(sample));assert.ok(cfg.body.includes(id));
        if(delayed)return new Promise(r=>afterDialog=r);
        return allow;
      },
    });
    assert.equal(actual,0);
    await btn.onclick();assert.equal(approvals,1);assert.equal(actual,0);
    allow=true;await Promise.all([btn.onclick(),btn.onclick()]);
    assert.equal(actual,1);
    assert.deepEqual(lastReq,{...daily,token:"a".repeat(48),confirm:true,feeConfirmed:true});
    assert.equal(root.querySelectorAll("audio").length,1);
    await btn.onclick();assert.equal(actual,1);
    delayed=true;
    const pending=root.querySelector('[data-vvpaid="normal"]').onclick();
    await new Promise(setImmediate);
    window.dispatchEvent(new window.Event("hashchange"));
    afterDialog(true);await pending;assert.equal(actual,1);
    delayed=false;allow=false;
    await root.querySelector('[data-vvpaid="normal"]').onclick();
    assert.equal(approvals,4);assert.equal(actual,1);
    root.remove();await new Promise(setImmediate);
  }finally{globalThis.fetch=beforeFetch;delete globalThis.window;delete globalThis.document;}
});

test("paid buttons require explicit boolean permissions and matching route models", () => {
  const buttons = (overrides, owner = true) => {
    const { document } = parseHTML(voicePreviewPanel({ ...summary, ...overrides }, voices, owner, esc));
    return [...document.querySelectorAll("[data-vvpaid]")].map(b => b.dataset.vvpaid);
  };
  assert.deepEqual(buttons({ dailyPaid: false, normalPaid: false }), []);
  assert.deepEqual(buttons({ normalPaid: false }), ["daily"]);
  assert.deepEqual(buttons({ dailyPaid: false }), ["normal"]);
  assert.deepEqual(buttons({ normalModel: null }), ["daily"]);
  assert.deepEqual(buttons({ normalModel: "s3-pro-free" }), ["daily"]);
  for (const invalid of [{ dailyPaid: "true" }, { normalPaid: undefined }, { sample: "" }, { sample: "x".repeat(41) }]) {
    assert.deepEqual(buttons(invalid), []);
  }
  assert.deepEqual(buttons({}, "true"), []);
  const free = voicePreviewPanel({
    ...summary, dailyModel: "s3-pro-free", normalModel: "s3-pro-free", dailyPaid: false, normalPaid: false,
  }, voices, true, esc);
  assert.ok(free.includes("data-vvfixed"));
  assert.doesNotMatch(free, /drama-3|按量计费|data-vvpaid/);
});

test("stale preparation and ambiguous responses never trigger retry or free fallback", async () => {
  const { window, document } = parseHTML("<html><body><main>" + voicePreviewPanel(summary, voices, true, esc) + "</main></body></html>");
  const root = document.querySelector("main"), btn = root.querySelector('[data-vvpaid="normal"]');
  const beforeFetch = globalThis.fetch, calls = [];
  let stale = true, approvals = 0;
  Object.assign(globalThis, { window, document });
  globalThis.fetch = async (url, opts) => {
    calls.push([url, JSON.parse(opts.body)]);
    return response(audio(), { "x-voice-model": "s3-pro-free" });
  };
  try {
    bindVoicePreview(root, summary, {
      owner: true, esc, stopFree() {},
      post: async (method, url, spec) => ({
        ...spec, referenceId: stale ? other : id, token: "a".repeat(48), validSeconds: 60,
      }),
      confirmDialog: async () => { approvals++; return true; },
    });
    await btn.onclick();
    assert.equal(approvals, 0);
    assert.equal(calls.length, 0);
    stale = false;
    await btn.onclick();
    assert.equal(approvals, 1);
    assert.equal(btn.disabled, true);
    assert.match(root.querySelector("[data-vvstatus]").textContent, /可能已计费/);
    await btn.onclick();
    assert.deepEqual(calls, [["/api/fun/voices/paid-preview/confirm",
      { ...normal, token: "a".repeat(48), confirm: true, feeConfirmed: true }]]);
    assert.equal(root.querySelector("audio"), null);
  } finally {
    root.remove();
    await new Promise(setImmediate);
    globalThis.fetch = beforeFetch;
    delete globalThis.window;
    delete globalThis.document;
  }
});

const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const views = app.slice(app.indexOf("const VT_BOOL ="), app.indexOf("VIEWS.config =", app.indexOf("const VT_BOOL =")));

test("library, saved settings and search cards share the intended route metadata and keep free text separate", async () => {
  const { window, document } = parseHTML("<html><body><main></main><aside></aside></body></html>");
  Object.assign(globalThis, { window, document });
  const root = document.querySelector("main"), settings = document.querySelector("aside");
  const free = [], paid = [], dialogs = [], routes = { ...summary };
  const ctx = {
    api: {
      vvList: async () => ({ voices: [{ ...voices[0], alias: "default" }], previewRoutes: routes }),
      vvSearch: async () => ({ items: [{ id, title: "测试" }] }),
      vtGet: async () => ({
        keyPresent: true, previewRoutes: routes, voiceRoute: { source: "configured", previewModel: "s3-pro-free" },
        params: { fish: { model: "s3-pro", referenceId: id }, voiceEmotion: {} },
      }),
      vtOptions: async () => ({ voices, emotionTags: [] }),
    },
    paint(v, html) { v.innerHTML = "<div>" + html + "</div>"; return v.firstChild; },
    dirtyBar: () => '<div id="vtsb"></div>', scrollY: 0, scrollTo() {}, top: () => "", ic: () => "",
    scrub: String, esc, window, document, clearTimeout, setTimeout,
    voicePreviewPanel, bindVoicePreview, CAN_COMPANION: true,
    rawReq: async (method, path, spec) => {
      paid.push({ method, path, ...spec });
      return { ...spec, token: "b".repeat(48), validSeconds: 60 };
    },
    confirmDialog: async options => { dialogs.push(options); return false; },
  };
  try {
    vm.runInNewContext(views, ctx);
    ctx.vvPlay = (button, key, text) => free.push({ key, text });
    await ctx.voicesView(root);
    root.querySelector("#vvtext").value = "只在免费试听时朗读";
    root.querySelector("[data-vvfixed]").click();
    root.querySelector('[data-vvplay="default"]').click();
    root.querySelector("#vvq").value = "测试";
    root.querySelector("[data-vvgo]").click();
    await new Promise(setImmediate);
    root.querySelector("#vvres [data-vvplay]").click();
    assert.deepEqual(free, [
      { key: id, text: sample }, { key: "default", text: "只在免费试听时朗读" }, { key: id, text: "只在免费试听时朗读" },
    ]);
    assert.equal(paid.length, 0);
    await root.querySelector('[data-vvpaid="daily"]').onclick();
    assert.deepEqual(paid, [{ method: "POST", path: "/api/fun/voices/paid-preview/prepare", ...daily }]);
    assert.equal(dialogs[0].typeText, "付费");
    assert.ok(!dialogs[0].body.includes("只在免费试听时朗读"));
    for (const [model, label] of [["drama-3", /drama-3.*按量计费/], ["s3-pro-free", /s3-pro-free.*免费合成/], [null, /需核对/]]) {
      routes.normalModel = model;
      await ctx.voiceTtsView(settings);
      assert.match(settings.querySelector("[data-vt-normal]").textContent, label);
      assert.ok(settings.querySelector('a[href="#/voice#voices"]'));
    }
  } finally {
    root.remove();
    await new Promise(setImmediate);
    delete globalThis.window;
    delete globalThis.document;
  }
});
