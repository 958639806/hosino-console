import { chartHTML,bindChart } from "./rd/charts.js?v=2026.12.28.2";
import { ic } from "./icons.js?v=2026.12.28.2";
const BUCKETS = [['input','输入'],['output','输出'],['cacheRead','缓存读取'],['cacheWrite','缓存写入']];
const DIMENSIONS = [['model','模型'],['provider','服务商'],['date','日期'],['source','来源']];
const SOURCE_LABEL = {session:'会话','memory-extract':'记忆抽取'};
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = (n, digits=6) => typeof n === 'number' && Number.isFinite(n) ? '$'+n.toFixed(n !== 0 && Math.abs(n)<.01 ? 6 : digits).replace(/\.?0+$/,'') : '无法计算';
const amount = (lo,hi,digits=6) => money(lo,digits)+(Number.isFinite(lo)&&Number.isFinite(hi)&&hi-lo>1e-9?'–'+money(hi,digits):'');
const count = n => typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('en-US') : '无法计算';
const date = t => Number.isFinite(t) ? new Date(t+8*3600e3).toISOString().slice(0,10) : '日期未知';
const time = t => Number.isFinite(t) ? new Date(t+8*3600e3).toISOString().slice(0,19).replace('T',' ')+' SGT' : '时间未知';
const gaps = r => (r.missingCostEntries||0)+(r.missingUsageEntries||0)+(r.invalidUsageEntries||0);
function buckets(row) {
  const unknownTokens = !row.pricedEntries && (row.missingUsageEntries || row.invalidUsageEntries || row.missingTokenBreakdownEntries);
  return '<div class="ud-buckets">'+BUCKETS.map(([key,label])=>`<div class="ud-bucket"><span>${label}</span><b class="tnum">${unknownTokens ? "无法计算" : count(row[key])}</b><i class="tnum">${!row.pricedEntries&&gaps(row)?'无法计算':amount(row[key+'Cost'],row[key+'CostUpper'])}</i></div>`).join('')+'</div>';
}
function notes(d) {
 const t=d.totals||{},a=new Set(d.assumptions||[]);
 return `<div class="uc-sub">金额为 API 等价估价，不含订阅费。按记录逐次估算，不能据此判断实际扣费。</div>`+
 `<div class="uc-sub">${d.sources?.some(x=>x.source==="memory-extract")?"合计已包含上线后采集到的记忆抽取。":""}采集上线前的抽取没有 token 记录，无法补计，未计入。群聊和私聊只计能按 QQ 会话键归属的记录。</div>`+
 `<div class="uc-sub">来源涵盖 ${(d.agents||[]).length} 个 agent · 新加坡日期 ${date(d.range?.startMs)} 至 ${date(d.range?.endMs-1)} · 价目 ${esc(d.priceDate)} · 缓存 TTL ${(d.refresh?.ttlMs??120000)/1000} 秒</div>`+
 `<div class="uc-sub">已记录 token 计价覆盖 ${Number.isFinite(t.tokenCoverage)?(t.tokenCoverage*100).toFixed(1)+'%':'未知'}；同型号官方价覆盖 ${Number.isFinite(t.officialTokenCoverage)?(t.officialTokenCoverage*100).toFixed(1)+'%':'未知'}。</div>`+
 (t.referencePriceEntries?`<div class="uc-sub">Fast 变体参考价 ${amount(t.referenceCost,t.referenceCostUpper)}，${count(t.referenceTokens)} tokens / ${t.referencePriceEntries} 条；不是公共 API 同型号官方价，已包含在合计中。</div>`:'')+
 (t.customPriceEntries?`<div class="uc-sub">${t.customPriceEntries} 条使用自定义单价，非官方价。</div>`:'')+
 (a.has('cache_ttl_unknown')||a.has('openai_cache_ttl_unknown')?`<div class="uc-sub">缓存写入 TTL 证据不足：${a.has('cache_ttl_unknown')?'Claude 5分钟–1小时；':''}${a.has('openai_cache_ttl_unknown')?'OpenAI 30分钟–12小时；':''}按全部相关 token 计算上下界，没有跳过。</div>`:'')+
 (a.has('deepseek_peak_offpeak_range')?'<div class="uc-sub">DeepSeek 未确定峰谷日历，按公开峰谷价给出区间。</div>':'')+
 (d.sourceErrors?.some(e=>e.code==='record_too_large'||e.code==='archive_too_large')?'<div class="uc-sub">有记录或内嵌归档超出读取上限，当前统计可能缺少用量。</div>':'')+
 (gaps(t)||d.untimestampedEntries||d.sourceErrors?.length?`<div class="uc-sub" role="status">无法计算记录 ${gaps(t)}；当前场景缺时间 ${d.untimestampedEntries||0}；源读取异常 ${d.sourceErrors?.length||0}。未知不能用 $0 代替，合计仅包含可估算部分。</div>`:'');
}

