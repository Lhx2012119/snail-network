(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };

  /* ==========================================================
     后端接口（账号与邀请码由 server/server.js 提供）
     ========================================================== */
  var UNIVERSAL_CODE = 'SNAIL-LU1250';
  var ADMIN_CODE = 'SNAIL-ROOT';

  var sessionToken = null;

  function authHeaders() {
    var headers = { 'Content-Type': 'application/json' };
    if (sessionToken) headers.Authorization = 'Bearer ' + sessionToken;
    return headers;
  }

  function handleAuthFailure() {
    sessionToken = null;
    currentAccount = null;
    stopPolling();
    chats = {};
    activeChatId = null;
    mainScreen.classList.add('hidden');
    inviteScreen.classList.remove('hidden');
    inviteInput.value = '';
    inviteError.textContent = '';
    closeSheet('#profileSheet');
    closeSheet('#sheetWrap');
    closeSheet('#addFriendSheet');
  }

  function apiRequest(path, body) {
    return fetch(path, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(body || {})
    }).then(function (res) {
      if (res.status === 401) { handleAuthFailure(); throw new Error('未登录'); }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  function apiGet(path) {
    return fetch(path, { headers: authHeaders() }).then(function (res) {
      if (res.status === 401) { handleAuthFailure(); throw new Error('未登录'); }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  function apiCheckInvite(code) {
    return apiRequest('/api/check-invite', { code: code });
  }

  function apiVerify(code, pass2, loginOnly) {
    return apiRequest('/api/verify', { code: code, pass2: pass2, loginOnly: !!loginOnly });
  }

  function apiMe() { return apiGet('/api/me'); }
  function apiAccounts() { return apiGet('/api/accounts'); }
  function apiFriends() { return apiGet('/api/friends'); }
  function apiAddFriend(friendId) { return apiRequest('/api/friends/add', { friendId: friendId }); }
  function apiMessages(peerId) { return apiGet('/api/messages?peerId=' + encodeURIComponent(peerId)); }
  function apiSendMessage(peerId, text) { return apiRequest('/api/messages/send', { peerId: peerId, text: text }); }

  /* ==========================================================
     设置
     ========================================================== */
  var DEFAULTS = { theme: 'dark', motion: 'full', font: '1', time: 'on' };
  var settings = {
    theme: DEFAULTS.theme, motion: DEFAULTS.motion,
    font: DEFAULTS.font, time: DEFAULTS.time
  };

  try {
    settings.theme  = localStorage.getItem('sn.theme')  || DEFAULTS.theme;
    settings.motion = localStorage.getItem('sn.motion') || DEFAULTS.motion;
    settings.font   = localStorage.getItem('sn.font')   || DEFAULTS.font;
    settings.time   = localStorage.getItem('sn.time')   || DEFAULTS.time;
  } catch (e) {}

  var mql = window.matchMedia('(prefers-color-scheme: light)');

  function resolveTheme(pref) {
    if (pref === 'auto') return mql.matches ? 'light' : 'dark';
    return pref;
  }

  function applyTheme() {
    var t = resolveTheme(settings.theme);
    document.documentElement.dataset.theme = t;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'light' ? '#F2F2F7' : '#000000');
  }

  function applyMotion() { document.documentElement.dataset.motion = settings.motion; }
  function applyFont() { document.documentElement.style.setProperty('--fs', settings.font); }
  function applyTime() { document.documentElement.dataset.time = settings.time; }
  function savePref(key, val) { try { localStorage.setItem('sn.' + key, val); } catch (e) {} }

  if (mql.addEventListener) {
    mql.addEventListener('change', function () {
      if (settings.theme === 'auto') applyTheme();
    });
  } else if (mql.addListener) {
    mql.addListener(function () {
      if (settings.theme === 'auto') applyTheme();
    });
  }

  /* ==========================================================
     工具
     ========================================================== */
  function esc(t) {
    return String(t)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function fmtTime(ts) {
    var d = new Date(ts);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function fmtDate(ts) {
    var d = new Date(ts);
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  var toastEl = $('#toast');
  var toastTimer = null;

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1600);
  }

  /* ==========================================================
     运行时状态
     ========================================================== */
  var currentAccount = null;
  var chats = {};
  var activeChatId = null;
  var pendingInvite = null;
  var pendingMode = null;
  var pendingUniversal = false;
  var pendingLoginOnly = false;

  var splash = $('#splash');
  var app = $('#app');
  var inviteScreen = $('#inviteScreen');
  var mainScreen = $('#mainScreen');
  var chatApp = $('#chatApp');
  var inviteInput = $('#inviteInput');
  var inviteError = $('#inviteError');
  var enterBtn = $('#enterBtn');

  var passModal = $('#passModal');
  var passBadge = $('#passBadge');
  var passTitle = $('#passTitle');
  var passDesc = $('#passDesc');
  var passInput = $('#passInput');
  var passError = $('#passError');
  var passOk = $('#passOk');
  var passCancel = $('#passCancel');

  var chatList = $('#chatList');
  var chatWith = $('#chatWith');
  var chatStatus = $('#chatStatus');
  var messagesEl = $('#messages');
  var messageInput = $('#messageInput');
  var messageForm = $('#messageForm');
  var sendBtn = $('#sendBtn');
  var backToList = $('#backToList');
  var searchInput = $('#searchInput');

  var profileSheet = $('#profileSheet');
  var myAvatar = $('#myAvatar');
  var myName = $('#myName');
  var myRole = $('#myRole');
  var myId = $('#myId');
  var myInviteCode = $('#myInviteCode');
  var copyInviteBtn = $('#copyInviteBtn');
  var invitedList = $('#invitedList');
  var logoutBtn = $('#logoutBtn');
  var profileClose = $('#profileClose');
  var profileBtn = $('#profileBtn');

  var sheetWrap = $('#sheetWrap');
  var settingsBtn = $('#settingsBtn');

  var addFriendBtn = $('#addFriendBtn');
  var addFriendSheet = $('#addFriendSheet');
  var addFriendList = $('#addFriendList');
  var addFriendClose = $('#addFriendClose');

  var pollTimer = null;
  var pollTick = 0;
  var friendList = [];
  var verifyGeneration = 0;

  /* ==========================================================
     设置面板交互
     ========================================================== */
  function syncSeg(key) {
    var seg = document.querySelector('.seg[data-key="' + key + '"]');
    if (!seg) return;
    var val = settings[key];
    var btns = seg.querySelectorAll('button[data-val]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].dataset.val === val);
    }
    var active = seg.querySelector('button.on');
    var thumb = seg.querySelector('.seg-thumb');
    if (active && thumb) {
      thumb.style.width = active.offsetWidth + 'px';
      thumb.style.transform = 'translateX(' + active.offsetLeft + 'px)';
    }
  }

  function syncSwitches() {
    var sws = document.querySelectorAll('.switch');
    for (var i = 0; i < sws.length; i++) {
      sws[i].setAttribute('aria-checked', settings[sws[i].dataset.key] === 'on' ? 'true' : 'false');
    }
  }

  function syncAll() {
    requestAnimationFrame(function () {
      syncSeg('theme'); syncSeg('motion'); syncSeg('font'); syncSwitches();
    });
  }

  var segs = document.querySelectorAll('.seg');
  for (var s = 0; s < segs.length; s++) {
    (function (seg) {
      seg.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-val]');
        if (!btn) return;
        var key = seg.dataset.key;
        settings[key] = btn.dataset.val;
        savePref(key, settings[key]);
        if (key === 'theme') applyTheme();
        if (key === 'motion') applyMotion();
        if (key === 'font') applyFont();
        syncSeg(key);
      });
    })(segs[s]);
  }

  var switches = document.querySelectorAll('.switch');
  for (var w = 0; w < switches.length; w++) {
    (function (sw) {
      sw.addEventListener('click', function () {
        var key = sw.dataset.key;
        settings[key] = settings[key] === 'on' ? 'off' : 'on';
        savePref(key, settings[key]);
        if (key === 'time') applyTime();
        syncSwitches();
      });
    })(switches[w]);
  }

  function openSheet(id) { $(id).classList.add('open'); syncAll(); }
  function closeSheet(id) { $(id).classList.remove('open'); }

  settingsBtn.addEventListener('click', function () { openSheet('#sheetWrap'); });
  $('#sheetDone').addEventListener('click', function () { closeSheet('#sheetWrap'); });

  document.querySelectorAll('.sheet-backdrop').forEach(function (bd) {
    bd.addEventListener('click', function () {
      var target = bd.dataset.close;
      if (target) closeSheet('#' + target);
    });
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      closeSheet('#sheetWrap');
      closeSheet('#profileSheet');
      closeSheet('#addFriendSheet');
      closePassModal();
    }
  });

  /* ==========================================================
     邀请码 → 二级密码 → 聊天
     ========================================================== */
  function onEnter() {
    var code = inviteInput.value.trim().toUpperCase();
    if (!code) {
      inviteError.textContent = '请输入邀请码';
      inviteInput.focus();
      return;
    }

    inviteError.textContent = '';
    enterBtn.disabled = true;
    enterBtn.textContent = '验证中…';

    apiCheckInvite(code).then(function (res) {
      enterBtn.disabled = false;
      enterBtn.textContent = '继续';

      if (!res.ok) {
        inviteError.textContent = res.reason;
        return;
      }

      pendingInvite = code;
      pendingMode = res.mode;
      pendingUniversal = !!res.universal;
      openPassModal(res.mode, res.universal);
    }).catch(function () {
      enterBtn.disabled = false;
      enterBtn.textContent = '继续';
      inviteError.textContent = '验证失败，请重试';
    });
  }

  function openPassModal(mode, universal) {
    if (universal) {
      passBadge.classList.remove('hidden');
      passTitle.textContent = '输入二级密码';
      passDesc.textContent = '同一个二级密码对应同一个账号。输入后会自动登录或创建普通账号。';
    } else if (mode === 'register') {
      passBadge.classList.add('hidden');
      passTitle.textContent = '创建新账号';
      passDesc.textContent = '该邀请码尚未使用，设置二级密码后创建账号（至少 4 位）';
    } else {
      passBadge.classList.add('hidden');
      passTitle.textContent = '输入二级密码';
      passDesc.textContent = '请输入该邀请码对应的二级密码';
    }

    passInput.value = '';
    passError.textContent = '';
    passModal.classList.add('open');
    setTimeout(function () { passInput.focus(); }, 120);
  }

  function closePassModal() {
    verifyGeneration++;
    passModal.classList.remove('open');
    pendingInvite = null;
    pendingMode = null;
    pendingUniversal = false;
    pendingLoginOnly = false;
  }

  function submitPass() {
    var pass2 = passInput.value.trim();
    if (!pass2) {
      passError.textContent = '请输入二级密码';
      return;
    }
    if (!pendingInvite) {
      passError.textContent = '请先验证邀请码';
      return;
    }

    passOk.disabled = true;
    passOk.textContent = '核验中…';

    var generation = ++verifyGeneration;
    apiVerify(pendingInvite, pass2, pendingLoginOnly).then(function (res) {
      if (generation !== verifyGeneration) return;
      passOk.disabled = false;
      passOk.textContent = '确认';

      if (!res.ok) {
        passError.textContent = res.reason;
        passInput.select();
        return;
      }

      sessionToken = res.token || null;
      currentAccount = res.account;
      closePassModal();
      enterChat(res.mode, res.universal);
    }).catch(function () {
      if (generation !== verifyGeneration) return;
      passOk.disabled = false;
      passOk.textContent = '确认';
      passError.textContent = '核验失败，请重试';
    });
  }

  function enterChat(mode, universal) {
    inviteScreen.classList.add('hidden');
    mainScreen.classList.remove('hidden');

    chatApp.dataset.view = 'list';
    renderProfile();
    loadFriends();
    startPolling();

    if (mode === 'login') {
      showToast(universal ? '已登录你的账号' : '欢迎回来');
    } else {
      showToast(universal ? '普通账号已创建' : '账号已创建，欢迎加入');
    }
  }

  /* ==========================================================
     聊天（服务端好友 + 消息）
     ========================================================== */
  function normalizeMessage(m) {
    return {
      id: m.id,
      from: m.from === currentAccount.id ? 'me' : 'other',
      text: m.text,
      time: fmtTime(m.createdAt)
    };
  }

  function buildChat(friend) {
    return {
      id: friend.id,
      name: friend.name || '好友',
      avatar: (friend.name || '?').trim().charAt(0).toUpperCase(),
      status: friend.role === 'admin' ? '管理员' : '好友',
      messages: []
    };
  }

  function loadFriends() {
    if (!currentAccount) return Promise.resolve();
    return apiFriends().then(function (data) {
      friendList = data.friends || [];
      var next = {};
      friendList.forEach(function (f) {
        var existing = chats[f.id];
        var c = existing || buildChat(f);
        c.name = f.name || c.name;
        c.avatar = (f.name || c.name || '?').trim().charAt(0).toUpperCase();
        c.status = f.role === 'admin' ? '管理员' : '好友';
        next[f.id] = c;
      });
      chats = next;

      if (activeChatId && !chats[activeChatId]) activeChatId = null;

      var jobs = friendList.map(function (f) {
        return apiMessages(f.id).then(function (d) {
          var c = chats[f.id];
          if (c) c.messages = (d.messages || []).map(normalizeMessage);
        }).catch(function () {});
      });
      return Promise.all(jobs);
    }).then(function () {
      renderChatList();
      if (activeChatId && chats[activeChatId]) renderMessages();
    }).catch(function () {
      renderChatList();
    });
  }

  function renderChatList() {
    var keyword = (searchInput.value || '').trim().toLowerCase();
    var ids = Object.keys(chats).filter(function (id) {
      var c = chats[id];
      return !keyword || c.name.toLowerCase().indexOf(keyword) !== -1 ||
        (c.messages.length && c.messages[c.messages.length - 1].text.toLowerCase().indexOf(keyword) !== -1);
    });

    if (ids.length === 0) {
      if (keyword) {
        chatList.innerHTML = '<div class="empty"><em>🔍</em>没有找到相关聊天</div>';
      } else {
        chatList.innerHTML =
          '<div class="empty" style="padding:24px 16px;text-align:center">' +
            '<div style="margin-bottom:10px">还没有好友</div>' +
            '<button id="emptyAddFriend" class="btn primary" type="button">添加好友</button>' +
          '</div>';
        var emptyBtn = $('#emptyAddFriend');
        if (emptyBtn) emptyBtn.addEventListener('click', openAddFriend);
      }
      return;
    }

    var html = '';
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var c = chats[id];
      var last = c.messages.length ? c.messages[c.messages.length - 1] : null;
      html +=
        '<button class="chat-item' + (id === activeChatId ? ' active' : '') +
        '" data-id="' + esc(id) + '" type="button">' +
          '<span class="avatar">' + esc(c.avatar) + '</span>' +
          '<span class="chat-info">' +
            '<span class="chat-top">' +
              '<span class="chat-name">' + esc(c.name) + '</span>' +
              '<span class="chat-time">' + (last ? esc(last.time) : '') + '</span>' +
            '</span>' +
            '<span class="chat-preview">' + (last ? esc(last.text) : '暂无消息') + '</span>' +
          '</span>' +
        '</button>';
    }
    chatList.innerHTML = html;

    var items = chatList.querySelectorAll('.chat-item');
    for (var j = 0; j < items.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () { openChat(btn.dataset.id); });
      })(items[j]);
    }
  }

  function renderMessages() {
    var c = chats[activeChatId];
    if (!c) {
      messagesEl.innerHTML = '<div class="empty" style="margin:auto"><em>💬</em>选择一个聊天开始</div>';
      return;
    }
    if (!c.messages.length) {
      messagesEl.innerHTML = '<div class="empty" style="margin:auto"><em>👋</em>打个招呼吧</div>';
      return;
    }
    var html = '';
    for (var i = 0; i < c.messages.length; i++) {
      var m = c.messages[i];
      html +=
        '<div class="msg ' + (m.from === 'me' ? 'me' : 'other') + '">' +
          '<span>' + esc(m.text) + '</span>' +
          '<span class="time">' + esc(m.time || '') + '</span>' +
        '</div>';
    }
    messagesEl.innerHTML = html;
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function openChat(id) {
    var c = chats[id];
    if (!c) return;
    activeChatId = id;
    chatWith.textContent = c.name;
    chatStatus.textContent = c.status || '好友';
    renderChatList();
    renderMessages();
    chatApp.dataset.view = 'chat';
    refreshActiveChat();
  }

  /* 发送消息：按钮 + 回车双入口，统一走这里 */
  function sendMessage() {
    var text = messageInput.value.trim();
    if (!text) return;

    var c = chats[activeChatId];
    if (!c) {
      showToast('请先添加好友并选择聊天');
      return;
    }

    var peerId = activeChatId;
    messageInput.value = '';
    apiSendMessage(peerId, text).then(function (res) {
      if (!res.ok) {
        messageInput.value = text;
        showToast(res.reason || '发送失败，请重试');
        return;
      }
      var msg = normalizeMessage(res.message);
      c.messages.push(msg);
      renderMessages();
      renderChatList();
    }).catch(function () {
      messageInput.value = text;
      showToast('发送失败，请重试');
    });
  }

  /* 轮询：当前聊天每 3 秒拉取，好友列表每 9 秒刷新 */
  function refreshActiveChat() {
    if (!activeChatId || !chats[activeChatId]) return;
    var peerId = activeChatId;
    apiMessages(peerId).then(function (d) {
      if (activeChatId !== peerId) return;
      var c = chats[peerId];
      if (!c) return;
      var incoming = (d.messages || []).map(normalizeMessage);
      var changed = incoming.length !== c.messages.length ||
        (incoming.length && c.messages.length &&
          incoming[incoming.length - 1].id !== c.messages[c.messages.length - 1].id);
      if (changed) {
        c.messages = incoming;
        renderMessages();
        renderChatList();
      }
    }).catch(function () {});
  }

  function startPolling() {
    stopPolling();
    pollTick = 0;
    pollTimer = setInterval(function () {
      pollTick++;
      refreshActiveChat();
      if (pollTick % 3 === 0) loadFriends();
    }, 3000);
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  /* ==========================================================
     添加好友
     ========================================================== */
  function openAddFriend() {
    openSheet('#addFriendSheet');
    addFriendList.innerHTML = '<div class="row"><span class="row-label" style="color:var(--text-2);font-size:13px">加载中…</span></div>';
    apiAccounts().then(function (data) {
      var accounts = data.accounts || [];
      var friendIds = {};
      friendList.forEach(function (f) { friendIds[f.id] = true; });
      if (!accounts.length) {
        addFriendList.innerHTML = '<div class="row"><span class="row-label" style="color:var(--text-2);font-size:13px">暂无其他账号</span></div>';
        return;
      }
      addFriendList.innerHTML = accounts.map(function (a) {
        var added = !!friendIds[a.id];
        var avatar = (a.name || '?').trim().charAt(0).toUpperCase();
        return '<div class="row friend-row">' +
          '<span class="avatar">' + esc(avatar) + '</span>' +
          '<span class="friend-meta">' +
            '<span class="friend-name">' + esc(a.name) + '</span>' +
            '<span class="friend-sub">' + esc(a.role === 'admin' ? '管理员' : '普通账号') + '</span>' +
          '</span>' +
          (added
            ? '<button class="btn added" type="button" disabled>已添加</button>'
            : '<button class="btn primary add-friend-btn" data-id="' + esc(a.id) + '" type="button">添加</button>') +
        '</div>';
      }).join('');

      addFriendList.querySelectorAll('.add-friend-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.dataset.id;
          btn.disabled = true;
          btn.textContent = '添加中…';
          apiAddFriend(id).then(function (res) {
            if (!res.ok) {
              btn.disabled = false;
              btn.textContent = '添加';
              showToast(res.reason || '添加失败');
              return;
            }
            btn.outerHTML = '<button class="btn added" type="button" disabled>已添加</button>';
            loadFriends();
          }).catch(function () {
            btn.disabled = false;
            btn.textContent = '添加';
            showToast('添加失败，请重试');
          });
        });
      });
    }).catch(function () {
      addFriendList.innerHTML = '<div class="row"><span class="row-label" style="color:var(--text-2);font-size:13px">账号列表加载失败</span></div>';
    });
  }

  /* ==========================================================
     我的账号
     ========================================================== */
  function renderProfile() {
    if (!currentAccount) return;

    var isAdmin = currentAccount.role === 'admin';
    myAvatar.textContent = currentAccount.name.slice(0, 1).toUpperCase();
    myName.textContent = currentAccount.name;
    myRole.textContent = isAdmin ? '管理员' : '普通';
    myRole.className = 'role-pill ' + (isAdmin ? 'admin' : 'user');
    myId.textContent = '账号已登录';
    myInviteCode.textContent = currentAccount.myInvite || '—';

    apiFriends().then(function (data) {
      var friends = data.friends || [];
      if (!friends.length) {
        invitedList.innerHTML = '<div class="row"><span class="row-label" style="color:var(--text-2);font-size:13px">还没有好友，点击右上角添加</span></div>';
        return;
      }
      invitedList.innerHTML = friends.map(function (a) {
        return '<div class="row">' +
          '<span class="row-label">' + esc(a.name) + '</span>' +
          '<span class="chat-time">' + esc(a.role === 'admin' ? '管理员' : '好友') + '</span>' +
        '</div>';
      }).join('');
    }).catch(function () {
      invitedList.innerHTML = '<div class="row"><span class="row-label" style="color:var(--text-2);font-size:13px">好友列表加载失败</span></div>';
    });
  }

  function copyInvite() {
    var code = currentAccount ? currentAccount.myInvite : '';
    if (!code) return;
    function done() { showToast('邀请码已复制'); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = code;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); }
      catch (err) { showToast('复制失败，请手动复制'); }
      ta.remove();
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(code).then(done).catch(fallback);
    } else {
      fallback();
    }
  }

  function logout() {
    stopPolling();
    if (sessionToken) {
      fetch('/api/logout', {
        method: 'POST',
        headers: authHeaders()
      }).catch(function () {});
    }
    sessionToken = null;
    currentAccount = null;
    chats = {};
    friendList = [];
    activeChatId = null;
    mainScreen.classList.add('hidden');
    inviteScreen.classList.remove('hidden');
    inviteInput.value = '';
    inviteError.textContent = '';
    closeSheet('#profileSheet');
    closeSheet('#sheetWrap');
    closeSheet('#addFriendSheet');
    showToast('已退出账号');
  }

  /* ==========================================================
     事件绑定
     ========================================================== */
  enterBtn.addEventListener('click', onEnter);
  inviteInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') onEnter();
  });

  passOk.addEventListener('click', submitPass);
  passCancel.addEventListener('click', closePassModal);
  passInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') submitPass();
  });

  /* 发送：按钮 click + 输入框 Enter + form submit 三保险 */
  sendBtn.addEventListener('click', function (e) {
    e.preventDefault();
    sendMessage();
  });

  messageInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      sendMessage();
    }
  });

  messageForm.addEventListener('submit', function (e) {
    e.preventDefault();
    sendMessage();
  });

  searchInput.addEventListener('input', renderChatList);

  profileBtn.addEventListener('click', function () {
    renderProfile();
    openSheet('#profileSheet');
  });
  profileClose.addEventListener('click', function () { closeSheet('#profileSheet'); });
  copyInviteBtn.addEventListener('click', copyInvite);
  logoutBtn.addEventListener('click', logout);

  addFriendBtn.addEventListener('click', openAddFriend);
  addFriendClose.addEventListener('click', function () { closeSheet('#addFriendSheet'); });

  backToList.addEventListener('click', function () {
    chatApp.dataset.view = 'list';
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      stopPolling();
    } else if (currentAccount) {
      startPolling();
      refreshActiveChat();
    }
  });

  /* ==========================================================
     启动
     ========================================================== */
  function boot() {
    applyTheme();
    applyMotion();
    applyFont();
    applyTime();
    syncAll();

    setTimeout(function () {
      splash.classList.add('hidden');
      app.classList.add('show');
    }, 1700);
  }

  if (document.readyState === 'complete') boot();
  else window.addEventListener('load', boot);

  window.addEventListener('resize', function () {
    if (sheetWrap.classList.contains('open')) syncAll();
  });
})();
