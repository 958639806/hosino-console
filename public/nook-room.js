// 384 × 176 native pixels. Only the current room plate is kept, independently of the character.
const W = 384, H = 176;
const plates = new WeakMap();
const sky = {
  morning: ["#b59de4", "#ffb1ba", "#ffe6b6", "#fff4d6", "#e89da6", "#ac8cbb", "#947da9"],
  day: ["#8cbdef", "#c7d9fb", "#ffddcf", "#fff9eb", "#c4b3dd", "#9995c4", "#8080ae"],
  dusk: ["#806cc0", "#ec90b2", "#ffcf9e", "#ffe6bc", "#b477a0", "#906898", "#6d558c"],
  night: ["#28275a", "#555397", "#ab79ad", "#c0b5eb", "#69609b", "#514878", "#3e3866"],
};
const ink = "#74445b", deep = "#58394e", rose = "#c77a7d", light = "#fff2d7";
const wood = "#ce8266", darkWood = "#974f52", honey = "#eaa073", pale = "#ffd6a1";
const pink = "#ffb1ae", berry = "#db7884", lilac = "#b092c0";
const leaves = ["#38635e", "#4a8270", "#7bb185", "#bed68b"];

function pixels(ctx) {
  function rect(x, y, w, h, c) {
    if (w > 0 && h > 0) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  }
  const dot = (x, y, c) => rect(x, y, 1, 1, c);
  function line(x, y, u, v, c, width = 1) {
    x = Math.round(x); u = Math.round(u); y = Math.round(y); v = Math.round(v);
    const dx = Math.abs(u - x), sx = x < u ? 1 : -1, dy = -Math.abs(v - y), sy = y < v ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      rect(x, y, width, width, c);
      if (x === u && y === v) break;
      const e = err * 2;
      if (e >= dy) { err += dy; x += sx; }
      if (e <= dx) { err += dx; y += sy; }
    }
  }
  function oval(cx, cy, rx, ry, c) {
    for (let y = -ry; y <= ry; y++) {
      const d = Math.round(rx * Math.sqrt(1 - (y / (ry + .35)) ** 2));
      rect(cx - d, cy + y, 2 * d + 1, 1, c);
    }
  }
  function poly(points, c) {
    const ys = points.map(p => p[1]);
    for (let y = Math.min(...ys); y < Math.max(...ys); y++) {
      const cuts = [];
      for (let i = 0; i < points.length; i++) {
        const [x1, y1] = points[i], [x2, y2] = points[(i + 1) % points.length];
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y))
          cuts.push(Math.round(x1 + (y + .5 - y1) * (x2 - x1) / (y2 - y1)));
      }
      cuts.sort((a, b) => a - b);
      for (let i = 0; i < cuts.length; i += 2) rect(cuts[i], y, cuts[i + 1] - cuts[i], 1, c);
    }
  }
  function panel(x, y, w, h, c, edge = ink, radius = 2) {
    function fill(a, b, u, v, k, r) {
      rect(a, b + r, u, v - r * 2, k);
      for (let j = 0; j < r; j++) {
        const n = Math.ceil(r - Math.sqrt(r * r - (r - j - .4) ** 2));
        rect(a + n, b + j, u - n * 2, 1, k);
        rect(a + n, b + v - j - 1, u - n * 2, 1, k);
      }
    }
    fill(x, y, w, h, edge, radius);
    fill(x + 1, y + 1, w - 2, h - 2, c, Math.max(0, radius - 1));
  }
  function gradient(x, y, w, h, colors) {
    const grd = ctx.createLinearGradient(x, y, x, y + h);
    colors.forEach((color, i) => grd.addColorStop(i / (colors.length - 1), color));
    rect(x, y, w, h, grd);
  }
  function glow(x, y, r, rgb, power) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(" + rgb + "," + power + ")");
    g.addColorStop(.5, "rgba(" + rgb + "," + power * .36 + ")");
    g.addColorStop(1, "rgba(" + rgb + ",0)");
    rect(x - r, y - r, r * 2, r * 2, g);
  }
  function spark(x, y, c, n = 2) {
    rect(x, y - n, 1, n * 2 + 1, c); rect(x - n, y, n * 2 + 1, 1, c);
    if (n >= 3) rect(x - 1, y - 1, 3, 3, c);
  }
  function sprite(x, y, map, palette, scale = 1) {
    map.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] !== ".")
        rect(x + i * scale, y + j * scale, scale, scale, palette[row[i]]);
    });
  }
  return { rect, dot, line, oval, poly, panel, gradient, glow, spark, sprite };
}

const star = ["....o....","...oyo...","...oyo...","oooyyyooo","oyyyyyyyo",".oyyyyyo.","..oyyyo..","..oyoyo..",".oo...oo."];
const heart = [".oo.oo.","ooooooo","ooooooo",".ooooo.","..ooo..","...o..."];
const cat = ["..oo......oo..","..ofo....ofo..","..offooooffo..",".offffffffffo.","offffffffffffo","offfoffffofffo","ofrrffooffrrfo",".offffffffffo.","..oooooooooo.."];
const lights = [];
for (let i = 0; i <= 16; i++) {
  const u = i / 16, x = Math.round(126 + u * 151);
  lights.push([x, 4 + Math.round(12 * Math.sin(u * Math.PI))]);
}
const flowerPalette = {
  peach: ["#994d65", "#e76a87", "#ffafaf", "#ffdfd2", "#fff0a0"],
  honey: ["#9b5257", "#ee8b3e", "#ffcc4c", "#fff6a5", "#9f5050"],
  moon: ["#594981", "#9979cd", "#c3affd", "#f8edff", "#ffe194"],
};