const kinds = { group: '群聊', direct: '私聊', other: '其他或未归属', memory: '记忆抽取' };
const periods = [['1', '今天'], ['7', '近 7 天'], ['30', '近 30 天']];
const initial = () => ({ period: '30', scope: 'all', model: '' });
const top = `<header class="top"><a class="iconbtn back ud-back" href="#/models" aria-label="返回模型与用量">${ic("back")}</a><h1>消耗详情<span class="sub">API 等价估价 · 非实际账单</span></h1></header>`;
const option = (id, title, selected) => `<option value="${esc(id)}"${id === selected ? ' selected' : ''}>${esc(title)}</option>`;
const filterActive = f => f.scope !== 'all' || !!f.model;
const currentDay = f => f.period.includes('-') ? f.period : '';

function filterBar(f, choices, fallback) {
  const scopes = (choices?.scopes || []).filter(s => ['group', 'direct'].includes(s.kind));
  const models = [...(choices?.models || [])];
  if (f.model && !models.includes(f.model)) models.push(f.model);
  if (f.scope.includes('.') && !scopes.some(s => s.scope === f.scope)) {
    scopes.push(fallback || { scope: f.scope, kind: f.scope.split('.')[0], label: '已选会话' });
  }
  const options = [['all','全部场景'], ['group','全部群聊'], ['direct','全部私聊'], ['memory','记忆抽取'], ['other','其他或未归属']];
  const group = type => {
    const rows = scopes.filter(s => s.kind === type);
    return rows.length ? `<optgroup label="${kinds[type]}">${rows.map(s => option(s.scope, s.label, f.scope)).join('')}</optgroup>` : '';
  };
  return `<section class="card ud-filters" aria-label="用量筛选">
    <div class="ud-dates">
      <div class="seg ud-period" role="group" aria-label="按新加坡时间查看">${periods.map(([id, title]) => `<button type="button" data-ud-period="${id}" aria-pressed="${f.period === id}">${title}</button>`).join('')}</div>
      <label class="ud-day"><span>指定日期</span><input type="date" aria-label="指定日期，按新加坡时间" data-ud-day value="${esc(currentDay(f))}"></label>
    </div>
    ${choices ? `<div class="ud-selects">
      <label><span>场景</span><select data-ud-scope>${options.map(([k, title]) => option(k, title, f.scope)).join('')}${group('group')}${group('direct')}</select></label>
      <label><span>模型</span><select data-ud-model>${option('', '全部模型', f.model)}${models.map(m => option(m, m, f.model)).join('')}</select></label>
      <button type="button" class="btn ud-clear" data-ud-clear${filterActive(f) ? '' : ' disabled'}>清除筛选</button>
    </div>` : ''}
  </section>`;
}

