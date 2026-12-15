import { t, lang, setLanguage, apiMessage, decision, playerName, countOf, points } from './i18n.js';
import { createSound } from './sound.js';
import { createEffects } from './effects.js';
import { board, hasDeck, deckSummary, editDeck, openHistory, zoomCard } from './deck.js';
import { decisions, routeBoard, guide, classicSummary, catalog, enlarged, trail, journal, expedition } from './expedition.js';
import { icon as i } from './icons.js';
const $ = id => document.getElementById(id);
const app = $('app'), modal = $('modal');
const esc = s => String(s).replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
const key = 'andes:';
function get(k) { try {return localStorage.getItem(key+k)} catch {return null} }
function set(k,v) { try {v==null ? localStorage.removeItem(key+k) : localStorage.setItem(key+k,v)} catch {} }
const invite = new URL(location.href).searchParams.get('room');
const fromInvite = /^\d{4}$/.test(invite||'');
const animals = () => t(['羊驼','美洲豹','巨嘴鸟','鹦鹉','树懒','狐狸','眼镜熊','小猴'],
  ['Alpaca','Jaguar','Toucan','Parrot','Sloth','Fox','Spectacled bear','Monkey']);
const rand = a => a[Math.floor(Math.random()*a.length)];
const randomName = () => lang==='en'
  ? rand(['Sky','Dawn','Misty','Sun','Pine','Swift','Star','Wild','Blue','Snow'])+rand(['Fox','Scout','Hawk','Guide','Robin','Wolf','Lynx','Owl','Quill','Otter'])
  : rand(['追风','山间','游梦','晨雾','向阳','逐星','雪顶','远行','林中','听雨'])+rand(['旅人','向导','队长','行者','探险家','船长','小鹿','可可','小七','小北']);