// One native-pixel plant for the floor and the garden panel. Eight steps from two leaves to bloom.
function drawFlower(ctx, x, floor, g) {
  const { rect:r, dot:d, line:l, oval:o, poly:p, panel:b, spark } = pixels(ctx);
  const [rim, shade, main, shine, center] = flowerPalette[g.species] || flowerPalette.peach;
  const n = g.progress, y = floor - 15, top = y - 11 - n * 3;
  const budX = x + (n > 2 ? 1 : 0);
  const stem = "#2e5b5f";
  o(x, floor, 15, 2, "#6b475658");
  function leaf(a,z,dx,dy) {
    const side = Math.sign(dx), u = a + dx, v = z + dy;
    const belly = a + Math.round(dx * .67), turn = a + Math.round(dx * .28);
    p([[a,z],[turn,v+1],[belly,v-1],[u,v],[u-side,v+6],[belly,z+1],[turn,z+2],[a,z+2]], stem);
    p([[a+side,z],[turn,v+2],[belly,v],[u-side,v+1],[u-2*side,v+5],[belly,z],[turn,z+1]], "#64ae79");
    p([[a+side,z],[turn,v+2],[belly,v],[u-side,v+1],[belly,v+3],[turn,z-1]], "#afd680");
    l(a+side,z,u-3*side,v+3,"#418573");
    d(belly,v+1,"#e6ec9a");
  }
  const petals = (cx,cy) => {
    const sunflower = g.species === "honey", starflower = g.species === "moon";
    const sites = sunflower ? [[0,-5],[4,-4],[5,0],[4,4],[0,5],[-4,4],[-5,0],[-4,-4]]
      : starflower ? [[0,-5],[5,-1],[3,4],[-3,4],[-5,-1]] : [[-3,-4],[3,-4],[5,1],[0,4],[-5,1]];
    const w = sunflower ? 3 : 4;
    for (const [a,z] of sites) o(cx+a,cy+z,w,w,rim);
    for (const [a,z] of sites) {
      o(cx+a,cy+z,w-1,w-1,shade); o(cx+a,cy+z-1,w-1,w-2,main);
      r(cx+a-1,cy+z-2,2,1,shine);
      if (starflower) spark(cx+a,cy+z-1,shine,1);
    }
    o(cx,cy,4,4,rim);o(cx,cy,3,3,center);r(cx-2,cy-2,3,1,shine);
    if (sunflower) {
      for (const k of [-2,0,2]) d(cx+k,cy,"#f3b051");
      r(cx-1,cy+2,3,1,"#c27546");
    } else {r(cx-2,cy+1,5,1,"#f9ae6c");d(cx+1,cy-1,light);}
  };
  // Larger lower leaves spread out first, then a stem and side buds appear.
  l(x-1,y+1,budX-1,top,stem,3);l(x,y,budX,top,"#89c480");
  leaf(x,y-4,-(9+Math.min(n,6)),-7);
  leaf(x,y-6,9+Math.min(n,6),-8);
  if (n>0) leaf(x,y-1,9,-5);
  if (n>1) leaf(x,y,-9,-5);
  if (n>2) leaf(x,y-11,-12,-9);
  if (n>3) leaf(x+1,y-14,12,-9);
  if (n>4) {
    for (const side of [-1,1]) {
      const u=x+10*side, z=top+8+(side>0?2:0);
      l(x,y-11,u,z,stem,2);l(x,y-11,u,z,"#90bb72");
      o(u,z,3,4,rim);o(u,z,2,3,shade);o(u,z-1,2,2,main);d(u-1,z-2,shine);
      l(u-3,z+2,u,z+4,"#3e765d");l(u+3,z+2,u,z+4,"#3e765d");
    }
  }
  if (n<3) {
    l(budX,top,budX+2,top-2,stem,2);d(budX+2,top-1,"#c7ea8c");
  } else if (n<8) {
    const w=n<5?3:5;
    o(budX,top,w,w+1,n<5?stem:rim);
    o(budX,top,w-1,w,n<5?"#79ac65":shade);
    o(budX-1,top-2,w-2,w-2,n<5?"#cbe889":main);
    r(budX-1,top-3,2,1,shine);
    if (n>=7) for(const side of [-1,1]) {
      o(budX+side*4,top-2,3,3,rim);o(budX+side*4,top-3,2,2,main);
    }
    l(budX-w,top+2,budX,top+w,stem);l(budX+w,top+2,budX,top+w,stem);
  } else {
    petals(budX,top);
    spark(x-12,top-5,"#ffffc6",2); spark(x+12,top,"#fff8d5",1);
  }
  // Glazed terracotta planter with a cat face and highlighted rim.
  o(x,y,12,3,ink);o(x,y,11,2,"#825454"); r(x-7,y,3,1,"#d18e59"); d(x+6,y-1,pale);
  p([[x-11,y+2],[x+12,y+2],[x+9,floor],[x-8,floor]],ink);
  p([[x-10,y+2],[x+11,y+2],[x+8,floor-1],[x-7,floor-1]],"#c86a65");
  b(x-12,y+1,25,5,"#f99f78",ink,2);r(x-9,y+2,14,1,"#ffe4ab");
  r(x-8,y+6,16,3,"#f59375");r(x-7,y+9,14,4,"#ffbd87");
  r(x-8,y+6,2,4,"#ffe3a3");r(x-6,y+9,1,3,"#ffefbd");
  for(const side of [-1,1]) {r(x+side*4,y+7,1,2,ink);r(x+side*4-1,y+10,3,1,"#e68370");}
  d(x,y+9,ink);d(x-1,y+10,ink);d(x+1,y+10,ink);
  if(g.watered){
    const dew=x-7;
    o(dew,y-10,2,2,"#41899c");o(dew,y-11,1,2,"#acf4fe");d(dew,y-12,"#ffffff");
    d(x+7,y-11,"#c2ffff");
  }
}
export function drawPlanter(ctx, garden) {
  ctx.clearRect(0,0,64,64);
  drawFlower(ctx,32,61,garden);
}
function plate(ctx, period, lamp, garden) {
  const { rect:r, dot:d, line:l, oval:o, poly:p, panel:b, gradient:g, glow, spark, sprite } = pixels(ctx);
  const night = period === "night", dusk = period === "dusk";
  let seed = 3241;
  const rnd = n => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const fleck = (x, y, w, h, c, n) => {
    for (let k = 0; k < n; k++) r(x + rnd(w), y + rnd(h), 1 + rnd(3), 1, c);
  };
  function leaf(x, y, dx, dy, size, colors = leaves) {
    const end = [x + dx, y + dy], side = Math.sign(dx) || 1;
    const base = [x, y], a = [x + Math.round(dx * .5) + side * size, y + Math.round(dy * .5) + size];
    const z = [x + Math.round(dx * .5) - side * size, y + Math.round(dy * .5) - size];
    const mid = [x + Math.round(dx * .55), y + Math.round(dy * .55)];
    p([base, a, end, z], colors[0]); p([base, [a[0] - side, a[1] - 1], end, mid], colors[1]);
    p([base, [z[0] + side, z[1] + 1], end, mid], colors[2]); l(x, y, mid[0], mid[1], colors[3]);
  }
  function sprig(x, y, length, side = 1) {
    let a = x;
    for (let i = 0; i < length; i++) {
      const u = x + Math.round((Math.sin(i * .24) * 2 + i * .09) * side);
      l(a, y + i, u, y + i + 1, leaves[0]); a = u;
      if (i % 4 === 0) {
        const t = ((i / 4) % 2 ? 1 : -1) * side;
        o(u + t * 2, y + i + 2, 2, 2, leaves[0]);
        o(u + t * 2, y + i + 1, 2, 1, leaves[1 + rnd(2)]);
        d(u + t, y + i, leaves[3]);
      }
    }
  }
  function plant(x, y, n = 1, pot = "#e7aa7e") {
    const h = n * 8;
    for (const [a, z] of [[-5,-9],[3,-10],[-8,-5],[7,-6],[-1,-11],[5,-3],[-4,-4]]) {
      const dx = a * n, dy = z * n;
      l(x, y - h, x + dx, y - h + dy, leaves[0]);
      leaf(x, y - h, dx, dy, n + 1);
    }
    o(x, y - h + 1, 5 * n, 2, ink);
    p([[x - 5*n,y-h],[x+5*n,y-h],[x+4*n,y],[x-4*n,y]],ink);
    p([[x-5*n+1,y-h],[x+5*n-1,y-h],[x+4*n-1,y-1],[x-4*n+1,y-1]],pot);
    r(x-3*n, y-h+2, n+1, h-4, "#ffdfb1");
    b(x-6*n,y-h-1,12*n+1,4,pot,ink,1);r(x-5*n,y-h,6*n,1,light);
  }
  function books(x, base, count, h = 15) {
    const colors = ["#da7777","#f2bf79","#739992","#a381ab","#f7c5a8","#a85865"];
    for (let i = 0; i < count; i++) {
      const z = h - rnd(5), w = 4 + rnd(3);
      b(x,base-z,w,z,colors[(i + 2) % colors.length],ink,1);
      r(x+1,base-z+1,w-2,1,"#ffdaab"); r(x+1,base-4,w-2,1,"#ffdaa5");
      if (i%2) r(x+2,base-z+3,1,3,light);
      x += w - 1;
    }
  }
  function stack(x, y, n) {
    for (let i = 0; i < n; i++) {
      const w = 18 - rnd(4), left = x + rnd(4), top = y - (i+1) * 4;
      b(left,top,w,5,["#d57276","#698a97","#df966d"][i%3],ink,1);
      r(left+2,top+1,w-3,2,"#fff0c6");r(left+3,top+2,w-4,1,"#edbd97");
    }
  }
  // Wallpaper, picture rail and skirting board.
  g(0,0,W,122,["#efb998","#ffdcaf","#ffdeb6","#f5ba92"]);
  for (let y = 11; y < 110; y += 13) for (let x = (y % 2 ? 0 : 9); x < W; x += 18) {
    spark(x,y,"#efae864f",1); d(x+1,y+1,"#fff1cb99");
  }
  r(0,0,W,3,"#bf715e");r(0,2,W,1,"#da8665");r(0,3,W,2,"#ffc48d");r(0,5,W,1,"#e59673");
  r(0,99,W,26,"#db916f");
  for (let x = -8; x < W; x += 14) {
    r(x,101,1,23,"#ab625b"); r(x+1,101,1,23,"#ffc995");
    r(x+10,102,2,21,"#d18668");r(x+4,107+rnd(4),1,5,"#eaa87a");
  }
  r(0,97,W,6,darkWood);r(0,98,W,3,honey);r(0,98,W,1,pale);
  r(0,118,W,7,darkWood);r(0,119,W,4,wood);r(0,119,W,1,honey);r(0,123,W,1,"#834958");
  // Floorboards and reflections.
  const plankRows = [124,130,137,146,157,170,176];
  for (let i = 0; i < plankRows.length - 1; i++) {
    const y = plankRows[i], h = plankRows[i+1]-y;
    r(0,y,W,h,["#cc7c61","#da886a","#e89a77","#e69976","#eda77d","#e99874"][i]);
    r(0,y,W,1,"#ad605e"); r(0,y+1,W,1,"#ffbf89");
    for (let x=-25-rnd(50); x < W; x+=49+rnd(39)) {
      l(x,y,x+Math.round((x-192)/60),y+h-1,"#b66c60");
      for (let j=0;j<3;j++) r(x+2+rnd(29),y+2+rnd(h-3),6+rnd(13),1,j%2?"#c9786459":"#ffd19975");
    }
  }
  p([[5,123],[93,123],[167,176],[74,176]],"#fff2b44d");
  p([[109,123],[139,123],[229,176],[188,176]],"#ffeab64f");
  // Window, sunset over a hillside town and cherry blossoms.
  b(20,9,114,81,"#d47b69",darkWood,4);
  b(22,11,110,77,"#ffe1ad","#ffa884",3);
  ctx.save();ctx.beginPath();ctx.rect(25,14,104,68);ctx.clip();
  const s = sky[period];
  g(25,14,104,68,s.slice(0,3));
  const sunX = night ? 100 : period === "morning" ? 62 : dusk ? 93 : 94;
  const sunY = night ? 31 : dusk ? 49 : period === "morning" ? 47 : 29;
  glow(sunX, sunY, 26, "255,231,172", night ? .25 : .6);
  o(sunX,sunY,7,7,night?"#ffffd4":"#fff6be");
  if (night) o(sunX+3,sunY-2,6,6,"#4c4e8f");
  function cloud(x, y, w) {
    for (const [a,t,rx,ry] of [[2,1,6,2],[8,-1,6,4],[14,-3,6,6],[21,-1,5,4],[25,0,6,2]]) {
      o(x+a, y+t, rx, ry, s[3]);
    }
    r(x-5,y+1,w,2,s[3]);r(x,y+3,w-9,1,s[4]);r(x+24,y+5,10,1,s[3]);r(x-10,y+5,5,1,s[3]);
  }
  if (night) {
    for (let i=0; i<29; i++) d(38+rnd(80),16+rnd(33),i%4?"#cfccff":"#fff7b6");
    spark(59,24,"#ffecad",2);spark(84,34,"#f7e5ff",1);spark(109,46,"#fff7ca",2);
  } else {
    cloud(35,34,44);cloud(dusk ? 103 : 95,dusk ? 32 : 47,36);
    for (let i=0;i<3;i++){const x=68+4*i, y=30-(i%2)*4;l(x,y,x+2,y+1,s[5]);l(x+2,y+1,x+4,y-1,s[5]);}
  }
  for (let x=22;x<131;x++) {
    const y = Math.round(55 + Math.sin(x*.12)*3 + Math.sin(x*.25)*2 + Math.cos(x*.24));
    r(x,y,1,82-y,s[4]);r(x,y+8+Math.round(5*Math.cos(x*.24)),1,21,s[5]);
  }
  for (let x=26; x<134; x+=9+rnd(7)) {
    const y=58+rnd(9), w=7+rnd(6);
    r(x,y,w,17,night?s[6]:["#f7c59f","#fce6bc","#ecaf96"][rnd(3)]);
    p([[x-2,y+1],[x+w/2|0,y-4],[x+w+2,y+1]],night?"#393963":"#b96c7b");
    for (let j=2; j<w-1;j+=4) r(x+j,y+3,2,3,night?"#ffd68c":s[5]);r(x+2,y-4,2,3,s[6]);
  }
  for (let i=0;i<40;i++) o(22+rnd(115),76+rnd(8),2+rnd(5),4,night?"#36365b":i%2?"#758d89":"#8eab8f");
  // A branch cuts into the sky from the left.
  l(25,61,47,39,s[6],2);l(43,44,55,42,s[6]);l(30,51,46,48,s[6]);
  for (let i=0;i<37;i++) {
    const x=29+rnd(26), y=50-Math.floor((x-30)/2)+rnd(10)-6;
    o(x,y,2+rnd(3),2+rnd(2),night?["#764e89","#9e699d","#685580"][i%3]:["#d9879c","#ffaebb","#ffd2ce"][i%3]);
  }
  if (garden?.weather==="rain") g(25,14,104,68,["#535a9b89","#506eb55b"]);
  if (garden?.weather==="snow") {
    r(25,14,104,68,"#b9e7ff40");
    for(let x=39;x<125;x+=8) o(x,76+Math.round(Math.cos(x)*2),7,3,"#fffbeb");
  }
  if (garden?.weather==="petals") r(25,14,104,68,"#ff9eac36");
  ctx.restore();
  for (const x of [25,75,126]) {r(x,13,4,70,"#a56561");r(x+1,14,2,67,"#fff2cf");}
  r(25,39,104,4,"#b07370");r(26,40,102,2,"#ffebc6");
  r(25,80,104,4,"#ad655e");r(26,80,103,2,light);
  b(16,83,122,6,"#e59974",darkWood,2);r(18,84,117,2,pale);
  // Pair of gathered rose curtains, with scalloped edges, velvet folds and little ties.
  for (const mirror of [false,true]) {
    const X = x => mirror ? 155-x : x;
    for (let y=8;y<91;y++) {
      const a = (y-8)/83, dist = Math.abs(y-53);
      const right = Math.round(31 + Math.pow(dist/45,1.46)*23 + Math.sin(a*8)*1.4);
      const left = 12 + Math.round(Math.sin(a*4.8)*5) + (y > 57 ? -Math.round((y-57)*.15) : 0);
      for (let x = left; x <= right; x++) {
        const f = (x-left)/(right-left), v = Math.sin(f*22 + Math.sin(y*.08)*.5 + .5);
        if (y>=86+Math.round(v*1.8)) continue;
        let color = v>.67?"#ffd3bc":v>-.18?"#f7a5a2":v>-.7?"#e98691":"#cc6b80";
        if (x===left || x===right || y===85+Math.round(v*1.8)) color=ink;
        else if (x>right-3) color=light;
        else if (y<14) color=berry;
        d(X(x),y,color);
      }
    }
    for (let i=0;i<4;i++) {
      const x = X(17+i*9);r(x-1,5,3,6,ink);r(x,6,1,4,"#ffdb8d");
    }
    const x=X(24);
    b(x-9,50,19,5,"#ffcc77",darkWood,2);r(x-7,51,15,1,light);
    o(X(32),52,4,3,darkWood);o(X(32),52,3,2,"#ffd478");d(X(31),51,light);
    l(X(31),55,X(33),61,darkWood);l(X(32),55,X(34),61,"#fff0a5");o(X(34),62,1,2,"#ffcc75");
    for(let j=0;j<6;j++) spark(X(17+rnd(12)),17+rnd(27),"#fff7dc",1);
  }
  b(6,4,143,4,"#b56a56",ink,1);r(9,5,137,1,pale);
  for(const x of [6,148]) {o(x,6,3,3,ink);o(x,6,2,2,"#eaa36d");d(x-1,5,light);}
  // Garland, framed prints and stationery above the carpet.
  for (let i=1;i<lights.length;i++) l(...lights[i-1],...lights[i],"#a56460");
  for (const [i,[x,y]] of lights.entries()) if (i%2) {
    const z=y+(i%3===0?9:5);
    l(x,y,x,z,"#956063");
    if (i%3===0) sprite(x-4,z,star,{o:"#b26c52",y:"#ffdc79"});
    else {o(x,z,2,3,"#af6759");o(x,z,2,2,"#ffde85");r(x-1,z-1,2,2,"#fffac5");}
  }
  // Wall clock.
  o(160,42,12,12,"#cf846e");o(159,40,12,12,ink);o(159,40,11,11,"#dfa05c");o(159,40,9,9,"#fff0c6");
  for(let i=0;i<12;i++) d(159+Math.round(Math.sin(i*Math.PI/6)*7),40+Math.round(Math.cos(i*Math.PI/6)*7),rose);
  l(159,40,156,36,ink);l(159,40,163,39,ink);r(158,39,2,2,"#794557");
  // A pinned landscape, an instant photo and a hanging moon.
  b(212,38,29,29,"#d49577","#d49577",2);
  b(210,36,29,29,light,darkWood,2);b(212,38,25,25,pale,honey,1);
  g(214,40,21,21,["#bca6e7","#f8b8c4","#fee0ad"]);o(229,46,3,3,"#fff2af");
  p([[214,56],[220,48],[229,60],[214,61]],"#9f86af");
  p([[214,58],[223,53],[235,59],[235,61],[214,61]],"#7c7697");
  p([[225,61],[235,49],[235,61]],"#678489");l(220,49,222,52,"#ffeacf");
  r(215,42,4,1,light);r(216,41,2,1,light);d(232,55,"#9bc597");
  r(179,41,16,20,"#d08c72");r(178,40,16,20,"#fff4d4");r(180,42,12,12,"#d8b5d3");
  sprite(183,45,heart,{o:"#fff3d5"});r(182,38,8,3,"#ea9784");l(184,39,188,39,"#ffc9a6");
  r(181,56,8,1,"#eb9987");r(190,56,2,1,"#da9785");
  l(255,6,255,31,wood);o(255,38,8,8,"#c58965");o(255,37,8,8,"#ffcd72");
  o(258,34,7,7,"#ffdbac");spark(260,39,"#fff1b2",2);
  // Carved Persian rug with stitched concentric borders.
  o(193,151,80,23,"#a95d5a");o(192,149,80,23,"#965368");
  const rug = garden?.rug;
  const bands = rug === "mint" ? ["#578e89","#fff0bd","#65a89a","#38766d","#ade5ca","#69baac","#8ccfb2"]
    : rug === "night" ? ["#7164a2","#ffd694","#7664aa","#40396b","#958ad6","#7160a6","#534f87"]
    : ["#d78088","#ffd1a7","#e28d91","#ae5e72","#ffb19f","#f69d95","#ee9191"];
  for(const [i,rx] of [78,75,72,68,66,61,58].entries()) o(192,149,rx,[22,21,20,18,17,15,14][i],bands[i]);
  for (let i=0;i<44;i++){
    const a=i*Math.PI/22,x=Math.round(192+Math.cos(a)*70), y=Math.round(149+Math.sin(a)*19);
    r(x-1,y,3,1,light);if(i%2===0) r(x,y-1,1,3,light);
  }
  for(const [x,y] of [[150,145],[230,155],[152,155],[233,144],[192,160]]) {
    if (rug==="mint") {
      for(const [a,z] of [[-2,0],[0,-2],[0,2],[2,0]]) o(x+a,y+z,1,1,"#fff5d8");
      o(x,y,1,1,"#f4b967");
    } else spark(x,y,rug==="night"?"#ffd883":"#ffd0ad",2);
  }
  if (rug === "night") {
    o(160,148,5,5,"#fff1a8");o(162,146,4,4,bands[6]);
    sprite(234,145,star,{o:"#fdca75",y:"#fff1ba"});
    for(const [x,y] of [[146,148],[169,155],[206,158],[223,141],[215,151]]) spark(x,y,"#efdeff",1);
  }

  // A long floating shelf with a framed photograph, tomes, glass jar and a trailing pothos.
  for (const x of [282,351]) {
    p([[x,43],[x+13,43],[x,56]],darkWood);
    p([[x+1,44],[x+9,44],[x+1,52]],honey);
    l(x+1,44,x+1,53,pale);
  }
  b(268,37,106,7,"#c37561",ink,2);r(270,38,102,2,pale);r(271,40,100,1,honey);
  r(272,44,94,2,"#b9635440");
  books(274,37,6,22);
  b(301,14,23,23,wood,ink,2);b(302,15,21,21,pale,light,1);
  r(304,17,17,17,"#b3cabe");o(312,27,7,7,"#f7dcb5");
  sprite(305,22,cat,{o:ink,f:"#fff4dc",r:pink});d(307,19,light);d(317,20,light);
  stack(325,36,2);b(330,15,11,14,"#a5c9c4",ink,3);r(331,16,8,3,"#8db3b3");
  b(329,13,13,4,honey,ink,1);r(331,14,8,1,pale);r(331,19,1,5,light);
  spark(335,22,light,2);d(338,20,"#ffdb84");d(338,25,"#ffdb84");
  plant(356,37,1,"#f4948b");
  sprig(363,29,33,1);sprig(353,32,21,-1);sprig(370,28,16,1);
  for(const [x,y] of [[365,28],[351,28],[362,26],[371,26]]) {
    o(x,y,4,3,leaves[0]);o(x,y-1,4,2,leaves[2]);r(x-2,y-2,4,1,leaves[3]);
  }
  // Turned headboard, mattress, layered pillows and a sleeping ginger cat.
  o(339,139,75,8,"#a55e5d");o(338,137,70,7,"#8e4b56");
  b(279,70,112,54,darkWood,ink,5);b(281,72,108,41,honey,wood,4);
  b(284,76,99,32,wood,darkWood,3);
  for(let x=288;x<384;x+=15){r(x,78,1,23,darkWood);r(x+1,78,1,23,honey);}
  for(const x of [273,377]) {
    b(x,70,8,73,wood,ink,2);r(x+1,72,2,68,pale);r(x+5,73,2,68,darkWood);
    o(x+3,68,6,6,ink);o(x+3,68,5,5,honey);o(x+2,67,3,3,pale);r(x+1,65,2,1,light);
    b(x-1,72,10,4,honey,ink,1);r(x,73,7,1,pale);
  }
  b(267,115,125,20,wood,ink,3);r(270,129,117,2,honey);r(270,133,117,1,darkWood);
  b(270,136,9,8,honey,ink,1);r(271,137,7,3,darkWood);
  b(268,95,126,33,"#e79e9a",ink,5);b(269,96,122,25,"#fff0d6",rose,4);r(270,116,115,4,"#f3b9a7");
  function pillow(x,y,w,h,edge,shade,fill) {
    b(x+1,y+3,w,h,"#bd727b",ink,4);b(x,y,w,h,shade,edge,4);
    b(x+1,y+1,w-2,h-4,fill,fill,4);r(x+5,y+1,w-10,1,light);
    for (const i of [0,1]) {
      const u=x+(i?w-1:0), z=i?-1:1;
      l(u,y,u+z*6,y+4,edge);l(u+z,y+1,u+z*5,y+4,shade);
      l(u,y+h-1,u+6*z,y+h-5,edge);r(u-1,y+1,3,2,fill);
      d(u+z*6,y+5,shade);d(u+z*6,y+h-6,shade);
    }
  }
  pillow(286,76,41,23,"#ad6778","#f2afa7","#fff2d5");
  pillow(333,73,40,24,"#a46682","#de8eaa","#ffc0bc");
  for (const x of [342,353,364]) spark(x,80+(x%2)*5,"#fff1d2",2);
  pillow(315,84,28,16,"#906586","#af87ae","#d7b5cd");
  sprite(326,88,heart,{o:light});
  o(356,96,17,7,ink);o(356,95,16,7,"#e79460");o(355,97,13,5,"#ffcd85");
  for (const x of [359,364,368]) l(x,90,x-2,94,"#c96f51",2);
  o(346,96,10,6,ink);o(346,95,9,6,"#ffcc85");o(346,97,7,4,"#fff0d1");
  for (const [x,z] of [[337,1],[355,-1]]) {
    p([[x,93],[x,84],[x+8*z,91]],ink);p([[x+z,92],[x+z,86],[x+7*z,91]],"#ffc575");
    p([[x+2*z,91],[x+2*z,88],[x+5*z,91]],"#ed9381");
  }
  for(const x of [340,348]) {l(x,94,x+1,95,deep);r(x+1,95,3,1,deep);d(x+4,94,deep);}
  r(345,96,2,1,berry);r(345,97,1,1,ink);r(347,97,1,1,ink);r(339,97,3,1,pink);r(351,97,3,1,pink);
  // Patchwork quilt with a turned-down edge.
  b(265,100,127,28,"#966c9c",ink,5);b(266,101,125,24,"#d49bb6","#c18aa9",4);
  for(let j=0;j<2;j++) for(let i=0;i<10;i++) {
    const x=269+i*13,y=104+j*10;
    r(x,y,12,9,["#df9eb8","#efb3bd","#bb94bf","#e7abbd"][(i+j*2)%4]);
    r(x,y,12,1,"#ffd1c87a");r(x,y,1,9,"#ffd5c980");
    if ((i+j)%3===0) spark(x+6,y+4,"#fff0d6",2);
    else if((i+j)%3===1) sprite(x+3,y+2,heart,{o:"#fee3d7"});
    else {r(x+2,y+4,7,1,"#f9c6c2");r(x+5,y+2,1,6,"#f9c6c2");}
  }
  for(let x=269;x<387;x+=13) {
    r(x,124,11,2,"#b77e9c");r(x+1,126,9,1,"#ffe2ca");r(x+3,127,5,1,ink);
    r(x,107,1,16,"#a3628c65");
  }
  b(264,99,126,10,"#eda5ad",ink,4);r(266,100,118,4,"#ffe5cc");r(267,105,117,2,"#ffc4b9");
  for(let x=270;x<385;x+=9) r(x,106,4,1,light);
  // Matching bedside chest. The lamp illuminates both the wall and the quilt.
  function drawer(x,y,w,h) {
    b(x,y,w,h,honey,darkWood,1);r(x+1,y+1,w-2,1,"#ffcc90");r(x+1,y+h-2,w-2,1,wood);
    const u=x+Math.floor(w/2),v=y+Math.floor(h/2);
    o(u,v+1,2,1,darkWood);o(u,v,2,1,ink);r(u-1,v-1,3,2,"#efa95e");r(u-1,v-1,2,1,light);
  }
  o(248,135,23,4,"#95505b8c");
  for (const x of [233,259]) b(x,126,6,10,wood,ink,1);
  b(231,100,36,31,wood,ink,2);r(234,103,30,26,darkWood);
  drawer(234,104,30,11);drawer(234,116,30,12);
  b(229,97,40,7,wood,ink,2);r(230,98,38,3,honey);r(231,98,35,1,light);
  o(249,95,8,2,ink);o(249,94,7,2,honey);o(248,94,4,1,pale);
  b(247,76,5,19,honey,ink,1);r(248,78,1,15,light);
  o(249,84,4,4,ink);o(249,84,3,3,"#da786a");r(247,82,2,2,pink);
  l(258,78,258,87,darkWood);o(258,88,1,2,darkWood);d(258,87,"#fbc15c");
  o(249,64,2,3,ink);o(249,64,1,2,"#ffd078");
  p([[234,81],[240,63],[258,63],[265,81]],ink);
  p([[236,80],[241,64],[257,64],[263,80]],lamp?"#ffe08a":"#e78f89");
  p([[240,80],[244,64],[250,64],[250,80]],lamp?"#fff5b6":"#ffbab0");
  p([[257,80],[254,64],[256,64],[261,80]],lamp?"#ffbf61":"#c96e7b");
  r(240,64,18,1,lamp?light:pink);b(234,78,31,4,lamp?"#ffcb76":"#f9a184",ink,1);
  r(236,79,27,1,lamp?"#fffaca":"#ffd0a3");
  for(let x=237;x<264;x+=5) {r(x,82,2,1,darkWood);d(x,82,light);}
  // Workstation and a cushioned stool in front of the window.
  o(81,135,65,7,"#9b555b87");
  b(34,103,103,16,wood,ink,1);r(35,108,101,9,darkWood);
  for (const x of [31,129]) {
    b(x,101,8,36,honey,ink,1);r(x+1,110,2,24,pale);r(x+6,111,1,24,wood);
    r(x+1,106,6,6,darkWood);
  }
  b(101,103,37,34,wood,ink,2);r(103,104,33,29,darkWood);
  for(let i=0;i<3;i++) drawer(104,106+i*9,31,9);
  b(25,98,121,9,wood,ink,2);r(26,99,119,4,honey);r(27,99,117,2,pale);
  r(27,104,117,1,"#ba655b");fleck(28,103,113,1,"#eb9f72",9);
  r(64,92,9,6,ink);r(65,93,6,5,"#c7999b");b(58,96,22,4,"#f8c9b3",ink,1);
  b(46,65,49,29,"#f5d3bb",deep,3);r(48,66,45,1,light);
  b(48,67,45,24,"#413a68",ink,1);
  g(49,68,43,22,["#736ab1","#bf8fc4","#fcb4b1"]);o(81,75,4,4,"#ffe5ae");
  p([[49,85],[56,81],[68,86],[75,84],[81,86],[88,81],[92,82],[92,90],[49,90]],"#756aa3");
  p([[49,83],[62,86],[74,87],[82,85],[92,88],[92,90],[49,90]],"#534c81");
  sprite(63,75,cat,{o:"#513f67",f:"#fff6db",r:pink});spark(57,76,"#fff2be",1);
  r(51,70,7,1,"#ffdfc8");r(51,72,4,1,"#fed6c0");r(79,87,9,1,"#d699bd");
  r(88,92,3,1,"#6fb19d");r(50,92,9,1,"#e4aaa4");
  b(49,98,40,5,"#e2b3ae",ink,1);r(50,99,38,2,"#fff0d4");
  for(let x=52;x<88;x+=3) r(x,99,1,2,"#d59fa1");
  o(94,100,4,2,ink);o(94,99,3,2,light);d(94,98,rose);
  stack(116,98,2);plant(125,90,1,"#e8a8a6");
  b(108,91,6,6,pale,ink,2);b(99,88,11,11,"#d48183",ink,2);
  r(100,89,9,7,"#fcada1");r(100,89,9,1,light);r(101,90,7,1,darkWood);spark(104,94,light,1);
  books(29,98,4,15);
  o(72,144,23,4,"#99536282");
  for(const x of [58,81]) {
    const shift=x===58?-3:3;
    l(x,128,x+shift,143,ink,5);l(x+1,129,x+shift+1,142,honey,3);l(x+1,130,x+shift+1,142,pale);
  }
  b(53,125,40,8,honey,ink,3);r(56,130,34,1,wood);
  b(51,118,44,11,"#c96b80",ink,5);b(52,119,42,7,"#f7999e","#f7999e",3);
  r(56,119,34,1,"#ffcfb9");r(59,120,16,1,"#ffb7a9");
  for(let x=57;x<92;x+=6)r(x,126,3,1,"#ffb9a5");
  // Tall indoor plant on the floor, a magazine and slippers.
  o(17,151,19,4,"#994d5a93");
  if (garden) drawFlower(ctx,17,152,garden);
  else {
    for (const [x,y,dx,dy] of [[12,113,-12,-12],[14,111,6,-19],[20,117,15,-15],[11,120,-15,-7],[21,123,14,-5],[14,116,-5,-20]]) {
      l(17,140,x,y,leaves[0],2);leaf(x,y,dx,dy,5);
    }
    plant(17,152,2,"#dc8172");r(11,143,13,3,"#f9bd8b");r(12,144,11,1,light);
  }
  stack(30,160,2);
  function slipper(x,y) {
    o(x+1,y+3,9,4,"#9e565b9c");o(x,y+1,9,4,ink);o(x,y,8,4,"#ef9090");
    o(x-2,y,5,3,"#b66477");o(x+4,y-1,5,4,ink);o(x+4,y-2,5,3,"#ffbbb1");
    r(x+2,y-4,4,1,light);d(x+1,y-2,ink);d(x+6,y-2,ink);r(x+3,y-1,2,1,rose);
  }
  slipper(294,150);slipper(285,159);
  // Warm scattered daylight and cool coloured shadows after sunset.
  if (!night) {
    p([[32,15],[56,15],[164,176],[117,176]],"#fff4c821");
    p([[60,15],[66,15],[194,176],[174,176]],"#fff4c821");
    glow(78,41,72,"255,229,174",.13);
  }
  if (period==="morning") r(0,0,W,H,"#ffc3ba22");
  if (dusk) {
    g(0,0,W,H,["#84377952","#f569633c","#70294755"]);
    glow(85,55,112,"255,182,95",.19);
  }
  if (night) {
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    g(0,0,W,H,["#525ec4","#8272c4","#6663b7"]);
    ctx.restore();
    r(0,0,W,H,"#382b7133");
    glow(75,45,72,"128,154,255",.28);
    glow(69,84,39,"164,161,255",.38);
    glow(194,49,82,"255,156,127",.15);
    glow(99,31,26,"154,169,255",.26);
    o(100,31,7,7,"#fff5c2");o(103,29,6,6,"#434c91");
    spark(59,24,"#ffecad",2);spark(84,34,"#f7e5ff",1);spark(109,46,"#fff7ca",2);
    sprite(63,75,cat,{o:"#513f67",f:"#e9e0ff",r:pink});
    o(81,75,4,4,"#ffc1b1");spark(57,76,"#fff2be",1);
  }
  if (night || dusk) {
    for (const [i,[x,y]] of lights.entries()) if (i%2) {
      const z=y+(i%3===0?13:5);
      glow(x,z,13,"255,172,89",.45);spark(x,z,"#ffe9a2",i%3===0?2:1);
    }
  }
  if (lamp) {
    glow(249,78,88,"255,171,85",night ? .51 : .23);
    glow(249,75,33,"255,214,125",night ? .49 : .39);
    p([[236,78],[241,64],[257,64],[263,78]],"#ffdb84");
    p([[240,78],[244,64],[250,64],[250,78]],"#fff5b6");
    p([[257,78],[254,64],[256,64],[261,78]],"#ffbf61");
    r(241,64,16,1,light);
    p([[240,83],[258,83],[272,99],[226,99]],"#ffdf9152");
    r(238,79,23,1,"#fffcd1");
  }
}

