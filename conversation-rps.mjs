// The caller attests a single plain QQ message, scopes the score to account + chat + sender,
// and deduplicates transport IDs before calling. No player-selected text is stored or echoed.
const windowMs = 3 * 60000;
const moves = ["石头","剪刀","布"]; // Each move beats the next item, wrapping around.
export const rpsReasons = Object.freeze([
  "猜拳开局","猜拳出拳","猜拳平局","猜拳结算","查看猜拳战绩","清空猜拳战绩",
]);
const on = config => config === true || config?.rps === true;
const time = n => Number.isSafeInteger(n) && n >= 0;
const tally = n => time(n) ? n : 0;
const point = n => n === 0 || n === 1;
const score = m => `${m.you}∶${m.hoshino}`;

function snapshot(raw, now) {
  const wins = tally(raw?.wins), losses = tally(raw?.losses), m = raw?.match;
  const state = wins || losses ? {wins,losses} : {};
  if (time(now) && time(m?.at) && m.at <= now && now-m.at < windowMs && point(m.you) && point(m.hoshino)) {
    state.match = {at:m.at,you:m.you,hoshino:m.hoshino};
  }
  return state;
}

export function rpsFacts(state, now) {
  const {wins=0,losses=0,match} = snapshot(state,now);
  if (!wins && !losses && !match) return {};
  return {score:`${wins} 胜 ${losses} 负` + (match ? ` · 本场 ${score(match)}` : "")};
}

// Match the entire utterance. In particular, do not trim away quotes, code blocks,
// commands, extra lines, or any second request. An owner's priority is not a mention.
function parse(text,kind,addressed,playing) {
  if (typeof text!=="string" || text.length>64 || /[\u0000-\u001f\u007f\u2028\u2029]/u.test(text)) return;
  const line = text.trim().replace(/[！!。~～]{1,2}$/u,"").trimEnd();
  const body = line.replace(/^(?:[@＠]?小?星野)[ ,，:：、　]*/u,"");
  const follow = /^我出[ 　]*(石头|剪刀|布)$/u.exec(body);
  if (playing && follow) return {move:follow[1]};
  if (kind==="group" && addressed!==true && body===line) return;
  if (body==="清空猜拳战绩") return {action:"clear"};
  if (/^(?:查看)?猜拳战绩$/u.test(body)) return {action:"show"};
  if (/^(?:来(?:一局)?|玩)?猜拳$/u.test(body)) return {action:"start"};
  const turn = /^猜拳[ ,，:：、　]*我出[ 　]*(石头|剪刀|布)$/u.exec(body);
  if (turn) return {move:turn[1]};
}

export function planRps({text,now,state:previous,kind,addressed,enabled,tracking=enabled,random=Math.random,admitStart}={}) {
  const state = snapshot(previous,now);
  const skip = () => ({state,hints:[],matched:false});
  if (!time(now) || !on(enabled) || !on(tracking) || (kind!=="group" && kind!=="private")) return skip();
  const intent = parse(text,kind,addressed,!!state.match);
  if (!intent) return skip();
  const reply = (next,index,line) => ({
    state:next,matched:true,reply:line,hints:[{key:"rps",reason:rpsReasons[index],text:line}],
  });
  if (intent.action==="clear") return reply({},5,"这边的猜拳战绩清空啦，咱俩从零开始。");
  if (intent.action==="show") {
    const facts = rpsFacts(state,now);
    return reply(state,4,facts.score ? `你的猜拳战绩是 ${facts.score}。` : "咱俩还没分过胜负。说「猜拳，我出石头」就能开局。");
  }
  // Admit a match once. Follow-up moves have their own three-minute deadline.
  if (!state.match && admitStart && !admitStart()) return skip();
  const m = state.match || {you:0,hoshino:0};
  if (intent.action==="start") {
    state.match = {...m,at:now};
    return reply(state,0,`三局两胜，你在前，我在后。现在 ${score(m)}，三分钟内说「我出石头」「我出剪刀」或「我出布」。`);
  }
  // Read exactly one draw per move. A failed RNG can never score a default win.
  let draw;
  try { draw = random(); } catch { return skip(); }
  if (!Number.isFinite(draw) || draw<0 || draw>=1) return skip();
  const mine = Math.floor(draw*3), outcome = (mine - moves.indexOf(intent.move) + 3) % 3;
  const result = {at:now,you:m.you+Number(outcome===1),hoshino:m.hoshino+Number(outcome===2)};
  const played = `我出${moves[mine]}！`;
  if (result.you===2 || result.hoshino===2) {
    const won = result.you===2;
    const wins = Math.min(Number.MAX_SAFE_INTEGER,(state.wins || 0)+Number(won));
    const losses = Math.min(Number.MAX_SAFE_INTEGER,(state.losses || 0)+Number(!won));
    return reply({wins,losses},3,`${played}${score(result)}，${won?"这场你赢了，服气。":"这场我赢啦！"}你的总战绩是 ${wins} 胜 ${losses} 负。`);
  }
  state.match=result;
  if (!outcome) return reply(state,2,`${played}平手不算分，还是 ${score(result)}。再出一次！`);
  return reply(state,1,`${played}${outcome===1?"这局你赢。":"这局归我。"}现在 ${score(result)}，接着出吧。`);
}
