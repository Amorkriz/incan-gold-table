import test from 'node:test';
import assert from 'node:assert/strict';
import { ARTIFACTS, HAZARDS, TREASURES, advance, choose, gameView, newGame } from '../game.mjs';

const players = n => Array.from({ length: n }, (_, i) => ({ id: 'abcdefgh'[i], bot: i > 0 }));
const saveLoad = g => JSON.parse(JSON.stringify(g));
const sum = values => values.reduce((a, b) => a + b, 0);
const gem = value => ({ kind: 'treasure', value });
const relic = value => ({ kind: 'artifact', value });
const danger = value => ({ kind: 'hazard', value });
const contents = (g, kind) => [...g.path, ...g.deck].filter(c => c.kind === kind)
  .map(c => c.value).sort((a, b) => a - b);

// For a deterministic scenario, put the randomly dealt first card back, then
// reorder existing cards only. Reveal each card through the production engine.
function arrange(g, ...cards) {
  assert.equal(g.stage, 'choosing');
  assert.equal(g.path.length, 1);
  const { kind, value } = g.path.pop();
  g.deck.push({ kind, value });
  for (const seat of Object.values(g.seats)) seat.carry = 0;
  g.turn--;
  g.stage = 'revealed';
  const stack = cards.map(card => {
    const i = g.deck.findIndex(c => c.kind === card.kind && c.value === card.value);
    assert.notEqual(i, -1, 'card missing: ' + JSON.stringify(card));
    return g.deck.splice(i, 1)[0];
  });
  g.deck.push(...stack.reverse());
  advance(g);
}

function vote(g, choices) {
  const ids = g.order.filter(id => g.seats[id].active);
  assert.equal(g.stage, 'choosing');
  assert.equal(choices.length, ids.length);
  ids.forEach((id, i) => choose(g, id, choices[i]));
  assert.notEqual(g.stage, 'choosing');
}

test('开局校验人数与编号，第一轮自动公开首张，电脑等待服务层决策', () => {
  for (const input of [null, players(2), players(9), [{ id: 'x' }, { id: 'x' }, { id: 'z' }],
    [{}, ...players(2)], [{ id: ' ' }, ...players(2)], [null, ...players(2)]]) {
    assert.throws(() => newGame(input));
  }
  const g = newGame(players(8));
  assert.equal(g.total, 31);
  assert.equal(g.deck.length, 30);
  assert.equal(g.turn, 1);
  assert.equal(g.round, 1);
  assert.equal(g.stage, 'choosing');
  assert.equal(g.path.length, 1);
  assert.equal(g.result, null);
  assert.deepEqual(contents(g, 'treasure'), [1, 2, 3, 4, 5, 5, 7, 7, 9, 11, 11, 13, 14, 15, 17]);
  assert.equal(sum(TREASURES), 124);
  assert.deepEqual(contents(g, 'artifact'), [5]);
  assert.deepEqual(ARTIFACTS, [5, 7, 8, 10, 12]);
  assert.deepEqual(HAZARDS, ['snake', 'jaguar', 'rocks', 'bats', 'spiders']);
  for (const h of HAZARDS) assert.equal(contents(g, 'hazard').filter(v => v === h).length, 3);
  assert.ok(Object.values(g.seats).every(s => s.active && s.choice === null && s.outcome === 'exploring'));
});

test('暗选可改，保存重连后仍保密，最后一票同步公开，已退出者不可再次操作', () => {
  const g = newGame(players(3));
  arrange(g, gem(11), gem(5));
  const before = saveLoad(g);
  assert.throws(() => advance(g));
  for (const args of [['a', 0], ['a', 'C'], ['x', 'B'], ['constructor', 'A'], [['a'], 'A']]) {
    assert.throws(() => choose(g, ...args));
  }
  assert.deepEqual(g, before);
  choose(g, 'a', 'A');
  choose(g, 'a', 'B');
  choose(g, 'b', 'A');
  const restored = saveLoad(g);
  assert.equal(gameView(restored, 'a').seats.a.choice, 'B');
  assert.equal(gameView(restored, 'a').seats.b.choice, null);
  assert.equal(gameView(restored, 'c').seats.b.voted, true);
  assert.equal(gameView(restored).seats.a.choice, null);
  assert.equal(gameView(restored, 'c').result, null);
  choose(restored, 'c', 'A');
  assert.equal(restored.stage, 'revealed');
  const view = gameView(restored, 'b');
  assert.equal(view.seats.a.choice, 'B');
  assert.equal(view.seats.a.outcome, 'safe');
  assert.equal(view.seats.a.secured, 5);
  assert.equal(view.seats.a.bank, null);
  assert.equal(view.seats.a.score, null);
  assert.equal(gameView(restored, 'a').seats.a.bank, 5);
  assert.throws(() => choose(restored, 'b', 'B'));
  advance(restored);
  assert.equal(restored.turn, 2);
  assert.equal(restored.seats.a.active, false);
  assert.equal(restored.seats.a.choice, null);
  assert.equal(restored.seats.a.secured, 5);
  assert.equal(restored.seats.a.carry, 0);
  assert.equal(restored.seats.b.carry, 5);
  assert.throws(() => choose(restored, 'a', 'A'));
});

