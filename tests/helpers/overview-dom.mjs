import { readFileSync } from "node:fs";
import { setImmediate as settle } from "node:timers/promises";
import vm from "node:vm";
import { parseHTML } from "linkedom";
import { notReady } from "../../public/api.js";
import { renderHostHealth, mountServiceTrends } from "../../public/monitoring.js";
import * as shell from "../../public/rd/shell.js";

const app = readFileSync(new URL("../../public/app.js", import.meta.url), "utf8");
const overview = app.slice(app.indexOf("function startToday(v)"), app.indexOf("function agendaStatus(v)")) + app.slice(app.indexOf("VIEWS.overview = "), app.indexOf("let sessCache ="));
const linkCards = app.slice(app.indexOf("function sessionDisplay("), app.indexOf("const fmtSgtHm"));

export async function mountOverview(mem, firstHealth, { api = {}, renderers = {} } = {}) {
  const { document } = parseHTML("<html><body><main></main></body></html>");
  const root = document.querySelector("main");
  const timers = new Map();
  let now = Date.now();
  const views = {};
  let health = firstHealth;
  const fixtures = {
    overview: async () => ({ host: { mem } }),
    hostHealth: async () => {
      if (health instanceof Error) throw health;
      return health;
    },
    link: async () => ({}), serverStatus: async () => ({}), sub2apiStatus: async () => ({}), channels: async () => ({}),
    ...api,
  };
  vm.runInNewContext(linkCards + "\n" + overview, {
    hidden: () => false, agendaStatus: () => {},
    CAN_COMPANION: false, deskSix: { visiting: () => ({}) },
    VIEWS: views, current: "overview", api: fixtures, notReady, renderHostHealth, mountServiceTrends,
    rawReq: async () => { throw Object.assign(new Error("unsupported"), { status: 404 }); },
    $: (selector, parent = root) => parent.querySelector(selector),
    paint: (parent, html) => { parent.innerHTML = html; return parent.firstElementChild; },
    viewInterval: (_parent, callback, interval) => timers.set(interval, [...(timers.get(interval) || []), callback]),
    bytes: n => n == null ? "—" : `${n} B`, fmtTime: n => n ? String(n) : "",
    dur: () => "", esc: String, pill: text => `<span>${text}</span>`,
    ic: () => "", top: () => "", renderServerStatusCard: () => "", renderSub2apiStatusCard: () => "",
    rd: { ...shell, paintArt: () => {}, gatewayHero: () => "" }, latency: () => {}, mountMoodCard: () => {},
    Date: class extends Date { static now() { return now; } },
    pick: () => undefined, stateOf: () => ["未知", ""], barCls: () => "", scrub: String,
    ...renderers,
  });
  await views.overview(root);
  await settle();
  return {
    root, la: root.querySelector("#hostla"), bj: root.querySelector("#hostbj"),
    async refresh(nextHealth) {
      health = nextHealth;
      for (const cb of timers.get(15_000) || []) await cb();
      await settle();
    },
    async pollLink(elapsed = 30_000) {
      now += elapsed;
      for (const cb of timers.get(30_000) || []) await cb();
      await settle();
    },
  };
}
