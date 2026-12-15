import {t, decision, countOf, playerName, points} from './i18n.js';
import {icon as i} from './icons.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const dangers = {snake:'毒蛇',jaguar:'美洲豹',rocks:'落石',bats:'蝙蝠',spiders:'蜘蛛'};
const relics = {5:'黄金圣杯',7:'黄金面具',8:'太阳轮',10:'翡翠护符',12:'黄金王冠'};
const hazardsEn = {snake:'Snake',jaguar:'Jaguar',rocks:'Rocks',bats:'Bats',spiders:'Spiders'};
const relicsEn = {5:'Gold Cup',7:'Gold Mask',8:'Sun Disc',10:'Jade Charm',12:'Gold Crown'};
const danger = value => t(dangers, hazardsEn)[value];
const artifact = value => t(relics, relicsEn)[value];
const gems = n => countOf(n,'gem');
export const relic = value => value===10?'charm':'relic-'+value;
const art = name => `<img src="art/${name}.svg" alt="">`;
const face = p => `<img class="face" src="avatars/${p.avatar}.svg" alt="">`;
const sum = list => list.reduce((n,x)=>n+x,0);
const title = c => c.kind==='hazard'?danger(c.value):c.kind==='artifact'?artifact(c.value):t('宝藏','Treasure');
const image = c => art(c.kind==='hazard'?c.value:c.kind==='artifact'?relic(c.value):'gem');
const name = (room,id) => esc(playerName(room.players.find(p=>p.id===id)));
const owner = room => room.hostId===room.me;
const hazardValues = g => g.path.filter(c=>c.kind==='hazard').map(c=>c.value);
const count = (arr,value) => arr.filter(x=>x===value).length;
const final = g => g.stage==='finished';
const ended = g => g.stage==='roundEnd'||final(g);

export function guide() {
  return `<div class="guide gameGuide">
    <button class="auto motionPref" data-do="motion" id="motion" role="switch" aria-label="${t('牌桌动效','Table animations')}"><b>${t('牌桌动效','Table animations')}</b><span></span></button>
    <p>${t('3–8 人，五轮探险。建房邀请朋友，或点「单人试玩」和两名电脑一起玩。全程自动发牌、分宝藏和计分。','Explore five temples with 3–8 players. Create a room for friends or choose Play solo to join two bots. The game deals cards, splits treasure and keeps score.')}</p>
    <h3>${t('每轮开始','Starting a round')}</h3><p>${t('整套有 35 张探险牌。首轮把 5 分神器混入 15 张宝藏和 15 张灾难牌。以后每轮依次加入 7、8、10、12 分神器，所有人重新出发。','There are 35 cards. Round 1 starts with 15 treasures, 15 hazards and the 5-point artifact. Each new round brings everyone back and adds one artifact worth 7, 8, 10 or 12 points, in that order.')}</p>
    <h3>${t('翻牌与分配','What each card does')}</h3>
    <div class="explainArt">${art('gem')}<p>${t('宝藏由仍在探险的队员平分。分不尽的宝石留在路上，随身宝石回营才安全。','Explorers split the treasure equally. Spare gems stay on the trail. Gems in your pack are only safe once you reach camp.')}</p></div>
    <div class="explainArt">${art('snake')}<p>${t('五种灾难各 3 张。同一轮第二次翻出同一种灾难，仍在探险者失去本轮随身宝石。触发灾难的第二张牌永久移除。','There are three cards for each of five hazards. If the same hazard appears twice in a round, everyone still exploring loses the gems in their pack. The second hazard card leaves the game.')}</p></div>
    <div class="explainArt">${art('relic-8')}<p>${t('神器留在路上。只有独自撤退的人可以带走所有已翻出的神器。','Artifacts stay on the trail. If you are the only one to return on a turn, you take every artifact on the trail.')}</p></div>
    <h3>${t('同时暗选','Choose in secret')}</h3><p>${t('每次翻牌后选「继续」或「撤退」。亮牌前能改选，最后一人选完立即公开。撤退者带回随身宝石，并平分路上宝石总数，余数继续留在路上。回营后等到下轮再出发。','After each card, choose Explore or Return. You can change your mind until everyone has chosen, then all choices are revealed together. Returning players bank the gems in their packs and split the gems on the trail. Any remainder stays on the trail. Wait at camp until the next round.')}</p>
    <h3>${t('结算与胜负','Scoring and winning')}</h3><p>${t('全员回营或发生灾难时本轮结束，剩余宝石交回，已翻出却无人带走的神器永久遗失。未翻出的神器留在牌堆里。帐篷中的宝石对他人保密，神器公开。','A round ends when everyone returns or a hazard strikes twice. Spare gems go back to the supply. Unclaimed artifacts on the trail are lost for good. Undrawn artifacts stay in the deck. Your tent gems are private, but everyone can see your artifacts.')}</p>
    <p>${t('第五轮结束后，帐篷宝石加神器分最高者获胜。同分时神器更多者胜，仍同分则共同获胜。','After five rounds, add your tent gems and artifact points. The highest score wins. Ties go to the player with more artifacts. If still tied, share the win.')}</p>
    <h3>${t('联机提示','Reconnecting')}</h3><p>${t('断线可在原浏览器重新连接。离线满 90 秒后，电脑会临时代选，回来即可接着玩。主动离开后电脑接替到本局结束。','Reconnect using the same browser. After 90 seconds offline, a bot chooses for you until you return. If you leave the room, a bot takes your seat for the rest of the game.')}</p>
    <a href="https://github.com/Amorkriz/incan-gold-table" target="_blank" rel="noopener noreferrer">${t('查看开源代码 ↗','View source code ↗')}</a>
    <small>${t('非官方网页版 · 依据 2024 年基本版规则','Unofficial web version · 2024 base game rules')}</small>
  </div>`;
}

