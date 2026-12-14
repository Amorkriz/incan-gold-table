import {icon as i} from './icons.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const dangers = {snake:'毒蛇',jaguar:'美洲豹',rocks:'落石',bats:'蝙蝠',spiders:'蜘蛛'};
const relics = {5:'黄金圣杯',7:'黄金面具',8:'太阳轮',10:'翡翠护符',12:'黄金王冠'};
export const relic = value => value===10?'charm':'relic-'+value;
const art = name => `<img src="art/${name}.svg" alt="">`;
const face = p => `<img class="face" src="avatars/${p.avatar}.svg" alt="">`;
const sum = list => list.reduce((n,x)=>n+x,0);
const title = c => c.kind==='hazard'?dangers[c.value]:c.kind==='artifact'?relics[c.value]:'宝藏';
const image = c => art(c.kind==='hazard'?c.value:c.kind==='artifact'?relic(c.value):'gem');
const name = (room,id) => esc(room.players.find(p=>p.id===id)?.name||'队员');
const owner = room => room.hostId===room.me;
const hazardValues = g => g.path.filter(c=>c.kind==='hazard').map(c=>c.value);
const count = (arr,value) => arr.filter(x=>x===value).length;
const final = g => g.stage==='finished';
const ended = g => g.stage==='roundEnd'||final(g);

export function guide() {
  return `<div class="guide gameGuide">
    <button class="auto motionPref" data-do="motion" id="motion" role="switch" aria-label="牌桌动效"><b>牌桌动效</b><span></span></button>
    <p>3–8 人，五轮探险。建房邀请朋友，或点「单人试玩」和两名电脑一起玩。全程自动发牌、分宝藏和计分。</p>
    <h3>每轮开始</h3><p>整套有 35 张探险牌。首轮把 5 分神器混入 15 张宝藏和 15 张灾难牌。以后每轮依次加入 7、8、10、12 分神器，所有人重新出发。</p>
    <h3>翻牌与分配</h3>
    <div class="explainArt">${art('gem')}<p>宝藏由仍在探险的队员平分。分不尽的宝石留在路上，随身宝石回营才安全。</p></div>
    <div class="explainArt">${art('snake')}<p>五种灾难各 3 张。同一轮第二次翻出同一种灾难，仍在探险者失去本轮随身宝石。触发灾难的第二张牌永久移除。</p></div>
    <div class="explainArt">${art('relic-8')}<p>神器留在路上。只有独自撤退的人可以带走所有已翻出的神器。</p></div>
    <h3>同时暗选</h3><p>每次翻牌后选「继续」或「撤退」。亮牌前能改选，最后一人选完立即公开。撤退者带回随身宝石，并平分路上宝石总数，余数继续留在路上。回营后等到下轮再出发。</p>
    <h3>结算与胜负</h3><p>全员回营或发生灾难时本轮结束，剩余宝石交回，已翻出却无人带走的神器永久遗失。未翻出的神器留在牌堆里。帐篷中的宝石对他人保密，神器公开。</p>
    <p>第五轮结束后，帐篷宝石加神器分最高者获胜。同分时神器更多者胜，仍同分则共同获胜。</p>
    <h3>联机提示</h3><p>断线可在原浏览器重新连接。离线满 90 秒后，电脑会临时代选，回来即可接着玩。主动离开后电脑接替到本局结束。</p>
    <a href="https://github.com/Amorkriz/incan-gold-table" target="_blank" rel="noopener noreferrer">查看开源代码 ↗</a>
    <small>非官方网页版 · 依据 2024 年基本版规则</small>
  </div>`;
}