function detailsRows(d, segment, filters) {
  const rows = ({ scene: d.scenes, model: d.models, provider: d.providers, date: d.daily, source: d.sources })[segment] || [];
  const dimensions = d.scenes ? [['scene', '场景'], ...DIMENSIONS] : DIMENSIONS;
  const tabs = dimensions.map(([id, title]) =>
    `<button type="button" role="tab" data-ud-segment="${id}" aria-selected="${id === segment}">${title}</button>`).join('');
  const html = (segment === 'date' ? rows.slice().reverse() : rows).map(r => {
    const title = r.label ?? SOURCE_LABEL[r.source] ?? r.model ?? r.provider ?? r.date;
    const tag = ['group','direct'].includes(r.kind) ? `<small class="ud-kind">${kinds[r.kind]}</small>` : '';
    const select = segment === 'scene' && filters.scope !== r.scope ? ['scope', r.scope] :
      segment === 'model' && filters.model !== r.model ? ['model', r.model] :
      segment === 'date' && filters.period !== r.date ? ['period', r.date] : null;
    return `<div class="card ud-row"><div class="ud-row-title">${tag}<div class="t">${esc(title)}</div>
      ${select ? `<button type="button" class="ud-only" data-ud-only="${select[0]}" data-value="${esc(select[1])}" aria-label="仅看 ${esc(title)}">仅看此项</button>` : ''}</div>
      <div class="ud-sum"><span>${!r.totalTokens && (r.missingUsageEntries || r.invalidUsageEntries) ? '用量未知' : count(r.totalTokens) + ' tokens'}</span>
      <b class="ud-amt tnum">${!r.pricedEntries && gaps(r) ? '无法计算' : amount(r.totalCost, r.totalCostUpper)}</b></div>
      ${r.referencePriceEntries ? '<div class="d">包含 Fast 变体参考价，非公共 API 同型号官方价</div>' : ''}
      ${gaps(r) ? `<div class="d">${gaps(r)} 条无法计算，合计仅含可估算部分。</div>` : ''}${buckets(r)}</div>`;
  }).join('');
  return `<div class="seg ud-seg" role="tablist" aria-label="明细维度">${tabs}</div><div class="ud-list" role="tabpanel">${html ||
    `<div class="card ud-empty">${d.sourceErrors?.length ? '部分来源无法读取，本期没有可显示的记录。' : filterActive(filters) ? '所选场景和模型在这段时间没有用量记录。' : '暂无已记录用量'}</div>`}</div>`;
}

export function renderUsageDetail(d, segment = 'model', status, selected, fallback) {
  const t = d.totals || {}, state = status || d.refresh?.status || 'fresh';
  const f = selected || { ...initial(), period: String(d.days || 30), ...d.filters };
  const label = state === 'refreshing' ? '正在读取真实统计' : state === 'stale' ? '旧快照 · 刷新未成功' :
    d.sourceErrors?.length ? '部分来源不可用' : '已读取';
  const span = date(d.range?.startMs) + (d.days === 1 ? '' : ' 至 ' + date(d.range?.endMs - 1));
  const empty = !(d.daily?.length || d.models?.length || t.totalTokens || gaps(t) || t.zeroTokenEntries);
  const unknown = !t.pricedEntries && gaps(t);
  const total = unknown ? '无法计算' : empty ? '—' : amount(t.totalCost, t.totalCostUpper, 2);
  const tokens = !t.totalTokens && (t.missingUsageEntries || t.invalidUsageEntries) ? '用量未知' : count(t.totalTokens) + ' tokens';
  const charts = d.days === 1 ? '' : chartHTML(d, true).replace('近 30 天 · 按已记录用量', '按所选日期统计');
  return `<div class="ud-page">${top}${filterBar(f, d.choices, fallback)}
    <div class="card uc ud-hero" data-refresh="${esc(state)}">
      <div class="uc-head"><b>${filterActive(f) ? '筛选结果估价' : '全部已记录用量估价'}</b>
        <span role="status" class="ud-chip ud-chip-${esc(state)}">${label}</span></div>
      <div class="big tnum">${total}${unknown || empty ? '' : '<small>USD</small>'}</div>
      <div class="ud-summary">${empty ? '暂无可统计的记录' : tokens + ' · ' + count(t.pricedEntries) + ' 条已估算记录'}</div>
      <div class="uc-sub">${span} · 新加坡时间</div>
      ${empty ? '' : buckets(t)}
      <details class="xy-method"><summary>计价口径与数据覆盖</summary>${notes(d)}</details>
      <div class="ud-stamp"><div class="uc-sub">快照 ${time(d.updatedAt)}${d.complete === false || state === 'stale' ? ' · 统计不完整' : ''}</div>
      <button type="button" class="btn ud-refresh"${state === 'refreshing' ? ' disabled' : ''}>${state === 'refreshing' ? '刷新中…' : '刷新真实统计'}</button></div>
    </div>${charts}<div class="ud-breakdown">${detailsRows(d, segment, f)}</div></div>`;
}