test('新宝藏逐张均分，撤退时先合计余数，少于人数时全部留在路上，独行不自动撤退', () => {
  const g = newGame(players(4));
  arrange(g, gem(9), gem(5), gem(1), gem(7), gem(17));
  vote(g, 'AAAA');
  assert.deepEqual(g.result.exit, []);
  assert.equal(g.result.bonus, 0);
  advance(g);
  vote(g, 'AAAA');
  advance(g);
  assert.deepEqual(g.path.map(c => [c.share, c.left]), [[2, 1], [1, 1], [0, 1]]);
  assert.equal(gameView(g).left, 3);
  vote(g, 'BBAA');
  assert.equal(g.result.bonus, 1);
  assert.deepEqual(g.result.exit, ['a', 'b']);
  assert.equal(gameView(g).left, 1);
  assert.equal(g.seats.a.bank, 4);
  assert.equal(g.seats.b.bank, 4);
  advance(g);
  assert.equal(g.seats.c.carry, 6);
  assert.equal(gameView(g).left, 2);
  vote(g, 'BA');
  assert.equal(g.seats.c.bank, 8);
  assert.equal(g.result.bonus, 2);
  advance(g);
  assert.equal(g.seats.d.carry, 23);
  assert.equal(g.seats.d.bank, 0);
  vote(g, 'B');
  assert.equal(g.stage, 'roundEnd');
  assert.equal(g.seats.d.bank, 23);
  assert.equal(sum(Object.values(g.seats).map(p => p.bank)), 39);
  assert.equal(g.path.length, 5);
});

test('未翻神器跨轮保留，多人同行不领，单人撤退一次领齐且不重复折算', () => {
  const g = newGame(players(4));
  arrange(g, gem(1));
  vote(g, 'BBBB');
  assert.equal(g.result.returned, 1);
  assert.deepEqual(g.lost, []);
  advance(g);
  assert.equal(g.total, 32);
  assert.deepEqual(contents(g, 'artifact'), [5, 7]);
  arrange(g, relic(7), relic(5), gem(9), danger('rocks'));
  vote(g, 'AAAA');
  advance(g);
  vote(g, 'BBAA');
  assert.deepEqual(g.result.claimed, []);
  assert.deepEqual(gameView(g).available, [7, 5]);
  advance(g);
  vote(g, 'BA');
  assert.deepEqual(g.result.claimed, [7, 5]);
  assert.deepEqual(g.path.slice(0, 2).map(c => c.owner), ['c', 'c']);
  assert.deepEqual(gameView(g).available, []);
  assert.equal(g.seats.c.bank, 5);
  assert.equal(g.seats.c.secured, 5);
  assert.equal(gameView(g, 'c').seats.c.score, 17);
  assert.deepEqual(gameView(g, 'd').seats.c.artifacts, [7, 5]);
  assert.equal(gameView(g, 'd').seats.c.score, null);
  advance(g);
  vote(g, 'B');
  assert.deepEqual(g.result.claimed, []);
  advance(g);
  assert.equal(g.total, 31);
  assert.deepEqual(contents(g, 'artifact'), [8]);
  assert.equal(g.seats.c.secured, 0);
  assert.equal(g.seats.c.bank, 5);
  assert.deepEqual(g.seats.c.artifacts, [7, 5]);
});

test('同时回营与遇灾都会遗失未领神器，剩下最后一人仍需主动带走', () => {
  const g = newGame(players(3));
  arrange(g, relic(5));
  vote(g, 'BBB');
  assert.deepEqual(g.result.lost, [5]);
  assert.deepEqual(gameView(g).available, []);
  advance(g);
  assert.deepEqual(contents(g, 'artifact'), [7]);
  arrange(g, danger('jaguar'), relic(7), danger('jaguar'));
  vote(g, 'AAA');
  advance(g);
  vote(g, 'BBA');
  assert.deepEqual(gameView(g).available, [7]);
  assert.deepEqual(g.seats.c.artifacts, []);
  advance(g);
  assert.equal(g.stage, 'roundEnd');
  assert.deepEqual(g.result.victims, ['c']);
  assert.deepEqual(g.result.lost, [7]);
  assert.deepEqual(g.lost, [5, 7]);
  assert.deepEqual(gameView(g).available, []);
  advance(g);
  assert.equal(g.total, 30);
  assert.deepEqual(contents(g, 'artifact'), [8]);
});

