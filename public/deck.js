import { icon as i } from './icons.js';

const $ = id => document.getElementById(id);
const esc = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const names = {numbers:'示例数字牌',custom:'自定义牌组',none:'仅暗选'};
const MAX_CARDS = 100;
export const hasDeck = deck => Boolean(deck && deck.mode !== 'none');

export function deckSummary(deck,host) {
  if(!deck)return '';
  const tag = host ? 'button' : 'div';
  return `<${tag} class="deckSummary" ${host?'data-do="deck"':''}>
    <img width="28" height="38" alt="" src="card-back.svg">
    <span><b>${names[deck.mode]}${deck.total?' · '+deck.total+' 张':''}</b>
    <small>${deck.mode==='numbers'?'1–20 数字牌，可换成你的牌组':deck.mode==='custom'?'开桌洗牌，每回合发一张':'本桌不发牌'}</small></span>
    ${host?`<span class="change">设置牌组 ${i('pen',14)}</span>`:''}
  </${tag}>`;
}

function card(value) {
  const num = /^[0-9]{1,3}$/.test(value);
  const len = [...value].length;
  const size = num && len<=2 ? 'num' : len<=3 ? 'short' : len<=8 ? 'medium' : len<=16 ? 'long' : 'tiny';
  return `<span class="drawCard ${size}"><b dir="auto">${esc(value)}</b></span>`;
}

export function board(deck) {
  if(!hasDeck(deck))return '';
  return `<div class="drawArea">
    <div class="drawStrip">
      <div class="pile ${deck.remaining===0?'emptyPile':''}">${deck.remaining>0?'<img src="card-back.svg" alt="">':''}
        <span>余 ${deck.remaining} 张</span></div>
      <span role="status" aria-label="本回合公开牌" class="openCard">${card(deck.current)}</span>
      <div class="stackLinks">
        <small>${names[deck.mode]}</small>
        <b>第 ${deck.history.length} / ${deck.total} 张</b>
        <button data-do="history" class="historyBtn">${i('history',16)} 发牌记录</button>
      </div>
    </div>
  </div>`;
}

export function openHistory(deck,show) {
  const past=deck.history.map((v,index)=>`<li><small>${String(index+1).padStart(2,'0')}</small><b dir="auto">${esc(v)}</b>${index===deck.history.length-1?'<span>当前</span>':''}</li>`);
  show('发牌记录',`<div class="trailInfo">${names[deck.mode]} · 已发 ${past.length} 张，剩余 ${deck.remaining} 张</div>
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
    if(!label||[...label].length>32)throw Error('每张牌名请用 1 到 32 个字符');
    if(!Number.isSafeInteger(count)||count<1)throw Error('每种牌至少 1 张');
    if(cards.length+count>MAX_CARDS)throw Error('整副牌最多 100 张');
    for(let j=0;j<count;j++) cards.push(label);
  }
  if(!cards.length)throw Error('请先填入牌名');
  if(new TextEncoder().encode(JSON.stringify(cards)).length>7600)throw Error('牌组文字太长，请缩短部分牌名');
  return cards;
}

export function editDeck(room,{show,toast,action,get,set}) {
  const onTable=room.phase==='table';
  const modes=onTable?['custom','numbers']:['custom','numbers','none'];
  let mode=room.deck.mode;
  if(!modes.includes(mode))mode='custom';
  const saved=get('savedDeck');
  show(onTable?'洗牌或换牌':'设置牌组',`<form class="deckEditor" id="deckEditor">
    <div class="modes">${modes.map(m=>`<button type="button" data-mode="${m}">${m==='custom'?'自定义':m==='numbers'?'数字牌':'仅暗选'}</button>`).join('')}</div>
    <div id="customDeck">
      <div class="row"><label for="cardText">牌名列表</label><button type="button" id="importBtn" class="link">导入 TXT</button></div>
      <input hidden type="file" accept="text/plain,.txt" id="cardFile">
      <textarea id="cardText" spellcheck="false" autocapitalize="off" maxlength="8000" rows="5" placeholder="清泉&#10;石桥 × 2&#10;营火"></textarea>
      <p class="deckNote">每行一张，也可用逗号分隔。「石桥 × 2」表示两张石桥。最多 100 张。</p>
      <div class="row deckCount"><span id="cardCount" aria-live="polite"></span>
      <button type="button" id="restoreDeck" class="link" ${saved?'':'hidden'}>上次的牌组</button></div>
      <label class="saveChoice"><input type="checkbox" id="remember" ${saved?'checked':''}>在此设备记住这副牌</label>
    </div>
    <p id="deckExplain" class="explain"></p>
    ${onTable?'<p class="deckNote warn">重新发第一张，清空当前发牌记录和选择。保留分数，所有人重新参与。</p>':''}
    <button class="btn green" type="submit" id="applyDeck">${onTable?'确认洗牌并发牌':'保存设置'}</button>
  </form>`);
  const form=$('deckEditor'), area=$('cardText'), count=$('cardCount');
  const savedCards=room.deck.cards;
  area.value=savedCards ? savedCards.join('\n') : saved||'';
  function preview(){
    if(mode!=='custom')return;
    try {
      const cards=readCards(area.value);
      count.textContent='共 '+cards.length+' 张';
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
    $('deckExplain').textContent=mode==='numbers'?'用 1 到 20 各一张的示例牌体验随机发牌。你可以在「自定义」中导入自己的牌组。':'仅保留同步选择和记分，不自动发牌。';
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
      if(file.size>32000)throw Error('请选择小于 32 KB 的纯文本文件');
      const content=await file.text();
      if(!form.isConnected)return;
      if(content.includes('\ufffd')||content.includes('\0'))throw Error('请使用 UTF-8 纯文本');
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
        if(mode==='custom') set('savedDeck',remember?area.value:null);
        toast(onTable?'已洗牌并发出第一张':'已更新牌组');
      }
    }catch(err){toast(err.message)}
  };
}
