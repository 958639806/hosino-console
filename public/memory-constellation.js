// Only the supplied nodes are interactive. The dust and the two paths below are decorative.
const kinds = { memory: "记忆", opinion: "观点", diary: "小窝" };
const ns = "http://www.w3.org/2000/svg";
function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Spread stars over a jittered set of non-overlapping touch targets. Keep connected stars
// close, and place disconnected components in the open sky. Selecting a star never moves it.
function arrange(rows, w, h) {
  const random = seeded(714), pool = [], n = rows.length;
  let pitch = Math.min(59, Math.max(34, Math.sqrt(w*h/(Math.max(1, n)*1.55))));
  const count = length => Math.max(1, Math.floor(length/pitch));
  while (count(w)*count(h) < n) pitch *= 0.94;
  const cols = count(w), lines = count(h), dx = w/cols, dy = h/lines;
  const hit = Math.max(1, Math.min(44, Math.floor(Math.min(dx,dy))-2));
  const jitter = (step, shift) => Math.min((step-hit)/2, step*0.31) * (random()*1.34 - 0.67 + shift);
  for (let row=0; row<lines; row++) for (let col=0; col<cols; col++) {
    const x = Math.round((col+0.5)*dx + jitter(dx, row%2 ? 0.31 : -0.31));
    const y = Math.round((row+0.5)*dy + jitter(dy, col%2 ? 0.24 : -0.24));
    pool.push({x,y,variation:random()});
  }
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const target = Math.sqrt(w*h/(n+3))*0.93;
  const placed = [], queue = [...rows];
  for (const row of rows) row.pos = null;
  while (queue.length) {
    const rank = row => row.links.reduce((v,r) => v + (r.pos ? n : 0), row.links.length);
    queue.sort((a,b) => rank(b)-rank(a));
    const row = queue.shift(), near = row.links.filter(r => r.pos);
    let best = -Infinity, at = 0;
    for (const [index, p] of pool.entries()) {
      const free = placed.length ? Math.min(...placed.map(r => distance(r.pos,p))) : 0;
      const radial = Math.hypot((p.x/w-.5)*2,(p.y/h-.5)*2);
      const related = near.length ? near.reduce((s,r) => s+distance(p,r.pos),0)/near.length : 0;
      const margin = Math.max(0, .91-radial);
      const score = !placed.length ? -radial :
        Math.min(free/target, 1.28) + 0.28*margin - Math.max(0,radial-.9)*.89
        - related/target*.42 + p.variation*.095;
      if (score>best) { best=score; at=index; }
    }
    row.pos=pool.splice(at,1)[0];
    placed.push(row);
  }
  return hit;
}

// One static, high-DPI texture. No image service, render loop, or continuous canvas work.
function dust(canvas,w,h,scale) {
  const c = canvas.getContext?.("2d");
  if (!c) return;
  const rnd = seeded(5219), tau=Math.PI*2;
  canvas.width=Math.ceil(w*scale); canvas.height=Math.ceil(h*scale);
  c.scale(scale,scale);
  const palette = ["#c9e0ff","#94ccff","#c2baff","#ffdaeb","#fff3da"];
  function dot(x,y,r,a) {
    c.globalAlpha=a; c.fillStyle=palette[Math.floor(rnd()*palette.length)];
    c.beginPath(); c.arc(x,y,r,0,tau); c.fill();
  }
  for (let i=0; i<w*h/470; i++) {
    const x=rnd()*w, y=rnd()*h, t=rnd()**4;
    dot(x,y,.3+t*.75,.19+rnd()*.57);
    if (t>.97) {
      c.globalAlpha=.35;
      c.fillRect(x-.32,y-3,.64,6); c.fillRect(x-2.5,y-.32,5,.64);
    }
  }
  for (let i=0; i<w*h/96; i++) {
    const u=rnd(), v=.91-u*.84+.058*Math.sin(u*8.6);
    const band=(rnd()+rnd()+rnd()-1.5)*(.14+.17*u);
    dot(u*w,(v+band)*h,.22+rnd()*.54,.05+rnd()*.29);
  }
  c.lineWidth=.65; c.strokeStyle="#b6d6ff"; c.globalAlpha=.13;
  for (const r of [1,1.085]) {
    c.beginPath(); c.ellipse(.22*w,1.4*h,w*.94*r,h*1.12*r,-.28,0,tau); c.stroke();
  }
}

