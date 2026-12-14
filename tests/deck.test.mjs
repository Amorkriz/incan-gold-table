import test from 'node:test';
import assert from 'node:assert/strict';
import { readCards, board, openHistory, artFor, zoomCard, deckSummary } from '../public/deck.js';

test('自定义牌名兼容多种分隔符和重复次数', () => {
  assert.deepEqual(readCards('\ufeff青石 × 2，  山谷*3\n石桥\r\n马、雪山,。\n'),['青石','青石','山谷','山谷','山谷','石桥','马','雪山','。']);
  assert.equal(readCards('a*100').length,100);
  assert.throws(()=>readCards('山谷 × 0'));
  assert.throws(()=>readCards('草原*100\n石桥'));
  assert.throws(()=>readCards('雪'.repeat(33)));
  assert.throws(()=>readCards('，\n ,  '));
});

test('牌面和发牌记录将用户输入作为文字显示',()=>{
  const label='<b title="test"> & 🌿';
  const deck={mode:'custom',total:1,remaining:0,current:label,history:[label]};
  const check=html=>{
    assert.doesNotMatch(html,/<b title="test">/);
    assert.match(html,/&lt;b title=&quot;test&quot;&gt; &amp; 🌿/);
  };
  check(board(deck));
  openHistory(deck,(_,html)=>check(html));
});

test('没设牌组时不显示公开牌或示例牌',()=>{
  const deck={mode:'none',total:0,current:null,history:[]};
  assert.equal(board(deck),'');
  assert.match(deckSummary(deck,true),/设置牌组/);
  assert.doesNotMatch(deckSummary(deck,true),/示例|数字牌/);
});

test('公开牌、放大卡面和发牌记录使用相同的原创配图，保留原文字',()=>{
  for(const [name,art] of [['雷雨','storm'], ['晶石','gem'], ['翡翠护符','charm'], ['41','gem'], ['雪山',''], ['长牌名需要留下更多空间给水晶','']]){
    const deck={mode:'custom',total:1,current:name,remaining:0,history:[name]};
    assert.equal(artFor(name),art);
    const check=html=>{
      assert.ok(html.includes(name));
      if(art) assert.ok(html.includes('src="art/'+art+'.svg"'));
      else assert.doesNotMatch(html,/src="art\//);
    };
    check(board(deck));
    openHistory(deck,(_,html)=>check(html));
    zoomCard(deck,(_,html)=>check(html));
  }
});
