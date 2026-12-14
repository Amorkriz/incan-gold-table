import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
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
    create: (name = '阿云') => api('create', { name }),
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
  const auto = await act(a, 'newBallot');
  assert.equal(auto.room.ballot.revealed, true);
  assert.deepEqual(auto.room.players.map(p => p.voted), [false, false, true]);
  await act(a, 'participate', { target: a.room.me, active: true });
  await act(a, 'participate', { target, active: true });
  const next = await act(a, 'newBallot');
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
  await act(a, 'start');
  await act(b, 'score', { target, delta: 3 }, 403);
  for (const delta of [1.5, '5', -1, 100000]) await act(a, 'score', { target, delta }, 400);
  await act(a, 'score', { target, delta: 12 });
  await act(a, 'score', { target, delta: -2 });
  await act(a, 'newBallot');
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