// Give priority to the current star, then hubs. Never cover a star or another title.
function labelPlan(rows, selected, w, h) {
  const plans = new Map(), occupied = [];
  const ranked = [...rows].sort((a,b) => Number(b===selected)-Number(a===selected) || b.links.length-a.links.length);
  const intersects = (a,b,pad) => a.x < b.x+b.w+pad && a.x+a.w+pad > b.x && a.y < b.y+b.h+pad && a.y+a.h+pad > b.y;
  const points = rows.map(r=>({x:r.pos.x-10,y:r.pos.y-10,w:20,h:20}));
  const budget = Math.max(3, Math.min(12, Math.floor(w*h/25500)));
  for (const row of ranked) {
    if (plans.size >= budget && row!==selected) break;
    const {x,y}=row.pos, priority=row===selected;
    const ideal = Math.min(w-12, priority ? 155 : 101, 20+Array.from(row.title).length*13);
    const widths = priority ? [ideal,Math.min(ideal,104),Math.min(ideal,71)] : [ideal,Math.min(ideal,71)];
    for (const width of widths) {
      const height=22, center=Math.max(6,Math.min(x-width/2,w-width-6));
      const positions = [[center,y+16],[center,y-16-height],[x+17,y-height/2],[x-17-width,y-height/2]];
      const rect = positions.map(([left,top])=>({x:left,y:top,w:width,h:height})).find(box =>
        box.x>=5 && box.y>=5 && box.x+width<=w-5 && box.y+height<=h-5 &&
        !points.some(p=>intersects(box,p,2)) && !occupied.some(p=>intersects(box,p,6)));
      if (!rect) continue;
      plans.set(row,rect); occupied.push(rect); break;
    }
    if (priority && !plans.has(row)) {
      // On narrow screens a dense cluster can leave no room around an individual star.
      // The reserved lower strip keeps the title visible and the surrounding stars clear.
      const rect={x:Math.max(6, Math.min(x-ideal/2, w-ideal-6)), y:h-28, w:ideal, h:22};
      plans.set(row,rect); occupied.push(rect);
    }
  }
  return plans;
}