export function classicSummary() {
  return `<button class="deckSummary classicSet" data-do="catalog">
    <span class="miniFan">${art('gem')}${art('snake')}${art('relic-8')}</span>
    <span><b>新版探险牌 · 35 张</b><small>自动洗牌、分宝藏和结算</small></span>
    <span class="change">牌组 ${i('arrow',15)}</span>
  </button>`;
}
export function catalog({deck,game:g}) {
  return `<div class="collection">
    <p>每轮只新增一件神器。第一轮从 31 张牌开始，连续五轮后结算。</p>
    <h3>宝藏 <small>15 张</small></h3>
    <div class="values">${deck.treasures.map(n=>`<span>${art('gem')}${n}</span>`).join('')}</div>
    <h3>灾难 <small>5 种，每种 3 张</small></h3>
    <div class="artGrid">${deck.hazards.map(h=>`<span>${art(h)}<b>${dangers[h]}</b>${g?`<small>移除 ${count(g.removed,h)}</small>`:''}</span>`).join('')}</div>
    <h3>神器 <small>每轮加入一张</small></h3>
    <div class="artGrid">${deck.artifacts.map((v,j)=>{
      let status='第 '+(j+1)+' 轮';
      if(g && j<g.round)status=g.lost.includes(v)?'已遗失':Object.values(g.seats).some(s=>s.artifacts.includes(v))?'已带回':g.available.includes(v)?'在路上':'在牌堆';
      return `<span>${art(relic(v))}<b>${v} 分</b><small>${status}</small></span>`;
    }).join('')}</div>
    <p>未翻出的神器会留在下一轮。触发灾难的第二张同类牌和已翻出但未带走的神器会永久移除。</p>
  </div>`;
}