export function classicSummary() {
  return `<button class="deckSummary classicSet" data-do="catalog">
    <span class="miniFan">${art('gem')}${art('snake')}${art('relic-8')}</span>
    <span><b>${t('新版探险牌 · 35 张','35 expedition cards')}</b><small>${t('自动洗牌、分宝藏和结算','Automatic dealing and scoring')}</small></span>
    <span class="change">${t('牌组','Deck')} ${i('arrow',15)}</span>
  </button>`;
}
export function catalog({deck,game:g}) {
  return `<div class="collection">
    <p>${t('每轮只新增一件神器。第一轮从 31 张牌开始，连续五轮后结算。','Start with 31 cards in round 1. Add one new artifact per round and score after round 5.')}</p>
    <h3>${t('宝藏','Treasure')} <small>${t('15 张','15 cards')}</small></h3>
    <div class="values">${deck.treasures.map(n=>`<span>${art('gem')}${n}</span>`).join('')}</div>
    <h3>${t('灾难','Hazards')} <small>${t('5 种，每种 3 张','5 types, 3 of each')}</small></h3>
    <div class="artGrid">${deck.hazards.map(h=>`<span>${art(h)}<b>${danger(h)}</b>${g?`<small>${t('移除 '+count(g.removed,h),count(g.removed,h)+' gone')}</small>`:''}</span>`).join('')}</div>
    <h3>${t('神器','Artifacts')} <small>${t('每轮加入一张','One added per round')}</small></h3>
    <div class="artGrid">${deck.artifacts.map((v,j)=>{
      let status=t('第 '+(j+1)+' 轮','Round '+(j+1));
      if(g && j<g.round)status=g.lost.includes(v)?t('已遗失','Lost'):Object.values(g.seats).some(s=>s.artifacts.includes(v))?t('已带回','Taken'):g.available.includes(v)?t('在路上','On trail'):t('在牌堆','In deck');
      return `<span>${art(relic(v))}<b>${points(v)}</b><small>${status}</small></span>`;
    }).join('')}</div>
    <p>${t('未翻出的神器会留在下一轮。触发灾难的第二张同类牌和已翻出但未带走的神器会永久移除。','Undrawn artifacts carry over. A second matching hazard and any unclaimed artifacts on the trail leave the game permanently.')}</p>
  </div>`;
}

