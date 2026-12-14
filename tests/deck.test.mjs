import test from 'node:test';
import assert from 'node:assert/strict';
import { readCards, board, openHistory } from '../public/deck.js';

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
