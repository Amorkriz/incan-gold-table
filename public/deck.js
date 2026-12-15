import { t, countOf } from './i18n.js';
import { icon as i } from './icons.js';

const $ = id => document.getElementById(id);
const esc = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const deckName = mode => ({numbers:t('旧牌组','Legacy'),custom:t('自定义牌组','Custom'),none:t('仅暗选','Vote only')})[mode];
const MAX_CARDS = 100;
export const hasDeck = deck => Boolean(deck && deck.mode !== 'none');

export function deckSummary(deck,host) {
  if(!deck)return '';
  const tag = host ? 'button' : 'div';
  return `<${tag} class="deckSummary" ${host?'data-do="deck"':''}>
    <img width="28" height="38" alt="" src="card-back.svg">
    <span><b>${host&&!hasDeck(deck)?t('还未设置牌组','No deck yet'):deckName(deck.mode)}${deck.total?' · '+t(deck.total+' 张',countOf(deck.total,'card')):''}</b>
    <small>${hasDeck(deck)?t('每回合随机发一张','One random card per turn'):host?t('粘贴牌名或导入文件','Paste card names or import a file'):t('等待房主设置牌组或开桌暗选','Waiting for the host to set a deck or start voting.')}</small></span>
    ${host?`<span class="change">${t('设置牌组','Edit deck')} ${i('pen',14)}</span>`:''}
  </${tag}>`;
}

// Illustrations are decorative. Labels never execute rules or change the score.
export function artFor(value) {
  if(/^(artifact|charm|amulet|feather|mask|relic|idol|pendant)$/i.test(value))return 'charm';
  if(/^(storm|rain|thunder|hazard|trap)$/i.test(value))return 'storm';
  if(/^(gems?|crystal|gold|treasure|diamond|jade|ruby)$/i.test(value))return 'gem';
  if([...value].length>6)return '';
  if(/护符|神器|羽毛|项链|吊坠|古物|遗物|勋章|面具|宝物|圣物|🧿/u.test(value))return 'charm';
  if(/雷|风暴|暴风|雨|闪电|灾|险|陷阱|⛈|⚡/u.test(value))return 'storm';
  if(/晶|宝石|金币|金矿|宝藏|钻石|翡翠|红玉|💎|^[0-9]+\s*分?$/u.test(value))return 'gem';
  return '';
}

function illustration(art){
  return art?`<img src="art/${art}.svg" alt="">`:'';
}

function card(value) {
  const num = /^[0-9]{1,3}$/.test(value);
  const len = [...value].length;
  const size = num && len<=2 ? 'num' : len<=3 ? 'short' : len<=8 ? 'medium' : len<=16 ? 'long' : 'tiny';
  const art=artFor(value);
  const style=art?' illustrated '+(len>4?'compact':''):'';
  return `<span class="drawCard ${size}${style}">${illustration(art)}<b dir="auto">${esc(value)}</b></span>`;
}

export function board(deck) {
  if(!hasDeck(deck))return '';
  return `<div class="drawArea">
    <div class="drawStrip">
      <div class="pile ${deck.remaining===0?'emptyPile':''}">${deck.remaining>0?'<img src="card-back.svg" alt="">':''}
        <span>${t(`余 ${deck.remaining} 张`,`${deck.remaining} left`)}</span></div>
      <button data-do="zoom" class="openCard" aria-label="${t('放大查看本回合公开牌','Enlarge current card')} ${esc(deck.current)}">${card(deck.current)}</button>
      <div class="stackLinks">
        <small>${deckName(deck.mode)}</small>
        <b>${t(`第 ${deck.history.length} / ${deck.total} 张`,`${deck.history.length} / ${deck.total}`)}</b>
        <button data-do="history" class="historyBtn">${i('history',16)} ${t('发牌记录','History')}</button>
      </div>
    </div>
  </div>`;
}

export function zoomCard(deck,show) {
  show(t('本回合公开牌','Current card'),`<div class="largeCard">${card(deck.current)}</div><p class="hint">${t(`第 ${deck.history.length} / ${deck.total} 张`,`${deck.history.length} / ${deck.total}`)}</p>`);
}

export function openHistory(deck,show) {
  const past=deck.history.map((v,index)=>`<li><small>${String(index+1).padStart(2,'0')}</small>${illustration(artFor(v))}<b dir="auto">${esc(v)}</b>${index===deck.history.length-1?t('<span>当前</span>','<span>Current</span>'):''}</li>`);
  show(t('发牌记录','Card history'),`<div class="trailInfo">${deckName(deck.mode)} · ${t(`已发 ${past.length} 张，剩余 ${deck.remaining} 张`,`${past.length} dealt · ${deck.remaining} left`)}</div>
    <ol class="trail" id="historyList" reversed>${past.reverse().join('')}</ol>`);
}

// A repeated label denotes more than one physical entry. Preserve input order for editing.
export function readCards(text) {
  const cards=[];
  for (const raw of text.split(/[\n\r,，、]+/)) {
    if(!raw.trim())continue;
    const multiple=raw.trim().match(/^(.+?)\s*[*×]\s*(\d+)$/u);
    const label=(multiple?multiple[1]:raw).trim().normalize('NFC');
    const count=multiple?Number(multiple[2]):1;
    if(!label||[...label].length>32)throw Error(t('每张牌名请用 1 到 32 个字符','Use 1–32 characters per card.'));
    if(!Number.isSafeInteger(count)||count<1)throw Error(t('每种牌至少 1 张','Use at least one copy of each card.'));
    if(cards.length+count>MAX_CARDS)throw Error(t('整副牌最多 100 张','Maximum 100 cards.'));
    for(let j=0;j<count;j++) cards.push(label);
  }
  if(!cards.length)throw Error(t('请先填入牌名','Enter card names first.'));
  if(new TextEncoder().encode(JSON.stringify(cards)).length>7600)throw Error(t('牌组文字太长，请缩短部分牌名','This deck is too long. Shorten some names.'));
  return cards;
}