export function mountConstellation(host, {nodes=[],edges=[],selected,onSelect}={}) {
  const doc = host.ownerDocument, view=doc.defaultView;
  const make = (tag, cls, parent, svg=false) => {
    const el=svg ? doc.createElementNS(ns,tag) : doc.createElement(tag);
    el.setAttribute("class",cls); parent.appendChild(el);
    return el;
  };
  const box=make("div","sky-map",host);
  box.setAttribute("role","group");
  box.setAttribute("aria-label","记忆星空，方向键移动，回车或空格选中");
  const stars=make("canvas","sky-dust",box);
  const wires=make("svg","sky-wires",box,true);
  const base=make("path","sky-base",wires,true), lit=make("path","sky-lit",wires,true);
  stars.setAttribute("aria-hidden","true"); wires.setAttribute("aria-hidden","true");
  const rows=[], byId=new Map(), links=[];
  let width=0,height=0,chosen,hover,focused,ended=false;
  for (const item of nodes) {
    if (!item || typeof item.id!=="string" || !item.id || byId.has(item.id)) continue;
    const kind=Object.hasOwn(kinds,item.kind) ? item.kind : "memory";
    const title=String(item.title||item.topic||kinds[kind]);
    const button=make("button","sky-node sky-"+kind,box);
    button.type="button";
    button.setAttribute("aria-label",kinds[kind]+"，"+title);
    button.dataset.star=item.id;
    const spark=make("span","sky-spark",button);
    spark.setAttribute("aria-hidden","true");
    const tag=make("span","sky-tip sky-"+kind,box);
    tag.textContent=title; tag.setAttribute("aria-hidden","true");
    const row={id:item.id,title,button,tag,links:[]};
    byId.set(row.id,row); rows.push(row);
    button.addEventListener("pointerenter",e=>{
      if (e.pointerType!=="touch") { hover=row; illuminate(); }
    });
    button.addEventListener("pointerleave",()=>{ if (hover===row) { hover=null; illuminate(); } });
    button.addEventListener("focus",()=>{ focused=row; hover=null; illuminate(); });
    button.addEventListener("blur",()=>{ if (focused===row) { focused=null; illuminate(); } });
    button.addEventListener("keydown",e=>navigate(e,row));
    button.addEventListener("click",()=>{
      if (ended) return;
      select(row.id);
      onSelect?.(row.id);
    });
  }
  for (const edge of edges) {
    const a=byId.get(edge?.from), b=byId.get(edge?.to);
    if (!a || !b || a===b || a.links.includes(b)) continue;
    a.links.push(b); b.links.push(a); links.push([a,b]);
  }
  if (!rows.length) box.setAttribute("aria-hidden","true");
  function navigate(e,row) {
    if (ended || e.ctrlKey || e.metaKey || e.altKey) return;
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    let dest;
    if (e.key==="Home") dest=rows[0];
    else if (e.key==="End") dest=rows.at(-1);
    else if (dir) {
      let best=Infinity;
      for (const other of rows) {
        const dx=other.pos.x-row.pos.x, dy=other.pos.y-row.pos.y;
        const forward=dx*dir[0]+dy*dir[1], lateral=Math.abs(dy*dir[0]-dx*dir[1]);
        const cost=Math.hypot(dx,dy)+lateral*1.65;
        if (forward>0 && cost<best) { dest=other; best=cost; }
      }
    } else return;
    e.preventDefault();
    dest?.button.focus({preventScroll:true});
  }
  function illuminate() {
    if (ended || !width) return;
    const active=hover||focused||chosen, tab=focused||chosen||rows[0];
    const labels=labelPlan(rows,active,width,height);
    let faint="", bright="";
    for (const [a,b] of links) {
      const d="M"+a.pos.x+" "+a.pos.y+"L"+b.pos.x+" "+b.pos.y;
      if (a===active || b===active) bright+=d; else faint+=d;
    }
    base.setAttribute("d",faint); lit.setAttribute("d",bright);
    for (const row of rows) {
      const {button,tag}=row;
      button.tabIndex=tab===row ? 0 : -1;
      button.setAttribute("aria-pressed",String(chosen===row));
      button.classList.toggle("sky-hot",active===row);
      button.classList.toggle("sky-near",active?.links.includes(row)===true);
      tag.classList.toggle("sky-hot",active===row);
      const rect=labels.get(row);
      tag.hidden=!rect;
      if (rect) Object.assign(tag.style,{left:rect.x+"px",top:rect.y+"px",width:rect.w+"px"});
    }
  }
  function select(id) {
    if (ended) return;
    chosen=byId.get(id);
    illuminate();
  }
  function resize() {
    if (ended) return;
    const w=box.clientWidth||host.clientWidth||640, h=box.clientHeight||host.clientHeight||400;
    if (w===width && h===height) return;
    width=w; height=h;
    dust(stars,w,h,Math.min(2,view?.devicePixelRatio||1));
    wires.setAttribute("viewBox","0 0 "+w+" "+h);
    const hit=arrange(rows,w,Math.max(1,h-(rows.length>1 ? 24 : 0)));
    box.style.setProperty("--sky-hit",hit+"px");
    for (const row of rows) {
      const {x,y,variation}=row.pos;
      row.button.style.left=x+"px";
      row.button.style.top=y+"px";
      row.button.style.setProperty("--sky-size",Math.round(10+Math.min(6,row.links.length*1.7)+variation*4)+"px");
    }
    illuminate();
  }
  chosen=byId.get(selected);
  resize();
  const observer=view?.ResizeObserver ? new view.ResizeObserver(resize) : null;
  observer?.observe(box);
  if (!observer) view?.addEventListener("resize",resize);
  return {
    select,
    destroy() {
      if (ended) return;
      ended=true;
      observer?.disconnect();
      if (!observer) view?.removeEventListener("resize",resize);
      box.remove();
    }
  };
}
