// Original 1:1 pixel sprite. Coordinates are in the room's logical pixels.
// Shapes are rasterized once per pose; no image files, font, or animation timers.
const ink = "#543653", line = "#796088", dark = "#3f2d50";
const hair = "#f4efff", pearl = "#fffefd", lit = "#fff8fb", lilac = "#ddcef2";
const shade = "#bcabdf", deep = "#9985bd", white = "#fffdf2";
const skin = "#fff0dc", blush = "#ffbaa9", warm = "#ed928e";
const gold = "#ffc655", glint = "#fff594", bronze = "#af5b51";
const colors = {
  pink: ["#ff9cb9", "#e0628f", "#9c436d", "#ffd3db", "#ffedf1"],
  blue: ["#92cafa", "#648be1", "#4c52a4", "#c9e7ff", "#ebf6ff"],
  mint: ["#85e5cb", "#4cb5a9", "#37687d", "#c2f4df", "#effff3"],
};
const heart = ["0110110","1221221","1322221","1222221","0122210","0012100","0001000"];
const star = ["0001000","0012100","1112311","0123210","0122210","0121210","0100010"];
const sparkle = ["00200","01210","22322","01210","00200"];
const pins = {
  peach: [["001101100","012212210","012323210","122222221","132232231","012222210","001232100","001221000","000110000"], "#b24972", "#ff91af", "#ffedd0"],
  honey: [["000101000","001212100","012323210","123111321","012111210","123111321","012323210","001212100","000101000"], "#a35548", "#ffac35", "#fff295"],
  moon: [["000010000","000131000","010232010","123232321","012333210","001232100","012212210","013101310","001000100"], "#75529a", "#c3a3ff", "#fffacc"],
};
const bow = ["110000011","122101221","132212321","122232221","012212210","011101110","012101210","021000120"];
const glyphZ = ["1111","0010","0100","1111"];
const sheet = new Map();
const palette = new Map();

// Integer scanlines avoid subpixel seams, even for the sloping hair and ears.
function sprite(size) {
  const cells = new Array(size * size);
  const mid = size / 2;
  let dx = mid, dy = size === 48 ? 0 : 16, side = 1;
  function at(x, y, paint, flip = 1) {
    const px = dx, py = dy, sign = side;
    dx += side * x; dy += y; side *= flip;
    paint(); dx = px; dy = py; side = sign;
  }
  const mirror = fn => { at(0, 0, () => fn(-1), -1); fn(1); };
  function dot(c, x, y) {
    x = dx + x * side; y += dy;
    if (x >= 0 && x < size && y >= 0 && y < size) cells[y * size + x] = c;
  }
  function box(c, x, y, w = 1, h = 1) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) dot(c, i, j);
  }
  function path(c, ...pts) {
    for (let i = 2; i < pts.length; i += 2) {
      let x = pts[i - 2], y = pts[i - 1];
      const X = pts[i], Y = pts[i + 1], ax = Math.abs(x - X), ay = Math.abs(y - Y);
      const sx = x < X ? 1 : -1, sy = y < Y ? 1 : -1;
      let err = ax - ay;
      for (;;) {
        dot(c, x, y);
        if (x === X && y === Y) break;
        const twice = 2 * err;
        if (twice > -ay) { err -= ay; x += sx; }
        if (twice < ax) { err += ax; y += sy; }
      }
    }
  }
  function poly(c, ...p) {
    let top = Infinity, bottom = -Infinity;
    for (let i = 1; i < p.length; i += 2) { top = Math.min(top, p[i]); bottom = Math.max(bottom, p[i]); }
    for (let y = top; y <= bottom; y++) {
      const cross = [];
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const x1 = p[j], y1 = p[j + 1], x2 = p[i], y2 = p[i + 1];
        if ((y1 > y) !== (y2 > y)) cross.push(x1 + (x2 - x1) * (y - y1) / (y2 - y1));
      }
      cross.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cross.length; i += 2) {
        const left = Math.ceil(cross[i]);
        box(c, left, y, Math.floor(cross[i + 1]) - left + 1);
      }
    }
    path(c, ...p, p[0], p[1]);
  }
  function stamp(rows, x, y, c1, c2, c3) {
    const keys = [null, c1, c2, c3];
    rows.forEach((row, i) => { for (let j = 0; j < row.length; j++) if (keys[row[j]]) dot(keys[row[j]], x + j, y + i); });
  }
  function finish(ctx) {
    const c = ctx.canvas.ownerDocument?.createElement("canvas") ?? new OffscreenCanvas(size, size);
    c.width = size; c.height = size;
    const g = c.getContext("2d"), pixels = g.createImageData(size, size);
    for (let i = 0; i < cells.length; i++) {
      let color = cells[i];
      // A single connected contour keeps the sprite readable over a busy scene.
      if (!color && (cells[i - size] || cells[i + size] || (i % size && cells[i - 1]) || (i % size !== size - 1 && cells[i + 1]))) color = ink;
      if (!color) continue;
      if (!palette.has(color)) {
        const n = parseInt(color.slice(1), 16);
        palette.set(color, [n >> 16, n >> 8 & 255, n & 255, 255]);
      }
      pixels.data.set(palette.get(color), i * 4);
    }
    g.putImageData(pixels, 0, 0);
    return c;
  }
  return { at, mirror, dot, box, path, poly, stamp, finish };
}