function card(c) {
  const value=c.kind==='hazard'?'!':c.value;
  const type={treasure:t('宝藏','Treasure'),artifact:t('神器','Artifact'),hazard:t('灾难','Hazard')}[c.kind];
  return `<span class="questCard ${c.kind}" data-kind="${c.kind}" data-value="${c.value}">
    <span class="questCorner">${value}</span><span class="questType">${type}</span>
    ${image(c)}<b>${c.kind==='treasure'?t(c.value+' 颗宝石',gems(c.value)):title(c)}</b>
  </span>`;
}
function description(room) {
  const g=room.game,c=g.path.at(-1);
  if(g.result?.hazard)return t(`第二次遇到${title(c)}，仍在探险的 ${g.result.victims.length} 人失去本轮收获`,`${title(c)} again! ${countOf(g.result.victims.length,"explorer")} lost all carried gems.`);
  if(c.kind==='hazard')return ended(g)?t(`本轮只遇到一次${title(c)}，全员安全回营`,`Only one ${title(c)} card. Everyone made it back.`):t(`首次遇到${title(c)}，再遇到就会触发灾难`,`First ${title(c)} card. A second one ends the round!`);
  if(c.kind==='artifact'){
    if(c.owner)return t(`${name(room,c.owner)} 带走了 ${c.value} 分的${title(c)}`,`${name(room,c.owner)} took the ${title(c)} for ${points(c.value)}.`);
    if(ended(g))return t(`${title(c)}无人带走，永久遗失`,`Nobody claimed the ${title(c)}. It is gone for good.`);
    return t(`${title(c)}价值 ${c.value} 分，独自撤退才能带走`,`Return alone to claim the ${title(c)} for ${points(c.value)}.`);
  }
  if(!c.share&&g.stage!=='choosing')return t('翻牌时宝石不够平分，本张未直接分配','There were too few gems to split on this draw.');
  if(!c.share)return t(`宝石不够平分，${c.value} 颗全部留在路上`,`Too few to split. Left on the trail · ${gems(c.value)}`);
  return t(`探险者每人分得 ${c.share} 颗${g.stage==='choosing'&&c.left?'，余 '+c.left+' 颗留在路上':'宝石'}`,`${gems(c.share)} each${g.stage==='choosing'&&c.left?' · '+c.left+' left on the trail':''}`);
}
export function enlarged(room) {
  return `<div class="largeQuest">${card(room.game.path.at(-1))}</div><p class="explain cardExplain">${description(room)}</p>`;
}
// Capture only the shared side of a resolved vote, never a whole game view.
// Voted is public before the reveal, but it must not imply a destination.
export function decisions(room){
  const g=room.game;
  if(g ? g.stage==='choosing'||!g.result : !room.ballot?.revealed)return null;
  const moves=[];
  for(const p of room.players){
    const seat=g?g.seats[p.id]:p;
    const lost=g?.result.hazard && g.result.victims.includes(p.id);
    const route=lost?'lost':seat.choice;
    if(!lost && route!=='A' && route!=='B')continue;
    moves.push({id:p.id,route,
      gems:!g?null:lost?seat.dropped:route==='A'?seat.carry:seat.secured,
      artifacts:route==='B'&&g?.result.exit.length===1?[...g.result.claimed]:[]});
  }
  return moves.length?{round:g?.round,turn:g?.turn||room.ballot.id,moves}:null;
}
export function routeBoard(room,record=decisions(room),archive=false){
  if(!record)return '';
  const lines=['A','B','lost'].map(route=>{
    const group=record.moves.filter(a=>a.route===route);
    if(!group.length)return '';
    const returning=route==='B',lost=route==='lost';
    const caption=lost?t('遇灾','Fled'):returning?t('回营','Return'):t('继续','Explore');
    const meaning=lost?t('损失','Lost'):returning?t('带回','Banked'):t('随身','Pack');
    return `<div class="routeLane" data-route="${route}"><strong>${i(lost?'close':returning?'tent':'mountain',18)}${caption}</strong>
      <div class="routeParty">${group.map(move=>{
        const p=room.players.find(member=>member.id===move.id);
        if(!p)return '';
        const label=room.me===p.id?t('我','You'):playerName(p);
        const treasure=move.artifacts.map(v=>art(relic(v))+v).join('');
        return `<span class="routeTag" data-route-seat="${esc(p.id)}">
          ${face(p)}<span>${esc(label)}</span>${move.gems===null?'':`<b aria-label="${meaning} ${move.gems}">${art('gem')}${lost?'−':''}${move.gems}</b>`}
          ${treasure?`<em aria-label="${t('神器','Artifacts')} ${move.artifacts.join(', ')}">${treasure}</em>`:''}</span>`;
      }).join('')}</div></div>`;
  }).join('');
  return `<div class="routeBoard" ${archive?'':'role="status"'}>${lines}</div>`;
}
export function trail(room,records=[]) {
  const g=room.game;
  const rows=g.path.map((c,j)=>{
    let note;
    if(c.kind==='treasure')note=t(`每人 +${c.share} · 余 ${c.left}`,`+${c.share} each · ${c.left} left`);
    else if(c.kind==='artifact')note=c.owner?t(name(room,c.owner)+' 带回','Taken by '+name(room,c.owner)):ended(g)?t('已遗失','Lost'):t('等待独自撤退','Return alone to claim');
    else note=g.result?.hazard && j===g.path.length-1?t('触发灾难 · 移除','Struck · Removed'):t('首次出现','First sighting');
    return `<li><small>${String(j+1).padStart(2,'0')}</small>${image(c)}
      <b>${title(c)}${c.kind==='hazard'?'':' '+c.value}</b><span>${note}</span></li>`;
  });
  return `<p class="trailInfo">${t(`共翻开 ${g.path.length} 张 · 牌堆剩余 ${g.remaining} 张`,`${g.path.length} revealed · ${g.remaining} left in deck`)}</p>
    <ol class="trail gameTrail" id="historyList">${rows.reverse().join('')}</ol>
    ${records.length?`<h3>${t('小队行动','Team actions')}</h3>${records.slice().reverse().map(r=>
      `<div class="routeLog"><small>${t('第 '+r.round+' 轮 · 第 '+r.index+' 张','Round '+r.round+' · Card '+r.index)}</small>${routeBoard(room,r,true)}</div>`).join('')}`:''}`;
}
export function journal(room) {
  const g=room.game,s=g.seats[room.me];
  return `<div class="collection"><p>${t(`帐篷宝石 ${s.bank} ＋ 神器 ${sum(s.artifacts)} ＝ 已得 ${s.score} 分`,`${gems(s.bank)} + ${sum(s.artifacts)} from artifacts = ${points(s.score)}`)}</p>
    <h3>${t('我的神器','My artifacts')}</h3>
    ${s.artifacts.length?`<div class="artGrid">${s.artifacts.map(v=>`<span>${art(relic(v))}<b>${artifact(v)}</b><small>${points(v)}</small></span>`).join('')}</div>`:t('<p>尚未带回神器。</p>','<p>No artifacts collected yet.</p>')}
    <h3>${t('已结束的探险','Past rounds')}</h3>
    ${g.rounds.length?g.rounds.map(r=>`<div class="journalRow"><b>${t(`第 ${r.round} 轮`,`Round ${r.round}`)}</b>
      <span>${r.outcome==='safe'?
        t('带回 '+r.gems+' 颗','Banked '+gems(r.gems))+(r.relics.length?t(' · 神器 +',' · Artifacts +')+sum(r.relics):''):
        t('遇到'+danger(r.hazard)+' · 损失 '+r.dropped+' 颗',danger(r.hazard)+' · Lost '+gems(r.dropped))}</span></div>`).join(''):t('<p>第一轮仍在进行。</p>','<p>Round 1 is still in progress.</p>')}
  </div>`;
}
function roundBar({game:g,deck}) {
  return `<div class="roundBar">
    <strong>${t(`第 ${g.round} 轮`,`Round ${g.round}`)}<small> / 5</small></strong>
    <button class="relicTrack" data-do="catalog" aria-label="${t(`本轮加入 ${deck.artifacts[g.round-1]} 分神器，查看全部探险牌`,`${deck.artifacts[g.round-1]}-point artifact added. View deck.`)}">
      ${deck.artifacts.map((v,j)=>`<span class="${j+1===g.round?'current':j+1<g.round?'past':''}">${art(relic(v))}${v}</span>`).join('')}
    </button>
  </div>`;
}
function field(room) {
  const {game:g,deck}=room;
  const hazardList=hazardValues(g);
  const current=g.path.at(-1);
  return `<div class="vault drawArea ${g.result?.hazard?'disaster':''}">
    <div class="displayRow">
      <button class="stackSpot" data-do="history"><img src="card-back.svg" alt=""><b>${t(`剩 ${g.remaining} 张`,`${g.remaining} left`)}</b></button>
      <button class="focusCard" data-do="zoom" aria-label="${t(`放大查看${title(current)}`,`Enlarge ${title(current)}`)}">${card(current)}</button>
      <div class="onPath"><small>${t('路上宝石','Trail gems')}</small><strong>${art('gem')}${g.left}</strong>
        <small>${t('待取神器','Artifacts')}</small>
        <b>${g.available.length?g.available.map(v=>`<span>${art(relic(v))}${v}</span>`).join(''):t('暂无','None')}</b>
      </div>
    </div>
    <p class="drawNews" aria-live="polite">${description(room)}</p>
    <div class="dangers">${deck.hazards.map(h=>{
      const n=count(hazardList,h);
      return `<span class="${n>1?'struck':n?'seen':''}" data-hazard="${h}" aria-label="${t(`${danger(h)}已出现${n}次`,`${danger(h)} seen ${countOf(n,"time")}`)}">${art(h)}<b>${danger(h)}${n>1?' ×2':''}</b></span>`;
    }).join('')}</div>
  </div>`;
}
function controls(room) {
  const g=room.game,s=g.seats[room.me];
  if(g.stage==='choosing'){
    const active=Object.values(g.seats).filter(p=>p.active);
    const voted=active.filter(p=>p.voted).length;
    if(!s.active)return `<div class="gameFeedback"><h3>${t(`已安全回营 · 带回 ${s.secured} 颗宝石`,`Safe at camp · ${gems(s.secured)} banked`)}</h3>
      <p>${t(`还有 ${active.length} 人在探险，`,`${active.length} still exploring · `)}${g.round===5?t('本轮结束后公布总分','Final scores after this round'):t('下一轮自动出发','You rejoin next round')}</p></div>`;
    return `<div class="actionInfo"><b>${s.choice?t('已选'+decision(s.choice)+' · 可改选',decision(s.choice)+' · Can change'):t('决定去留','Explore or return?')}</b><span>${t(`${voted} / ${active.length} 人已选`,`${voted} / ${active.length} voted`)}</span></div>
      <div class="choices">${['A','B'].map(c=>`<button class="choice ${c} ${s.choice===c?'picked':''}" data-do="vote" data-id="${c}" aria-pressed="${s.choice===c}">
        ${i(c==='A'?'mountain':'tent',28)}${decision(c)}${s.choice===c?i('check',18):''}</button>`).join('')}</div>`;
  }
  const r=g.result;
  const bonus=r.bonus?t('，每人多分 '+r.bonus+' 颗宝石',` · ${gems(r.bonus)} extra each`):'';
  const returned=r.exit[0]&&g.seats[r.exit[0]].secured;
  let message=r.hazard?t(`${danger(r.hazard)}再次出现！移除一张${danger(r.hazard)}牌`,`Second ${danger(r.hazard)} card! One removed from the deck.`):
    r.exit.length===0?t('所有人继续探险','Everyone keeps exploring'):
    r.exit.length===1?t(`${name(room,r.exit[0])} 独自回营，带回 ${returned} 颗宝石${r.claimed.length?'和 '+r.claimed.length+' 件神器':''}`,`${name(room,r.exit[0])} returned alone with ${gems(returned)}${r.claimed.length?' and '+countOf(r.claimed.length,'artifact'):''}`):
    t(`${r.exit.length} 人同时回营${bonus}${g.available.length?'，神器留在路上':''}`,`${r.exit.length} returned together${bonus}${g.available.length?' · Artifacts stay on the trail':''}`);
  if(r.lost.length)message+=' · '+t(r.lost.length+' 件神器遗失',countOf(r.lost.length,'artifact')+' lost');
  return `<div class="gameFeedback ${r.hazard?'dangerText':''}" role="status"><h3>${message}</h3>
    ${routeBoard(room)}
    ${g.stage==='roundEnd'?`<small class="nextRelic">${t('下一轮加入','Next round adds')} ${art(relic(room.deck.artifacts[g.round]))} ${room.deck.artifacts[g.round]}${t(' 分神器','-point artifact')}</small>`:''}
    ${final(g)?'':`<p><span id="gameClock"></span>
      ${owner(room)?`<button class="link" data-do="advance">${g.stage==='roundEnd'?t('立即出发','Start now'):t('立即翻牌','Draw now')} ${i('arrow',16)}</button>`:''}</p>`}
  </div>`;
}
function myTent(room){
  const s=room.game.seats[room.me];
  return `<button class="tentBar" data-do="journal">
    <span data-purse="carry">${i('gem',18)} ${t('随身','Pack')} <b>${s.carry}</b></span>
    <span data-purse="bank">${i('tent',18)} ${t('帐篷','Tent')} <b>${s.bank}</b></span>
    <span data-purse="artifact">${i('crown',18)} ${t('神器','Artifacts')} <b>${sum(s.artifacts)}</b></span>
    ${i('arrow',15)}
  </button>`;
}
function team(room){
  const g=room.game;
  const active=Object.values(g.seats).filter(s=>s.active).length;
  return `<div class="crew">
    <div class="row teamTitle"><h2>${t('探险小队','Explorers')}</h2><small>${t(`${active} 人仍在探险`,`${active} still exploring`)}</small></div>
    ${room.players.map(p=>{
      const s=g.seats[p.id];
      const mark=s.outcome==='safe'?(s.choice==='B'?t('撤退','Returned'):t('已回营','In camp')):s.outcome==='fled'?t('遇灾','Fled'):g.stage!=='choosing'?t('继续','Exploring'):s.voted?t('已选','Voted'):t('选择中','Choosing');
      const note=s.active?t('随身 ','Pack ')+s.carry:s.outcome==='fled'?t('损失 ','Lost ')+s.dropped:t('带回 ','Banked ')+s.secured;
      const artifacts=s.artifacts.map(v=>`<span title="${artifact(v)}">${art(relic(v))}${v}</span>`).join('');
      return `<div class="crewRow ${p.id===room.me?'self':''}" data-player="${p.id}">
        ${face(p)}<div class="who"><b>${esc(playerName(p))}</b>
        <small>${[p.id===room.me?t('我','You'):'',p.bot?t('电脑','Bot'):p.id===room.hostId?t('房主','Host'):'',p.online?'':t('离线','Offline')].filter(Boolean).join(' · ')}</small></div>
        <div class="cargo"><span>${note}</span>${artifacts?`<div>${artifacts}</div>`:''}</div>
        <b class="state ${s.outcome} ${s.choice==='B'?'returned':''}">${mark}</b>
      </div>`;
    }).join('')}
    <p class="hint">${t('其他人的帐篷宝石在终局时公开','Tent gems are revealed at the end of the game.')}</p>
    ${room.players.length<=5?recent(g):''}
  </div>`;
}
function recent(g) {
  const last=g.path.slice(-6);
  return `<button class="recent" data-do="history"><span>${t('本轮路径','Trail')} <small>${t(`已翻 ${g.path.length} 张`,`${g.path.length} revealed`)} ${i('arrow',14)}</small></span>
    <span>${last.map(c=>`<span class="tile ${c.kind}">${image(c)}${c.kind==='hazard'?title(c):c.value}</span>`).join('')}
      ${'<span class="tile unrevealed">◇</span>'.repeat(6-last.length)}</span></button>`;
}
function results(room) {
  const g=room.game;
  const entries=room.players.map(p=>({...p,...g.seats[p.id]})).sort((a,b)=>b.score-a.score||b.artifacts.length-a.artifacts.length);
  let rank=0;
  return `<div class="gameResults">
    <div class="laurel">${i('crown',34)}<h2>${g.winners.map(id=>name(room,id)).join(t('、',', '))} ${g.winners.length>1?t('共同获胜','share the win!'):t('获胜','wins!')}</h2>
      <p>${t('五轮探险结束 · 同分时神器更多者胜','Five rounds complete · More artifacts break ties')}</p></div>
    <ol class="finalRanks">${entries.map((p,index)=>{
      const last=entries[index-1];
      if(!last||last.score!==p.score||last.artifacts.length!==p.artifacts.length)rank=index+1;
      return `<li class="${rank===1?'winner':''}"><strong>${rank}</strong>${face(p)}
        <div class="who"><b>${esc(playerName(p))}${p.id===room.me?t('（我）',' (you)'):''}</b>
        <small>${t(`宝石 ${p.bank} · 神器 ${p.artifacts.length} 件 / ${sum(p.artifacts)} 分`,`${gems(p.bank)} · ${countOf(p.artifacts.length,"artifact")} / ${points(sum(p.artifacts))}`)}</small></div>
        <strong>${points(p.score)}</strong></li>`;
    }).join('')}</ol>
    ${owner(room)?t('<button class="btn green" data-do="reset">返回大厅 · 再来一局</button>','<button class="btn green" data-do="reset">Back to lobby · Play again</button>'):t('<p class="hint">等待房主返回大厅，也可以离开房间</p>','<p class="hint">Wait for the host to return to the lobby, or leave the room.</p>')}
    <button data-do="journal" class="link">${t('查看我的五轮收获','My five rounds')} ${i('arrow',16)}</button>
  </div>`;
}
export function expedition(room) {
  const g=room.game;
  return `<section class="paper box expedition ${final(g)?'endGame':''}" data-stage="${g.stage}" data-round="${g.round}" data-turn="${g.turn}">
    <div class="roomhead row"><div><small>${t('房间号','Room')}</small><strong>${room.code}</strong></div>
      <button class="link" data-do="history">${i('history',17)} ${t('路径 ·','Trail ·')} ${g.path.length}</button>
      <button class="link" data-do="catalog">${i('stack',17)} ${t('牌组','Deck')}</button>
      <button class="bare" data-do="leave" aria-label="${t('离开房间','Leave room')}">${i('exit')}</button>
    </div>
    <div class="gameGrid">
      <div class="gamePlay">
        ${roundBar(room)}${field(room)}
        ${final(g)?'':myTent(room)}
        ${controls(room)}
      </div>
      ${final(g)?results(room):team(room)}
    </div>
    ${owner(room)&&!final(g)?t('<button class="abortGame" data-do="reset">结束本局</button>','<button class="abortGame" data-do="reset">End game</button>'):''}
  </section>`;
}
