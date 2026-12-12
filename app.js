/* ==========================================================================
   app.js — 한바울 메신저 화면 동작
   데이터 읽기·쓰기는 전부 Core.readJSON / Core.modifyJSON 으로만 (core.js)
   콘솔에 대화 내용·토큰·열쇠를 찍지 않는다.
   ========================================================================== */
(function () {
  'use strict';

  var STORE = 'data/chat.json', CONFIG = 'data/config.json';
  var FALLBACK = function () { return { chat: [], letters: {}, memory: { summary: '', upto: '' } }; };
  var DEF = {
    ai_name: '한바울', user_name: '내 세상', timezone: 'Asia/Seoul', prompt: {},
    models: { main: [], light: [] }, think: { chat: 'high', letter: 'high' },
    temperature: 0.95, max_bubbles: 4, one_sentence: false, max_chat_replies_per_day: 60,
    max_letter_replies: 5, memory_every: 40, memory_chars: 600, history: 30, history_days: 3,
    sun_hours: 6
  };
  var PROMPTS = [
    ['character', '캐릭터 프롬프트', '성격·관계·말투·배경 등 전부 통째로', '', true],
    ['user', '나에 대해', '{ai}이(가) 알아야 할 내 정보 (선택)', ''],
    ['examples', '말투 예시', '이런 식으로 말해 줬으면 하는 예시 (선택)', ''],
    ['rules', '절대 규칙', '절대 하면 안 되는 것 (선택)', ''],
    ['chat', '메시지 쓰는 법', '메신저 답장을 어떻게 쓸지', '짧은 말풍선 1~3개. 메신저처럼 자연스럽게.'],
    ['letter', '편지 쓰는 법', '하루 한 통 편지를 어떻게 쓸지', '손편지. 500~900자. 오늘 나눈 이야기를 떠올리며.'],
    ['sun', '선톡 쓰는 법', '한동안 말이 없을 때 {ai}이(가) 먼저 말 거는 방법', '{user}이(가) 한동안 말이 없었어. 네가 먼저 메신저로 말을 걸어. 짧은 말풍선 1~3개. 지금 시각과 마지막 대화를 자연스럽게 이어서.'],
    ['reply', '답글 쓰는 법', '편지에 단 내 답장에 어떻게 답할지', '짧은 추신. 2~5문장.'],
    ['photo', '사진 규칙', "{ai}이(가) 가끔 (사진: 설명) 카드를 보내는 규칙. 아예 안 보내게 하려면 '사진은 보내지 마.'", '아주 가끔, 상황에 어울릴 때만 (사진: 짧은 설명) 형식으로 사진을 보낼 수 있어.']
  ];
  var OOC_RE = /\*\s*OOC\s*[:：][\s\S]*?\*/gi;
  var PHOTO_RE = /^\(\s*사진\s*[:：]\s*([^()]+?)\s*\)$/;
  var TOUCH = matchMedia('(pointer: coarse)').matches;

  var S = {
    cfg: {}, store: FALLBACK(), ready: false,
    pending: {},            // 저장 중인 내 메시지 (id → 메시지)
    sending: 0, running: false, again: false, timer: null,
    failed: {},             // 다시 요청 버튼을 띄울 내 메시지 id
    shown: 200, tab: 'chat', letterBusy: false, openLetter: null, letterRunning: {},
    snap: null, photoPending: null, bgPending: null
  };

  // ---------------------------------------------------------------- 작은 도구
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function linkify(h) { return h.replace(/(https?:\/\/[^\s<]+[^\s<.,!?)\]'"])/g, '<a href="$1" target="_blank" rel="noopener">$1</a>'); }
  function stamp(d) {   // 2026-11-28T20:00:05+09:00
    d = d || new Date();
    var p = function (n) { return String(Math.abs(n)).padStart(2, '0'); }, o = -d.getTimezoneOffset();
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
      + (o >= 0 ? '+' : '-') + p(Math.trunc(o / 60)) + ':' + p(o % 60);
  }
  var uid = function (pre) { return pre + Date.now().toString(16) + Math.random().toString(16).slice(2, 6); };
  function stripOOC(t) { return String(t || '').replace(OOC_RE, ' ').replace(/[ \t]{2,}/g, ' ').trim(); }
  function hm(at) { var h = +at.slice(11, 13), m = at.slice(14, 16); return (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + m; }
  function dayLabel(day) {
    var a = day.split('-').map(Number);
    return a[0] + '년 ' + a[1] + '월 ' + a[2] + '일 ' + '일월화수목금토'[new Date(a[0], a[1] - 1, a[2]).getDay()] + '요일';
  }
  function letterDay() { return stamp(new Date(Date.now() - 5 * 3600e3)).slice(0, 10); }   // 새벽 5시 전은 어제
  function userLabel() { var n = String(C('user_name')).replace(/\s*[♥♡❤]+$/, ''); return esc(n) + '<span class="hrt">♥</span>'; }   // 화면에 보이는 이름 (HTML)
  function C(k) { var v = S.cfg[k]; return (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) ? DEF[k] : v; }
  function getPath(o, k) { return k.split('.').reduce(function (a, x) { return a == null ? undefined : a[x]; }, o); }
  function setPath(o, k, v) { var ks = k.split('.'), last = ks.pop(); ks.forEach(function (x) { if (!o[x] || typeof o[x] !== 'object') o[x] = {}; o = o[x]; }); o[last] = v; }
  function names(s) { return String(s).replace(/\{ai\}/g, C('ai_name')).replace(/\{user\}/g, C('user_name')).replace(/([가-힣])이\(가\)/g, function (m, c) { return c + ((c.charCodeAt(0) - 0xAC00) % 28 ? '이' : '가'); }); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  var toastT;
  function toast(msg, ms) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, ms || 2000);
  }
  function modal(html, bind) {
    return new Promise(function (resolve) {
      $('modal').innerHTML = html; $('modalBg').hidden = false;
      var done = function (v) { $('modalBg').hidden = true; resolve(v); };
      $('modalBg').onclick = function (e) { if (e.target === $('modalBg')) done(null); };
      bind($('modal'), done);
    });
  }
  function confirmBox(msg, ok, danger) {
    return modal('<p>' + esc(msg) + '</p><div class="btns"><button class="btn" data-a="no">취소</button><button class="btn ' + (danger ? 'danger' : 'primary') + '" data-a="ok">' + esc(ok || '확인') + '</button></div>',
      function (m, done) { m.onclick = function (e) { var a = e.target.dataset.a; if (a) done(a === 'ok'); }; });
  }
  function editBox(title, text) {
    return modal('<p><b>' + esc(title) + '</b></p><textarea id="editArea"></textarea><div class="btns"><button class="btn" data-a="no">취소</button><button class="btn primary" data-a="ok">저장</button></div>',
      function (m, done) {
        var ta = m.querySelector('#editArea'); ta.value = text; setTimeout(function () { ta.focus(); }, 50);
        m.onclick = function (e) { var a = e.target.dataset.a; if (a) done(a === 'ok' ? ta.value : null); };
      });
  }
  function sheet(items) {
    return new Promise(function (resolve) {
      var btn = function (it, i) { return '<button data-i="' + i + '" class="' + (it[2] || '') + '">' + esc(it[0]) + '</button>'; };
      var top = '', more = '', rest = '', moreOn = false;
      items.forEach(function (it, i) {
        var c = it[2] || '';
        if (/\breact2\b/.test(c)) { more += btn(it, i); if (/\bon\b/.test(c)) moreOn = true; }
        else if (/\breact\b/.test(c)) top += btn(it, i); else rest += btn(it, i);
      });
      // 공감 줄 끝의 ＋ 를 누르면 이모티콘을 더 펼쳐요 (지금 고른 게 그 안에 있으면 펼친 채로 열려요)
      if (more) top += '<button type="button" class="react-more' + (moreOn ? ' open' : '') + '" data-more aria-label="이모티콘 더 보기">＋</button>';
      $('sheet').innerHTML = (top ? '<div class="reacts">' + top + '</div>' : '')
        + (more ? '<div class="reacts-more"' + (moreOn ? '' : ' hidden') + '>' + more + '</div>' : '') + rest;
      $('sheetBg').hidden = false;
      $('sheetBg').onclick = function (e) {
        var b = e.target.closest('button');
        if (b && b.hasAttribute('data-more')) { var g = $('sheet').querySelector('.reacts-more'); g.hidden = !g.hidden; b.classList.toggle('open', !g.hidden); return; }
        $('sheetBg').hidden = true;
        resolve(b ? items[+b.dataset.i][1] : null);
      };
    });
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    toast('복사했어요');
  }

  function handleErr(e, prefix) {
    var code = e && e.code, st = e && e.status;
    if (code === 'notoken') { toast('GitHub 토큰을 먼저 넣어 주세요.'); return showSetup(); }
    if (code === 'nokey' || code === 'badkey') { toast(e.message); return showSetup(); }
    if (st === 401 || st === 403 || st === 404) return toast('토큰 권한(Contents·Actions 읽기/쓰기)을 확인해 주세요', 3500);
    toast((prefix ? prefix + ' · ' : '') + ((e && e.message) || '문제가 생겼어요'), 3000);
  }

  // 누르고 있기(500ms) / 오른쪽 클릭 → fn(el)
  function longPress(root, selector, fn) {
    var t = null, sx = 0, sy = 0, fired = false;
    root.addEventListener('pointerdown', function (e) {
      var el = e.target.closest(selector); if (!el || e.button > 0) return;
      fired = false; sx = e.clientX; sy = e.clientY;
      t = setTimeout(function () { fired = true; t = null; if (navigator.vibrate) navigator.vibrate(15); fn(el); }, 500);
    });
    var cancel = function () { clearTimeout(t); t = null; };
    root.addEventListener('pointermove', function (e) { if (t && (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8)) cancel(); });
    root.addEventListener('pointerup', cancel); root.addEventListener('pointercancel', cancel);
    root.addEventListener('scroll', cancel, true);
    root.addEventListener('contextmenu', function (e) {
      var el = e.target.closest(selector); if (!el) return;
      e.preventDefault(); if (!fired && !TOUCH) fn(el); fired = false;
    });
    root.addEventListener('click', function (e) { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
  }

  // ---------------------------------------------------------------- 시작
  async function boot() {
    bindAll();
    if (!Core.token() || !Core.keyText()) return showSetup();
    if (lockOn()) showLock('unlock');
    showApp();
    await reload(true);
    maybeSun();
    // 앱을 껐다 켜지 않고 다시 열었을 때도 (홈 화면 앱은 뒤에 남아 있음)
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && S.ready) reload(false).then(maybeSun);
    });
  }

  async function reload(scroll) {
    try {
      var r = await Promise.all([Core.readJSON(CONFIG, {}), Core.readJSON(STORE, FALLBACK())]);
      S.cfg = r[0].data || {}; mergeStore(r[1].data);
      S.ready = true;
      paintHeader(); renderChat(scroll); renderLetters();
      if (S.tab === 'settings' && !dirty()) fillSettings();
    } catch (e) { handleErr(e, '불러오지 못했어요'); }
  }
  function mergeStore(d) {
    d = d || FALLBACK();
    d.chat = d.chat || []; d.letters = d.letters || {}; d.memory = d.memory || { summary: '', upto: '' };
    Object.keys(S.pending).forEach(function (id) { if (!d.chat.some(function (x) { return x.id === id; })) d.chat.push(S.pending[id]); });
    d.chat.sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
    S.store = d;
  }

  // ---------------------------------------------------------------- 설치 마법사
  function showSetup() {
    ['chat', 'letters', 'settings'].forEach(function (v) { $(v).hidden = true; });
    $('tabs').hidden = true; $('setup').hidden = false;
    $('stepToken').hidden = false;
    if (Core.token()) checkConfigForKey();
  }
  async function checkConfigForKey() {
    $('tokenInput').placeholder = '저장됨 (바꾸려면 새로 입력)';
    try {
      var res = await Core.api('/contents/' + CONFIG + '?t=' + Date.now(), { raw: true });
      var exists = res.status !== 404;
      $('stepKeyNew').hidden = exists; $('stepKeyPaste').hidden = !exists;
    } catch (e) { $('tokenErr').textContent = '저장소에 접근하지 못했어요. 토큰을 확인해 주세요.'; }
  }
  async function onToken() {
    var v = $('tokenInput').value.trim(), old = Core.token();
    if (!v && old) return checkConfigForKey();
    if (!v) { $('tokenErr').textContent = '토큰을 붙여 넣어 주세요.'; return; }
    $('tokenErr').textContent = ''; $('tokenBtn').disabled = true;
    Core.token(v);
    try { await Core.api(''); $('tokenInput').value = ''; await checkConfigForKey(); if (Core.keyText()) { try { await Core.readJSON(CONFIG, {}); return finishSetup(false); } catch (e) {} } }
    catch (e) { Core.token(old); $('tokenErr').textContent = '이 토큰으로 저장소(' + Core.repo() + ')를 열 수 없어요. 저장소 선택과 권한을 확인해 주세요.'; }
    finally { $('tokenBtn').disabled = false; }
  }
  var freshKey = '';
  function onNewKey() { freshKey = Core.newKey(); $('newKeyText').textContent = freshKey; $('newKeyBox').hidden = false; $('newKeyBtn').hidden = true; }
  async function onKeyDone() {
    var ok = await confirmBox('열쇠를 Secret(VAULT_KEY)에 넣고, 따로 보관해 두셨나요?\n잃어버리면 대화를 열 수 없어요.', '네, 보관했어요');
    if (!ok) return;
    Core.keyText(freshKey); $('keyDoneBtn').disabled = true;
    try {   // 처음 설정을 이 열쇠로 잠가서 저장 (다른 기기에서 열쇠 확인용)
      await Core.modifyJSON(CONFIG, {}, function (d) {
        if (!d.ai_name) d.ai_name = DEF.ai_name;
        if (!d.user_name) d.user_name = DEF.user_name;
        if (!d.timezone) d.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || DEF.timezone;
        return d;
      }, '설정: 처음');
      finishSetup(true);
    } catch (e) { Core.keyText(''); $('keyNewErr').textContent = '저장하지 못했어요: ' + e.message; }
    finally { $('keyDoneBtn').disabled = false; }
  }
  async function onKeyPaste() {
    var v = $('keyInput').value.replace(/\s+/g, '');
    if (!v) return;
    Core.keyText(v); $('keyPasteErr').textContent = '';
    try { await Core.readJSON(CONFIG, {}); $('keyInput').value = ''; finishSetup(false); }
    catch (e) { Core.keyText(''); $('keyPasteErr').textContent = e.code === 'badkey' ? '열쇠가 맞지 않아요. 다시 확인해 주세요.' : e.message; }
  }
  async function finishSetup(first) {
    showApp(); await reload(true);
    if (first) { switchTab('settings'); toast('이름·프롬프트·모델부터 저장해 주세요', 3000); }
  }
  function showApp() { $('setup').hidden = true; $('tabs').hidden = false; switchTab(S.tab); }

  function switchTab(t) {
    if (S.tab === 'settings' && t !== 'settings' && dirty()) toast('설정에 저장하지 않은 내용이 있어요');
    S.tab = t;
    ['chat', 'letters', 'settings'].forEach(function (v) { $(v).hidden = v !== t; });
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === t); });
    if (t === 'chat') scrollBottom();
    if (t === 'letters') renderLetters();
    if (t === 'settings') { if (!dirty()) fillSettings(); updateSaveBar(); }
  }

  // ---------------------------------------------------------------- 머리 (프사 · 이름)
  async function setAvatar(el) {
    var p = S.cfg.ai_photo;
    el.textContent = p ? '' : String(C('ai_name')).trim().charAt(0);
    el.style.backgroundImage = '';
    if (p) { try { var u = await Core.imageURL(p); if (u) el.style.backgroundImage = 'url("' + u + '")'; else el.textContent = String(C('ai_name')).charAt(0); } catch (e) {} }
  }
  async function paintBg(path) {
    var el = $('chat'), p = path === undefined ? S.cfg.chat_bg : path;
    if (!p) { el.classList.remove('has-photo'); el.style.backgroundImage = ''; return; }
    try {
      var u = p.indexOf('blob:') === 0 ? p : await Core.imageURL(p);
      if (u) { el.classList.add('has-photo'); el.style.backgroundImage = 'linear-gradient(rgba(230,239,247,.25), rgba(230,239,247,.25)), url("' + u + '")'; }
    } catch (e) {}
  }
  function paintHeader() {
    $('topName').textContent = C('ai_name');
    document.title = C('ai_name');
    setAvatar($('topAvatar'));
    paintBg();
  }

  // ---------------------------------------------------------------- 채팅 그리기
  function avatarHTML() {
    return '<div class="avatar js-av"></div>';
  }
  function bubbleHTML(m) {
    var raw = String(m.text || '');
    if (m.img) {
      return '<div class="col"><div class="photo js-img' + (m.land ? ' land' : '') + '" data-img="' + esc(m.img) + '" data-id="' + esc(m.id) + '"></div>'
        + (stripOOC(raw) ? '<div class="bubble" data-id="' + esc(m.id) + '">' + linkify(esc(stripOOC(raw))) + '</div>' : '') + '</div>';
    }
    if (m.from === 'ai') {
      var ph = PHOTO_RE.exec(raw.trim());
      if (ph) return '<div class="photo card" data-id="' + esc(m.id) + '"><span class="cam">📷</span><span>' + esc(ph[1]) + '</span></div>';
      return '<div class="bubble" data-id="' + esc(m.id) + '">' + linkify(esc(raw)) + '</div>';
    }
    var t = stripOOC(raw);
    if (!t) return '<span class="ooc" data-id="' + esc(m.id) + '">OOC</span>';
    return '<div class="bubble" data-id="' + esc(m.id) + '">' + linkify(esc(t)) + '</div>';
  }
  function renderChat(scroll) {
    var box = $('messages');
    var nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    var all = S.store.chat, start = Math.max(0, all.length - S.shown), list = all.slice(start);
    var html = start > 0 ? '<div class="more">위로 올리면 이전 대화를 더 불러와요</div>' : '';
    if (!all.length && !S.running) html += '<div class="empty">' + esc(C('ai_name')) + '에게 첫 메시지를 보내 보세요</div>';
    list.forEach(function (m, i) {
      var prev = list[i - 1] || all[start - 1], next = list[i + 1];
      var day = m.at.slice(0, 10);
      if (!prev || prev.at.slice(0, 10) !== day) html += '<div class="day"><span>' + dayLabel(day) + '</span></div>';
      var sameMinPrev = prev && prev.from === m.from && prev.at.slice(0, 16) === m.at.slice(0, 16);
      var sameMinNext = next && next.from === m.from && next.at.slice(0, 16) === m.at.slice(0, 16);
      var first = m.from === 'ai' && !sameMinPrev;
      var meta = (m.ai_react ? '<span class="react-mark ai-r" title="' + esc(C('ai_name')) + '의 공감">' + esc(m.ai_react) + '</span>' : '')
        + (m.fav ? '<span class="fav-mark">♥</span>' : m.react ? '<span class="react-mark">' + esc(m.react) + '</span>' : '') + (sameMinNext ? '' : '<span class="meta">' + hm(m.at) + '</span>');
      var retry = m.from === 'me' && S.failed[m.id] ? '<button class="retry" data-retry="' + esc(m.id) + '" aria-label="다시 요청">↻</button>' : '';
      html += '<div class="row ' + m.from + (first ? ' first' : '') + '" id="row-' + esc(m.id) + '">'
        + (first ? avatarHTML() : '')
        + '<div class="stack">' + (first ? '<div class="aname">' + esc(C('ai_name')) + '</div>' : '')
        + '<div class="line">' + bubbleHTML(m) + meta + retry + '</div></div></div>';
    });
    if (S.running) {
      var lastAi = all.length && all[all.length - 1].from === 'ai';
      html += '<div class="row ai' + (lastAi ? '' : ' first') + '">' + (lastAi ? '' : avatarHTML())
        + '<div class="stack">' + (lastAi ? '' : '<div class="aname">' + esc(C('ai_name')) + '</div>')
        + '<div class="line"><div class="bubble typing"><i></i><i></i><i></i></div></div></div></div>';
    }
    var oldH = box.scrollHeight, oldTop = box.scrollTop;
    box.innerHTML = html;
    box.querySelectorAll('.js-av').forEach(setAvatar);
    box.querySelectorAll('.js-img').forEach(loadImg);
    if (scroll === 'keep') box.scrollTop = oldTop + (box.scrollHeight - oldH);
    else if (scroll || nearBottom) scrollBottom();
    else box.scrollTop = oldTop;
  }
  async function loadImg(el) {
    try {
      var u = await Core.imageURL(el.dataset.img);
      if (u) { el.innerHTML = '<img alt="" src="' + u + '">'; }
    } catch (e) { el.textContent = ''; }
  }
  function scrollBottom() { var b = $('messages'); requestAnimationFrame(function () { b.scrollTop = b.scrollHeight; }); }
  function findMsg(id) { return S.store.chat.find(function (x) { return x.id === id; }); }
  function jumpTo(id) {
    var idx = S.store.chat.findIndex(function (x) { return x.id === id; });
    if (idx < 0) return;
    S.shown = Math.max(S.shown, S.store.chat.length - idx + 5);
    closePanel(); switchTab('chat'); renderChat(false);
    var row = $('row-' + id); if (!row) return;
    row.scrollIntoView({ block: 'center' });
    var b = row.querySelector('.bubble, .photo, .ooc');
    if (b) { b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); }
  }

  // ---------------------------------------------------------------- 보내기
  async function sendText() {
    var ta = $('msgInput'), text = ta.value;
    if (!text.trim()) return;
    ta.value = ''; autosize(ta);
    var m = { id: uid('m'), from: 'me', text: text.replace(/\s+$/, ''), at: stamp() };
    await pushMine(m, function () { ta.value = text + (ta.value ? '\n' + ta.value : ''); autosize(ta); });
  }
  async function sendPhotos(files) {
    for (var i = 0; i < files.length; i++) {
      toast('사진 올리는 중…', 8000);
      try {
        var up = await Core.uploadImage(files[i], 'chat');
        await pushMine({ id: uid('m'), from: 'me', text: '', img: up.path, land: up.land, at: stamp() });
      } catch (e) { handleErr(e, '사진을 올리지 못했어요'); }
    }
    $('toast').hidden = true;
  }
  async function pushMine(m, restore) {
    S.pending[m.id] = m; S.store.chat.push(m); renderChat(true);
    S.sending++;
    var ok = true;
    try {
      var d = await Core.modifyJSON(STORE, FALLBACK(), function (d) {
        d.chat = d.chat || [];
        if (!d.chat.some(function (x) { return x.id === m.id; })) d.chat.push(m);
        return d;
      }, '메시지');
      delete S.pending[m.id]; mergeStore(d);
    } catch (e) {
      ok = false; delete S.pending[m.id];
      S.store.chat = S.store.chat.filter(function (x) { return x.id !== m.id; });
      renderChat(); if (restore) restore();
      handleErr(e, '저장하지 못했어요');
    } finally { S.sending--; }
    if (!ok) return;
    renderChat();
    if (!stripOOC(m.text) && !m.img) { toast('다음 답부터 반영돼요'); return; }
    schedule();
  }
  function schedule() { clearTimeout(S.timer); S.timer = setTimeout(fire, 4000); }
  async function fire() {
    if (S.sending > 0) { S.timer = setTimeout(fire, 600); return; }
    if (S.running) { S.again = true; return; }
    S.running = true; S.failed = {}; renderChat(true);
    var old = S.store.updated_at, r;
    try { r = await Core.runAI('chat'); } catch (e) { r = 'error'; handleErr(e, 'AI를 부르지 못했어요'); }
    try {
      var d = r === 'success' ? await Core.reloadUntilChanged(STORE, FALLBACK(), old) : (await Core.readJSON(STORE, FALLBACK())).data;
      mergeStore(d);
    } catch (e) {}
    S.running = false;
    if (r !== 'success') {
      if (r !== 'error') toast('답장을 못 받았어요. GitHub → Actions → ai 기록을 확인해 주세요', 4000);
      var upto = S.store.answered_upto || '';
      var mine = S.store.chat.filter(function (x) { return x.from === 'me' && x.at > upto && (stripOOC(x.text) || x.img); });
      if (mine.length) S.failed[mine[mine.length - 1].id] = 1;
    }
    renderChat(true);
    if (S.again) { S.again = false; fire(); }
  }

  // ---------------------------------------------------------------- 선톡 (앱을 열었을 때 한동안 말이 없었으면 먼저 말 걸기)
  //   진짜 판단은 ai.py 의 make_sun 이 다시 함 (기기 두 대로 동시에 열어도 한 번만)
  function sunDue() {
    var h = +C('sun_hours');
    if (!(h > 0) || !S.ready || S.running || S.sending > 0 || Object.keys(S.pending).length) return false;
    var chat = S.store.chat, last = chat[chat.length - 1];
    if (!last || last.sun) return false;
    var upto = S.store.answered_upto || '';
    if (chat.some(function (x) { return x.from === 'me' && x.at > upto && (stripOOC(x.text) || x.img); })) return false;
    return Date.now() - new Date(last.at).getTime() >= h * 3600e3;
  }
  async function maybeSun() {
    if (!sunDue() || Date.now() - (S.sunTried || 0) < 10 * 60e3) return;   // 실패해도 10분 안엔 다시 안 부름
    S.sunTried = Date.now();
    S.running = true; renderChat(true);
    var old = S.store.updated_at, r;
    try { r = await Core.runAI('sun'); } catch (e) { r = 'error'; }
    try {
      var d = r === 'success' ? await Core.reloadUntilChanged(STORE, FALLBACK(), old, 3) : (await Core.readJSON(STORE, FALLBACK())).data;
      mergeStore(d);
    } catch (e) {}
    S.running = false;
    renderChat(true);
    if (S.again) { S.again = false; fire(); }
  }

  // ---------------------------------------------------------------- 말풍선 메뉴
  function modifyMsg(id, fn, msg) {
    return Core.modifyJSON(STORE, FALLBACK(), function (d) {
      d.chat = d.chat || [];
      var x = d.chat.find(function (r) { return r.id === id; });
      if (x) fn(x, d);
      return d;
    }, msg).then(function (d) { mergeStore(d); renderChat(false); }).catch(function (e) { handleErr(e, '저장하지 못했어요'); });
  }
  // 카톡처럼 말풍선 하나에 공감 하나 — ❤️는 기존 하트(fav)라서 '하트 모아 보기'에 그대로 모여요
  var REACTS = ['❤️', '👍', '✅', '😆', '😮', '😢'];      // 바로 보이는 줄
  var REACTS_MORE = [                                     // ＋ 를 누르면 펼쳐지는 이모티콘 (7개씩 한 줄)
    '🥰', '😍', '😘', '🥺', '😭', '😂', '😊',
    '😳', '🤭', '🤔', '😡', '😤', '😴', '🤗',
    '🙏', '👏', '🫶', '💕', '💖', '💔', '🔥',
    '💯', '✨', '🌊', '⚓', '🌙', '⭐', '🎉'
  ];
  function reactOf(m) { return m.fav ? '❤️' : (m.react || ''); }
  async function msgMenu(el) {
    var id = el.dataset.id, m = findMsg(id);
    if (!m || S.pending[id]) return;
    var cur = reactOf(m);
    var items = REACTS.map(function (r) { return [r, 'r:' + r, 'react' + (r === cur ? ' on' : '')]; })
      .concat(REACTS_MORE.map(function (r) { return [r, 'r:' + r, 'react2' + (r === cur ? ' on' : '')]; }));
    var a = await sheet(items.concat([['수정', 'edit'], ['복사', 'copy'], ['삭제', 'del', 'danger']]));
    if (a && a.slice(0, 2) === 'r:') {
      var pick = a.slice(2), next = pick === cur ? '' : pick;   // 같은 걸 다시 누르면 공감 취소
      var setR = function (x) { delete x.fav; delete x.react; if (next === '❤️') x.fav = true; else if (next) x.react = next; };
      setR(m); renderChat(false); modifyMsg(id, setR, '공감');
    }
    if (a === 'edit') editMsg(m);
    if (a === 'copy') copy(stripOOC(m.text) || m.text || '');
    if (a === 'del') {
      if (!(await confirmBox('이 말풍선을 지울까요?', '삭제', true))) return;
      S.store.chat = S.store.chat.filter(function (x) { return x.id !== id; }); renderChat(false);
      Core.modifyJSON(STORE, FALLBACK(), function (d) { d.chat = (d.chat || []).filter(function (x) { return x.id !== id; }); return d; }, '삭제')
        .then(function (d) { mergeStore(d); renderChat(false); }).catch(function (e) { handleErr(e, '지우지 못했어요'); reload(); });
    }
  }
  async function editMsg(m) {
    var v = await editBox('수정', m.text || '');
    if (v === null || v === m.text) return;
    m.text = v; renderChat(false);
    modifyMsg(m.id, function (x) { x.text = v; }, '수정');
  }

  // ---------------------------------------------------------------- 하트 · 검색 · 보관함 패널
  function openPanel(title, tools) {
    $('panelTitle').textContent = title; $('panelTools').innerHTML = tools || ''; $('panelTools').hidden = !tools;
    $('panelBody').innerHTML = ''; $('panel').hidden = false;
  }
  function closePanel() { $('panel').hidden = true; }
  function hitHTML(m, q) {
    var t = m.img && !stripOOC(m.text) ? '(사진)' : (stripOOC(m.text) || (m.text ? '(OOC)' : ''));
    var h = esc(t);
    if (q) h = h.replace(new RegExp(esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), function (s) { return '<mark>' + s + '</mark>'; });
    return '<button class="hit" data-jump="' + esc(m.id) + '"><div class="w">' + (m.from === 'ai' ? esc(C('ai_name')) : userLabel()) + ' · ' + dayLabel(m.at.slice(0, 10)) + ' ' + hm(m.at) + '</div><div class="x">' + h + '</div></button>';
  }
  function showFavs() {
    openPanel('하트 모아 보기');
    var favs = S.store.chat.filter(function (m) { return m.fav; }).reverse();
    $('panelBody').innerHTML = favs.length ? favs.map(function (m) { return hitHTML(m); }).join('') : '<div class="empty">하트를 누른 말풍선이 없어요.<br>말풍선을 꾹 눌러 ❤️를 눌러 보세요.</div>';
  }
  function showSearch() {
    openPanel('검색', '<input type="text" id="searchInput" placeholder="찾을 글자" enterkeyhint="search">');
    var inp = $('searchInput'); setTimeout(function () { inp.focus(); }, 50);
    inp.oninput = function () {
      var q = inp.value.trim().toLowerCase();
      if (!q) { $('panelBody').innerHTML = ''; return; }
      var hits = S.store.chat.filter(function (m) { return String(m.text || '').toLowerCase().indexOf(q) >= 0; }).reverse().slice(0, 300);
      $('panelBody').innerHTML = hits.length ? hits.map(function (m) { return hitHTML(m, inp.value.trim()); }).join('') : '<div class="empty">찾는 글자가 없어요.</div>';
    };
  }
  async function loadArchiveList() {
    var box = $('archiveList'); box.innerHTML = '<p class="muted small">불러오는 중…</p>';
    try {
      var res = await Core.api('/contents/data/archive?t=' + Date.now(), { raw: true });
      if (res.status === 404) { box.innerHTML = '<p class="muted small">아직 보관된 달이 없어요. 지난달 대화는 여기로 자동 보관돼요.</p>'; return; }
      if (!res.ok) throw Object.assign(new Error('GitHub ' + res.status), { status: res.status });
      var files = (await res.json()).filter(function (f) { return /^chat-\d{4}-\d{2}\.json$/.test(f.name); }).map(function (f) { return f.name; }).sort().reverse();
      box.innerHTML = files.length ? files.map(function (n) { var mm = n.slice(5, 12).split('-'); return '<button class="arch" data-arch="' + esc(n) + '">' + mm[0] + '년 ' + (+mm[1]) + '월</button>'; }).join('') : '<p class="muted small">아직 보관된 달이 없어요.</p>';
    } catch (e) { box.innerHTML = ''; handleErr(e, '보관함을 열지 못했어요'); }
  }
  async function openArchive(name) {
    openPanel(name.slice(5, 9) + '년 ' + (+name.slice(10, 12)) + '월 대화 (읽기 전용)');
    $('panelBody').innerHTML = '<div class="empty">불러오는 중…</div>';
    try {
      var d = (await Core.readJSON('data/archive/' + name, { chat: [] })).data;
      var html = '', prevDay = '';
      (d.chat || []).forEach(function (m) {
        var day = m.at.slice(0, 10);
        if (day !== prevDay) { html += '<div class="day"><span>' + dayLabel(day) + '</span></div>'; prevDay = day; }
        var t = m.img && !stripOOC(m.text) ? '(사진)' : (stripOOC(m.text) || 'OOC');
        html += '<div class="row ' + m.from + '"><div class="stack"><div class="line"><div class="bubble">' + linkify(esc(t)) + '</div><span class="meta">' + hm(m.at) + '</span></div></div></div>';
      });
      $('panelBody').innerHTML = '<div class="messages">' + (html || '<div class="empty">비어 있어요.</div>') + '</div>';
    } catch (e) { handleErr(e, '열지 못했어요'); }
  }

  // ---------------------------------------------------------------- 편지
  function renderLetters() {
    if (S.openLetter) return renderLetterDetail();
    $('letterDetail').hidden = true; $('letterList').hidden = false; $('letterBack').hidden = true; $('letterTitle').textContent = '편지';
    var L = S.store.letters || {}, today = letterDay(), keys = Object.keys(L).sort().reverse();
    var html = '';
    if (S.letterBusy) html += '<div class="letter-wait">✍️ 편지 쓰는 중… (1~2분)</div>';
    else if (!L[today]) html += '<button class="btn primary letter-get" id="getLetterBtn">✉️ 오늘 편지 받기</button>';
    html += keys.map(function (k) {
      var lt = L[k], n = (lt.replies || []).length;
      return '<button class="letter-item" data-letter="' + esc(k) + '"><span class="n">' + (n ? '답장 ' + n : '') + '</span><div class="d">' + dayLabel(k) + '</div><div class="p">' + esc(String(lt.body || '').slice(0, 120)) + '</div></button>';
    }).join('');
    if (!keys.length && !S.letterBusy) html += '<div class="empty">아직 받은 편지가 없어요.<br>하루를 마무리하며 받아 보세요.</div>';
    $('letterList').innerHTML = html;
  }
  async function getLetter(day, force) {
    if (S.letterBusy) return;
    S.letterBusy = true; S.openLetter = null; renderLetters();
    var old = S.store.updated_at, r;
    try { r = await Core.runAI('letter', Object.assign(day ? { date: day } : {}, force ? { force: 'true' } : {})); } catch (e) { r = 'error'; handleErr(e); }
    try { mergeStore(r === 'success' ? await Core.reloadUntilChanged(STORE, FALLBACK(), old) : (await Core.readJSON(STORE, FALLBACK())).data); } catch (e) {}
    S.letterBusy = false;
    if (r !== 'success' && r !== 'error') toast('편지를 못 받았어요. GitHub → Actions → ai 기록을 확인해 주세요', 4000);
    var d = day || letterDay();
    if (r === 'success' && S.store.letters[d]) S.openLetter = d;
    renderLetters();
  }
  function renderLetterDetail() {
    var day = S.openLetter, lt = (S.store.letters || {})[day];
    if (!lt) { S.openLetter = null; return renderLetters(); }
    $('letterList').hidden = true; $('letterDetail').hidden = false; $('letterBack').hidden = false; $('letterTitle').textContent = dayLabel(day);
    var reps = lt.replies || [], aiN = reps.filter(function (r) { return r.from === 'ai'; }).length;
    var html = '<div class="paper"><div class="date">' + dayLabel(day) + '</div>' + esc(lt.body || '') + '</div><div class="thread">'
      + reps.map(function (r) { return '<div class="r ' + r.from + '"><div class="w">' + (r.from === 'ai' ? esc(C('ai_name')) : userLabel()) + ' · ' + hm(r.at) + '</div>' + linkify(esc(r.text)) + '</div>'; }).join('')
      + (S.letterRunning[day] ? '<div class="r"><div class="typing"><i></i><i></i><i></i></div></div>' : '') + '</div>';
    if (aiN >= +C('max_letter_replies')) html += '<p class="note">이 편지에는 답글을 더 받지 않아요.</p>';
    else html += '<div class="reply-box"><textarea id="replyInput" rows="1" placeholder="답장 쓰기"' + (S.letterRunning[day] ? ' disabled' : '') + '></textarea><button class="send" id="replySend"' + (S.letterRunning[day] ? ' disabled' : '') + '>보내기</button></div>';
    $('letterDetail').innerHTML = html;
    var ta = $('replyInput'); if (ta) ta.addEventListener('input', function () { autosize(ta); });
  }
  async function sendReply() {
    var day = S.openLetter, ta = $('replyInput'), text = ta && ta.value.trim();
    if (!text || S.letterRunning[day]) return;
    var item = { id: uid('r'), from: 'me', text: text, at: stamp() };
    S.letterRunning[day] = true;
    try {
      mergeStore(await Core.modifyJSON(STORE, FALLBACK(), function (d) {
        d.letters = d.letters || {};
        var lt = d.letters[day]; if (!lt) return d;
        lt.replies = lt.replies || [];
        if (!lt.replies.some(function (x) { return x.id === item.id; })) lt.replies.push(item);
        return d;
      }, '편지 답장'));
    } catch (e) { S.letterRunning[day] = false; handleErr(e, '저장하지 못했어요'); return; }
    renderLetterDetail();
    var old = S.store.updated_at, r;
    try { r = await Core.runAI('reply', { date: day }); } catch (e) { r = 'error'; handleErr(e); }
    try { mergeStore(r === 'success' ? await Core.reloadUntilChanged(STORE, FALLBACK(), old) : (await Core.readJSON(STORE, FALLBACK())).data); } catch (e) {}
    S.letterRunning[day] = false;
    if (r !== 'success' && r !== 'error') toast('답글을 못 받았어요. GitHub → Actions → ai 기록을 확인해 주세요', 4000);
    if (S.openLetter === day) renderLetterDetail();
  }
  async function letterMenu(el) {
    var day = el.dataset.letter, lt = S.store.letters[day]; if (!lt) return;
    var a = await sheet([['다시 쓰기', 'redo'], ['복사', 'copy'], ['삭제', 'del', 'danger']]);
    if (a === 'redo' && await confirmBox(dayLabel(day) + ' 편지를 새로 쓸까요?\n지금 편지와 답장은 사라져요.', '다시 쓰기')) getLetter(day, true);
    if (a === 'copy') copy(lt.body || '');
    if (a === 'del' && await confirmBox(dayLabel(day) + ' 편지를 지울까요?', '삭제', true)) {
      try { mergeStore(await Core.modifyJSON(STORE, FALLBACK(), function (d) { if (d.letters) delete d.letters[day]; return d; }, '편지 삭제')); renderLetters(); }
      catch (e) { handleErr(e, '지우지 못했어요'); }
    }
  }

  // ---------------------------------------------------------------- 설정
  function fieldValue(el) {
    var t = el.dataset.t;
    if (t === 'bool') return el.checked;
    if (t === 'num') { var n = parseFloat(el.value); return isNaN(n) ? '' : n; }
    if (t === 'lines') return el.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    return el.value;
  }
  function cfgValue(k) {
    var v = getPath(S.cfg, k);
    if (v === undefined || v === null || v === '') {
      if (k.indexOf('prompt.') === 0) return '';
      v = getPath(DEF, k);
    }
    return v;
  }
  function settingFields() { return Array.prototype.slice.call(document.querySelectorAll('#settingsBody [data-k]')); }
  function buildPromptFields() {
    $('promptFields').innerHTML = PROMPTS.map(function (p) {
      return '<div class="pf' + (p[4] ? ' big' : '') + '"><div class="h"><span class="t">' + esc(p[1]) + '</span><span class="c" data-count="' + p[0] + '">0자</span></div>'
        + '<div class="d">' + esc(names(p[2])) + '</div><textarea class="auto" data-k="prompt.' + p[0] + '" placeholder="' + esc(p[3] ? '비우면: ' + p[3] : '') + '"></textarea></div>';
    }).join('');
  }
  function fillSettings() {
    S.photoPending = null; S.bgPending = null;
    settingFields().forEach(function (el) {
      var v = cfgValue(el.dataset.k), t = el.dataset.t;
      if (t === 'bool') el.checked = !!v;
      else if (t === 'lines') el.value = (v || []).join('\n');
      else el.value = v == null ? '' : v;
    });
    S.snap = snapshot();
    $('tempVal').textContent = Number(fieldValue(document.querySelector('[data-k="temperature"]'))).toFixed(2);
    document.querySelectorAll('#settingsBody textarea.auto').forEach(autosize);
    updateCounts(); setAvatar($('setAvatar')); tzCheck(); fillMemory(); updateSaveBar();
    $('devToken').placeholder = Core.token() ? '✓ 이 기기에 저장돼 있어요 · 바꿀 때만 새 토큰 입력' : '토큰이 없어요';
    fillLockInfo();
    $('repoName').textContent = Core.repo();
    $('actionsLink').href = 'https://github.com/' + Core.repo() + '/actions';
  }
  function snapshot() { var o = {}; settingFields().forEach(function (el) { o[el.dataset.k] = JSON.stringify(fieldValue(el)); }); return o; }
  function changedKeys() {
    if (!S.snap) return [];
    var now = snapshot();
    return Object.keys(now).filter(function (k) { return now[k] !== S.snap[k]; });
  }
  function dirty() { return changedKeys().length > 0 || !!S.photoPending || S.bgPending !== null; }
  function updateSaveBar() { $('saveBar').hidden = !(S.tab === 'settings' && dirty()); }
  function updateCounts() {
    document.querySelectorAll('[data-count]').forEach(function (c) {
      var el = document.querySelector('[data-k="prompt.' + c.dataset.count + '"]'); c.textContent = el.value.length.toLocaleString() + '자';
    });
  }
  function tzCheck() {
    var dev = Intl.DateTimeFormat().resolvedOptions().timeZone, cf = C('timezone'), w = $('tzWarn');
    w.hidden = dev === cf;
    w.textContent = '이 기기 시간대(' + dev + ')와 설정(' + cf + ')이 달라요. 같게 맞춰야 대화 순서가 맞아요.';
  }
  async function saveSettings() {
    var keys = changedKeys(), vals = {};
    settingFields().forEach(function (el) { if (keys.indexOf(el.dataset.k) >= 0) vals[el.dataset.k] = fieldValue(el); });
    var photo = S.photoPending, bg = S.bgPending;
    $('saveBtn').disabled = true;
    try {
      S.cfg = await Core.modifyJSON(CONFIG, {}, function (d) {
        Object.keys(vals).forEach(function (k) { setPath(d, k, vals[k]); });
        if (photo) d.ai_photo = photo;
        if (bg !== null) { if (bg) d.chat_bg = bg; else delete d.chat_bg; }
        return d;
      }, '설정');
      toast('저장했어요'); fillSettings(); paintHeader(); renderChat(false);
    } catch (e) { handleErr(e, '저장하지 못했어요'); }
    finally { $('saveBtn').disabled = false; }
  }
  async function pickProfilePhoto(file) {
    toast('사진 올리는 중…', 8000);
    try {
      var up = await Core.uploadImage(file, 'profile');
      S.photoPending = up.path; $('setAvatar').textContent = ''; $('setAvatar').style.backgroundImage = 'url("' + up.url + '")';
      $('toast').hidden = true; updateSaveBar(); toast('저장을 눌러야 바뀌어요');
    } catch (e) { handleErr(e, '사진을 올리지 못했어요'); }
  }

  async function pickBg(file) {
    toast('사진 올리는 중…', 8000);
    try {
      var up = await Core.uploadImage(file, 'profile');
      S.bgPending = up.path; paintBg(up.url);
      $('toast').hidden = true; updateSaveBar(); toast('채팅 탭에서 미리 볼 수 있어요. 저장을 눌러야 바뀌어요', 3000);
    } catch (e) { handleErr(e, '사진을 올리지 못했어요'); }
  }

  // 기억
  function fillMemory() {
    var m = S.store.memory || {}, upto = m.upto || '';
    $('memText').value = m.summary || ''; autosize($('memText'));
    $('memText').placeholder = '아직 정리된 기억이 없어요. 대화가 쌓이면 자동으로 정리돼요.';
    var n = S.store.chat.filter(function (r) { return r.at > upto && (r.from === 'ai' || stripOOC(r.text) || r.img); }).length;
    var left = Math.max(0, +C('memory_every') - n);
    $('memInfo').textContent = (m.at ? '마지막 정리: ' + dayLabel(m.at.slice(0, 10)) + ' ' + hm(m.at) + (m.edited ? ' (직접 고침)' : '') + ' · ' : '') + '다음 정리까지 메시지 ' + left + '개';
    var log = (S.store.memory_log || []).slice().reverse();
    $('memLog').innerHTML = log.length ? log.map(function (x) { return '<div class="memlog"><div class="w">' + (x.at ? dayLabel(x.at.slice(0, 10)) + ' ' + hm(x.at) : '') + '</div>' + esc(x.summary) + '</div>'; }).join('') : '<p class="muted small">아직 없어요.</p>';
  }
  async function saveMemory() {
    var v = $('memText').value.trim();
    try {
      mergeStore(await Core.modifyJSON(STORE, FALLBACK(), function (d) {
        d.memory = Object.assign({}, d.memory || {}, { summary: v, edited: true });
        if (!d.memory.upto) d.memory.upto = '';
        return d;
      }, '기억 수정'));
      toast('기억을 저장했어요'); fillMemory();
    } catch (e) { handleErr(e, '저장하지 못했어요'); }
  }
  async function runMemory() {
    var b = $('memRunBtn'); b.disabled = true; b.textContent = '정리하는 중…';
    var old = S.store.updated_at, r;
    try { r = await Core.runAI('memory'); } catch (e) { r = 'error'; handleErr(e); }
    try { mergeStore(r === 'success' ? await Core.reloadUntilChanged(STORE, FALLBACK(), old) : (await Core.readJSON(STORE, FALLBACK())).data); } catch (e) {}
    b.disabled = false; b.textContent = '지금 다시 정리';
    if (r === 'success') toast('기억을 다시 정리했어요'); else if (r !== 'error') toast('정리하지 못했어요. Actions 기록을 확인해 주세요', 3500);
    fillMemory();
  }

  // 이 기기
  async function devTokenSave() {
    var v = $('devToken').value.trim(), old = Core.token(); if (!v) return;
    Core.token(v);
    try { await Core.api(''); $('devToken').value = ''; toast('토큰을 바꿨어요'); }
    catch (e) { Core.token(old); toast('이 토큰으로는 저장소를 열 수 없어요', 3000); }
  }
  async function devTokenClear() {
    if (!(await confirmBox('이 기기에서 토큰을 지울까요?\n다시 쓰려면 토큰을 새로 넣어야 해요.', '지우기', true))) return;
    Core.token(''); location.reload();
  }
  async function devKeySave() {
    var v = $('devKeyNew').value.replace(/\s+/g, ''), old = Core.keyText(); if (!v) return;
    Core.keyText(v);
    try { await Core.readJSON(CONFIG, {}); $('devKeyNew').value = ''; toast('열쇠를 바꿨어요'); reload(); }
    catch (e) { Core.keyText(old); toast(e.code === 'badkey' ? '이 열쇠로는 저장된 데이터를 열 수 없어요' : e.message, 3000); }
  }

  // ---------------------------------------------------------------- 잠금 (이 기기에만 · 비밀번호는 해시로만 저장)
  var LOCK_KEY = 'lock_pin', LOCK_AFTER = 60 * 1000;   // 1분 넘게 나갔다 오면 다시 잠금
  var L = { mode: '', entered: '', first: '', fails: 0, until: 0, hiddenAt: 0 };
  function lockData() { try { return JSON.parse(localStorage.getItem(LOCK_KEY) || 'null'); } catch (e) { return null; } }
  function lockOn() { var d = lockData(); return !!(d && d.hash); }
  async function pinHash(pin, saltB64) {
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: Core.unb64(saltB64), iterations: 150000, hash: 'SHA-256' }, base, 256);
    return Core.b64(new Uint8Array(bits));
  }
  var LOCK_TITLES = { unlock: '비밀번호를 입력해 주세요', old: '지금 비밀번호를 입력해 주세요', set1: '새 비밀번호 4자리를 입력해 주세요', set2: '한 번 더 입력해 주세요', off: '잠금을 끄려면 비밀번호를 입력해 주세요' };
  function showLock(mode) {
    L.mode = mode; L.entered = '';
    $('lockTitle').textContent = LOCK_TITLES[mode];
    $('lockMsg').textContent = '';
    $('lockCancel').style.visibility = mode === 'unlock' ? 'hidden' : 'visible';
    $('lockForgot').hidden = mode === 'set1' || mode === 'set2';
    setAvatar($('lockAvatar'));
    drawDots(); $('lock').hidden = false;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  function hideLock() { $('lock').hidden = true; L.entered = ''; }
  function pinLen() { return L.mode === 'set1' || L.mode === 'set2' ? 4 : ((lockData() || {}).len || 4); }
  function drawDots() { var n = pinLen(), h = ''; for (var i = 0; i < n; i++) h += '<i class="' + (i < L.entered.length ? 'on' : '') + '"></i>'; $('lockDots').innerHTML = h; }
  function lockFail(msg) {
    L.entered = ''; drawDots(); $('lockMsg').textContent = msg;
    var d = $('lockDots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake');
    if (navigator.vibrate) navigator.vibrate(120);
  }
  var lockBusy = false;
  async function lockInput(n) {
    if (lockBusy) return;
    if (n === 'cancel') { if (L.mode !== 'unlock') hideLock(); return; }
    if (n === 'del') { L.entered = L.entered.slice(0, -1); drawDots(); return; }
    if (Date.now() < L.until) { $('lockMsg').textContent = Math.ceil((L.until - Date.now()) / 1000) + '초 뒤에 다시 해 주세요'; return; }
    if (L.entered.length >= pinLen()) return;
    L.entered += n; drawDots();
    if (L.entered.length < pinLen()) return;
    var pin = L.entered;
    if (L.mode === 'set1') { L.first = pin; setTimeout(function () { showLock('set2'); }, 150); return; }
    lockBusy = true;
    try {
      if (L.mode === 'set2') {
        if (pin !== L.first) { L.first = ''; showLock('set1'); $('lockMsg').textContent = '두 번 입력한 비밀번호가 달라요. 처음부터 다시 해 주세요'; return; }
        var salt = Core.b64(crypto.getRandomValues(new Uint8Array(16)));
        try { localStorage.setItem(LOCK_KEY, JSON.stringify({ salt: salt, hash: await pinHash(pin, salt), len: pin.length })); }
        catch (e) { hideLock(); toast('이 브라우저에서는 비밀번호를 저장할 수 없어요'); return; }
        L.first = ''; hideLock(); fillLockInfo(); toast('비밀번호를 걸었어요 🔒'); return;
      }
      var d = lockData();
      if (!d || (await pinHash(pin, d.salt)) !== d.hash) {
        L.fails++;
        if (L.fails >= 5) { L.until = Date.now() + 30000; L.fails = 0; lockFail('5번 틀렸어요. 30초 뒤에 다시 해 주세요'); }
        else lockFail('비밀번호가 틀렸어요 (' + L.fails + '/5)');
        return;
      }
      L.fails = 0;
      if (L.mode === 'unlock') { hideLock(); if (S.ready) reload(false); return; }
      if (L.mode === 'old') { showLock('set1'); return; }
      if (L.mode === 'off') { try { localStorage.removeItem(LOCK_KEY); } catch (e) {} hideLock(); fillLockInfo(); toast('잠금을 껐어요'); }
    } finally { lockBusy = false; }
  }
  async function lockForgot() {
    var ok = await confirmBox('비밀번호를 잊었다면, 이 기기에 저장된 토큰과 열쇠를 지우고 처음 설정부터 다시 해야 해요.\n대화는 저장소에 그대로 남아 있어서, 토큰과 원래 열쇠를 다시 넣으면 모두 돌아와요.', '지우고 다시 설정', true);
    if (!ok) return;
    try { localStorage.removeItem(LOCK_KEY); } catch (e) {}
    Core.token(''); Core.keyText(''); location.reload();
  }
  function fillLockInfo() {
    var on = lockOn();
    $('lockInfo').textContent = on ? '🔒 켜져 있어요. 앱을 열 때와 1분 넘게 나갔다 돌아올 때 비밀번호를 물어요.' : '꺼져 있어요. 비밀번호 4자리를 걸면 채팅방을 열 때마다 물어봐요. (이 기기에만 적용)';
    $('lockSetBtn').textContent = on ? '비밀번호 바꾸기' : '비밀번호 설정';
    $('lockOffBtn').hidden = !on;
  }

  // ---------------------------------------------------------------- 입력창
  function autosize(ta) { if (!ta) return; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; }

  // ---------------------------------------------------------------- 연결
  function bindAll() {
    // 설치
    $('tokenBtn').onclick = onToken;
    $('newKeyBtn').onclick = onNewKey;
    $('copyKeyBtn').onclick = function () { copy(freshKey); };
    $('keyDoneBtn').onclick = onKeyDone;
    $('keyPasteBtn').onclick = onKeyPaste;

    // 탭
    $('tabs').onclick = function (e) { var b = e.target.closest('button'); if (b) switchTab(b.dataset.tab); };

    // 채팅
    var ta = $('msgInput');
    ta.addEventListener('input', function () { autosize(ta); });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !TOUCH && !e.isComposing) { e.preventDefault(); sendText(); }
    });
    ta.addEventListener('focus', function () { if (TOUCH) document.body.classList.add('typing-kb'); setTimeout(scrollBottom, 250); });
    ta.addEventListener('blur', function () { document.body.classList.remove('typing-kb'); });
    $('composer').onsubmit = function (e) { e.preventDefault(); sendText(); if (TOUCH) ta.focus(); };
    $('sendBtn').addEventListener('pointerdown', function (e) { e.preventDefault(); });   // 누를 때 키보드가 내려가지 않게
    $('photoBtn').onclick = function () { $('photoInput').click(); };
    $('photoInput').onchange = function () { var f = Array.prototype.slice.call(this.files || []); this.value = ''; if (f.length) sendPhotos(f); };
    $('reloadBtn').onclick = function () { reload(false).then(function () { toast('새로 고쳤어요'); }); };
    $('favBtn').onclick = showFavs;
    $('searchBtn').onclick = showSearch;

    var box = $('messages');
    box.addEventListener('scroll', function () {
      if (box.scrollTop < 40 && S.shown < S.store.chat.length) { S.shown += 200; renderChat('keep'); }
    });
    var lastTap = { id: '', t: 0 };
    box.addEventListener('click', function (e) {
      var r = e.target.closest('[data-retry]');
      if (r) { delete S.failed[r.dataset.retry]; renderChat(false); fire(); return; }
      var im = e.target.closest('.js-img img');
      if (im) { $('viewerImg').src = im.src; $('viewer').hidden = false; return; }
      var chip = e.target.closest('.ooc');
      if (chip) {   // 두 번 누르면 원문 수정
        var now = Date.now();
        if (lastTap.id === chip.dataset.id && now - lastTap.t < 400) { var m = findMsg(chip.dataset.id); if (m) editMsg(m); lastTap.id = ''; }
        else lastTap = { id: chip.dataset.id, t: now };
      }
    });
    longPress(box, '[data-id]', msgMenu);
    $('viewer').onclick = function () { $('viewer').hidden = true; };

    // 패널
    $('panelClose').onclick = closePanel;
    $('panelBody').addEventListener('click', function (e) { var j = e.target.closest('[data-jump]'); if (j) jumpTo(j.dataset.jump); });

    // 편지
    $('letterList').addEventListener('click', function (e) {
      if (e.target.closest('#getLetterBtn')) return getLetter();
      var it = e.target.closest('[data-letter]'); if (it) { S.openLetter = it.dataset.letter; renderLetterDetail(); $('letterDetail').scrollTop = 0; }
    });
    longPress($('letterList'), '[data-letter]', letterMenu);
    $('letterDetail').addEventListener('click', function (e) { if (e.target.closest('#replySend')) sendReply(); });
    $('letterBack').onclick = function () { S.openLetter = null; renderLetters(); };

    // 설정
    buildPromptFields();
    $('settingsBody').addEventListener('input', function (e) {
      if (e.target.matches('textarea.auto')) autosize(e.target);
      if (e.target.dataset.k === 'temperature') $('tempVal').textContent = Number(e.target.value).toFixed(2);
      if (e.target.dataset.k && e.target.dataset.k.indexOf('prompt.') === 0) updateCounts();
      if (e.target.dataset.k) updateSaveBar();
    });
    $('settingsBody').addEventListener('change', function (e) { if (e.target.dataset.k) updateSaveBar(); });
    $('settingsBody').addEventListener('toggle', function (e) {
      if (e.target.open) e.target.querySelectorAll('textarea.auto').forEach(autosize);
      if (e.target.open && e.target.querySelector('#archiveList')) loadArchiveList();
    }, true);
    $('saveBtn').onclick = saveSettings;
    $('revertBtn').onclick = function () { fillSettings(); paintBg(); toast('되돌렸어요'); };
    $('setPhotoBtn').onclick = function () { $('setPhotoInput').click(); };
    $('bgPickBtn').onclick = function () { $('bgInput').click(); };
    $('bgInput').onchange = function () { var f = this.files && this.files[0]; this.value = ''; if (f) pickBg(f); };
    $('bgResetBtn').onclick = function () { S.bgPending = ''; paintBg(''); updateSaveBar(); toast('저장을 누르면 기본 배경으로 바뀌어요'); };
    $('setPhotoInput').onchange = function () { var f = this.files && this.files[0]; this.value = ''; if (f) pickProfilePhoto(f); };
    $('memSaveBtn').onclick = saveMemory;
    $('memRunBtn').onclick = runMemory;
    $('archiveList').addEventListener('click', function (e) { var a = e.target.closest('[data-arch]'); if (a) openArchive(a.dataset.arch); });
    $('devTokenSave').onclick = devTokenSave;
    $('devTokenClear').onclick = devTokenClear;
    $('devKey').onclick = function () {
      var el = $('devKey');
      if (el.classList.contains('masked')) { el.textContent = Core.keyText() || '(없음)'; el.classList.remove('masked'); }
      else { el.textContent = '눌러서 보기'; el.classList.add('masked'); }
    };
    $('devKeyCopy').onclick = function () { copy(Core.keyText()); };
    $('devKeySave').onclick = devKeySave;

    // 잠금
    $('lockPad').addEventListener('click', function (e) { var bt = e.target.closest('button'); if (bt) lockInput(bt.dataset.n); });
    window.addEventListener('keydown', function (e) {
      if ($('lock').hidden) return;
      if (/^[0-9]$/.test(e.key)) lockInput(e.key); else if (e.key === 'Backspace') lockInput('del');
    });
    $('lockForgot').onclick = lockForgot;
    $('lockSetBtn').onclick = function () { showLock(lockOn() ? 'old' : 'set1'); };
    $('lockOffBtn').onclick = function () { showLock('off'); };
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') L.hiddenAt = Date.now();
      else if (lockOn() && $('lock').hidden && L.hiddenAt && Date.now() - L.hiddenAt > LOCK_AFTER && Core.token() && Core.keyText()) showLock('unlock');
    });

    // 돌아오면 다시 읽기
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && $('lock').hidden && S.ready && !S.running && !S.sending && Core.token() && Core.keyText()) reload(false);
    });
    // 뒤로 가기 대신 겹친 창 닫기
    window.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('viewer').hidden) $('viewer').hidden = true;
      else if (!$('sheetBg').hidden) $('sheetBg').click();
      else if (!$('panel').hidden) closePanel();
    });
  }

  boot();
})();