function face(p, outfit, action, blink, beat, shutL = false, shutR = false) {
  const { mirror, dot, box, path, poly, stamp } = p;
  const [main, fold, edge, tint] = colors[outfit];
  // Rounded crown underneath two tufted ears.
  mirror(() => {
    poly(line, 0,8, 7,8, 12,10, 17,14, 20,19, 22,26, 22,35, 19,41, 15,45, 8,45, 0,43);
    poly(hair, 0,9, 7,9, 12,11, 16,14, 19,19, 21,26, 21,36, 18,41, 13,44, 0,43);
    poly(ink, 6,11, 9,7, 13,4, 17,2, 19,1, 20,1, 21,6, 22,12, 22,18, 20,23, 11,19);
    poly(lilac, 7,12, 10,8, 15,5, 19,3, 20,6, 21,12, 21,17, 19,22, 14,19);
    poly(pearl, 8,12, 12,7, 17,4, 19,3, 18,7, 13,13);
    poly("#b86589", 11,13, 15,9, 18,7, 19,8, 20,15, 19,19, 15,18);
    poly("#ffacc0", 12,14, 17,10, 18,9, 19,16, 17,18);
    poly("#ffdfdf", 13,14, 15,14, 17,12, 16,16, 19,15, 18,19);
    path(shade, 18,17, 20,16, 19,18, 20,18);
    path(line, 17,16, 20,19, 21,21);
    box(pearl,19,6,1,2);
    // Fur and the pointed lock in front of each ear.
    poly(lilac, 17,18, 20,20, 23,20, 21,23, 22,28, 20,30, 17,27);
    path(pearl, 18,19, 21,21, 22,21);
    // Face and chin.
    poly(line, 0,16, 10,16, 16,23, 18,31, 17,37, 14,41, 10,44, 5,46, 0,46);
    poly(blush, 0,17, 10,17, 15,22, 17,31, 16,37, 13,41, 9,44, 4,45, 0,45);
    poly(skin, 0,21, 10,20, 15,25, 16,32, 15,37, 12,41, 7,44, 0,45);
    box("#ffe1c9",10,37,5,3);
    box(blush,10,38,5,1);
    dot(warm,11,38); dot(warm,13,38);
    path("#a36c7a",5,27, 7,26, 10,26, 12,27);
  });
  const happy = action === "pet" || (action === "play" && beat % 2);
  mirror(sign => {
    const shut = sign === -1 ? shutL : shutR;
    if (action === "sleep" || blink || shut) {
      path(ink,4,34, 6,35, 10,35, 13,33, 14,33);
      if (action === "sleep") path(line,5,35, 8,36, 11,35);
    } else if (happy) {
      path(ink,4,35, 5,33, 7,32, 10,32, 13,35, 14,35);
      path(ink,5,35, 7,33, 10,33, 12,35);
      box("#ffabb0",9,37,6,2);
      box("#ec818e",10,38); box("#ec818e",12,38);
    } else {
      const low = action === "read" ? 1 : 0;
      box(pearl,4,30,9,6);
      box(pearl,5,36,7,1);
      p.at(sign === -1 && action === "play" ? 1 : 0, low, () => {
        box(ink,5,29,7,7);
        box(ink,6,36,5,1);
        box("#644098",6,30,5,6);
        box("#8854c7",6,33,5,3);
        box("#c18af6",6,34,5,2);
        box("#ffe0fd",7,35,3,1);
        box(dark,7,30,3,4);
        box("#b369df",7,34,2,1);
        box(pearl,sign === -1 ? 9 : 5,30,3,2);
        dot(pearl,sign === -1 ? 10 : 6,32);
        dot(pearl,sign === -1 ? 6 : 10,34);
      });
      path(ink,3,31, 5,29, 7,28, 11,28, 13,29, 14,28);
      path(dark,4,31, 6,29, 11,29, 12,30, 14,30);
      box(ink,12,30,2,2); dot(ink,13,32);
      if (action === "read") box(ink,6,30,6,1);
    }
  });
  // Kitty mouth and a tiny fang.
  if (action === "sleep" || (action === "feed" && beat % 2)) {
    box("#a45773",-1,40,3,1); dot("#a45773",2,39);
  } else if (happy || action === "feed" || action === "play") {
    box(ink,-2,39,5,2); box(ink,-1,41,3,1);
    box("#ff8796",-1,40,3,1); dot(pearl,1,39);
  } else {
    path("#874d68",-3,39, -2,40, -1,40, 0,39, 1,40, 2,40, 3,39);
  }
  dot("#efb29d",0,36);
  // Fringe. Each clump is shaded separately for a silver/lilac sheen.
  mirror(() => {
    poly(lilac,0,10, 9,11, 15,14, 19,18, 20,24, 20,32, 19,41, 22,45, 18,44, 16,40, 15,33, 15,26, 8,24, 0,26);
    poly(hair,0,9, 8,10, 13,12, 17,16, 19,21, 19,29, 18,40, 16,36, 16,27, 11,21, 5,21, 0,24);
    path(shade,18,23, 19,30, 18,34, 18,40, 20,43);
    path(line,14,23, 15,26, 16,31, 16,39, 17,42, 19,44, 21,44);
    path(lit,18,26, 18,29, 17,31, 17,36);
    path(deep,22,27, 22,34, 21,38, 22,41);
    poly(hair,9,12, 13,13, 17,17, 19,24, 20,29, 17,27, 14,23);
    path(shade,12,17, 14,21, 18,26, 19,28);
    path(pearl,13,16, 16,19, 17,22);
    path("#f1a49e",5,25, 10,24, 14,26);
    path(lilac,7,12, 11,13, 14,15);
    box(pearl,8,15,4,2); box(pearl,7,16,2,2);
    box(pearl,13,17,2,1);
  });
  poly(shade,-14,19, -8,14, 1,15, 4,20, 1,26, -2,28, -2,25, -7,28, -6,24, -11,26, -14,27);
  poly(hair,-14,19, -10,13, 0,12, 2,18, 0,24, -1,26, -2,22, -6,26, -5,22, -10,25, -13,25);
  poly(lilac,1,14, 7,14, 12,18, 15,25, 11,24, 8,22, 9,26, 5,25, 3,23, 2,27, 0,29, -1,24);
  poly(hair,0,12, 7,12, 12,17, 13,23, 10,22, 7,19, 8,24, 5,23, 2,20, 2,24, 0,27, -1,22);
  path("#cabbeb",0,15, -2,20, -3,22);
  path("#cabbeb",-7,18, -10,22, -12,23);
  path(pearl,-6,15, -4,14, 3,14, 6,15);
  box(pearl,-4,15,7);
  box(pearl,-12,17,4); box(pearl,4,16,2); dot(pearl,7,17);
  // Curled ahoge and a signature star clip.
  path(line,-1,9, 1,6, 4,5, 7,5, 9,7, 7,7);
  path(pearl,0,9, 2,7, 4,6, 7,6);
  stamp(bow,12,20,edge,main,tint);
  if (p.pin) {
    const [petals,edge,blossom,shine] = pins[p.pin];
    path("#428571",12,21,10,19,11,19,13,20);
    stamp(petals,12,16,edge,blossom,shine);
    dot(gold,16,20);dot(white,15,19);
    path(edge,18,25,18,27);box(shine,17,28,3);dot(gold,18,29);
  } else stamp(star,13,19,bronze,gold,glint);
  path(edge,-20,22, -16,20); path(fold,-19,23, -15,21);
  path(bronze,-19,25, -16,24); box(glint,-17,24,2);
  mirror(() => {
    box(edge,17,38,4,2); box(main,17,38,3);
    box(bronze,18,40,2,2); dot(glint,18,40);
  });
}

