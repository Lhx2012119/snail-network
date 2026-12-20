/**
 * Snail Network 后端（Node 内置模块，无第三方依赖）
 * 账号、好友关系、消息均由服务端 JSON 文件保存。
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PORT = Number(process.env.PORT || 8090);
const HOST = process.env.HOST || '0.0.0.0';
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 1000 * 60 * 60 * 24 * 7);

const UNIVERSAL_CODE = 'SNAIL-LU1250';
const ADMIN_CODE = 'SNAIL-ROOT';
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '000000';
const MAX_BODY = 64 * 1024;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const candidate = crypto.scryptSync(String(password), parts[0], 32);
  const expected = Buffer.from(parts[1], 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

function randomInvitePart() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const buf = new Uint32Array(8);
  crypto.webcrypto.getRandomValues(buf);
  let part = '';
  for (let i = 0; i < 8; i++) part += chars[buf[i] % chars.length];
  return `${part.slice(0, 4)}-${part.slice(4)}`;
}

function isValidCodeFormat(code) {
  return /^SNAIL-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code) || /^SNAIL-(ROOT|LU1250|0001)$/.test(code);
}

function seedDB() {
  const now = Date.now();
  return {
    counter: 2,
    accounts: {
      root: {
        id: 'root',
        inviteCode: ADMIN_CODE,
        passHash: hashPassword(DEFAULT_ADMIN_PASSWORD),
        myInvite: '',
        name: '管理员',
        role: 'admin',
        friends: [],
        parentId: null,
        createdAt: now
      }
    },
    invites: {
      'SNAIL-ROOT': { code: 'SNAIL-ROOT', ownerId: 'root', used: true, usedBy: 'root', role: 'admin', createdAt: now },
      'SNAIL-LU1250': { code: 'SNAIL-LU1250', ownerId: null, used: false, usedBy: null, universal: true, createdAt: now }
    },
    messages: {},
    sessions: {}
  };
}

function isValidDB(db) {
  return !!(db && db.accounts && db.invites && db.messages && db.sessions &&
    db.accounts.root && typeof db.accounts.root.passHash === 'string' && db.accounts.root.role === 'admin');
}

function loadDB() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (isValidDB(parsed)) {
      parsed.sessions = parsed.sessions || {};
      parsed.messages = parsed.messages || {};
      return parsed;
    }
  } catch (_) {}
  const fresh = seedDB();
  saveDB(fresh);
  return fresh;
}

function persistDB() { saveDB(db); }
function saveDB(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

let db = loadDB();

function nextInviteCode() {
  let code;
  do { code = 'SNAIL-' + randomInvitePart(); } while (db.invites[code]);
  return code;
}

function createInvite(ownerId) {
  const code = nextInviteCode();
  db.invites[code] = { code, ownerId, used: false, usedBy: null, createdAt: Date.now() };
  return code;
}

function publicAccount(account) {
  if (!account) return account;
  const { passHash, pass2, ...rest } = account;
  rest.friends = rest.friends || [];
  return rest;
}

function createSession(accountId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[token] = { accountId, createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS };
  persistDB();
  return token;
}

function getSessionAccount(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  const session = db.sessions[token];
  if (!session) return null;
  if (session.expiresAt < Date.now()) { delete db.sessions[token]; persistDB(); return null; }
  const account = db.accounts[session.accountId];
  return account ? { account, token } : null;
}

function destroySession(token) {
  if (token && db.sessions[token]) { delete db.sessions[token]; persistDB(); }
}

function checkInvite(code) {
  if (!isValidCodeFormat(code)) return { ok: false, reason: '邀请码格式不正确' };
  const inv = db.invites[code];
  if (!inv) return { ok: false, reason: '邀请码不存在' };
  if (inv.universal) return { ok: true, mode: 'universal', code, universal: true };
  if (inv.used) return { ok: true, mode: 'login', code };
  return { ok: true, mode: 'register', code };
}

function registerAccount(code, password, parentId, universal) {
  const uid = 'u_' + crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  const acc = {
    id: uid,
    inviteCode: code,
    passHash: hashPassword(password),
    myInvite: createInvite(uid),
    name: 'Snail ' + uid.slice(-4).toUpperCase(),
    role: 'user',
    friends: [],
    parentId: parentId || null,
    createdAt: Date.now()
  };
  db.accounts[uid] = acc;
  db.messages[uid] = {};
  return acc;
}

function verify(code, password, loginOnly) {
  if (!isValidCodeFormat(code)) return { ok: false, reason: '邀请码格式不正确' };
  if (!password || password.length < 4) return { ok: false, reason: '二级密码至少 4 位' };

  const inv = db.invites[code];
  if (!inv) return { ok: false, reason: '邀请码不存在' };

  if (inv.universal) {
    const found = Object.keys(db.accounts).map((k) => db.accounts[k])
      .find((a) => a.inviteCode === code && verifyPassword(password, a.passHash));
    if (found) {
      const token = createSession(found.id);
      return { ok: true, mode: 'login', account: publicAccount(found), universal: true, token };
    }
    if (loginOnly) return { ok: false, reason: '账号不存在或二级密码错误' };
    const acc = registerAccount(code, password, null, true);
    const token = createSession(acc.id);
    persistDB();
    return { ok: true, mode: 'register', account: publicAccount(acc), universal: true, token };
  }

  if (inv.used) {
    const existing = db.accounts[inv.usedBy];
    if (!existing) return { ok: false, reason: '账号数据异常' };
    if (!verifyPassword(password, existing.passHash)) return { ok: false, reason: '二级密码错误' };
    const token = createSession(existing.id);
    return { ok: true, mode: 'login', account: publicAccount(existing), token };
  }

  if (loginOnly) return { ok: false, reason: '该邀请码尚未注册，请选择注册' };

  const acc = registerAccount(code, password, inv.ownerId || null, false);
  inv.used = true;
  inv.usedBy = acc.id;
  const token = createSession(acc.id);
  persistDB();
  return { ok: true, mode: 'register', account: publicAccount(acc), token };
}

function friendPairId(a, b) { return [a, b].sort().join('|'); }

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; if (body.length > MAX_BODY) reject(new Error('body too large')); });
    req.on('end', () => { try { resolve(body ? JSON.parse(body) : {}); } catch (err) { reject(err); } });
    req.on('error', reject);
  });
}

function sendJSON(res, status, payload) {
  const data = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  });
  res.end(data);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
  rel = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(ROOT_DIR, rel);
  if (!filePath.startsWith(ROOT_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(filePath, (err, content) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not Found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  try {
    if (req.method === 'POST' && url.pathname === '/api/check-invite') {
      const body = await readBody(req);
      return sendJSON(res, 200, checkInvite(String(body.code || '').trim().toUpperCase()));
    }

    if (req.method === 'POST' && url.pathname === '/api/verify') {
      const body = await readBody(req);
      return sendJSON(res, 200, verify(String(body.code || '').trim().toUpperCase(), String(body.pass2 || ''), !!body.loginOnly));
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
      const accounts = Object.keys(db.accounts).map((k) => db.accounts[k])
        .filter((a) => a.id !== me.id).map(publicAccount);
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
      const friends = (me.friends || []).map((id) => db.accounts[id]).filter(Boolean).map(publicAccount);
      return sendJSON(res, 200, { ok: true, friends });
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
  console.log(`Snail Network server running at http://${HOST}:${PORT}`);
  console.log(`Static root: ${ROOT_DIR}`);
  console.log(`Data directory: ${DATA_DIR}`);
});