export function editDeck(room,{show,toast,action,get,set}) {
  const onTable=room.phase==='table';
  const modes=['custom','none'];
  let mode='custom';
  const saved=get('savedDeck');
  const preset=get('defaultDeck')==='yes' && saved;
  show(onTable?t('洗牌或换牌','Shuffle or change deck'):t('设置牌组','Set deck'),`<form class="deckEditor" id="deckEditor">
    <div class="modes" ${onTable?'hidden':''}>${modes.map(m=>`<button type="button" data-mode="${m}">${m==='custom'?t('线上发牌','Deal cards'):t('仅暗选','Vote only')}</button>`).join('')}</div>
    <div id="customDeck">
      <div class="row"><label for="cardText">${t('牌名列表','Card names')}</label><button type="button" id="importBtn" class="link">${t('导入 TXT','Import TXT')}</button></div>
      <input hidden type="file" accept="text/plain,.txt" id="cardFile">
      <textarea id="cardText" spellcheck="false" autocapitalize="off" maxlength="8000" rows="4" placeholder="${t('输入或粘贴牌名，每行一张','Enter or paste one card per line')}"></textarea>
      <p class="deckNote">${t('用换行或逗号分隔。输入「水晶 × 2」可添加两张水晶，整副最多 100 张。','Separate names with a comma or a new line. Enter “Crystal × 2” for two crystals. Maximum 100 cards.')}</p>
      <div class="artKey">${t('自动配图','Card art')} ${illustration('gem')} ${t('宝石','Gem')} ${illustration('storm')} ${t('雷雨','Storm')} ${illustration('charm')} ${t('护符','Charm')}</div>
      <div class="row deckCount"><span id="cardCount" aria-live="polite"></span>
      <button type="button" id="restoreDeck" class="link" ${saved?'':'hidden'}>${t('上次的牌组','Last deck')}</button></div>
      <label class="saveChoice"><input type="checkbox" id="remember" ${preset?'checked':''}>${t('设为本机新房间的默认牌组','Use this deck for new rooms on this device')}</label>
    </div>
    <p id="deckExplain" class="explain"></p>
    ${onTable?t('<p class="deckNote warn">重新发第一张，清空当前发牌记录和选择。保留分数，所有人重新参与。</p>','<p class="deckNote warn">This clears the history and votes, then deals the first card. Everyone rejoins and keeps their score.</p>'):''}
    <button class="btn green" type="submit" id="applyDeck">${onTable?t('确认洗牌并发牌','Shuffle and deal'):t('保存设置','Save settings')}</button>
  </form>`);
  const form=$('deckEditor'), area=$('cardText'), count=$('cardCount');
  const savedCards=room.deck.cards;
  area.value=savedCards ? savedCards.join('\n') : saved||'';
  function preview(){
    if(mode!=='custom')return;
    try {
      const cards=readCards(area.value);
      count.textContent=t('共 '+cards.length+' 张',countOf(cards.length,'card'));
      count.classList.remove('invalid');
    } catch(err) {
      count.textContent=err.message;
      count.classList.add('invalid');
    }
  }
  function select(m){
    mode=m;
    for (const b of form.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(mode===b.dataset.mode));
    $('customDeck').hidden=mode!=='custom';
    $('deckExplain').hidden=mode==='custom';
    $('deckExplain').textContent=t('本桌只同步选择和记分，不发牌。','Only votes and scores are shared. No cards are dealt.')+(preset?t('不影响本机已保存的默认牌组。',' Your saved deck stays unchanged.'):'');
    preview();
  }
  form.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>select(b.dataset.mode));
  select(mode);
  area.oninput=preview;
  $('restoreDeck').onclick=()=>{area.value=saved;preview()};
  $('importBtn').onclick=()=>$('cardFile').click();
  $('cardFile').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    e.target.value='';
    try{
      if(file.size>32000)throw Error(t('请选择小于 32 KB 的纯文本文件','Choose a plain text file under 32 KB.'));
      const content=await file.text();
      if(!form.isConnected)return;
      if(content.includes('\ufffd')||content.includes('\0'))throw Error(t('请使用 UTF-8 纯文本','Use plain text encoded in UTF-8.'));
      readCards(content);
      area.value=content;
      preview();
    }catch(err){toast(err.message)}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    try {
      const args={mode};
      if(mode==='custom')args.cards=readCards(area.value);
      if(onTable)args.ballotId=room.ballot.id;
      const remember=$('remember').checked;
      if(await action(onTable?'shuffle':'setDeck',args)) {
        if(mode==='custom'){
          set('savedDeck',remember?area.value:null);
          set('defaultDeck',remember?'yes':null);
          if(remember && (get('savedDeck')!==area.value || get('defaultDeck')!=='yes')){
            toast(t('本桌已更新，浏览器未能保存默认牌组','Deck updated. This browser could not save your default.'));
            return;
          }
        }
        toast(onTable?t('已洗牌并发出第一张','Shuffled and dealt the first card.'):t('已更新牌组','Deck updated.'));
      }
    }catch(err){toast(err.message)}
  };
}