test('五种不同危险不会触发灾难，同种不连续重复立即结束，仅移除第二张并清空在途财富', () => {
  const g = newGame(players(3));
  arrange(g, gem(9));
  vote(g, 'BBB');
  advance(g);
  arrange(g, danger('snake'), gem(11), ...HAZARDS.slice(1).map(danger), gem(7), danger('snake'));
  vote(g, 'AAA');
  advance(g);
  vote(g, 'BAA');
  assert.equal(g.seats.a.secured, 5);
  for (let i = 0; i < 5; i++) {
    advance(g);
    vote(g, 'AA');
  }
  assert.equal(g.seats.b.carry, 6);
  assert.deepEqual(g.removed, []);
  advance(g);
  assert.equal(g.stage, 'roundEnd');
  assert.deepEqual(g.removed, ['snake']);
  assert.deepEqual(g.result, {
    exit: [], bonus: 0, claimed: [], hazard: 'snake', victims: ['b', 'c'], lost: [], returned: 1
  });
  assert.throws(() => choose(g, 'b', 'B'));
  assert.equal(g.seats.a.bank, 8);
  assert.equal(g.seats.a.outcome, 'safe');
  for (const p of [g.seats.b, g.seats.c]) {
    assert.equal(p.bank, 3);
    assert.equal(p.active, false);
    assert.equal(p.outcome, 'fled');
    assert.equal(p.dropped, 6);
    assert.equal(p.carry, 0);
    assert.equal(p.choice, null);
  }
  advance(g);
  assert.equal(g.total, 32);
  assert.equal(contents(g, 'hazard').filter(v => v === 'snake').length, 2);
  assert.ok(Object.values(g.seats).every(p => p.active && p.dropped === 0 && p.secured === 0));
  arrange(g, danger('snake'), danger('snake'));
  vote(g, 'AAA');
  advance(g);
  assert.deepEqual(g.removed, ['snake', 'snake']);
  advance(g);
  assert.equal(contents(g, 'hazard').filter(v => v === 'snake').length, 1);
  assert.equal(contents(g, 'hazard').length, 13);
});

test('视图不传牌堆、他人暗选和帐篷财富，且无法通过返回值修改存档', () => {
  const g = newGame([{ id: '__proto__' }, { id: 'constructor' }, { id: '10' }]);
  arrange(g, relic(5), gem(17));
  vote(g, 'BAA');
  const original = saveLoad(g);
  const view = gameView(g, '10');
  assert.deepEqual(Object.keys(view).sort(), [
    'stage', 'turn', 'round', 'total', 'remaining', 'path', 'left', 'available', 'removed',
    'lost', 'seats', 'result', 'winners'
  ].sort());
  assert.equal(view.remaining, 30);
  assert.equal(view.seats.__proto__.bank, null);
  assert.equal(view.seats.__proto__.score, null);
  assert.equal(view.seats.constructor.choice, 'A');
  view.path[0].owner = '10';
  view.result.claimed.length = 0;
  view.result.exit.length = 0;
  view.seats.__proto__.artifacts.length = 0;
  view.seats.constructor.active = false;
  for (const arr of [view.removed, view.lost, view.winners, view.available]) arr.push('x');
  assert.deepEqual(g, original);
  const restored = saveLoad(g);
  advance(restored);
  choose(restored, 'constructor', 'B');
  const hidden = gameView(restored, '10');
  assert.equal(hidden.seats.constructor.choice, null);
  assert.equal(hidden.seats.constructor.voted, true);
  assert.equal(hidden.result, null);
});

test('第五轮立即结束，财富优先，其次神器数量，仍相等则共享胜利', () => {
  for (const [value, winners] of [[11, ['a']], [13, ['b', 'c']]]) {
    const g = newGame(players(3));
    arrange(g, relic(5), gem(value));
    vote(g, 'BAA');
    advance(g);
    vote(g, 'BB');
    for (let round = 2; round <= 5; round++) {
      assert.equal(g.stage, 'roundEnd');
      assert.deepEqual(g.winners, []);
      advance(g);
      assert.equal(g.round, round);
      assert.equal(g.turn, round + 1);
      arrange(g, danger('spiders'), danger('spiders'));
      if (round < 5) vote(g, 'BBB');
      else {
        vote(g, 'AAA');
        advance(g);
      }
    }
    assert.equal(g.stage, 'finished');
    assert.equal(g.result.hazard, 'spiders');
    assert.deepEqual(g.winners, winners);
    assert.equal(gameView(g).seats.a.score, 5);
    assert.equal(gameView(g).seats.b.score, Math.floor(value / 2));
    assert.equal(gameView(g).seats.a.bank, 0);
    const end = saveLoad(g);
    assert.throws(() => choose(g, 'a', 'A'));
    assert.throws(() => advance(g));
    assert.deepEqual(g, end);
  }
  const tied = newGame(players(3));
  for (let i = 1; i <= 5; i++) {
    if (i > 1) advance(tied);
    arrange(tied, gem(9));
    vote(tied, 'BBB');
  }
  assert.equal(tied.stage, 'finished');
  assert.deepEqual(tied.winners, tied.order);
  assert.equal(gameView(tied).seats.c.score, 15);
});