// Long hair, flared skirt, ankle socks and Mary Janes.
function dress(p, outfit, lift) {
  const { at, mirror, dot, box, path, poly, stamp } = p;
  const [main, fold, edge, tint, pale] = colors[outfit];
  mirror(() => {
    poly(line, 4,36, 19,33, 22,39, 22,51, 24,56, 27,56, 26,60, 21,64, 15,64, 12,62, 8,61);
    poly(shade, 6,36, 18,34, 21,40, 21,52, 23,57, 26,57, 24,60, 20,63, 15,63, 10,60);
    poly(lilac, 16,36, 20,39, 20,53, 22,57, 24,58, 20,60, 17,60, 16,50);
    path(hair,19,44, 19,51, 20,55, 22,58, 23,58);
    path(deep,15,60, 18,62, 21,61);
    // Feet remain planted during the idle bob.
    box(ink,2,60,8,10); box(ink,3,67,9,5); box(ink,11,68,2,3);
    box(shade,3,61,6,5); box(white,3,64,5,2);
    box(dark,4,68,8,3); box(line,4,68,6);
    path(main,3,67, 6,68, 9,67); box(white,9,69,2);
    box(edge,4,70,7); dot(gold,4,67);
  });
  at(0,lift, () => {
    mirror(() => {
      poly(ink,0,42, 10,42, 11,52, 16,58, 18,61, 16,64, 13,64, 11,66, 7,65, 5,67, 0,66);
      poly(shade,0,57, 15,58, 17,61, 15,63, 12,63, 10,65, 7,64, 4,66, 0,65);
      poly(white,0,57, 14,58, 16,61, 14,63, 11,62, 10,64, 6,63, 4,65, 0,64);
      path(lilac,3,63, 4,64, 6,62, 9,63, 11,61, 14,62);
      poly(edge,0,42, 10,43, 10,52, 16,59, 16,61, 10,62, 7,61, 5,63, 0,62);
      poly(fold,0,43, 9,44, 9,52, 15,59, 15,60, 10,61, 7,60, 4,62, 0,61);
      poly(main,0,46, 8,45, 8,51, 13,59, 10,60, 7,55, 8,59, 4,60, 0,59);
      poly(tint,0,51, 5,52, 7,57, 6,59, 0,60);
      poly(pale,0,52, 4,53, 5,57, 3,58, 0,58);
      box(white,0,53,4); path(pale,10,56, 12,59, 14,59);
      path(edge,0,51, 7,51, 9,50);
      poly(shade,0,47, 10,43, 7,49, 4,50, 0,48);
      poly(white,0,46, 9,43, 6,48, 4,49, 0,47);
    });
    stamp(bow,-4,46,edge,fold,tint);
    box(bronze,-2,48,5,3); box(bronze,-1,47,3,5);
    box(gold,-1,48,3,3); box(glint,-1,48,2); dot(bronze,0,50);
    stamp(star,-3,54,edge,main,white);
  });
}

