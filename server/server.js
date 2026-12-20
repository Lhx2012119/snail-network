'use strict';
const http = require('http');
const crypto = require('crypto');
const lib = require('./lib');
const { readBody, sendJSON, serveStatic } = require('./http');

const {
  ROOT_DIR, PORT, HOST, db, persistDB,
  publicAccount, getSessionAccount, destroySession,
  checkInvite, verify, friendPairId
} = lib;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + HOST + ':' + PORT);
  try {
    if (req.method === 'POST' && url.pathname === '/api/check-invite') {
      const body = await readBody(req);
      return sendJSON(res, 200, checkInvite(String(body.code || '').trim().toUpperCase()));
    }

    if (req.method === 'POST' && url.pathname === '/api/verify') {
      const body = await readBody(req);
      return sendJSON(res, 200, verify(String(body.code || '').trim().toUpperCase(), String(body.pass2 || ''), !!body.loginOnly));
    }

    // 静态资源（页面、CSS、JS）对未登录用户开放，否则浏览器无法加载客户端。
    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
      return serveStatic(req, res, url.pathname);
    }

    const session = getSessionAccount(req);
    if (!session) return sendJSON(res, 401, { ok: false, reason: '未登录' });
    const me = session.account;

    if (req.method === 'GET' && url.pathname === '/api/me') {
      return sendJSON(res, 200, { ok: true, account: publicAccount(me) });
    }

    if (req.method === 'POST' && url.pathname === '/api/profile/name') {
      const body = await readBody(req);
      const name = String(body.name || '').trim().slice(0, 16);
      if (!name) return sendJSON(res, 400, { ok: false, reason: '名字不能为空' });
      me.name = name;
      persistDB();
      return sendJSON(res, 200, { ok: true, account: publicAccount(me) });
    }

    if (req.method === 'GET' && url.pathname === '/api/accounts') {
      const accounts = Object.keys(db.accounts).map(k => db.accounts[k])
        .filter(a => a.id !== me.id).map(publicAccount);
      return sendJSON(res, 200, { ok: true, accounts });
    }

    if (req.method === 'POST' && url.pathname === '/api/friends/add') {
      const body = await readBody(req);
      const friend = db.accounts[String(body.friendId || '')];
      if (!friend || friend.id === me.id) return sendJSON(res, 404, { ok: false, reason: '账号不存在' });
      if (!me.friends) me.friends = [];
      if (!friend.friends) friend.friends = [];
      if (me.friends.indexOf(friend.id) === -1) me.friends.push(friend.id);
      if (friend.friends.indexOf(me.id) === -1) friend.friends.push(me.id);
      persistDB();
      return sendJSON(res, 200, { ok: true, friend: publicAccount(friend) });
    }

    if (req.method === 'GET' && url.pathname === '/api/friends') {
      const friends = (me.friends || []).map(id => db.accounts[id]).filter(Boolean).map(publicAccount);
      return sendJSON(res, 200, { ok: true, friends });
    }

    if (req.method === 'GET' && url.pathname === '/api/invited') {
      const parentId = url.searchParams.get('parentId') || '';
      const accounts = Object.keys(db.accounts)
        .map(k => db.accounts[k])
        .filter(a => a.parentId === parentId)
        .map(publicAccount);
      return sendJSON(res, 200, { ok: true, accounts });
    }

    if (req.method === 'GET' && url.pathname === '/api/messages') {
      const peerId = url.searchParams.get('peerId') || '';
      if (!db.accounts[peerId]) return sendJSON(res, 404, { ok: false, reason: '聊天对象不存在' });
      const pair = friendPairId(me.id, peerId);
      const messages = (db.messages[pair] || []).slice();
      return sendJSON(res, 200, { ok: true, messages });
    }

    if (req.method === 'POST' && url.pathname === '/api/messages/send') {
      const body = await readBody(req);
      const peerId = String(body.peerId || '');
      const text = String(body.text || '').trim().slice(0, 1000);
      const peer = db.accounts[peerId];
      if (!peer || peerId === me.id) return sendJSON(res, 404, { ok: false, reason: '聊天对象不存在' });
      if (!text) return sendJSON(res, 400, { ok: false, reason: '消息不能为空' });
      const pair = friendPairId(me.id, peerId);
      if (!db.messages[pair]) db.messages[pair] = [];
      const message = { id: crypto.randomUUID(), from: me.id, to: peerId, text, createdAt: Date.now() };
      db.messages[pair].push(message);
      persistDB();
      return sendJSON(res, 200, { ok: true, message });
    }

    if (req.method === 'POST' && url.pathname === '/api/logout') {
      destroySession(session.token);
      return sendJSON(res, 200, { ok: true });
    }

    if (req.method === 'GET') return serveStatic(req, res, url.pathname);
    sendJSON(res, 405, { ok: false, reason: 'Method Not Allowed' });
  } catch (err) {
    sendJSON(res, 500, { ok: false, reason: err.message || 'Server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log('Snail Network server running at http://' + HOST + ':' + PORT);
  console.log('Static root: ' + ROOT_DIR);
  console.log('Data directory: ' + lib.DATA_DIR);
});
