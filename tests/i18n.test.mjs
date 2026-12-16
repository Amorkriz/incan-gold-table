import test from 'node:test';
import assert from 'node:assert/strict';
import {newGame,choose,advance,gameView,ARTIFACTS,HAZARDS,TREASURES} from '../game.mjs';
import {resolveLanguage,setLanguage,playerName,apiMessage} from '../public/i18n.js';
import {guide,classicSummary,expedition,catalog,enlarged,trail,journal} from '../public/expedition.js';
import {readCards,board,deckSummary,openHistory,zoomCard} from '../public/deck.js';

const players=[
  {id:'a',name:'<Alex>',avatar:0,online:true},
  {id:'b',name:'松露',avatar:1,online:true,bot:true},
  {id:'c',name:'羽毛',avatar:2,online:true,bot:true}
];
const deck={mode:'classic',treasures:TREASURES,hazards:HAZARDS,artifacts:ARTIFACTS};
function view(game,me='a') {
  return {players,code:'0010',hostId:'a',me,deck,game:{...gameView(game,me),rounds:[]}};
}
function english(text) {
  assert.doesNotMatch(text,/\p{Script=Han}|undefined|NaN|<Alex>/u);
}
test('URL takes priority over saved settings, then browser language',()=>{
  assert.equal(resolveLanguage('en','zh','zh-TW'),'en');
  assert.equal(resolveLanguage('zh','en','en-US'),'zh');
  assert.equal(resolveLanguage('invalid','en','zh-CN'),'en');
  assert.equal(resolveLanguage(null,null,'en-GB'),'en');
  assert.equal(resolveLanguage(null,null,'zh-Hans'),'zh');
});
test('English names are for bots only. Human names and custom cards are preserved and escaped',()=>{
  setLanguage('en');
  assert.equal(playerName({name:'松露',bot:false}),'松露');
  assert.equal(playerName(players[1]),'Truffle');
  assert.match(apiMessage({reason:'NAME_TAKEN',error:'昵称重复'}),/taken/);
  assert.match(apiMessage({reason:'BAD_CARD',error:'第 9 张牌'}),/Card 9/);
  assert.match(apiMessage({reason:'NOT_FOUND'}),/Room not found/);
  english(apiMessage({reason:'UNKNOWN',error:'错误'}));
  const label='宝石<&>';
  const custom={mode:'custom',total:1,remaining:0,current:label,history:[label]};
  const check=html=>assert.match(html,/宝石&lt;&amp;&gt;/);
  check(board(custom));
  openHistory(custom,(title,html)=>{english(title);check(html)});
  zoomCard(custom,(title,html)=>{english(title);check(html)});
  english(deckSummary(custom,true));
  assert.throws(()=>readCards('Rock * 101'),/100 cards/);
  setLanguage('zh');
  assert.equal(playerName(players[1]),'松露');
  assert.equal(apiMessage({reason:'NAME_TAKEN',error:'昵称重复'}),'昵称重复');
});
test('English rules, cards, trail, hazards, round transitions and final standings render from the same room data',()=>{
  setLanguage('en');
  english(guide());
  english(classicSummary());
  const game=newGame(players);
  const room=view(game);
  for (const [kind,values] of [['hazard',HAZARDS],['treasure',TREASURES],['artifact',ARTIFACTS]]) {
    for (const value of values) {
      room.game.path=[{kind,value,share:1,left:1}];
      for (const panel of [expedition,catalog,trail,enlarged]) english(panel(room));
    }
  }
  for (let round=1;round<=5;round++) {
    if(round>1) advance(game);
    // Force a known sequence so the assertions don't depend on a shuffled deck.
    game.path=[{kind:'artifact',value:ARTIFACTS[round-1],owner:null}];
    game.deck.push({kind:'hazard',value:'snake'},{kind:'hazard',value:'snake'});
    for(const p of players) choose(game,p.id,p.id==='a'?'B':'A');
    assert.match(expedition(view(game)),/returned alone/);
    advance(game);
    english(expedition(view(game)));
    for(const id of ['b','c']) choose(game,id,'A');
    advance(game);
    for (const panel of [expedition,catalog,trail,enlarged,journal]) english(panel(view(game)));
    assert.match(expedition(view(game)),/Second Snake card/);
  }
  const final=view(game);
  assert.match(expedition(final),/&lt;Alex&gt; wins!/);
  assert.match(journal(final),/Gold Crown/);
  setLanguage('zh');
  assert.match(expedition(final),/&lt;Alex&gt; 获胜/);
  assert.match(journal(final),/黄金王冠/);
});

test('the bilingual rules dialog keeps its help text and has no outbound links',()=>{
  for (const [lang,title] of [['zh','联机提示'],['en','Reconnecting']]) {
    setLanguage(lang);
    const html=guide();
    assert.ok(html.includes(title));
    assert.doesNotMatch(html,/<a\b|https?:\/\/|github|查看开源代码|view source code/i);
  }
  setLanguage('zh');
});