function tail(p, outfit, sway) {
  const { at, path, poly, stamp } = p;
  const [main, , edge, tint] = colors[outfit];
  poly(line,12,60, 19,63, 24,63, 28,60, 29,54, 28+sway,49, 36+sway,48, 36,56, 34,62, 30,66, 24,68, 18,67, 12,65);
  poly(shade,13,61, 20,64, 25,64, 29,60, 30,55, 29+sway,48, 35+sway,48, 35,56, 33,62, 29,66, 24,67, 19,66, 13,64);
  poly(lilac,17,63, 25,64, 29,60, 30,55, 29+sway,48, 34+sway,48, 34,56, 32,61, 28,65, 23,66, 18,65);
  path(hair,24,64, 28,63, 31,59, 31+sway,53);
  at(sway,0,() => {
    poly(hair,29,52, 27,46, 28,42, 31,40, 34,41, 36,45, 36,50, 34,54, 32,51, 31,53);
    poly(pearl,28,45, 29,42, 31,41, 33,42, 30,43, 29,46);
    path(lilac,34,43, 35,46, 35,49, 34,51);
    stamp(bow,27,50,edge,main,tint);
  });
}

function paws(p, outfit, action, beat) {
  const { at, mirror, dot, box, path, poly, stamp } = p;
  const [main, fold, edge, tint] = colors[outfit];
  const eating = action === "feed";
  const hold = eating || action === "read";
  const nibble = eating && beat % 2 ? -3 : 0;
  mirror(sign => {
    const raised = action === "play" && sign === -1;
    at(0,raised ? -3 : 0, () => {
      poly(line,8,44, 12,42, 16,43, 18,46, 18,50, 15,53, 10,52, 8,49);
      poly(lilac,9,45, 12,43, 15,44, 17,46, 17,50, 15,52, 11,51);
      poly(white,9,46, 12,43, 15,44, 16,47, 15,50, 12,50, 10,49);
      path(tint,12,45, 14,46, 14,48);
      if (hold) {
        poly(edge,10,47, 16,49, 15,54, 10,57, 6,54, 6,51);
        poly(main,10,48, 15,50, 14,53, 10,56, 7,53, 7,51);
        path(white,11,49, 13,52, 13,54);
      } else if (raised) {
        poly(edge,13,47, 17,41, 21,40, 24,45, 20,50, 16,51);
        poly(main,14,47, 18,41, 22,42, 23,45, 19,49, 16,50);
        path(tint,17,45, 20,47, 22,46);
      } else {
        poly(edge,12,50, 17,49, 19,54, 17,57, 12,57, 11,55);
        poly(main,13,51, 16,50, 18,54, 16,56, 12,55);
        path(tint,14,51, 13,54);
      }
    });
  });
  if (eating) {
    at(0,nibble,() => {
      // A fish-shaped snack, with a scored crust and a fan tail.
      poly("#984c46",-10,46, -7,45, -5,44, 0,44, 5,47, 10,44, 9,49, 10,53, 5,51, 0,54, -5,54, -9,52, -10,50);
      poly("#e78d4e",-9,47, -5,45, 0,45, 5,48, 9,46, 8,49, 9,52, 5,50, 0,53, -5,53, -9,51);
      poly("#ffd487",-9,48, -5,45, 0,45, 4,48, 3,50, -2,52, -7,51, -9,50);
      path("#fff3ac",-8,47, -5,46, -1,46);
      path("#c06b45",-4,46, -3,48, -3,50, -4,52);
      path("#c06b45",-1,47, 0,48, -1,49); path("#c06b45",1,49, 2,50, 1,51);
      box(ink,-7,47,2,2); dot(white,-7,47); box("#f59463",-8,50,2);
      path(gold,5,49, 8,48);
      if (nibble) { dot(gold,10,45); box(bronze,12,42,2); dot(glint,12,42); }
    });
  } else if (action === "read") {
    mirror(() => {
      poly(ink,0,50, 4,48, 11,47, 12,48, 12,59, 4,60, 0,62);
      poly("#61418f",0,51, 5,49, 11,48, 11,58, 4,59, 0,61);
      poly("#9865bb",1,52, 6,50, 10,50, 10,57, 4,58, 1,59);
      path(white,0,50, 5,48, 10,48); path(gold,1,60, 5,58, 10,58);
    });
    path(ink,0,51,0,61); stamp(star,-8,50,bronze,gold,glint);
    path("#f7bcb6",3,49, 3,54, 4,53, 5,54, 5,49);
  }
  mirror(sign => {
    let x = 15, y = 58;
    if (hold) { x = eating ? 7 : 12; y = eating ? 52 + nibble : 55; }
    if (action === "play" && sign === -1) { x = 22; y = 36 + beat%2; }
    at(x,y, () => {
      box(ink,-3,-2,7,5); box(ink,-2,-3,5,7);
      box(blush,-2,-2,5,5); box(skin,-2,-2,4,4);
      box(skin,2,-1,1,2); box(white,-1,-2,2);
      if (action === "play" && sign === -1) {
        box(warm,-1,0,3,2); dot(warm,1,-1); dot(warm,-1,-1);
      } else if (!hold) {
        path(lilac,-3,-4, -1,-3, 3,-4);
        path(white,-3,-3, -1,-2, 3,-3);
      }
    });
  });
}

