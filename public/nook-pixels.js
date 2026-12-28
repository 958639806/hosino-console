// 小窝专用的 16 格像素图章。相邻同色的像素合并为一条 SVG 路径。
const sprites = {
  water: ["#52688e #589fca #91dbed #e8ffff #2d7abd",
    ".......kk......./......kppk....../......kppk....../.....kpwwpk...../....kpwwwppk..../...kpwwpppppk.../...kwppppppprk.../..kpwppppprrrk../..kpwpppprrtrk../..kpwppprrrtrk../..kpppprrrttrk../...kprrrrtttk.../...krrrtttttk.../....krrrrttk..../.....kkkkkk...../................"],
  bloom: ["#945275 #ed7b95 #ffb3b9 #ffe494 #74aa6c",
    "......kkk......./.....kpppk....../..kkkprprpkkk.../.kpppprprppppk../.kprprkkkrprpk../..kprkwwwkrpk.../...kpkwwwkwk..../..kprkwwwkrpk.../.kprppkkkpprpk../.kpppkptkppppk../..kkk.ktkkkkk.../....k.ktk.kkk.../...ktkktktttk.../...kttktkttk..../....kkktkk...../......kkk......."],
  bouquet: ["#835275 #f57a91 #c4a6f2 #ffd479 #82b988",
    ".......kk......./......kppk....../.....kppppk...../..kk.kpwwpk.kk../.krrkkkppkkkwwk./krrrrkkppkkwwwwk/krwwrkkttkkwppwk/.krrkttttttkwwk./..kkkttttttkkk../...kwwttttwwk.../...kwwwttwwwk.../....kpwwwwpk..../.....krpprk...../.....krwwrk...../......kkkk....../................"],
  promise: ["#8a566c #ce7786 #ffb293 #fff1ca #7aaf95",
    "....kk....kk..../...kwwk..kwwk.../.kkkkkkkkkkkkkk./krrkwwkrrkwwkrrk/kppkkkkppkkkkppk/krrrrrrrrrrrrrrk/kkkkkkkkkkkkkkkk/kwwwwwwwwwwwwwwk/kwwwpppwwpppwwwk/kwwwwwwwwwwttwwk/kwwwwwwwwwttwwwk/kwwwwwttwttwwwwk/kwwwwwwtttwwwwwk/kwwwwwwwtwwwwwwk/.kkkkkkkkkkkkkk./................"],
  house: ["#825066 #e67777 #ffb08c #ffe7bc #9fcfcc",
    ".......kk...kk../......krrk..krk./.....krpprk.kkk./....krpwwprkkwk./...krpwwwwprkkk./..krpwwkkwwprk../.krpwwkttkwwprk./krpwwwkttkwwwprk/kkwwwwwkkwwwwwkk/..kwwwwwwwwwwk../..kwkkkwwkkkwk../..wktwtkwkrkwk../..kktwtkwkrkwk../..kwkkkwwkppwk../..kppppppkrkpk../.kkkkkkkkkkkkkk."],
  pet: ["#914e64 #ef7e93 #ffafad #fff0dc #d36179",
    "....kkk..kkk..../...kwpwkkwpwk.../...kwppwkkwppwk../.kkkwrwkkwrwk.../kwpkkkk..kkkkkk./kwpwk......kwpwk/kwrwk..kk..kwrwk/.kkk..kppk..kkk./.....kpwppk...../....kpwppppk..../...kppppprrrk.../..kpppprrrrrrk../..kppprrrrrtrk../..krrrttttrttk../...kkkk..kkkk.../................"],
  feed: ["#715478 #6d99da #a7dafa #ffecd5 #ff987b",
    "................ /........kkk...../.......kpppk..../....kkkkrrrkk.../.k.kppppppprk.../kpkppwwppppprk../krppwkkwppprrkkk/krrpwkkwprprrrpk/.kpppwwprprrkrpk/.kwwwwwwrrrkkrrk/..kwwwwwwkk..kkk/...kkkkkkk....../......ktk......./.......k......../................/................"],
  play: ["#8d4d61 #e27686 #ffac9e #ffdfb4 #c75876",
    "................ /.....kkkkk....../...kkpppppkk..../..kwwrrrrwppk.../.kpwwwwrwrrrpk../.kpprwwwrrrppk../krrrrprwwrwrrrk./kpprrrrprwrrrtk./krwpprrrwpprrtk./krwwrpprrwprttk./.krwwrrpprwttk../.ktrwwrrpptttk../..ktttrrrtttk.k./...kktttttkk.krk/.....kkkkk..krrk/..........kkk.k."],
  read: ["#845566 #c67772 #fbb997 #fff0cc #9ac3ba",
    "................/..kkkk....kkkk../.kwwwwkkkkwwwwk./kkwwwwpkkpwwwwkk/krkpppwkkwpppkrk/krkwwwwkkwwwwkrk/krkpppwkkwpppkrk/krkwwwwkkwwwwkrk/krkpppwkkwpppkrk/krkwwwwkkwwwwkrk/krkkkkwkkwkkkk rk/krrrrrkkkkrrrrrk/.kkkkkrrrrkkkkk./......kkkk....../................/................"],
  sleep: ["#735781 #e9a267 #ffcf75 #fff4b3 #b894df",
    ".......kk......./.....kkwk...t.../...kkwwk...ttt../..kpwwk.....t.../.kpwwpk........./.kpwppk.......k./kpwwppk......kwk/kpwppppk......k./kppppprrk......./krppppprrkk..kk./.krppppprrrkkpk./.krrppppppppprk./..krrppppppprk../...kkrrrrrrkk.../.....kkkkkk...../................"],
  wake: ["#a66b53 #ed9f54 #ffcc63 #fff2ac #f59a77",
    ".......kk......./...k...kk...k.../..kpk......kpk../...k..kkkk..k.../....kkppppkk..../...kppwwppppk.../...kpwppppppk.../kkkppppppppppkkk/kkkppppppppprkkk/...kppppppprk.../...krppppprrk.../....kkrrrrkk..../...k..kkkk..k.../..kpk......kpk../...k...kk...k.../.......kk......."],
  outfit: ["#755682 #a881ca #d3afe5 #fff4de #e97894",
    "...kkk....kkk.../..kpppkkkkpppk../.kppwpwwwwpwppk./kppwrrkwwkrrwppk/kpwkrrrkkrrrkwpk/krrkppkttkppkrrk/.kkkppkttkppkkk./...kpppkkpppk.../...krrrwwrrrk.../..krppprrppprk../..kppprpprpppk../.krpprpppprpprk./.krrrpppppprrrk./.kwwwwwwwwwwwwk./..kkkkkkkkkkkk../................"],
  note: ["#95576c #d59580 #ffd5aa #fff2d3 #f27989",
    "................/................/.kkkkkkkkkkkkkk./kwwwwwwwwwwwwwwk/kpwwwwwwwwwwwwpk/kwppwwwwwwwwppwk/kwwwppttwwttwwwk/kwwwwtttttttwwwk/kwwwpttttttpwwwk/kwwpwwttttwwpwwk/kwpwwwwttwwwwpwk/kpwwwwwwwwwwwwpk/kppppppppppppppk/.kkkkkkkkkkkkkk./................/................"],
  streak: ["#965f55 #f09c4e #ffd366 #fff8b0 #ff9e7e",
    ".......kk......./......kwwk....../......kwpk....../.....kwpppk...../..kkkkppppkkkk../kkwwwpppppppppkk/kppppppppppppprk/.kpppppppppprrk./..kpppppppprrk../...kppppppprk.../...kppppppprk.../..kpppppppprrk../..kppprkkppprk../..krrrk..krrrk../..kkkk....kkkk../................"],
  heart: ["#914f66 #ec617b #ff92a0 #ffdfc5 #c3506b",
    "................/................/..kkkk....kkkk../.kppppk..kppppk./kpwwpppkkppppprk/kpwppprrrrppprrk/kppprrrrrrrrrrrk/kpprrrrrrrrrrrtk/.krrrrrrrrrrrtk./..krrrrrrrrrtk../...krrrrrrrtk.../....krrrrrtk..../.....krrrtk...../......krtk....../.......kk......./................"],
};
const cache = new Map();
export function pixel(key) {
  if (cache.has(key)) return cache.get(key);
  const [palette, sprite] = sprites[key];
  const paths = palette.split(" ").map((color, i) => {
    const d = sprite.replaceAll(" ", "").split("/").map((line,y) => {
      const runs = line.matchAll(new RegExp("krpwt"[i] + "+", "g"));
      return [...runs].map(m => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}Z`).join("");
    }).join("");
    return d ? `<path fill="${color}" d="${d}"/>` : "";
  });
  const svg = `<svg class="nk-px" aria-hidden="true" viewBox="0 0 16 16" shape-rendering="crispEdges">${paths.join("")}</svg>`;
  cache.set(key, svg);
  return svg;
}
