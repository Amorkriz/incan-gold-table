import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';

async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'rooms-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function serve(t, options = {}) {
  // Never read a production snapshot when tests run under a service account.
  const server = createApp({ waitMs: 1000, dataDir: null, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  async function stop() {
    if (!server.listening) return;
    const closing = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closing;
  }
  t.after(stop);

  async function api(path, body, token, status = 200) {
    const headers = {};
    if (token) headers.authorization = 'Bearer ' + token;
    if (body) headers['content-type'] = 'application/json';
    const result = await fetch(base + '/api/' + path, {
      method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    const data = await result.json();
    assert.equal(result.status, status, path + ' ' + (data.error || ''));
    if (status >= 400) {
      assert.ok(data.reason && data.error);
      assert.ok(!data.room && !data.token);
    }
    return data;
  }

  return {
    server, base, stop, api,
    // Earlier assisted tables still work for restored sessions.
    create: (name = '阿云') => api('create', { name, mode: 'none' }),
    classic: (name = '阿云') => api('create', { name }),
    enter: (code, name, status) => api('join', { code, name }, null, status),
    act: ({ room: { code }, token }, action, fields = {}, status) =>
      api('action', { code, action, ...fields }, token, status),
    poll: ({ room: { code }, token }, since, status) =>
      api('room?code=' + code + (since == null ? '' : '&since=' + since), null, token, status),
  };
}

test('房间只公开座位信息，持有本房间密钥才能重新连接', async t => {
  const { api, create, enter, poll } = await serve(t);
  const a = await create();
  const { code, me, hostId, players, phase } = a.room;
  assert.match(code, /^\d{4}$/);
  assert.equal(me, hostId);
  assert.equal(phase, 'lobby');
  assert.equal(players[0].ready, true);
  assert.equal(players[0].online, true);
  assert.equal(players[0].seat, 0);
  const b = await api('join', { code, name: '小鲸', avatar: 6 });
  assert.notEqual(a.token, b.token);
  assert.notEqual(b.room.me, me);
  const { room } = await poll(a);
  assert.equal(room.me, me);
  assert.deepEqual(room.players, b.room.players);
  const guest = room.players.find(p => p.id === b.room.me);
  assert.equal(guest.avatar, 6);
  assert.equal(guest.ready, false);
  assert.ok(!JSON.stringify(room).includes(a.token));
  assert.ok(!JSON.stringify(room).includes(b.token));
  for (const p of room.players) {
    assert.ok(Object.keys(p).every(k => ['id', 'name', 'seat', 'avatar', 'ready', 'bot', 'online'].includes(k)));
  }
  await api('room?code=' + code, null, null, 401);
  await api('room?code=' + code + '&token=' + a.token, null, null, 401);
  const other = await create('小鲸');
  await api('room?code=' + other.room.code, null, b.token, 401);
  await enter(code, '小鲸', 409);
});

test('房主检查就绪、开桌、返回大厅和转让权限', async t => {
  const { create, enter, act } = await serve(t);
  const a = await create();
  await act(a, 'start', {}, 409);
  const b = await enter(a.room.code, '阿星');
  for (const action of ['start', 'addBot', 'transfer', 'kick']) {
    await act(b, action, { target: a.room.me }, 403);
  }
  await act(a, 'start', {}, 409);
  await act(b, 'ready', { ready: true });
  await act(b, 'ready', { ready: false });
  await act(a, 'start', {}, 409);
  await act(b, 'ready', { ready: true });
  assert.equal((await act(a, 'start')).room.phase, 'table');
  await enter(a.room.code, '访客', 409);
  await act(b, 'reset', {}, 403);
  assert.equal((await act(a, 'reset')).room.phase, 'lobby');
  const changed = await act(a, 'transfer', { target: b.room.me });
  assert.equal(changed.room.hostId, b.room.me);
  await act(a, 'addBot', {}, 403);
  assert.equal((await act(b, 'leave')).room, null);
  assert.equal((await act(a, 'addBot')).room.hostId, a.room.me);
});

test('八席满员后无法再加人，移除电脑可复用空位，最后一位真人离开后销房', async t => {
  const { create, enter, act, poll } = await serve(t);
  const a = await create();
  let room;
  for (let i = 0; i < 7; i++) ({ room } = await act(a, 'addBot'));
  assert.equal(room.players.length, 8);
  assert.equal(new Set(room.players.map(p => p.seat)).size, 8);
  assert.equal(room.players.filter(p => p.bot && p.ready && p.online).length, 7);
  await act(a, 'addBot', {}, 409);
  await enter(room.code, '新玩家', 409);
  const bot = room.players.find(p => p.bot);
  await act(a, 'removeBot', { target: bot.id });
  const b = await enter(room.code, '新玩家');
  assert.equal(b.room.players.find(p => p.id === b.room.me).seat, bot.seat);
  await act(b, 'leave');
  await poll(b, null, 401);
  await act(a, 'leave');
  await poll(a, null, 404);
});

test('长轮询在变更时返回新版本，移出的玩家不能继续接收房间事件', async t => {
  const { server, create, enter, poll, act } = await serve(t);
  const a = await create();
  const b = await enter(a.room.code, '小溪');
  const requested = once(server, 'request');
  const watching = poll(a, b.room.version);
  await requested;
  await act(b, 'ready', { ready: true });
  const { room } = await watching;
  assert.ok(room.version > b.room.version);
  assert.equal(room.players.find(p => p.id === b.room.me).ready, true);
  const requestedAgain = once(server, 'request');
  const kicked = poll(b, room.version, 401);
  await requestedAgain;
  await act(a, 'kick', { target: b.room.me });
  await kicked;
  await poll(b, null, 401);
  assert.equal((await poll(a)).room.players.length, 1);
});

test('长轮询超时返回同一版本', async t => {
  const { create, poll } = await serve(t, { waitMs: 20 });
  const a = await create();
  assert.equal((await poll(a, a.room.version)).room.version, a.room.version);
});

test('短暂离线可重连，持续掉线转移房主，无人活跃后清理房间', async t => {
  let now = Date.now();
  const { server, create, enter, poll } = await serve(t, { now: () => now });
  const a = await create();
  const b = await enter(a.room.code, '小水');
  now += 45_000;
  await poll(b);
  server.sweep();
  const disconnected = (await poll(b)).room;
  assert.equal(disconnected.players.find(p => p.id === a.room.me).online, false);
  assert.equal(disconnected.hostId, a.room.me);
  assert.equal((await poll(a)).room.players.find(p => p.id === a.room.me).online, true);
  for (let i = 0; i < 4; i++) {
    now += 25_000;
    await poll(b);
    server.sweep();
  }
  assert.equal((await poll(b)).room.hostId, b.room.me);
  now += 3 * 3600_000;
  server.sweep();
  await poll(b, null, 404);
});

test('使用独立数据目录时，重启后可凭原密钥重新连接', async t => {
  const dataDir = await temp(t);
  const first = await serve(t, { dataDir });
  const a = await first.create();
  const b = await first.enter(a.room.code, '风铃');
  await first.stop();
  const second = await serve(t, { dataDir });
  const { room } = await second.poll(b);
  assert.equal(room.code, a.room.code);
  assert.equal(room.me, b.room.me);
  assert.equal(room.players.length, 2);
  await second.stop();
});

test('拒绝无效输入、错误内容类型和跨站写入', async t => {
  const { base, api } = await serve(t);
  for (const name of ['', '  ', '1234567890123']) await api('create', { name }, null, 400);
  const post = (body, headers) => fetch(base + '/api/create', { method: 'POST', headers, body });
  const headers = { 'content-type': 'application/json' };
  assert.equal((await post('{', headers)).status, 400);
  assert.equal((await post('{}', {})).status, 415);
  assert.equal((await post('{"name":"X"}', { ...headers, origin: 'https://example.org' })).status, 403);
});

test('健康探测和静态文件服务不泄露外部文件、符号链接或隐藏文件', async t => {
  const dir = await temp(t);
  const publicDir = join(dir, 'public');
  await mkdir(publicDir);
  await writeFile(join(publicDir, 'index.html'), 'home');
  await writeFile(join(publicDir, '.hidden.json'), 'private');
  await writeFile(join(dir, 'private.json'), 'private');
  await symlink(join(dir, 'private.json'), join(publicDir, 'leak.json'));
  const { base } = await serve(t, { publicDir });
  assert.equal((await fetch(base + '/healthz')).status, 200);
  const index = await fetch(base + '/');
  assert.equal(await index.text(), 'home');
  const cached = await fetch(base + '/', { headers: { 'if-none-match': index.headers.get('etag') } });
  assert.equal(cached.status, 304);
  for (const path of ['/.hidden.json', '/leak.json', '/..%2fprivate.json']) {
    const response = await fetch(base + path);
    assert.ok(response.status >= 400 && response.status < 500, path);
    assert.ok(!(await response.text()).includes('private'));
  }
});

async function openTable(t, options) {
  const s = await serve(t, options);
  const a = await s.create();
  const b = await s.enter(a.room.code, '碧落');
  await s.act(a, 'addBot');
  await s.act(b, 'ready', { ready: true });
  const { room } = await s.act(a, 'start');
  return { ...s, a, b, room };
}

test('全员提交前仅自己知道选择，可改选，最后提交后所有玩家同时看到结果', async t => {
  const { a, b, act, poll, room } = await openTable(t);
  const ballotId = room.ballot.id;
  const bot = room.players.find(p => p.bot);
  assert.equal(bot.voted, true);
  assert.equal(bot.choice, null);
  assert.equal(room.ballot.revealed, false);
  await act(a, 'vote', { ballotId, choice: 'C' }, 400);
  await act(a, 'vote', { ballotId, choice: 'A' });
  const changed = await act(a, 'vote', { ballotId, choice: 'B' });
  assert.equal(changed.room.ballot.mine, 'B');
  const { room: hidden } = await poll(b);
  assert.equal(hidden.ballot.mine, null);
  assert.ok(hidden.players.every(p => p.choice === null));
  assert.equal(hidden.players[0].voted, true);
  const { room: open } = await act(b, 'vote', { ballotId, choice: 'A' });
  assert.equal(open.ballot.revealed, true);
  assert.equal(open.players[0].choice, 'B');
  assert.equal(open.players[1].choice, 'A');
  assert.ok(['A','B'].includes(open.players[2].choice));
  assert.deepEqual((await poll(a)).room.players, open.players);
  await act(a, 'vote', { ballotId, choice: 'A' }, 409);
  await act(b, 'newBallot', {}, 403);
  const next = await act(a, 'newBallot', { ballotId });
  assert.equal(next.room.ballot.revealed, false);
  assert.equal(next.room.ballot.mine, null);
  assert.ok(next.room.players.every(p => p.choice === null));
  await act(b, 'vote', { ballotId, choice: 'B' }, 409);
});

test('房主可调整参与名单，保留已揭晓的结果，下一次表决沿用参与名单', async t => {
  const { a, b, act, room } = await openTable(t);
  const ballotId = room.ballot.id;
  const target = b.room.me;
  await act(b, 'participate', { target, active: false }, 403);
  await act(a, 'participate', { target, active: false });
  await act(b, 'vote', { ballotId, choice: 'A' }, 403);
  const voted = await act(a, 'vote', { ballotId, choice: 'B' });
  assert.equal(voted.room.ballot.revealed, true);
  const toggle = await act(a, 'participate', { target: a.room.me, active: false });
  assert.equal(toggle.room.players[0].choice, 'B');
  assert.equal(toggle.room.players[0].active, false);
  assert.equal(toggle.room.ballot.revealed, true);
  const botId = room.players.find(p => p.bot).id;
  await act(a, 'participate', { target: botId, active: false }, 409);
  const auto = await act(a, 'newBallot', { ballotId });
  assert.equal(auto.room.ballot.revealed, true);
  assert.deepEqual(auto.room.players.map(p => p.voted), [false, false, true]);
  await act(a, 'participate', { target: a.room.me, active: true });
  await act(a, 'participate', { target, active: true });
  const next = await act(a, 'newBallot', { ballotId: auto.room.ballot.id });
  assert.equal(next.room.ballot.revealed, false);
  await act(a, 'vote', { ballotId: next.room.ballot.id, choice: 'A' });
  const done = await act(a, 'participate', { target, active: false });
  assert.equal(done.room.ballot.revealed, true);
});

test('仅房主可以增减分，离席自动转让房主，单人在桌面保留总分', async t => {
  const { create, enter, act, poll } = await serve(t);
  const a = await create();
  const b = await enter(a.room.code, '乙');
  const target = b.room.me;
  await act(b, 'ready', { ready: true });
  const started = await act(a, 'start');
  await act(b, 'score', { target, delta: 3 }, 403);
  for (const delta of [1.5, '5', -1, 100000]) await act(a, 'score', { target, delta }, 400);
  await act(a, 'score', { target, delta: 12 });
  await act(a, 'score', { target, delta: -2 });
  await act(a, 'newBallot', { ballotId: started.room.ballot.id });
  await act(a, 'participate', { target, active: false });
  await act(a, 'leave');
  const { room } = await poll(b);
  assert.equal(room.phase, 'table');
  assert.equal(room.hostId, target);
  assert.equal(room.players.length, 1);
  assert.equal(room.players[0].score, 10);
  assert.equal(room.players[0].active, true);
  const done = await act(b, 'vote', { ballotId: room.ballot.id, choice: 'A' });
  assert.equal(done.room.ballot.revealed, true);
  await act(b, 'reset');
  await act(b, 'addBot');
  const next = await act(b, 'start');
  assert.equal(next.room.players[0].score, 0);
  assert.notEqual(next.room.ballot.id, room.ballot.id);
});

test('重启保留分数与已提交选项，未揭晓投票仅原玩家可见', async t => {
  const dataDir = await temp(t);
  const { a, b, room, stop, act } = await openTable(t, { dataDir });
  await act(a, 'score', { target: b.room.me, delta: 24 });
  await act(b, 'vote', { ballotId: room.ballot.id, choice: 'B' });
  await stop();
  const second = await serve(t, { dataDir });
  const { room: restored } = await second.poll(a);
  assert.equal(restored.players[1].score, 24);
  assert.equal(restored.players[1].choice, null);
  assert.equal((await second.poll(b)).room.ballot.mine, 'B');
  await second.stop();
});

test('创建时可附带自定义牌，不放回抽取，重选不换牌，抽完拒绝继续发牌', async t => {
  const { api, act, poll } = await serve(t);
  const cards = ['松', '竹', '梅', '兰'];
  const a = await api('create', { name: '玩家', avatar: 3, cards });
  assert.equal(a.room.players[0].avatar, 3);
  assert.deepEqual(a.room.deck, {
    mode: 'custom', total: cards.length, remaining: cards.length, history: [], current: null, cards,
  });
  await act(a, 'addBot');
  const first = (await act(a, 'start')).room;
  const retry = await act(a, 'newBallot', { ballotId: first.ballot.id });
  assert.deepEqual(retry.room.deck, first.deck);
  assert.notEqual(retry.room.ballot.id, first.ballot.id);
  let room = retry.room;
  const history = [];
  for (let i = 1; i <= cards.length; i++) {
    history.push(room.deck.current);
    assert.deepEqual(room.deck.history, history);
    assert.equal(room.deck.remaining, cards.length - i);
    const ballotId = room.ballot.id;
    const voted = await act(a, 'vote', { ballotId, choice: 'A' });
    assert.equal(voted.room.ballot.revealed, true);
    if (i === cards.length) {
      const result = await act(a, 'newBallot', { ballotId }, 409);
      assert.equal(result.reason, 'DECK_EMPTY');
      assert.deepEqual((await poll(a)).room, voted.room);
    } else {
      room = (await act(a, 'newBallot', { ballotId })).room;
      await act(a, 'newBallot', { ballotId }, 409);
    }
  }
  assert.deepEqual(history.sort(), [...cards].sort());
});

test('自定义牌可重复，仅房主可见输入列表，桌面不泄露洗牌顺序', async t => {
  const { create, enter, act, poll } = await serve(t);
  const a = await create();
  const b = await enter(a.room.code, '云朵');
  const cards = ['自定义 甲牌', '自定义 乙牌', '自定义 甲牌', '自定义 丙牌'];
  await act(b, 'setDeck', { mode: 'custom', cards }, 403);
  const setup = await act(a, 'setDeck', { mode: 'custom', cards });
  assert.deepEqual(setup.room.deck.cards, cards);
  assert.equal((await poll(b)).room.deck.cards, null);
  await act(b, 'ready', { ready: true });
  let room = (await act(a, 'start')).room;
  await act(a, 'setDeck', { mode: 'none' }, 409);
  await act(b, 'shuffle', { ballotId: room.ballot.id }, 403);
  await act(b, 'newBallot', { ballotId: room.ballot.id }, 403);
  const guest = (await poll(b)).room;
  assert.deepEqual(room.deck.cards, cards);
  assert.deepEqual(guest.deck, { ...room.deck, cards: null });
  assert.deepEqual(Object.keys(room.deck).sort(), ['cards', 'current', 'history', 'mode', 'remaining', 'total']);
  for (const hidden of cards.filter(c => c !== guest.deck.current)) {
    assert.ok(!JSON.stringify(guest).includes(hidden));
  }
  const target = b.room.me;
  await act(a, 'score', { target, delta: 31 });
  await act(a, 'participate', { target, active: false });
  for (let i = 1; i < cards.length; i++) {
    const ballotId = room.ballot.id;
    await act(a, 'vote', { ballotId, choice: 'B' });
    room = (await act(a, 'newBallot', { ballotId })).room;
  }
  assert.deepEqual([...room.deck.history].sort(), [...cards].sort());
  const ballotId = room.ballot.id;
  const reshuffled = (await act(a, 'shuffle', { ballotId })).room;
  assert.equal(reshuffled.deck.mode, 'custom');
  assert.equal(reshuffled.deck.remaining, cards.length - 1);
  assert.ok(cards.includes(reshuffled.deck.current));
  assert.deepEqual(reshuffled.deck.history, [reshuffled.deck.current]);
  assert.ok(reshuffled.players.every(p => p.active && !p.voted));
  assert.equal(reshuffled.players.find(p => p.id === target).score, 31);
  assert.notEqual(reshuffled.ballot.id, ballotId);
  await act(a, 'shuffle', { ballotId }, 409);
  const lobby = (await act(a, 'reset')).room;
  assert.deepEqual(lobby.deck, setup.room.deck);
  await act(a, 'setDeck', { mode: 'numbers' }, 400);
  assert.deepEqual((await act(a, 'setDeck', { mode: 'none' })).room.deck, a.room.deck);
});

test('校验牌组模式、牌数、单张长度及 8 KiB 请求限制，失败不改变设置', async t => {
  const { create, act, poll } = await serve(t);
  const a = await create();
  await act(a, 'setDeck', { mode: 'unknown' }, 400);
  for (const cards of [null, '文本', [], ['  '], [1], ['甲\n乙'], ['字'.repeat(33)], Array(101).fill('甲')]) {
    await act(a, 'setDeck', { mode: 'custom', cards }, 400);
  }
  const single = ['字'.repeat(32)];
  assert.deepEqual((await act(a, 'setDeck', { mode: 'custom', cards: single })).room.deck.cards, single);
  const cards = Array(100).fill('字'.repeat(16));
  const valid = await act(a, 'setDeck', { mode: 'custom', cards });
  assert.deepEqual(valid.room.deck.cards, cards);
  await act(a, 'setDeck', { mode: 'custom', cards: Array(100).fill('字'.repeat(32)) }, 413);
  assert.deepEqual((await poll(a)).room.deck, valid.room.deck);
});

test('无发牌模式支持多次表决且没有牌堆耗尽限制', async t => {
  const { create, act } = await serve(t);
  const a = await create();
  const empty = { mode: 'none', total: 0, remaining: 0, history: [], current: null, cards: null };
  assert.deepEqual(a.room.deck, empty);
  assert.deepEqual((await act(a, 'setDeck', { mode: 'none' })).room.deck, empty);
  await act(a, 'addBot');
  let room = (await act(a, 'start')).room;
  for (let i = 0; i < 3; i++) {
    const ballotId = room.ballot.id;
    await act(a, 'vote', { ballotId, choice: 'B' });
    room = (await act(a, 'newBallot', { ballotId })).room;
    assert.notEqual(room.ballot.id, ballotId);
    assert.deepEqual(room.deck, empty);
  }
});

test('表决重选与最后一票冲突时不换牌，换轮必须携带当前表决号', async t => {
  const { a, b, act, poll, room: initial } = await openTable(t);
  const { room } = await act(a, 'shuffle', {
    ballotId: initial.ballot.id, mode: 'custom', cards: ['云', '山', '海']
  });
  const ballotId = room.ballot.id;
  await act(a, 'newBallot', {}, 409);
  await act(a, 'newBallot', { ballotId, redraw: true }, 409);
  await act(a, 'vote', { ballotId, choice: 'B' });
  const retry = (await act(a, 'newBallot', { ballotId, redraw: false })).room;
  assert.deepEqual(retry.deck, room.deck);
  assert.equal(retry.ballot.mine, null);
  const nextId = retry.ballot.id;
  await act(a, 'vote', { ballotId: nextId, choice: 'A' });
  const final = await act(b, 'vote', { ballotId: nextId, choice: 'B' });
  const conflict = await act(a, 'newBallot', { ballotId: nextId, redraw: false }, 409);
  assert.equal(conflict.reason, 'REVEALED');
  assert.deepEqual((await poll(b)).room, final.room);
  await act(a, 'newBallot', {}, 409);
  const next = (await act(a, 'newBallot', { ballotId: nextId, redraw: true })).room;
  assert.equal(next.deck.history.length, 2);
  assert.deepEqual((await poll(b)).room.deck, { ...next.deck, cards: null });
  await act(a, 'newBallot', { ballotId: nextId, redraw: true }, 409);
  assert.deepEqual((await poll(a)).room, next);
});

test('桌面更换牌组只限房主，洗牌失败保留整桌状态，成功时保留分数并恢复参与', async t => {
  const { a, b, act, poll, room } = await openTable(t);
  const ballotId = room.ballot.id;
  const cards = ['云', '雾', '雨', '霜'];
  const replace = { mode: 'custom', cards, ballotId };
  await act(a, 'score', { target: a.room.me, delta: 17 });
  const before = await act(a, 'participate', { target: b.room.me, active: false });
  await act(b, 'shuffle', replace, 403);
  await act(a, 'shuffle', { mode: 'custom', cards }, 409);
  await act(a, 'shuffle', { ...replace, cards: [] }, 400);
  assert.deepEqual((await poll(a)).room, before.room);
  const changed = (await act(a, 'shuffle', replace)).room;
  assert.equal(changed.deck.remaining, 3);
  assert.deepEqual(changed.deck.cards, cards);
  assert.equal((await poll(b)).room.deck.cards, null);
  assert.ok(changed.players.every(p => p.active));
  assert.equal(changed.players[0].score, 17);
  await act(a, 'shuffle', replace, 409);
  await act(a, 'shuffle', { mode: 'numbers', ballotId: changed.ballot.id }, 400);
  assert.deepEqual((await poll(a)).room, changed);
});

test('重启保留自定义牌、历史和未发牌的实际顺序', async t => {
  const dataDir = await temp(t);
  const { a, b, act, stop, room } = await openTable(t, { dataDir });
  const cards = ['甲', '乙', '丙', '丁', '戊'];
  const shuffled = await act(a, 'shuffle', { mode: 'custom', cards, ballotId: room.ballot.id });
  const ballotId = shuffled.room.ballot.id;
  await act(a, 'vote', { ballotId, choice: 'A' });
  await act(b, 'vote', { ballotId, choice: 'B' });
  await stop();
  const snapshot = JSON.parse(await readFile(join(dataDir, 'rooms.snapshot'), 'utf8'));
  const { order } = snapshot.rooms[0].deck;
  assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4]);
  const second = await serve(t, { dataDir });
  const restored = (await second.poll(a)).room;
  assert.deepEqual(restored.deck, shuffled.room.deck);
  assert.equal((await second.poll(b)).room.deck.cards, null);
  const next = (await second.act(a, 'newBallot', { ballotId })).room;
  assert.deepEqual(next.deck.history, [cards[order[0]], cards[order[1]]]);
  assert.equal(next.deck.remaining, cards.length - 2);
  await second.stop();
});

test('旧快照保留大厅和桌面的无牌操作，直到房主主动启用牌组', async t => {
  const dataDir = await temp(t);
  const first = await openTable(t, { dataDir });
  const lobby = await first.create();
  await first.stop();
  const path = join(dataDir, 'rooms.snapshot');
  const snapshot = JSON.parse(await readFile(path, 'utf8'));
  for (const r of snapshot.rooms) delete r.deck;
  await writeFile(path, JSON.stringify(snapshot));
  const second = await serve(t, { dataDir });
  assert.equal((await second.poll(lobby)).room.deck.mode, 'none');
  await second.act(lobby, 'addBot');
  assert.equal((await second.act(lobby, 'start')).room.deck.mode, 'none');
  for (const host of [lobby, first.a]) {
    const { room } = await second.act(host, 'newBallot');
    assert.equal(room.deck.current, null);
    const ballotId = room.ballot.id;
    await second.act(host, 'shuffle', { ballotId }, 409);
    const result = await second.act(host, 'shuffle', { ballotId, mode: 'custom', cards: ['甲', '乙'] });
    assert.equal(result.room.deck.remaining, 1);
    await second.act(host, 'newBallot', {}, 409);
  }
  await second.stop();
});

test('批量加分只平分给选中的成员，保留未参与者资格、牌序及表决，重复请求不再加分', async t => {
  const { a, b, act, poll, room } = await openTable(t);
  const deck = await act(a, 'shuffle', { ballotId: room.ballot.id, mode: 'custom', cards: ['云', '雨'] });
  await act(a, 'participate', { target: b.room.me, active: false });
  const { room: before } = await act(a, 'vote', { ballotId: deck.room.ballot.id, choice: 'A' });
  const split = { version: before.version, amount: 11, targets: [a.room.me, b.room.me] };
  const { room: after } = await act(a, 'splitScore', split);
  assert.equal(after.players[1].active, false);
  assert.deepEqual(after.players.map(p => p.score), [5, 5, 0]);
  assert.deepEqual(after.deck, before.deck);
  assert.deepEqual(after.ballot, before.ballot);
  assert.equal((await act(a, 'splitScore', split, 409)).reason, 'STALE_VERSION');
  assert.deepEqual((await poll(b)).room.players, after.players);
});

test('批量加分仅限开桌后的房主，校验名单、金额及房间版本', async t => {
  const { create, enter, act, poll } = await serve(t);
  const a = await create();
  const b = await enter(a.room.code, '小荷');
  const targets = [a.room.me, b.room.me];
  await act(a, 'splitScore', { version: b.room.version, targets, amount: 2 }, 409);
  await act(b, 'ready', { ready: true });
  const { room } = await act(a, 'start');
  const split = { version: room.version, targets, amount: 2 };
  await act(b, 'splitScore', split, 403);
  assert.equal((await act(a, 'splitScore', { targets, amount: 2 }, 409)).reason, 'STALE_VERSION');
  for (const amount of [0, -1, 1.5, '2', 100000]) await act(a, 'splitScore', { ...split, amount }, 400);
  for (const invalid of [[], null, a.room.me, [a.room.me, a.room.me], [a.room.me, 'missing']]) {
    await act(a, 'splitScore', { ...split, targets: invalid }, 400);
  }
  assert.deepEqual((await poll(a)).room, room);
});

test('任一成员分数溢出时整笔批量加分都不生效', async t => {
  const { a, b, act, poll, room } = await openTable(t);
  const { room: full } = await act(a, 'splitScore', { version: room.version, amount: 99999, targets: [b.room.me] });
  assert.equal(full.players[1].score, 99999);
  await act(a, 'splitScore', { version: full.version, amount: 2, targets: [a.room.me, b.room.me] }, 400);
  assert.deepEqual((await poll(a)).room, full);
});

test('建房时拒绝无效牌组或昵称，不留下空房间，保存自定义设置', async t => {
  const dataDir = await temp(t);
  const first = await serve(t, { dataDir });
  for (const cards of [null, [], ['空', ''], ['过'.repeat(33)], Array(101).fill('甲')]) {
    await first.api('create', { name: '房主', cards }, null, 400);
  }
  const cards = ['月', '星', '星'];
  await first.api('create', { name: '', cards }, null, 400);
  const host = await first.api('create', { name: '房主', cards });
  await first.stop();
  const saved = JSON.parse(await readFile(join(dataDir, 'rooms.snapshot'), 'utf8'));
  assert.equal(saved.rooms.length, 1);
  const second = await serve(t, { dataDir });
  assert.deepEqual((await second.poll(host)).room.deck.cards, cards);
  await second.stop();
});

test('旧数字牌在大厅中撤下，已开桌可继续至返回大厅，其他房间不受影响', async t => {
  const dataDir = await temp(t);
  const first = await openTable(t, { dataDir });
  const lobby = await first.create();
  const none = await first.create();
  await first.stop();
  const path = join(dataDir, 'rooms.snapshot');
  const saved = JSON.parse(await readFile(path, 'utf8'));
  const oldDeck = { mode: 'numbers', labels: ['1', '2', '3'], order: [], dealt: 0 };
  saved.rooms.find(r => r.code === first.room.code).deck = { ...oldDeck, order: [2, 0, 1], dealt: 1 };
  saved.rooms.find(r => r.code === lobby.room.code).deck = oldDeck;
  await writeFile(path, JSON.stringify(saved));
  const second = await serve(t, { dataDir });
  assert.deepEqual((await second.poll(lobby)).room.deck, none.room.deck);
  assert.deepEqual((await second.poll(none)).room.deck, none.room.deck);
  const { a, b } = first;
  const restored = (await second.poll(a)).room;
  assert.equal(restored.deck.current, '3');
  const ballotId = restored.ballot.id;
  await second.act(a, 'shuffle', { ballotId }, 409);
  await second.act(a, 'vote', { ballotId, choice: 'A' });
  await second.act(b, 'vote', { ballotId, choice: 'B' });
  assert.deepEqual((await second.act(a, 'newBallot', { ballotId })).room.deck.history, ['3', '1']);
  assert.deepEqual((await second.act(a, 'reset')).room.deck, none.room.deck);
  await second.act(a, 'setDeck', { mode: 'numbers' }, 400);
  await second.stop();
});

async function classicTrio(t, options = {}) {
  const s = await serve(t, { now: () => 100_000, ...options });
  const a = await s.classic();
  const b = await s.enter(a.room.code, '青石');
  const c = await s.enter(a.room.code, '白露');
  for (const who of [b, c]) await s.act(who, 'ready', { ready: true });
  const { room } = await s.act(a, 'start');
  return { ...s, a, b, c, room };
}

test('默认探险房展示完整牌组，三至八人开局，只公开当轮首张', async t => {
  const { classic, act, enter } = await serve(t);
  const a = await classic();
  assert.equal(a.room.deck.mode, 'classic');
  assert.equal(a.room.deck.total, 35);
  assert.equal(a.room.deck.treasures.length, 15);
  assert.equal(a.room.deck.hazards.length, 5);
  assert.deepEqual(a.room.deck.artifacts, [5, 7, 8, 10, 12]);
  await act(a, 'start', {}, 409);
  await act(a, 'addBot');
  await act(a, 'start', {}, 409);
  for (let i = 0; i < 6; i++) await act(a, 'addBot');
  await enter(a.room.code, '第九人', 409);
  const { room } = await act(a, 'start');
  const { game } = room;
  assert.equal(room.players.length, 8);
  assert.equal(game.stage, 'choosing');
  assert.equal(game.round, 1);
  assert.equal(game.turn, 1);
  assert.equal(game.path.length, 1);
  assert.equal(game.total, 31);
  assert.equal(game.remaining, 30);
  assert.equal(game.msLeft, null);
  assert.ok(!('order' in room.deck) && !('deck' in game));
  for (const p of room.players) {
    assert.equal(game.seats[p.id].voted, p.bot);
    assert.equal(game.seats[p.id].choice, null);
    assert.equal(game.seats[p.id].bank, p.bot ? null : 0);
    assert.ok(!('choice' in p || 'score' in p || 'secretHash' in p));
  }
  for (const action of ['score', 'shuffle', 'splitScore', 'participate', 'newBallot']) {
    assert.equal((await act(a, action, {}, 409)).reason, 'AUTO_GAME');
  }
});

test('投票保密与改选、版本递增、房主手动推进及跨轮旧请求拦截', async t => {
  const { a, b, c, act, room, poll } = await classicTrio(t);
  const ballotId = room.ballot.id;
  const id = a.room.me;
  await act(a, 'advance', { ballotId }, 409);
  await act(a, 'vote', { ballotId, choice: 'X' }, 400);
  const own = await act(a, 'vote', { ballotId, choice: 'A' });
  assert.equal(own.room.ballot.mine, 'A');
  const edited = await act(a, 'vote', { ballotId, choice: 'B' });
  assert.ok(edited.room.version > own.room.version);
  const guest = (await poll(b)).room;
  assert.equal(guest.ballot.mine, null);
  assert.equal(guest.game.seats[id].voted, true);
  assert.equal(guest.game.seats[id].choice, null);
  assert.equal(guest.game.seats[id].bank, null);
  assert.equal(guest.game.seats[id].score, null);
  assert.equal(guest.game.result, null);
  await act(b, 'vote', { ballotId, choice: 'B' });
  const end = await act(c, 'vote', { ballotId, choice: 'B' });
  assert.equal(end.room.game.stage, 'roundEnd');
  assert.equal(end.room.game.msLeft, 7000);
  assert.ok(Object.values(end.room.game.seats).every(p => p.choice === 'B'));
  assert.equal(end.room.game.seats[id].bank, null);
  await act(b, 'advance', { ballotId }, 403);
  await act(b, 'vote', { ballotId, choice: 'A' }, 409);
  const next = await act(a, 'advance', { ballotId });
  assert.equal(next.room.game.round, 2);
  assert.equal(next.room.game.stage, 'choosing');
  assert.equal(next.room.game.turn, 2);
  assert.notEqual(next.room.ballot.id, ballotId);
  assert.equal(next.room.ballot.mine, null);
  assert.ok(next.room.version > end.room.version);
  for (const action of ['vote', 'advance', 'reset']) {
    const stale = await act(a, action, { ballotId, choice: 'B' }, 409);
    assert.equal(stale.reason, 'STALE_BALLOT');
  }
  assert.equal((await poll(c)).room.version, next.room.version);
});

test('服务端按时推进，读档恢复暗选，已回营者不能跟进投票，轮次记录按身份返回', async t => {
  let clock = 200_000;
  const options = { dataDir: await temp(t), now: () => clock };
  const first = await classicTrio(t, options);
  const { a, b, c } = first;
  const ballotId = first.room.ballot.id;
  await first.act(a, 'vote', { ballotId, choice: 'B' });
  await first.stop();
  // Move a real treasure to the next draw in this fixture so a random repeated
  // hazard cannot terminate this round before we exercise a second decision.
  const path = join(options.dataDir, 'rooms.snapshot');
  const stored = JSON.parse(await readFile(path, 'utf8'));
  const { deck } = stored.rooms[0].game;
  const gemIndex = deck.findIndex(card => card.kind === 'treasure' && card.value === 11);
  assert.ok(gemIndex >= 0);
  deck.push(...deck.splice(gemIndex, 1));
  await writeFile(path, JSON.stringify(stored));
  const { act, poll, server, stop } = await serve(t, options);
  const rejoined = (await poll(a)).room;
  assert.deepEqual(rejoined.game.path, first.room.game.path);
  assert.equal(rejoined.ballot.mine, 'B');
  assert.equal((await poll(b)).room.game.seats[a.room.me].choice, null);
  await act(b, 'vote', { ballotId, choice: 'A' });
  const revealed = await act(c, 'vote', { ballotId, choice: 'A' });
  assert.equal(revealed.room.game.stage, 'revealed');
  assert.equal(revealed.room.game.msLeft, 3500);
  clock += 3499;
  server.sweep();
  assert.equal((await poll(c)).room.game.msLeft, 1);
  clock++;
  server.sweep();
  const second = (await poll(a)).room;
  assert.equal(second.game.turn, 2);
  assert.equal(second.game.path[1].share, 5);
  assert.equal(second.game.path[1].left, 1);
  assert.equal(second.game.seats[a.room.me].active, false);
  const args = { ballotId: second.ballot.id, choice: 'B' };
  assert.equal((await act(a, 'vote', args, 403)).reason, 'INACTIVE');
  await act(b, 'vote', args);
  const end = await act(c, 'vote', args);
  assert.equal(end.room.game.stage, 'roundEnd');
  for (const who of [a, b, c]) {
    const { room } = await poll(who);
    const report = room.game.rounds[0];
    assert.equal(report.gems, room.game.seats[who.room.me].secured);
    assert.deepEqual(report.relics, room.game.seats[who.room.me].artifacts);
    assert.equal(report.turns, 2);
    assert.ok(!('secured' in report));
  }
  clock += 6999;
  server.sweep();
  assert.equal((await poll(c)).room.game.msLeft, 1);
  clock++;
  server.sweep();
  const next = (await poll(c)).room;
  assert.equal(next.game.round, 2);
  assert.equal(next.game.turn, 3);
  assert.ok(Object.values(next.game.seats).every(p => p.active && !p.voted));
  await stop();
});

test('主动离席由电脑保留原座位，密钥失效，返回大厅移除替补', async t => {
  const { a, b, c, act, poll, room } = await classicTrio(t);
  const ballotId = room.ballot.id;
  await act(b, 'vote', { ballotId, choice: 'A' });
  await act(a, 'leave');
  await poll(a, null, 401);
  const next = (await poll(b)).room;
  assert.equal(next.hostId, b.room.me);
  assert.equal(next.players.length, 3);
  assert.ok(next.players.find(p => p.id === a.room.me).bot);
  assert.equal(next.game.seats[a.room.me].voted, true);
  assert.equal(next.game.seats[a.room.me].choice, null);
  const settled = await act(c, 'vote', { ballotId, choice: 'A' });
  assert.equal(settled.room.game.stage, 'revealed');
  const reset = await act(b, 'reset', { ballotId });
  assert.equal(reset.room.phase, 'lobby');
  assert.deepEqual(reset.room.players.map(p => p.id), [b.room.me, c.room.me]);
});

test('掉线宽限期结束才自动代选，原密钥仍可恢复真人座位', async t => {
  let clock = 300_000;
  const { a, b, c, act, poll, server, room } = await classicTrio(t, { now: () => clock });
  const ballotId = room.ballot.id;
  await act(b, 'vote', { ballotId, choice: 'A' });
  for (const delta of [30000, 30000, 29999]) {
    clock += delta;
    await poll(b);
    await poll(c);
    server.sweep();
  }
  const pending = (await poll(b)).room;
  assert.equal(pending.players[0].online, false);
  assert.equal(pending.game.seats[a.room.me].voted, false);
  assert.equal(pending.hostId, a.room.me);
  clock++;
  server.sweep();
  const next = (await poll(b)).room;
  assert.equal(next.hostId, b.room.me);
  assert.equal(next.game.seats[a.room.me].voted, true);
  assert.equal(next.game.seats[a.room.me].choice, null);
  const restored = (await poll(a)).room;
  assert.equal(restored.players[0].bot, false);
  assert.equal(restored.players[0].online, true);
  assert.ok(['A', 'B'].includes(restored.ballot.mine));
  await act(a, 'vote', { ballotId, choice: 'B' });
  const done = await act(c, 'vote', { ballotId, choice: 'B' });
  assert.equal(done.room.game.seats[a.room.me].choice, 'B');
});

test('五次全员同退后公开总分和并列胜者，不多翻一张牌', async t => {
  const { a, b, c, act, poll, room } = await classicTrio(t);
  let current = room, points = 0;
  for (let round = 1; round <= 5; round++) {
    const ballotId = current.ballot.id;
    assert.equal(current.game.round, round);
    assert.equal(current.game.path.length, 1);
    points += current.game.path[0].share || 0;
    for (const who of [a, b, c]) current = (await act(who, 'vote', { ballotId, choice: 'B' })).room;
    assert.equal(current.game.rounds.length, round);
    assert.equal(current.game.stage, round < 5 ? 'roundEnd' : 'finished');
    if (round < 5) current = (await act(a, 'advance', { ballotId })).room;
  }
  assert.equal(current.game.turn, 5);
  assert.equal(current.game.msLeft, null);
  assert.deepEqual(current.game.winners, [a.room.me, b.room.me, c.room.me]);
  for (const p of Object.values(current.game.seats)) {
    assert.equal(p.score, points);
    assert.equal(p.bank, points);
    assert.deepEqual(p.artifacts, []);
  }
  assert.deepEqual((await poll(a)).room.game.winners, current.game.winners);
  await act(a, 'advance', { ballotId: current.ballot.id }, 409);
  const lobby = (await act(a, 'reset')).room;
  assert.equal(lobby.phase, 'lobby');
  assert.ok(!lobby.game);
});

test('首页一键试玩直接发牌，真人加两位电脑，回大厅可再开一局', async t => {
  const { api, act, poll }=await serve(t);
  const host=await api('create',{name:'松露',practice:true});
  const { players, game, ballot }=host.room;
  assert.equal(players.length,3);
  assert.equal(game.total,31);
  assert.equal(game.path.length,1);
  for (const p of players.filter(p=>p.bot)){
    assert.ok(game.seats[p.id].voted);
    assert.equal(game.seats[p.id].choice,null);
  }
  await act(host,'reset',{ballotId:ballot.id});
  const next=await act(host,'start');
  assert.notEqual(next.room.ballot.id,ballot.id);
  await act(host,'vote',{choice:'A',ballotId:ballot.id},409);
  await act(host,'leave');
  await poll(host,null,404);
});
