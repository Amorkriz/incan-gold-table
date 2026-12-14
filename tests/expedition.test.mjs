import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { newGame, gameView, choose, advance, ARTIFACTS, HAZARDS, TREASURES } from '../game.mjs';
import { catalog, expedition, trail, journal, enlarged } from '../public/expedition.js';

const players = ['a','b','c'].map((id,avatar)=>({id,name:avatar?id:'<u>甲</u>',avatar,online:true}));
const deck = {mode:'classic',treasures:TREASURES,hazards:HAZARDS,artifacts:ARTIFACTS};
function table(g,id='a'){
  return {code:'9123',players,deck,me:id,hostId:'a',game:{...gameView(g,id),rounds:[]}};
}

test('所有探险牌引用的插图均存在，放大牌、路径和牌桌展示相同的牌',()=>{
  const room=table(newGame(players));
  const seen=new Set();
  for(const [kind,values] of [['treasure',TREASURES],['artifact',ARTIFACTS],['hazard',HAZARDS]]){
    for(const value of values){
      const c={kind,value,left:0,share:2};
      room.game.path=[c];
      const large=enlarged(room);
      const image=large.match(/src="(art\/[^"]+\.svg)"/)?.[1];
      assert.ok(image);
      assert.ok(existsSync(new URL('../public/'+image,import.meta.url)));
      seen.add(image);
      assert.ok(expedition(room).includes('data-kind="'+kind+'" data-value="'+value+'"'));
      assert.ok(trail(room).includes(image));
      assert.ok(catalog(room).includes(image));
    }
  }
  assert.equal(seen.size,11);
});

test('自动对局只有仍在探险的人可选择，不暴露手动计分或洗牌按钮',()=>{
  const g=newGame(players);
  const html=expedition(table(g));
  assert.doesNotMatch(html,/<u>|data-do="(?:split|manage|deck|advance)"/);
  assert.match(html,/&lt;u&gt;甲&lt;\/u&gt;/);
  assert.equal(html.match(/data-do="vote"/g).length,2);
  choose(g,'a','B');choose(g,'b','A');choose(g,'c','A');
  assert.match(expedition(table(g)),/data-do="advance"/);
  assert.doesNotMatch(expedition(table(g,'b')),/data-do="advance"/);
  assert.doesNotMatch(expedition(table(g)),/<u>/);
  const j=g.deck.findIndex(c=>c.kind==='treasure');
  g.deck.push(g.deck.splice(j,1)[0]);
  advance(g);
  assert.doesNotMatch(expedition(table(g)),/data-do="vote"/);
  assert.match(expedition(table(g,'c')),/data-do="vote"/);
  assert.match(journal(table(g)),/帐篷宝石/);
});

test('第五轮结束展示所有并列获胜者，终局不再推进',()=>{
  const g=newGame(players);
  for(let n=0;n<5;n++){
    if(n)advance(g);
    for(const p of players)choose(g,p.id,'B');
  }
  const html=expedition(table(g));
  assert.match(html,/共同获胜/);
  assert.equal(html.match(/class="winner"/g).length,3);
  assert.doesNotMatch(html,/<u>|data-do="(?:vote|advance)"/);
});