function asleep(p, outfit, beat, sway) {
  const { at, path, poly, stamp, box } = p;
  const [main, fold, edge, tint, pale] = colors[outfit];
  poly(line,-32,63, -28,58, 24,58, 32,62, 32,69, 27,71, -27,71, -32,68);
  poly(fold,-31,63, -26,59, 24,59, 31,63, 31,68, 26,70, -26,70, -31,68);
  poly(tint,-30,63, -26,60, 24,60, 30,63, 28,67, -26,67, -30,66);
  poly(edge,0,44, 12,41, 23,43, 29,48, 32,55, 31,63, 26,66, 6,66);
  poly(main,1,44, 13,42, 23,44, 28,49, 31,55, 30,62, 26,65, 6,65);
  path(tint,14,44, 22,45, 27,49, 28,52);
  path(fold,15,46, 23,49, 26,54, 27,59);
  stamp(star,19,49,edge,gold,glint);
  at(-7,18 + (beat < 4 ? 1 : 0),() => face(p,outfit,"sleep",true,beat));
  poly(line,-14,63, -9,61, 0,62, 7,60, 14,59, 23,59, 28,56, 31,50+sway, 33,51+sway, 34,58, 30,63, 22,67, 10,68, -7,67);
  poly(shade,-12,63, -9,62, 0,63, 8,61, 14,60, 23,60, 29,56, 31,51+sway, 33,53+sway, 33,58, 29,63, 22,66, 10,67, -7,66);
  poly(lilac,-11,63, -7,62, 0,63, 10,61, 25,60, 30,56, 31,53+sway, 31,59, 28,62, 22,65, 9,65, -7,65);
  poly(hair,-11,63, -7,62, 0,63, 8,61, 10,62, 8,63, 13,64, 4,65, -7,65);
  path(pearl,12,62, 25,61, 29,58);
  stamp(bow,7,59,edge,main,pale);
  box(ink,-21,62,8,4); box(ink,-20,61,6,6);
  box(blush,-20,62,6,4); box(skin,-19,62,5,3);
  const rise = Math.floor(beat/2);
  stamp(glyphZ,16,29-rise,white);
  stamp(glyphZ,23,22-rise,"#cfcbff");
  if (beat > 1) stamp(glyphZ,30,15-rise,white);
}