export function drawRoom(ctx, { period = "day", lamp = true, frame = 0, garden, watering = 0 } = {}) {
  const key = (Object.hasOwn(sky, period) ? period : "day");
  let cached = plates.get(ctx.canvas);
  const decor = garden ? [garden.species,garden.progress,garden.rug,garden.weather,garden.watered].join("/") : "";
  if (!cached || cached.period !== key || cached.lamp !== lamp || cached.decor !== decor) {
    const canvas = ctx.canvas.ownerDocument?.createElement("canvas") ?? new OffscreenCanvas(W,H);
    canvas.width = W; canvas.height = H;
    plate(canvas.getContext("2d"),key,lamp,garden);
    cached = { canvas, period:key, lamp, decor };
    plates.set(ctx.canvas,cached);
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cached.canvas,0,0);
  const { rect:r, dot:d, spark, line:l } = pixels(ctx);
  // Keep drifting weather behind the frame, curtains, and portrait on the desk.
  const weather = garden?.weather;
  if (weather && weather !== "clear") {
    for (let i=0;i<(weather==="rain" ? 32 : 17);i++) {
      const rain=weather==="rain", snow=weather==="snow";
      const t=(i*.417 + frame*(rain ? .79 : snow ? .148 : .125))%1;
      const x=Math.round(48+(i*19)%60+(rain?-5*t:Math.sin(frame*.8+i*5)*5));
      const y=Math.round(15+t*48);
      if (x<48 || x>106 || (x>=73 && x<=81) || (y<19 && x<54) || (y>34 && y<44)) continue;
      if (rain) l(x,y,x-1,y+3,i%2?"#cce9ff88":"#f9fbffc9");
      else if (snow) {if (i%4===0) spark(x,y,"#ffffff",1);else d(x,y,"#ffffff");}
      else {r(x,y,2,1,"#ffe6df");r(x+(i%2?1:-1),y+1,2,1,"#f57caa");}
    }
  }
  if (watering > 0 && watering < 1) {
    for(let i=0;i<7;i++){
      const f=watering*1.6-i*.1;
      if(f<0 || f>1)continue;
      const x=30-(19-i)*f, y=91+39*f*f;
      r(x-1,y,3,3,"#357e9c");r(x,y-1,1,3,"#a9f3ff");d(x,y,light);
    }
  }
  for (let i=0;i<15;i++) {
    const t = (frame * .05 + i * .317) % 1;
    const x=36+(i*37)%112 + Math.sin(frame*.35+i)*4, y=82-t*59;
    if (t<.08 || t>.94) continue;
    if (t>.46 && t<.52 && i%2) spark(x,y,"#fff6caad",1);
    else d(x,y,"#fffae199");
  }
  for (let i=0;i<3;i++) {
    const t=(frame*.24+i/3)%1;
    const y=87-t*11, x=104+Math.sin(t*7)*1.5;
    r(x,y,1,2,t>.8?"#fff7e04a":"#fff7d9bf");d(x+1,y-1,"#fff7d977");
  }
  for (const [i,[x,y]] of lights.entries()) {
    if (i%2 && Math.sin(frame*1.4+i*2)>.6) {
      const z = y + (i%3===0?13:5);
      spark(x,z,"#fff7c0",1);
    }
  }
  if (Math.sin(frame*1.75)>0) d(89,92,"#ccffa2");
  ctx.restore();
}