let avatar = Math.max(0,Math.min(7,Number(get('avatar'))||0));
let nickname = get('nickname'), generatedName = !nickname, sound = get('sound') !== 'off';
if(generatedName)nickname=randomName();
let code = fromInvite ? invite : get('code'), token = code && get('ticket-'+code);
// The trail keeps observed public outcomes until the lobby or a new game.
let seenChoices=[];
let room, connecting = false, busy = false, currentPoll, toastTimer;
const avatarImg = n => `<img class="face" src="avatars/${n}.svg" alt="${animals()[n]}">`;
const isHost = () => room && room.hostId===room.me;
const seat = id => room?.players.find(p=>p.id===id);
function pageURL(number) {
  const target=new URL(location.href);
  target.searchParams.set('lang',lang);
  if(number)target.searchParams.set('room',number);
  else target.searchParams.delete('room');
  return target.href;
}
const url = () => new URL('?room='+code+'&lang='+lang,location.href).href;
const audio=createSound(sound);
const effects=createEffects(audio,get('motion')!=='off');
// Safari requires a live user gesture. Reopen audio on an intentional tap
// after an interruption, including if the player came back by reloading.
document.addEventListener('click',e=>{
  if(e.target.closest('#sound'))return;
  audio.unlock();
  const button=e.target.closest('button');
  if(!button||button.disabled||button.dataset.do==='help')return;
  const action=button.dataset.do;
  if(action==='vote')audio.play('select');
  else if(!['advance','practice','start','addBot'].includes(action))audio.play('tap');
},true);
document.addEventListener('submit',()=>audio.unlock(),true);
function paintSound() {
  $('sound').innerHTML=i(sound?'speaker':'mute');
  $('sound').setAttribute('aria-label',sound?t('关闭音效','Mute sound'):t('开启音效','Enable sound'));
}
function localizePage() {
  document.documentElement.lang=t('zh-CN','en');
  document.title=t('印加宝藏 · 五轮探险','Incan Gold · Five Expeditions');
  document.querySelector('meta[name="description"]').content=t(
    '3–8 人在线探险，五轮寻宝，自动翻牌、分宝藏和结算。手机与电脑都能玩，也能与电脑一起探险。',
    'Explore five temples with 3–8 players. Play with friends or bots on your phone or computer. Cards and scores are handled automatically.');
  $('language').textContent=t('EN','中');
  $('language').lang=t('en','zh-CN');
  $('language').setAttribute('aria-label',t('Switch to English','切换到中文'));
  $('help').setAttribute('aria-label',t('使用说明','How to play'));
  const loading=app.querySelector('.waiting');
  if(loading)loading.textContent=t('正在连接营地…','Connecting to camp…');
  paintSound();
}
function switchLanguage() {
  const joining=modal.open && $('join');
  const enteredCode=joining && $('code').value;
  const enteredName=joining && $('joinNick').value;
  const regenerate=generatedName && enteredName===nickname;
  setLanguage(t('en','zh'));
  history.replaceState(null,'',pageURL(code));
  $('toast').classList.remove('on');
  $('toast').textContent='';
  if(generatedName && !room)nickname=randomName();
  localizePage();
  waiting(connecting);
  if(room)render(true);
  else if(!token)landing();
  if(joining)joinDialog(enteredCode,regenerate?nickname:enteredName);
}
$('language').onclick=switchLanguage;
localizePage();
$('help').innerHTML=i('help');
$('sound').onclick=()=>{
  sound=!sound;
  set('sound',sound?'on':'off');
  audio.setEnabled(sound);
  if(sound){audio.unlock();audio.play('join')}
  paintSound();
  toast(sound?t('音效已开启','Sound on'):t('已静音','Muted'));
};
$('help').onclick=()=>{show(t('怎么玩','How to play'),guide());effects.updatePreference()};
function toast(message) {
  if(modal.open){let n=modal.querySelector(".dialogNotice"); if(!n){n=document.createElement("p");n.className="dialogNotice";n.setAttribute("role","status");modal.append(n)}n.textContent=message;return}
  clearTimeout(toastTimer);$('toast').textContent=message;
  $('toast').classList.add('on');toastTimer=setTimeout(()=>$('toast').classList.remove('on'),3200);
}
function show(title,content) {
  modal.innerHTML=`<div class="row dtop"><h2 id="dialogTitle">${title}</h2><button aria-label="${t('关闭','Close')}" class="bare" data-do="close">${i('close')}</button></div>${content}`;
  if(!modal.open)modal.showModal();
  if(autoDeal)stopClock();
}
modal.addEventListener('click',e=>{
  if(e.target!==modal)return;
  const r=modal.getBoundingClientRect();
  if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)modal.close();
});
function waiting(status) {
  if(connecting!==status){connecting=status;updateClock()}
  $('status').hidden=!status;
  $('status').textContent=status?t('网络中断，正在重连…','Reconnecting…'):'';
}
function landing() {
  document.body.className='entry';
  app.innerHTML=`<section class="paper home">
    <img class="sun" src="sun.svg" alt="">
    <div class="eyebrow">${t('INCAN GOLD','FIVE EXPEDITIONS')}</div>
    <h1>${t('印加宝藏','Incan Gold')}</h1>
    <div class="sub">${t('五轮探险 · 满载而归','How far will you go for gold?')}</div>
    <div class="identity">
      <button class="pick" data-do="avatar" aria-label="${t('更换头像','Change avatar')}">${avatarImg(avatar)}<span>${i('pen',12)}</span></button>
      <div class="nick"><label for="nick">${t('探险者昵称','Explorer name')}</label>
        <input id="nick" autocomplete="nickname" enterkeyhint="done" value="${esc(nickname)}" placeholder="${t('输入你的昵称','Your nickname')}" maxlength="12"></div>
      <button class="bare shuffle" data-do="random" aria-label="${t('随机昵称','Random name')}">${i('dice',23)}</button>
    </div>
    <div class="buttons">
    <button class="btn amber" data-do="create">${i('plus',24)} ${t('创建房间','Create room')}</button>
    <button class="btn green" data-do="join">${i('enter',23)} ${t('加入房间','Join room')}</button>
    </div>
    <div class="entryLinks"><button class="footlink" data-do="practice">${i('bot',18)} ${t('单人试玩','Play solo')}</button>
    <button class="footlink" data-do="help">${i('group',17)} ${t('3–8 人 · 规则','3–8 players · Rules')} ${i('help',15)}</button></div>
  </section>`;
  $('nick').oninput=e=>{nickname=e.target.value;generatedName=false};
  $('nick').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)e.target.blur()};
}
function joinDialog(no='',joinName=nickname) {
  show(t('加入房间','Join room'),`<form id="join" class="form"><label for="code">${t('四位房间号','Four-digit room code')}</label>
    <input id="code" type="text" inputmode="numeric" pattern="[0-9]{4}" required autocomplete="off" maxlength="4" placeholder="0000" value="${no}">
    <label for="joinNick">${t('探险者昵称','Explorer name')}</label><input id="joinNick" required maxlength="12" value="${esc(joinName)}" autocomplete="nickname">
    <button class="btn green">${t('确认加入','Join room')} ${i('arrow')}</button></form>`);
  // Invite links open this modal before the header can be reached.
  const language=$('language').cloneNode(true);
  language.removeAttribute('id');
  language.className='bare language';
  language.onclick=switchLanguage;
  $('dialogTitle').after(language);
  $('code').oninput=e=>e.target.value=e.target.value.replace(/\D/g,'').slice(0,4);
  $('join').onsubmit=e=>{e.preventDefault();enter('join',$('code').value,$('joinNick').value)};
  if(!no)$('code').focus();
}
function leave(clear=true) {
  seenChoices=[];
  effects.reset();
  autoDeal=false;stopClock();
  currentPoll?.abort();modal.close();waiting(false);
  if(clear)set('ticket-'+code,null);
  if(code===get('code'))set('code',null);
  room=null; token=null;code=null;
  history.replaceState(null,'',pageURL(null));
  landing();
}
async function api(path, body, signal) {
  const headers={'Accept':'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  if(body)headers['Content-Type']='application/json';
  let response;
  try {
    response=await fetch('api/'+path,{method:body?'POST':'GET',cache:'no-store',
      body:body&&JSON.stringify(body),headers,signal:signal||AbortSignal.timeout(12000)});
  } catch {
    throw new Error(t('网络中断，请稍后重试','Connection lost. Please try again.'));
  }
  let data;
  try {data=await response.json()} catch {throw new Error(t('服务暂时不可用，请稍后重试','Service unavailable. Try again later.'))}
  if(!response.ok)throw Object.assign(new Error(apiMessage(data,body?.action)),{status:response.status});
  return data;
}
async function enter(type,number,name,practice=false) {
  if(busy)return;
  name=name.trim();
  if(!name){toast(t('请先输入昵称','Enter your nickname first.'));$(type==='create'?'nick':'joinNick').focus();return}
  busy=true;
  try {
    const result=await api(type,{name,avatar,code:number,practice});
    modal.close();
    nickname=name;generatedName=false;token=result.token;code=result.room.code;
    set('code',code);set('ticket-'+code,token);set('nickname',name);set('avatar',String(avatar));
    history.replaceState(null,'',pageURL(code));
    update(result.room,true);watch();
  }catch(err){toast(err.message)}finally{busy=false}
}
function update(next,entering=false) {
  if(!next || (room && next.version<=room.version))return;
  const prev=room;room=next;
  if(!prev?.game || !room.game || prev.code!==room.code || prev.game.turn>room.game.turn)seenChoices=[];
  if(room.game && room.game.turn!==seenChoices.at(-1)?.turn) {
    const outcome=decisions(room);
    if(outcome)seenChoices.push({...outcome,index:room.game.path.length});
  }
  if (prev?.phase!==room.phase || prev?.ballot?.id!==room.ballot?.id) window.scrollTo(0,0);
  if(prev && prev.phase!==room.phase)$('toast').classList.remove('on');
  if(prev && (prev.phase!==room.phase || prev.hostId!==room.hostId))modal.close();
  if(prev?.game&&!room.game)effects.reset();
  if(room.phase==='lobby' && (entering || prev?.players.length<room.players.length))audio.play('join');
  if(!room.game&&prev&&room.ballot?.revealed&&!prev.ballot?.revealed)audio.play('reveal');
  if(prev?.hostId && prev.hostId!==room.hostId && isHost())toast(t('你已成为房主','You are now the host.'));
  if(room.game||!isHost()||room.phase!=='table'||!hasDeck(room.deck))autoDeal=false;
  else if(prev && (prev.phase==='lobby'||!hasDeck(prev.deck)))autoDeal=true;
  if(modal.open && $('standings'))$('standings').innerHTML=ranking();
  if(room.game){
    const fresh=room.ballot.id!==prev?.ballot?.id || !prev?.game;
    if(modal.open && (fresh || room.game.stage!==prev?.game?.stage) &&
      (modal.querySelector('.largeQuest,.gameTrail,.collection') || $('confirm')?.dataset.action==='reset'))modal.close();
    render();
    effects.play(prev,room,entering);
    return;
  }
  const fresh=room.phase==='table' && (!prev?.ballot || room.deck?.history.length!==prev.deck?.history.length ||
    (room.ballot.id!==prev.ballot.id && prev.ballot.revealed));
  if(fresh && ($('historyList') || modal.querySelector('.largeCard')) && modal.open)modal.close();
  render();
  if(prev && !prev.ballot?.revealed && room.ballot?.revealed && prev.ballot?.id===room.ballot.id)
    effects.showVote(room);
  if(fresh){
    document.querySelector('.drawCard')?.classList.add('dealt');
    if(prev&&hasDeck(room.deck))audio.play('deal');
  }
}
async function watch() {
  currentPoll?.abort();
  const ctrl=currentPoll=new AbortController();
  while(!ctrl.signal.aborted&&token){
    const ac=new AbortController(), abort=()=>ac.abort();
    const timer=setTimeout(abort,24000);
    ctrl.signal.addEventListener('abort',abort,{once:true});
    try {
      const query='room?code='+code+(room?'&since='+room.version:'');
      const data=await api(query,null,ac.signal);
      if(ctrl.signal.aborted)return;
      waiting(false);update(data.room);
    }catch(e){
      if(ctrl.signal.aborted)return;
      if(e.status===401||e.status===404){
        const oldCode=code;leave();toast(e.message);
        if(fromInvite&&oldCode===invite&&e.status===401)joinDialog(oldCode);
        return;
      }
      waiting(true);
      await new Promise(r=>setTimeout(r,e.status===429?7000:1600));
    }finally{clearTimeout(timer);ctrl.signal.removeEventListener('abort',abort)}
  }
}
window.addEventListener('online',()=>{if(token)watch()});
document.addEventListener('visibilitychange',()=>{if(token&&!document.hidden)watch()});
// A long poll can deliver the new controls before the preceding POST returns.
// Remember the latest tap, but never transfer a move to another card or session.
let pendingMove;
function flushMove() {
  const move=pendingMove;
  pendingMove=null;
  if(!move||move.token!==token||!room?.game||move.extras.ballotId!==room.ballot.id)return;
  if(move.action==='vote'){
    const seat=room.game.seats[room.me];
    if(room.game.stage!=='choosing'||!seat.active||seat.choice===move.extras.choice)return;
  }else if(!isHost()||room.game.msLeft==null)return;
  action(move.action,move.extras);
}
async function action(action,extras={}) {
  if(!room)return;
  if(busy){
    if(room.game&&(action==='vote'||action==='advance'))pendingMove={action,extras,token};
    return;
  }
  busy=true;
  const session=token;
  if(action==='leave')currentPoll?.abort();
  try{
    const data=await api('action',{code,action,...extras});
    if(session!==token)return;
    if(!room.game||!['vote','advance'].includes(action))modal.close();
    if(data.room)update(data.room);else leave();
    return true;
  }catch(e){
    if(session!==token)return;
    if([401,404].includes(e.status)) leave();
    else if(action==='leave') watch();
    toast(e.message);
  }finally{busy=false;flushMove()}
}
function member(p,onTable) {
  const owner=p.id===room.hostId, mine=p.id===room.me;
  let status=owner?t('房主','Host'):p.bot?t('电脑','Bot'):p.ready?t('已准备','Ready'):t('待准备','Waiting');
  let state=p.ready?'yes':'';
  if(onTable){
    status=room.ballot.revealed?(p.choice?decision(p.choice):t('旁观','Watching')):!p.active?t('旁观','Watching'):p.voted?t('已选','Voted'):t('选择中','Choosing');
    state=room.ballot.revealed?(p.choice==='A'?'yes':p.choice==='B'?'no':''):p.voted?'yes':'';
  }
  if(!p.online&&(!onTable||!room.ballot.revealed)){status=t('离线','Offline');state=''}
  const edit=isHost()&&(onTable||!mine);
  const tag=edit?'button':'div';
  return `<${tag} class="member" data-player="${p.id}" ${edit?`data-do="manage" data-id="${p.id}"`:''}>
    ${avatarImg(p.avatar)}<div class="who"><b>${esc(playerName(p))}</b><small>${mine?t('我 ','You '):''}${owner&&onTable?t('房主 ','Host '):''}${p.bot&&onTable?t('电脑 ','Bot '):''}${!p.online&&status!==t('离线','Offline')?t('离线','Offline'):''}</small></div>
    <span class="flag ${state}">${status}</span>
    ${onTable?`<b class="points">${p.score}${i('gem',15)}</b>`:''}${edit?i(onTable?'pen':'more',16):''}
  </${tag}>`;
}
function roomTitle() {
  return `<div class="roomhead row"><div><small>${t('房间号','Room')}</small><strong>${code}</strong></div>
    ${room.phase==='lobby'?`<button class="invite" data-do="invite">${i('qr',19)} ${t('邀请伙伴','Invite')}</button>`:isHost()?`<button class="link" data-do="deck">${i('stack',18)} ${hasDeck(room.deck)?t('洗牌 / 换牌','Change deck'):t('设置牌组','Set deck')}</button>`:`<span class="subtle">${t('同步亮牌','Reveal together')}</span>`}
    <button class="bare" data-do="leave" aria-label="${t('离开房间','Leave room')}">${i('exit')}</button></div>`;
}
function lobby() {
  const classic=room.deck.mode==='classic';
  const n=room.players.length, me=seat(room.me), ok=n>=(classic?3:2)&&room.players.every(p=>p.online&&p.ready);
  return `<section class="paper box lobby">${roomTitle()}
    ${classic?classicSummary():deckSummary(room.deck,isHost())}
    ${!classic&&isHost()?`<button class="link" data-do="classic">${t('使用新版 35 张探险牌','Use the 35-card expedition deck')}</button>`:''}
    <div class="row sectiontitle"><h2>${t('探险小队','Explorers')} <small>${n} / 8</small></h2>
      ${isHost()&&n<8?`<button class="link" data-do="addBot">${i('bot',18)} ${t('添加电脑','Add bot')}</button>`:''}</div>
    <div class="members">${room.players.map(p=>member(p,false)).join('')}</div>
    ${n===1?`<button class="empty" data-do="invite">${i('plus')} ${t('扫码或分享链接，邀请伙伴入座','Share a link or QR code to invite friends')}</button>`:''}
    <div class="actionBar">
      <div class="hint">${isHost()?(classic&&n<3?t('还差 '+(3-n)+' 人，可邀请伙伴或添加电脑',`Invite ${3-n} more or add ${3-n===1?'a bot':'bots'}.`):n<2?t('等待伙伴加入，也可添加电脑试用','Invite a friend or add a bot.'):ok?(classic?t('全员就绪，首轮加入 5 分神器','All ready! Round 1 adds the 5-point artifact.'):hasDeck(room.deck)?t('全员就绪，开桌时自动发第一张','All ready! The first card will be dealt automatically.'):t('全员就绪，可开桌暗选','All ready for a secret vote.')):t('等待其他伙伴准备','Waiting for everyone to get ready…')):me.ready?t('已准备，等待房主开桌','Ready! Waiting for the host…'):t('准备好后，房主就能开桌','Mark yourself ready so the host can start.')}</div>
      ${isHost()?`<button class="btn amber" data-do="start" ${ok?'':'disabled'}>${i('compass')} ${classic?t('开始探险','Start expedition'):hasDeck(room.deck)?t('开桌发牌','Start and deal'):t('开桌 · 仅暗选','Start voting')}</button>`:
        `<button class="btn ${me.ready?'green':'amber'}" data-do="ready">${i('check')} ${me.ready?t('取消准备','Cancel ready'):t('我准备好了','Ready')}</button>`}
    </div></section>`;
}
function table() {
  const b=room.ballot, me=seat(room.me);
  const count=room.players.filter(p=>p.active).length, voted=room.players.filter(p=>p.active&&p.voted).length;
  const a=room.players.filter(p=>p.choice==='A').length, d=room.players.filter(p=>p.choice==='B').length;
  return `<section class="paper box table">${roomTitle()}
    <div class="tablegrid"><div class="roster">
    <div class="row sectiontitle"><h2>${t('队员得分','Scores')}</h2>${isHost()?`<button data-do="reset" class="link">${t('返回大厅','Lobby')}</button>`:''}</div>
    <div class="members">${room.players.map(p=>member(p,true)).join('')}</div>
    <div class="scoreTools">
      ${isHost()?`<button class="link" data-do="split">${i('gem',17)} ${t('平分记分','Split points')}</button>`:''}
      <button class="link" data-do="standings">${i('group',17)} ${t('得分汇总','Standings')}</button>
    </div></div>
    <div class="decision">
    ${hasDeck(room.deck)?board(room.deck):`<div class="eyebrow">${t(`第 ${b.id} 次选择`,`Vote ${b.id}`)}</div>`}
    <h2>${b.revealed?t('全员亮牌','Choices revealed'):!me.active?t('本次旁观','Watching this turn'):b.mine?t('已秘密选择','Vote recorded'):t('决定去留','Explore or return?')}</h2>
    <div class="hint" aria-live="polite">${b.revealed?t('继续 '+a+' 人 · 撤退 '+d+' 人',`Explore ${a} · Return ${d}`):t('已选 '+voted+' / '+count+' 人 · 全员选好后同时亮牌',`${voted} / ${count} voted · All choices revealed together`)}</div>
    ${b.revealed?routeBoard(room):`<div class="choices">${['A','B'].map(c=>`<button class="choice ${c} ${b.mine===c?'picked':''}" aria-pressed="${b.mine===c}" data-do="vote" data-id="${c}" ${b.revealed||!me.active?'disabled':''}>${i(c==='A'?'mountain':'tent',34)}${decision(c)}${b.mine===c?i('check',19):''}</button>`).join('')}</div>`}
    ${advanceControls()}
    </div></div></section>`;
}
function advanceControls() {
  const ballot=room.ballot, deck=room.deck, dealing=hasDeck(deck);
  const last=dealing && !deck.remaining;
  if(!isHost())return `<div class="hint">${ballot.revealed?(last?t('牌已发完，等待房主洗牌','No cards left. Waiting for the host to shuffle.'):t('等待房主开启下一回合','Waiting for the host to start the next turn.')):seat(room.me).active?t('揭晓前可以更改选择','You can change your choice until the reveal.'):t('等待房主安排加入','Waiting for the host to include you.')}</div>`;
  const advance=ballot.revealed ?
    (last?`<button class="btn amber" data-do="deck">${t('牌已发完 · 重新洗牌','Out of cards · Shuffle')} ${i('stack')}</button>`:
      `<button class="btn amber" data-do="next"><span id="nextTitle">${dealing?t('下一回合 · 发一张','Deal next card'):t('下一次选择','Next vote')}</span>${i('arrow',18)}</button>`):'';
  const retry=!ballot.revealed?`<button class="link" data-do="next">${dealing?t('本张重选','Vote again'):t('重新发起选择','Restart vote')}</button>`:'';
  const auto=dealing&&!last?`<button class="auto" data-do="auto" role="switch" aria-checked="${autoDeal}"><span></span>${t('自动发牌','Auto-deal')}</button>`:'';
  return advance + (retry||auto ? `<div class="advance">${retry}${auto}</div>`:'');
}

// Advance only while this host is actively looking at the table.
// Keep the countdown tied to one ballot, including across other players' refreshes.
let autoDeal=false, clock, clockId, until;
function stopClock(){
  clearInterval(clock);
  clock=clockId=null;
  if($('nextTitle') && hasDeck(room?.deck))$('nextTitle').textContent=t('下一回合 · 发一张','Deal next card');
}
function updateClock(){
  const b=room?.ballot;
  if(!autoDeal || !isHost() || !b?.revealed || !room.deck.remaining || !room.players.some(p=>p.active&&!p.bot) ||
     connecting || document.hidden || modal.open) { stopClock();return }
  if(clockId!==b.id){
    stopClock();
    clockId=b.id;
    until=Date.now()+5000;
    clock=setInterval(updateClock,200);
  }
  const seconds=Math.ceil((until-Date.now())/1000);
  if(seconds>0){
    if($('nextTitle'))$('nextTitle').textContent=t(`${seconds} 秒后发牌 · 立即发`,`Next card in ${seconds}s · Deal now`);
  }else if(!busy){
    stopClock();
    action('newBallot',{ballotId:b.id}).then(success=>{
      if(!success && room){autoDeal=false;render()}
    });
  }
}
modal.addEventListener('close',updateClock);
document.addEventListener('visibilitychange',updateClock);
let gameTime=0;
function paintClock() {
  if(!$('gameClock')||!room?.game)return;
  const n=Math.max(0,Math.ceil((gameTime-performance.now())/1000));
  $('gameClock').textContent=n
    ? (room.game.stage==='roundEnd'?t(n+' 秒后进入下一轮','Next round in '+n+'s'):t(n+' 秒后翻下一张','Next card in '+n+'s'))
    : t('发牌中…','Dealing…');
}
setInterval(paintClock,250);
function render(languageChanged=false) {
  document.body.className=room.game?'playing exploring':room.phase==='table'?'playing':'inroom';
  if(room.game){
    if(!languageChanged)gameTime=performance.now()+(room.game.msLeft||0);
    // Keep the physical card across status/choice updates. A long poll during
    // a flip must not reset the transform or flash the face ahead of time.
    const current=app.querySelector('.expedition');
    const next=document.createElement('template');
    next.innerHTML=expedition(room);
    if(!languageChanged && current?.dataset.turn===String(room.game.turn)){
      const keep=current.dataset.stage===room.game.stage?
        ['.vault','.roundBar','.tentBar','.routeBoard']:['.focusCard','.roundBar'];
      for(const selector of keep){
        const node=current.querySelector(selector);
        if(node)next.content.querySelector(selector)?.replaceWith(node);
      }
    }
    app.replaceChildren(next.content);
    paintClock();
  }else app.innerHTML=room.phase==='table'?table():lobby();
  updateClock();
}
function manage(id) {
  const p=seat(id);
  if(!p||!isHost())return;
  const title=esc(playerName(p));
  if(room.phase==='lobby') {
    show(title,`<div class="buttons">${!p.bot&&p.online?`<button class="btn green" data-do="transfer" data-id="${id}">${t('转交房主','Make host')}</button>`:''}
    <button class="btn outline" data-do="kick" data-id="${id}">${t('移出房间','Remove from room')}</button></div>`);
    return;
  }
  show(title,`<form class="form" id="score"><label for="total">${t('总分','Total score')}</label>
    <div class="stepper"><button class="bare" data-do="minus" type="button">−</button>
    <input id="total" required type="text" inputmode="numeric" pattern="[0-9]{1,5}" maxlength="5" value="${p.score}">
    <button class="bare" data-do="plus" type="button">+</button></div>
    <button class="btn green">${t('保存得分','Save score')}</button></form>
    <hr><button class="link" data-do="participate" data-id="${p.id}">${p.active?t('暂停参与','Sit out'):t('恢复参与','Rejoin voting')}${i('arrow',17)}</button>
    <p class="hint">${room.ballot.revealed?t('名单将在下次选择时生效','Changes apply to the next vote.'):t('名单立即生效，可能触发亮牌','Changes apply immediately and may reveal the votes.')}</p>`);
  $('score').onsubmit=e=>{
    e.preventDefault();
    if(!seat(id))return modal.close();
    action('score',{target:id,delta:Number($('total').value)-seat(id).score});
  };
  $('total').onfocus=e=>e.target.select();
}
function ranking() {
  const sorted=[...room.players].sort((a,b)=>b.score-a.score);
  const total=sorted.reduce((sum,p)=>sum+p.score,0);
  let rank=0;
  const lines=sorted.map((p,index)=>{
    if(p.score!==sorted[index-1]?.score)rank=index+1;
    return `<li class="${rank===1?'leader':''}"><small>${rank}</small>${avatarImg(p.avatar)}<span>${esc(playerName(p))}</span><strong>${points(p.score)}</strong></li>`;
  });
  return `<p class="trailInfo">${t(`${sorted.length} 人 · 共 ${total} 分`,`${countOf(sorted.length,"player")} · ${points(total)} total`)}</p><ol class="ranks">${lines.join('')}</ol>`;
}

function split() {
  const original=room;
  const label=room.deck.current||'';
  const amount=/^[1-9][0-9]{0,4}$/.test(label)?label:'';
  show(t('平分记分','Split points'),`<form id="split">
    <label for="amount">${t('待分配总分','Points to split')}</label>
    <input type="text" inputmode="numeric" maxlength="5" pattern="[0-9]{1,5}" required id="amount" value="${amount}" placeholder="${t('输入总分','Enter points')}">
    <div class="recipients">${room.players.map(p=>`<label><input type="checkbox" value="${p.id}" ${p.active?'checked':''}>${avatarImg(p.avatar)}<span>${esc(playerName(p))}</span><small>${points(p.score)}</small></label>`).join('')}</div>
    <p id="splitPreview" role="status"></p>
    <button type="submit" class="btn green" id="applySplit">${t('确认加分','Apply points')}</button>
  </form>`);
  const form=$('split'), input=$('amount');
  const chosen=()=>[...form.querySelectorAll('input:checked')].map(el=>el.value);
  function preview() {
    const n=chosen().length;
    const value=Number(input.value);
    const ok=/^[0-9]{1,5}$/.test(input.value)&&value>0;
    $('splitPreview').textContent=!n?t('请至少选一位队员','Select at least one player.'):!ok?t(`已选 ${n} 人，请输入正整数`,`${n} selected. Enter a positive whole number.`):
      t(`${n} 人平分 · 每人 ${Math.floor(value/n)} 分 · 余 ${value%n} 分未计入`,`${n} selected · ${points(Math.floor(value/n))} each · ${value%n} left over`);
    $('applySplit').disabled=!ok||n===0||value<n;
  }
  form.oninput=preview;
  preview();
  form.onsubmit=async e=>{
    e.preventDefault();
    if($('applySplit').disabled)return;
    // Other players can vote while this dialog is open. Only accept a new
    // version if the roster, active seats, scores and ballot still match.
    if(room.ballot.id!==original.ballot.id || room.players.length!==original.players.length ||
        original.players.some(p=>p.score!==seat(p.id)?.score||p.active!==seat(p.id)?.active)){
      modal.close();
      toast(t('名单或得分有变化，请重新打开平分记分','Players or scores changed. Reopen Split points.'));
      return;
    }
    const amount=Number(input.value), targets=chosen();
    if(await action('splitScore',{amount,targets,version:room.version}))
      toast(t(`已为 ${targets.length} 人各加 ${Math.floor(amount/targets.length)} 分，余 ${amount%targets.length} 分未计入`,`Awarded ${points(Math.floor(amount/targets.length))} each to ${countOf(targets.length,'player')}. ${amount%targets.length} left over.`));
  };
}

function confirmAction(title,desc,label,actionName,params={}) {
  show(title,`<p class="explain">${desc}</p><button class="btn green" id="confirm">${label}</button>`);
  $('confirm').dataset.action=actionName;
  $('confirm').onclick=()=>action(actionName,params);
}
async function inviteDialog() {
  show(t('邀请伙伴','Invite friends'),`<div class="share"><div id="qr"></div><h2>${t('房间号','Room')} ${code}</h2><p>${t('扫码或打开邀请链接加入','Scan the QR code or open the link to join.')}</p>
    <button class="btn green" data-do="copy">${i('copy')} ${t('复制邀请链接','Copy invite link')}</button>
    ${navigator.share?`<button data-do="share" class="link">${t('分享给朋友','Share with friends')}</button>`:''}</div>`);
  try {
    const {qrcode}=await import('./vendor/qr.mjs');
    const qr=qrcode(0,'M');qr.addData(url());qr.make();
    if($('qr'))$('qr').innerHTML=qr.createSvgTag({cellSize:5,margin:15,scalable:true});
  }catch {if($('qr'))$('qr').textContent=t('请用链接或房间号邀请','Use the link or room code instead.')}
}
const events={
  deck:()=>editDeck(room,{show,toast,action,get,set}),
  history:()=>room.game?show(t('第 '+room.game.round+' 轮路径','Round '+room.game.round+' trail'),trail(room,seenChoices)):openHistory(room.deck,show),
  catalog:()=>show(t('35 张探险牌','35 expedition cards'),catalog(room)),
  journal:()=>show(t('我的帐篷','My tent'),journal(room)),
  motion:()=>set('motion',effects.toggle()?'on':'off'),
  practice:()=>enter('create',null,nickname,true),
  advance:()=>action('advance',{ballotId:room.ballot.id}),
  classic:()=>action('setDeck',{mode:'classic'}),
  zoom:()=>room.game?show(t('本次翻牌','Current card'),enlarged(room)):zoomCard(room.deck,show),
  split,standings:()=>show(t('得分汇总','Standings'),`<div id="standings">${ranking()}</div>`),
  auto:()=>{autoDeal=!autoDeal;render();toast(autoDeal?t('亮牌 5 秒后自动发下一张','Auto-deal 5 seconds after each reveal.'):t('已切换为房主手动推进','The host now deals manually.'))},

  create:()=>enter('create',null,nickname),join:()=>joinDialog(),
  random:()=>{generatedName=true;nickname=randomName();$('nick').value=nickname},
  help:()=>$('help').click(),close:()=>modal.close(),
  avatar:()=>show(t('选择头像','Choose an avatar'),`<div class="avatars">${animals().map((a,n)=>`<button class="pick ${n===avatar?'selected':''}" data-do="pick" data-id="${n}">${avatarImg(n)}</button>`).join('')}</div>`),
  pick:id=>{avatar=+id;set('avatar',id);modal.close();landing()},
  leave:()=>confirmAction(t('离开房间？','Leave room?'),room.game&&room.game.stage!=='finished'?
    (room.players.filter(p=>!p.bot).length===1?t('你是最后一位真人，离开后本局将结束。','You are the last human player. Leaving will end the game.'):t('电脑会接替你完成本局，离开后无法重回原座位。','A bot will finish the game for you. You cannot return to this seat.')):t('离开后将释放你的座位。','Leaving will free up your seat.'),t('确认离开','Leave room'),'leave'),
  ready:()=>action('ready',{ready:!seat(room.me).ready}),
  start:()=>action('start'), addBot:()=>action('addBot'), manage,invite:inviteDialog,
  kick:id=>confirmAction(t('移出房间？','Remove player?'),t(`将 ${esc(playerName(seat(id)))} 从小队移出。`,`Remove ${esc(playerName(seat(id)))} from the team?`),t('确认移出','Remove player'),'kick',{target:id}),
  transfer:id=>confirmAction(t('转交房主？','Change host?'),t(`将由 ${esc(playerName(seat(id)))} 管理本房间。`,`${esc(playerName(seat(id)))} will manage this room.`),t('确认转交','Change host'),'transfer',{target:id}),
  vote:choice=>action('vote',{choice,ballotId:room.ballot.id}),
  reset:()=>confirmAction(room.game&&room.game.stage!=='finished'?t('提前结束本局？','End game early?'):t('返回大厅？','Return to lobby?'),t('本局记录将清空，留在房间的队员可以再次开局。','This clears the game history. Everyone still in the room can play again.'),t('确认返回','Return to lobby'),'reset',{ballotId:room.ballot.id}),
  next:()=>room.ballot.revealed?action('newBallot',{ballotId:room.ballot.id}):confirmAction(t('重新选择？','Restart vote?'),t('本次选择将作废，当前牌和分数保留。','This clears all votes but keeps the current card and scores.'),t('重新选择','Restart vote'),'newBallot',{ballotId:room.ballot.id,redraw:false}),
  participate:id=>seat(id)?action('participate',{target:id,active:!seat(id).active}):modal.close(),
  minus:()=>$('total').value=Math.max(0,(Number($('total').value)||0)-1),
  plus:()=>$('total').value=Math.min(99999,(Number($('total').value)||0)+1),
  share:async()=>{try{await navigator.share({title:document.title,text:t('一起来玩，房间号 ','Join me in room ')+code,url:url()})}catch{}},
  copy:async()=>{try{await navigator.clipboard.writeText(url());toast(t('邀请链接已复制','Invite link copied.'))}catch{
    show(t('长按复制链接','Hold to copy the link'),`<input id="copyText" readonly value="${esc(url())}">`);$('copyText').select()
  }}
};
document.addEventListener('click',e=>{
  const btn=e.target.closest('button[data-do]');
  if(!btn||btn.disabled)return;
  events[btn.dataset.do]?.(btn.dataset.id);
});
if(token&&/^\d{4}$/.test(code)){watch()}
else {landing();if(fromInvite)joinDialog(invite)}