function card(c) {
  const value=c.kind==='hazard'?'!':c.value;
  const type={treasure:'宝藏',artifact:'神器',hazard:'灾难'}[c.kind];
  return `<span class="questCard ${c.kind}" data-kind="${c.kind}" data-value="${c.value}">
    <span class="questCorner">${value}</span><span class="questType">${type}</span>
    ${image(c)}<b>${c.kind==='treasure'?c.value+' 颗宝石':title(c)}</b>
  </span>`;
}
function description(room) {
  const g=room.game,c=g.path.at(-1);
  if(g.result?.hazard)return `第二次遇到${title(c)}，仍在探险的 ${g.result.victims.length} 人失去本轮收获`;
  if(c.kind==='hazard')return ended(g)?`本轮只遇到一次${title(c)}，全员安全回营`:`首次遇到${title(c)}，再遇到就会触发灾难`;
  if(c.kind==='artifact'){
    if(c.owner)return `${name(room,c.owner)} 带走了 ${c.value} 分的${title(c)}`;
    if(ended(g))return `${title(c)}无人带走，永久遗失`;
    return `${title(c)}价值 ${c.value} 分，独自撤退才能带走`;
  }
  if(!c.share&&g.stage!=='choosing')return '翻牌时宝石不够平分，本张未直接分配';
  if(!c.share)return `宝石不够平分，${c.value} 颗全部留在路上`;
  return `探险者每人分得 ${c.share} 颗${g.stage==='choosing'&&c.left?'，余 '+c.left+' 颗留在路上':'宝石'}`;
}
export function enlarged(room) {
  return `<div class="largeQuest">${card(room.game.path.at(-1))}</div><p class="explain cardExplain">${description(room)}</p>`;
}
export function trail(room) {
  const g=room.game;
  const rows=g.path.map((c,j)=>{
    let note;
    if(c.kind==='treasure')note=`每人 +${c.share} · 余 ${c.left}`;
    else if(c.kind==='artifact')note=c.owner?name(room,c.owner)+' 带回':ended(g)?'已遗失':'等待独自撤退';
    else note=g.result?.hazard && j===g.path.length-1?'触发灾难 · 移除':'首次出现';
    return `<li><small>${String(j+1).padStart(2,'0')}</small>${image(c)}
      <b>${title(c)}${c.kind==='hazard'?'':' '+c.value}</b><span>${note}</span></li>`;
  });
  return `<p class="trailInfo">共翻开 ${g.path.length} 张 · 牌堆剩余 ${g.remaining} 张</p>
    <ol class="trail gameTrail" id="historyList">${rows.reverse().join('')}</ol>`;
}
export function journal(room) {
  const g=room.game,s=g.seats[room.me];
  return `<div class="collection"><p>帐篷宝石 ${s.bank} ＋ 神器 ${sum(s.artifacts)} ＝ 已得 ${s.score} 分</p>
    <h3>我的神器</h3>
    ${s.artifacts.length?`<div class="artGrid">${s.artifacts.map(v=>`<span>${art(relic(v))}<b>${relics[v]}</b><small>${v} 分</small></span>`).join('')}</div>`:'<p>尚未带回神器。</p>'}
    <h3>已结束的探险</h3>
    ${g.rounds.length?g.rounds.map(r=>`<div class="journalRow"><b>第 ${r.round} 轮</b>
      <span>${r.outcome==='safe'?'带回 '+r.gems+' 颗'+(r.relics.length?' · 神器 +'+sum(r.relics):''):'遇到'+dangers[r.hazard]+' · 损失 '+r.dropped+' 颗'}</span></div>`).join(''):'<p>第一轮仍在进行。</p>'}
  </div>`;
}
function roundBar({game:g,deck}) {
  return `<div class="roundBar">
    <strong>第 ${g.round} 轮<small> / 5</small></strong>
    <button class="relicTrack" data-do="catalog" aria-label="本轮加入 ${deck.artifacts[g.round-1]} 分神器，查看全部探险牌">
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
      <button class="stackSpot" data-do="history"><img src="card-back.svg" alt=""><b>剩 ${g.remaining} 张</b></button>
      <button class="focusCard" data-do="zoom" aria-label="放大查看${title(current)}">${card(current)}</button>
      <div class="onPath"><small>路上宝石</small><strong>${art('gem')}${g.left}</strong>
        <small>待取神器</small>
        <b>${g.available.length?g.available.map(v=>`<span>${art(relic(v))}${v}</span>`).join(''):'暂无'}</b>
      </div>
    </div>
    <p class="drawNews" aria-live="polite">${description(room)}</p>
    <div class="dangers">${deck.hazards.map(h=>{
      const n=count(hazardList,h);
      return `<span class="${n>1?'struck':n?'seen':''}" data-hazard="${h}" aria-label="${dangers[h]}已出现${n}次">${art(h)}<b>${dangers[h]}${n>1?' ×2':''}</b></span>`;
    }).join('')}</div>
  </div>`;
}
function controls(room) {
  const g=room.game,s=g.seats[room.me];
  if(g.stage==='choosing'){
    const active=Object.values(g.seats).filter(p=>p.active);
    const voted=active.filter(p=>p.voted).length;
    if(!s.active)return `<div class="gameFeedback"><h3>已安全回营 · 带回 ${s.secured} 颗宝石</h3>
      <p>还有 ${active.length} 人在探险，${g.round===5?'本轮结束后公布总分':'下一轮自动出发'}</p></div>`;
    return `<div class="actionInfo"><b>${s.choice?'已选'+(s.choice==='A'?'继续':'撤退')+' · 可改选':'决定去留'}</b><span>${voted} / ${active.length} 人已选</span></div>
      <div class="choices">${['A','B'].map(c=>`<button class="choice ${c} ${s.choice===c?'picked':''}" data-do="vote" data-id="${c}" aria-pressed="${s.choice===c}">
        ${i(c==='A'?'mountain':'tent',28)}${c==='A'?'继续':'撤退'}${s.choice===c?i('check',18):''}</button>`).join('')}</div>`;
  }
  const r=g.result;
  const bonus=r.bonus?'，每人多分 '+r.bonus+' 颗宝石':'';
  const returned=r.exit[0]&&g.seats[r.exit[0]].secured;
  let message=r.hazard?`${dangers[r.hazard]}再次出现！移除一张${dangers[r.hazard]}牌`:
    r.exit.length===0?'所有人继续探险':
    r.exit.length===1?`${name(room,r.exit[0])} 独自回营，带回 ${returned} 颗宝石${r.claimed.length?'和 '+r.claimed.length+' 件神器':''}`:
    `${r.exit.length} 人同时回营${bonus}${g.available.length?'，神器留在路上':''}`;
  if(r.lost.length)message+=' · '+r.lost.length+' 件神器遗失';
  return `<div class="gameFeedback ${r.hazard?'dangerText':''}" role="status"><h3>${message}</h3>
    ${g.stage==='roundEnd'?`<small class="nextRelic">下一轮加入 ${art(relic(room.deck.artifacts[g.round]))} ${room.deck.artifacts[g.round]} 分神器</small>`:''}
    ${final(g)?'':`<p><span id="gameClock"></span>
      ${owner(room)?`<button class="link" data-do="advance">${g.stage==='roundEnd'?'立即出发':'立即翻牌'} ${i('arrow',16)}</button>`:''}</p>`}
  </div>`;
}
function myTent(room){
  const s=room.game.seats[room.me];
  return `<button class="tentBar" data-do="journal">
    <span data-purse="carry">${i('gem',18)} 随身 <b>${s.carry}</b></span>
    <span data-purse="bank">${i('tent',18)} 帐篷 <b>${s.bank}</b></span>
    <span data-purse="artifact">${i('crown',18)} 神器 <b>${sum(s.artifacts)}</b></span>
    ${i('arrow',15)}
  </button>`;
}
function team(room){
  const g=room.game;
  const active=Object.values(g.seats).filter(s=>s.active).length;
  return `<div class="crew">
    <div class="row teamTitle"><h2>探险小队</h2><small>${active} 人仍在探险</small></div>
    ${room.players.map(p=>{
      const s=g.seats[p.id];
      const mark=s.outcome==='safe'?(s.choice==='B'?'撤退':'已回营'):s.outcome==='fled'?'遇灾':g.stage!=='choosing'?'继续':s.voted?'已选':'选择中';
      const note=s.active?'随身 '+s.carry:s.outcome==='fled'?'损失 '+s.dropped:'带回 '+s.secured;
      const artifacts=s.artifacts.map(v=>`<span title="${relics[v]}">${art(relic(v))}${v}</span>`).join('');
      return `<div class="crewRow ${p.id===room.me?'self':''}" data-player="${p.id}">
        ${face(p)}<div class="who"><b>${esc(p.name)}</b>
        <small>${[p.id===room.me?'我':'',p.bot?'电脑':p.id===room.hostId?'房主':'',p.online?'':'离线'].filter(Boolean).join(' · ')}</small></div>
        <div class="cargo"><span>${note}</span>${artifacts?`<div>${artifacts}</div>`:''}</div>
        <b class="state ${s.outcome} ${s.choice==='B'?'returned':''}">${mark}</b>
      </div>`;
    }).join('')}
    <p class="hint">其他人的帐篷宝石在终局时公开</p>
    ${room.players.length<=5?recent(g):''}
  </div>`;
}
function recent(g) {
  const last=g.path.slice(-6);
  return `<button class="recent" data-do="history"><span>本轮路径 <small>已翻 ${g.path.length} 张 ${i('arrow',14)}</small></span>
    <span>${last.map(c=>`<span class="tile ${c.kind}">${image(c)}${c.kind==='hazard'?title(c):c.value}</span>`).join('')}
      ${'<span class="tile unrevealed">◇</span>'.repeat(6-last.length)}</span></button>`;
}
function results(room) {
  const g=room.game;
  const entries=room.players.map(p=>({...p,...g.seats[p.id]})).sort((a,b)=>b.score-a.score||b.artifacts.length-a.artifacts.length);
  let rank=0;
  return `<div class="gameResults">
    <div class="laurel">${i('crown',34)}<h2>${g.winners.map(id=>name(room,id)).join('、')} ${g.winners.length>1?'共同获胜':'获胜'}</h2>
      <p>五轮探险结束 · 同分时神器更多者胜</p></div>
    <ol class="finalRanks">${entries.map((p,index)=>{
      const last=entries[index-1];
      if(!last||last.score!==p.score||last.artifacts.length!==p.artifacts.length)rank=index+1;
      return `<li class="${rank===1?'winner':''}"><strong>${rank}</strong>${face(p)}
        <div class="who"><b>${esc(p.name)}${p.id===room.me?'（我）':''}</b>
        <small>宝石 ${p.bank} · 神器 ${p.artifacts.length} 件 / ${sum(p.artifacts)} 分</small></div>
        <strong>${p.score} 分</strong></li>`;
    }).join('')}</ol>
    ${owner(room)?'<button class="btn green" data-do="reset">返回大厅 · 再来一局</button>':'<p class="hint">等待房主返回大厅，也可以离开房间</p>'}
    <button data-do="journal" class="link">查看我的五轮收获 ${i('arrow',16)}</button>
  </div>`;
}
export function expedition(room) {
  const g=room.game;
  return `<section class="paper box expedition ${final(g)?'endGame':''}" data-stage="${g.stage}" data-round="${g.round}" data-turn="${g.turn}">
    <div class="roomhead row"><div><small>房间号</small><strong>${room.code}</strong></div>
      <button class="link" data-do="history">${i('history',17)} 路径 · ${g.path.length}</button>
      <button class="link" data-do="catalog">${i('stack',17)} 牌组</button>
      <button class="bare" data-do="leave" aria-label="离开房间">${i('exit')}</button>
    </div>
    <div class="gameGrid">
      <div class="gamePlay">
        ${roundBar(room)}${field(room)}
        ${final(g)?'':myTent(room)}
        ${controls(room)}
      </div>
      ${final(g)?results(room):team(room)}
    </div>
    ${owner(room)&&!final(g)?'<button class="abortGame" data-do="reset">结束本局</button>':''}
  </section>`;
}