function renderPose(ctx, options, portrait) {
  const { frame = 0, action = "idle", shutL = false, shutR = false } = options;
  const outfit = Object.hasOwn(colors,options.outfit) ? options.outfit : "pink";
  const t = Number.isFinite(frame) ? Math.max(0,frame) : 0;
  const beat = Math.floor(t * 3) % 8;
  const blink = action !== "sleep" && t % 4.1 > 3.85 && t % 4.1 < 4.03;
  const phase = portrait ? (action === "play" || action === "feed" ? beat % 2 : 0) : beat;
  const pin = Object.hasOwn(pins,options.pin) ? options.pin : "";
  const key = [portrait,action,outfit,phase,blink,shutL,shutR,pin].join("/");
  if (sheet.has(key)) return sheet.get(key);
  const p = sprite(portrait ? 48 : 96);
  p.pin = pin;
  const sway = [0,1,2,1,0,-1,-2,-1][beat];
  const lift = action === "play" ? -(beat % 2) * 2 : +(beat > 3);
  if (portrait) {
    face(p,outfit,action,blink,beat,shutL,shutR);
  } else if (action === "sleep") {
    asleep(p,outfit,beat,sway);
  } else {
    tail(p,outfit,sway);
    dress(p,outfit,lift);
    p.at(0,lift,() => {
      face(p,outfit,action,blink,beat);
      paws(p,outfit,action,beat);
    });
    if (action === "pet") {
      p.stamp(heart,-33,12-sway,"#ad3b61","#ff6a97",white);
      p.stamp(heart,25,3+sway,"#ad3b61","#ff6a97",white);
      p.stamp(sparkle,30,19-sway,bronze,gold,glint);
    } else if (action === "play") {
      p.at(-32,21-sway*2,() => {
        p.path("#b03f67",-3,2, -5,4, -5,8, -3,9, -1,8, 1,9);
        p.poly("#b03f67",-5,-2, -2,-5, 2,-5, 5,-2, 5,2, 2,5, -2,5, -5,2);
        p.poly("#ff86a0",-4,-2, -2,-4, 2,-4, 4,-2, 4,2, 2,4, -2,4, -4,2);
        p.path("#d04b7d",-4,0, 0,-2, 3,-2);
        p.path("#ffe3d8",-4,1, 0,-1, 4,-1);
        p.path("#d04b7d",-3,3, 1,0, 3,3);
        p.path("#ffc1b1",-1,4, 1,2, 2,3);
        p.box(white,-2,-3,2);
      });
      p.stamp(sparkle,-32,5+sway,bronze,gold,glint);
      p.stamp(sparkle,27,14+sway,bronze,gold,glint);
    }
  }
  const result = p.finish(ctx);
  if (sheet.size >= 96) sheet.delete(sheet.keys().next().value);
  sheet.set(key,result);
  return result;
}

export function drawCat(ctx, options = {}) {
  const { x = 191, y = 150, period = "day" } = options;
  const left = Math.round(x), floor = Math.round(y);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = period === "night" ? "#251f545c" : "#80384f38";
  ctx.fillRect(left - 20, floor - 3, 43, 1);
  ctx.fillRect(left - 26, floor - 2, 55, 1);
  ctx.fillRect(left - 29, floor - 1, 61, 2);
  ctx.fillRect(left - 24, floor + 1, 51, 1);
  ctx.fillRect(left - 17, floor + 2, 35, 1);
  ctx.drawImage(renderPose(ctx,options,false),left - 48,floor - 88);
  ctx.restore();
}

export function drawPortrait(ctx, options = {}) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(renderPose(ctx,options,true),0,0);
  ctx.restore();
}
