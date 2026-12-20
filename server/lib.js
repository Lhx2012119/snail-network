'use strict';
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

function hashPassword(p) {
  const s = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(String(p), s, 32).toString('hex');
  return s + ':' + h;
}

function verifyPassword(p, st) {
  if (!st || typeof st !== 'string') return false;
  const parts = st.split(':');
  if (parts.length !== 2) return false;
  const c = crypto.scryptSync(String(p), parts[0], 32);
  const e = Buffer.from(parts[1], 'hex');
  return c.length === e.length && crypto.timingSafeEqual(c, e);
}

function randomInvitePart() {
  const ch = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const b = new Uint32Array(8);
  crypto.webcrypto.getRandomValues(b);
  let p = '';
  for (let i = 0; i < 8; i++) p += ch[b[i] % ch.length];
  return p.slice(0, 4) + '-' + p.slice(4);
}

function isValidCodeFormat(code) {
  if (code === 'SNAIL-ROOT' || code === 'SNAIL-LU1250' || code === 'SNAIL-0001') return true;
  const parts = code.split('-');
  if (parts.length !== 3 || parts[0] !== 'SNAIL') return false;
  return parts[1].length === 4 && parts[2].length === 4;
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
    const p = JSON.parse(raw);
    if (isValidDB(p)) {
      p.sessions = p.sessions || {};
      p.messages = p.messages || {};
      return p;
    }
  } catch (_) {}
  const f = seedDB();
  saveDB(f);
  return f;
}

function persistDB() { saveDB(db); }
function saveDB(d) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(d, null, 2), 'utf-8');
}

let db = loadDB();

function nextInviteCode() {
  let c;
  do { c = 'SNAIL-' + randomInvitePart(); } while (db.invites[c]);
  return c;
}

function createInvite(ownerId) {
  const c = nextInviteCode();
  db.invites[c] = { code: c, ownerId, used: false, usedBy: null, createdAt: Date.now() };
  return c;
}

function publicAccount(a) {
  if (!a) return a;
  const { passHash, pass2, ...rest } = a;
  rest.friends = rest.friends || [];
  return rest;
}

function createSession(uid) {
  const t = crypto.randomBytes(32).toString('hex');
  db.sessions[t] = { accountId: uid, createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS };
  persistDB();
  return t;
}

function getSessionAccount(req) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!t) return null;
  const s = db.sessions[t];
  if (!s) return null;
  if (s.expiresAt < Date.now()) { delete db.sessions[t]; persistDB(); return null; }
  const a = db.accounts[s.accountId];
  return a ? { account: a, token: t } : null;
}

function destroySession(t) {
  if (t && db.sessions[t]) { delete db.sessions[t]; persistDB(); }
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
    const found = Object.keys(db.accounts).map(k => db.accounts[k])
      .find(a => a.inviteCode === code && verifyPassword(password, a.passHash));
    if (found) {
      const t = createSession(found.id);
      return { ok: true, mode: 'login', account: publicAccount(found), universal: true, token: t };
    }
    if (loginOnly) return { ok: false, reason: '账号不存在或二级密码错误' };
    const acc = registerAccount(code, password, null, true);
    const t = createSession(acc.id);
    persistDB();
    return { ok: true, mode: 'register', account: publicAccount(acc), universal: true, token: t };
  }
  if (inv.used) {
    const ex = db.accounts[inv.usedBy];
    if (!ex) return { ok: false, reason: '账号数据异常' };
    if (!verifyPassword(password, ex.passHash)) return { ok: false, reason: '二级密码错误' };
    const t = createSession(ex.id);
    return { ok: true, mode: 'login', account: publicAccount(ex), token: t };
  }
  if (loginOnly) return { ok: false, reason: '该邀请码尚未注册，请选择注册' };
  const acc = registerAccount(code, password, inv.ownerId || null, false);
  inv.used = true;
  inv.usedBy = acc.id;
  const t = createSession(acc.id);
  persistDB();
  return { ok: true, mode: 'register', account: publicAccount(acc), token: t };
}

function friendPairId(a, b) { return [a, b].sort().join('|'); }

module.exports = {
  ROOT_DIR, DATA_DIR, DB_FILE, PORT, HOST, SESSION_TTL_MS, MAX_BODY,
  db, persistDB, saveDB,
  hashPassword, verifyPassword, randomInvitePart, isValidCodeFormat,
  publicAccount, createSession, getSessionAccount, destroySession,
  checkInvite, registerAccount, verify, friendPairId
};