export async function mountUsageDetail(root, load) {
  let data = null, segment = 'model', filters = initial(), revision = 0, marker;
  let snapshotKey = '', choices, selectedScene;
  const active = () => root.isConnected !== false && (!marker || root.querySelector('.ud-page') === marker);
  const query = () => {
    const custom = currentDay(filters);
    const p = custom ? { startDate: custom, endDate: custom } : { days: Number(filters.period) };
    if (filters.model) p.model = filters.model;
    if (filters.scope !== 'all') p.scope = filters.scope;
    return p;
  };
  function bindRows() {
    root.querySelectorAll('[data-ud-segment]').forEach(b => {
      b.onclick = () => {
        segment = b.dataset.udSegment;
        root.querySelector('.ud-breakdown').innerHTML = detailsRows(data, segment, filters);
        bindRows();
        root.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
      };
    });
    root.querySelectorAll('[data-ud-only]').forEach(b => {
      b.onclick = () => {
        const field = b.dataset.udOnly;
        segment = field === 'model' && data.scenes ? 'scene' : 'model';
        const pending = change({ [field]: b.dataset.value });
        root.querySelector('.ud-filters')?.scrollIntoView?.({ block: 'start' });
        return pending;
      };
    });
  }
  function draw(status) {
    if (!active()) return;
    const visible = data && snapshotKey === JSON.stringify(query());
    const busy = status === 'refreshing';
    const wasOpen = root.querySelector('.xy-method')?.open;
    root.innerHTML = visible ? renderUsageDetail(data, segment, status, filters, selectedScene) :
      `<div class="ud-page">${top}${filterBar(filters, choices, selectedScene)}
      <div class="card ud-empty" role="status">${busy ? '正在读取已记录用量…' : '无法读取真实统计，请稍后重试。'}
      ${busy ? '' : '<button type="button" class="btn ud-refresh">重试</button>'}</div></div>`;
    marker = root.querySelector('.ud-page');
    if (visible) {
      if (wasOpen) root.querySelector('.xy-method').open = true;
      // The shared chart supports 7 and 30 days. All controls here change the whole report.
      root.querySelectorAll('[data-window]').forEach(b => b.remove());
      bindChart(root, data, data.days !== 7);
      bindRows();
    }
    for (const b of root.querySelectorAll('[data-ud-period]')) b.onclick = () => change({ period: b.dataset.udPeriod });
    const day = root.querySelector('[data-ud-day]');
    day.onchange = () => change({ period: day.value || '30' });
    const clear = root.querySelector('[data-ud-clear]');
    if (clear) clear.onclick = () => change({ scope: 'all', model: '' });
    for (const name of ['scope', 'model']) {
      const input = root.querySelector('[data-ud-' + name + ']');
      if (input) input.onchange = () => change({ [name]: input.value });
    }
    const button = root.querySelector('.ud-refresh');
    if (button) button.onclick = () => refresh(true);
  }
  function change(next) {
    filters = { ...filters, ...next };
    selectedScene = choices?.scopes.find(s => s.scope === filters.scope) ||
      (selectedScene?.scope === filters.scope ? selectedScene : undefined);
    return refresh();
  }
  async function refresh(force = false) {
    const ticket = ++revision, params = query();
    draw('refreshing');
    try {
      const next = await load(force, params);
      if (ticket !== revision || !active()) return;
      if (next?.billingMode !== 'api-equivalent' || !Array.isArray(next.providers) ||
          (filterActive(filters) && (next.filters?.scope !== filters.scope || next.filters?.model !== filters.model)) ||
          (next.days && params.days && next.days !== params.days) ||
          (params.startDate && (date(next.range?.startMs) !== params.startDate || date(next.range?.endMs-1) !== params.endDate))) {
        throw Error('unsupported usage contract');
      }
      data = next;
      snapshotKey = JSON.stringify(params);
      choices = data.choices;
      draw(next.refresh?.status || 'fresh');
    } catch {
      if (ticket === revision && active()) draw('stale');
    }
  }
  await refresh();
}

export function openUsageDetailPage(root, rest, load) {
  if (String(rest || '').replace(/^\/+|\/+$/g, '') !== 'cost') return false;
  return mountUsageDetail(root, load).then(() => true);
}
