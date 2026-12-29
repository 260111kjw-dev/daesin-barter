(function () {
  'use strict';

  const { api, ui } = window.Barter;
  const APP = document.getElementById('app');
  const PAGE_SIZE = window.APP_CONFIG.PAGE_SIZE || 24;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const REDUCE_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const views = (window.Barter.views = window.Barter.views || {});

  let session = null;
  let profile = null;
  let profileFor = null;
  let routeToken = 0;
  let cleanups = [];
  let currentRoute = { path: '/', query: new URLSearchParams() };
  let renderedOnce = false;
  let loggingOut = false;
  let unreadIds = new Set();
  let newsFor = null;
  let stopNews = null;
  let likedIds = new Set();
  let previousPath = '';
  let pendingScroll = 0;

  /* ================================================================== */
  /* 라우팅 도우미                                                        */
  /* ================================================================== */

  function addCleanup(fn) {
    if (typeof fn === 'function') cleanups.push(fn);
  }

  function runCleanups() {
    while (cleanups.length) {
      const fn = cleanups.pop();
      try { fn(); } catch (err) { console.warn(err); }
    }
  }

  function scrollBehavior() {
    return REDUCE_MOTION ? 'auto' : 'smooth';
  }

  function setTitle(text) {
    document.title = text ? text + ' · 대신교환' : '대신교환';
  }

  function parseHash(hash) {
    let raw = String(hash || '');
    if (raw.indexOf('#/') === 0) raw = raw.slice(1);
    else raw = '/';

    const qi = raw.indexOf('?');
    const pathPart = qi === -1 ? raw : raw.slice(0, qi);
    const queryPart = qi === -1 ? '' : raw.slice(qi + 1);
    let path = pathPart;
    if (path.length > 1) path = path.replace(/\/+$/, '');
    if (!path) path = '/';
    return { path: path, query: new URLSearchParams(queryPart) };
  }

  function navigate(path) {
    const normalized = path.charAt(0) === '/' ? path : '/' + path;
    const target = '#' + normalized;
    if (location.hash === target) handleRoute();
    else location.hash = target;
  }

  function replaceRoute(path) {
    const normalized = path.charAt(0) === '/' ? path : '/' + path;
    location.replace('#' + normalized);
  }

  function loginRoute(next) {
    return '/login?next=' + encodeURIComponent(next || '/');
  }

  function isProtectedPath(path) {
    return (
      path === '/new' || path === '/my' || path === '/likes' || path === '/exchanges' ||
      path.indexOf('/edit/') === 0 || path.indexOf('/exchange/') === 0
    );
  }

  // 로그인 후 돌아갈 곳은 이 사이트 안의 안전한 경로만 허용합니다.
  function safeNext(raw, fallback) {
    const value = String(raw || '');
    if (!value || value.charAt(0) !== '/') return fallback;
    if (value.indexOf('//') === 0 || value.indexOf('\\') !== -1) return fallback;
    if (/^\/(?:new|my|likes|exchanges|item\/[0-9a-fA-F-]{36}|edit\/[0-9a-fA-F-]{36}|exchange\/[0-9a-fA-F-]{36})?$/.test(value)) return value;
    return fallback;
  }

  function isCurrent(token) {
    return token === routeToken;
  }

  /* ================================================================== */
  /* 로그인 상태와 헤더                                                    */
  /* ================================================================== */

  function currentNickname() {
    if (profile && profile.nickname) return profile.nickname;
    const meta = session && session.user && session.user.user_metadata;
    const nick = meta && typeof meta.nickname === 'string' ? meta.nickname.trim() : '';
    return nick || '학생';
  }

  function updateHeader() {
    const nav = document.getElementById('nav-links');
    if (!nav) return;
    if (session) {
      nav.innerHTML =
        '<a class="nav-link nav-desktop" href="#/" data-home-list>둘러보기</a>' +
        '<a class="nav-link nav-desktop" href="#/exchanges">교환<span class="nav-badge" hidden></span></a>' +
        '<a class="nav-link nav-desktop" href="#/likes">좋아요</a>' +
        '<a class="nav-link nav-desktop" href="#/my">내 물건</a>' +
        '<span class="nav-nickname nav-desktop">' + ui.esc(currentNickname()) + '님</span>' +
        '<button class="nav-link nav-desktop" type="button" data-action="logout">로그아웃</button>' +
        '<a class="btn btn-primary btn-small nav-cta nav-desktop" href="#/new">올리기</a>';
    } else {
      nav.innerHTML =
        '<a class="nav-link nav-desktop" href="#/" data-home-list>둘러보기</a>' +
        '<a class="nav-link" href="#/login">로그인</a>' +
        '<a class="btn btn-primary btn-small nav-cta" href="#/signup">가입하기</a>';
    }
    renderTabbar();
    renderBadge();
    markCurrentNav();
  }

  /** 휴대폰에서 엄지로 누르기 쉬운 아래쪽 메뉴 (로그인했을 때만) */
  function renderTabbar() {
    const bar = document.getElementById('tabbar');
    if (!bar) return;
    bar.hidden = !session;
    document.body.classList.toggle('has-tabs', !!session);
    const tab = function (href, icon, label, extra, attr) {
      return '<a class="tab" href="' + href + '"' + (attr || '') + '><span class="tab-icon">' + ui.icon(icon, 23) + (extra || '') + '</span><span>' + label + '</span></a>';
    };
    bar.innerHTML = !session ? '' :
      tab('#/', 'search', '둘러보기', '', ' data-home-list') +
      tab('#/new', 'plus', '올리기') +
      tab('#/likes', 'heart', '좋아요') +
      tab('#/exchanges', 'swap', '교환', '<span class="nav-badge" hidden></span>') +
      tab('#/my', 'user', '내 물건');
  }

  /* ================================================================== */
  /* 좋아요                                                                */
  /* ================================================================== */

  function likeButtonHtml(item, big) {
    const uid = session && session.user ? session.user.id : null;
    if (!item || !item.id || (uid && uid === item.user_id)) return '';
    const id = String(item.id);
    const on = likedIds.has(id);
    return '<button class="like-btn' + (big ? ' like-btn--big btn btn-secondary' : '') + '" type="button" data-like="' + ui.esc(id) + '" aria-pressed="' + on + '"' +
      (big ? '' : ' aria-label="' + ui.esc(item.title || '물건') + ' 좋아요"') + '>' +
      ui.icon('heart', big ? 20 : 21) + (big ? '<span data-like-text>' + (on ? '좋아요한 물건' : '좋아요') + '</span>' : '') + '</button>';
  }

  function syncLikes(id) {
    document.querySelectorAll('[data-like]').forEach(function (btn) {
      const itemId = btn.getAttribute('data-like');
      if (id && itemId !== id) return;
      const on = likedIds.has(itemId);
      btn.setAttribute('aria-pressed', String(on));
      const text = btn.querySelector('[data-like-text]');
      if (text) text.textContent = on ? '좋아요한 물건' : '좋아요';
    });
  }

  async function refreshLikes() {
    const uid = session && session.user ? session.user.id : null;
    likedIds = new Set();
    if (uid) {
      try {
        const ids = await api.fetchLikedIds();
        if (!session || !session.user || session.user.id !== uid) return;
        ids.forEach(function (v) { likedIds.add(v); });
      } catch (err) {
        console.warn('[likes]', err);
      }
    }
    syncLikes();
  }

  async function toggleLike(btn) {
    const id = btn.getAttribute('data-like');
    if (!session) {
      ui.toast('좋아요를 누르려면 로그인해 주세요.');
      navigate(loginRoute(currentRoute.path));
      return;
    }
    if (btn.getAttribute('aria-busy') === 'true') return;
    btn.setAttribute('aria-busy', 'true');
    const on = !likedIds.has(id);
    if (on) likedIds.add(id); else likedIds.delete(id);
    syncLikes(id);
    if (on && !REDUCE_MOTION && btn.animate) {
      btn.querySelector('.icon').animate([{ transform: 'scale(0.7)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
    }
    try {
      await api.setLike(id, on);
      ui.toast(on ? '좋아요에 담았어요.' : '좋아요를 취소했어요.');
    } catch (err) {
      console.error(err);
      if (on) likedIds.delete(id); else likedIds.add(id);
      syncLikes(id);
      ui.toast(api.friendlyError(err, '좋아요를 저장하지 못했어요. 다시 눌러 주세요.'), 'error');
    } finally {
      btn.removeAttribute('aria-busy');
    }
  }

  /* ================================================================== */
  /* 새 소식 표시                                                          */
  /* ================================================================== */

  function renderBadge() {
    const n = unreadIds.size;
    document.querySelectorAll('.nav-badge').forEach(function (badge) {
      badge.hidden = n === 0;
      badge.innerHTML = n === 0 ? '' : '<span aria-hidden="true">' + (n > 9 ? '9+' : n) + '</span><span class="sr-only">새 소식 ' + n + '개</span>';
    });
  }

  async function refreshUnread() {
    const uid = session && session.user ? session.user.id : null;
    if (!uid) {
      unreadIds = new Set();
      renderBadge();
      return;
    }
    try {
      const rows = await api.fetchUnread();
      if (!session || !session.user || session.user.id !== uid) return;
      const next = new Set(rows.map(function (r) { return String(r.exchange_id); }));
      const before = unreadIds;
      const changed = next.size !== before.size || Array.from(next).some(function (v) { return !before.has(v); });
      unreadIds = next;
      renderBadge();
      if (changed) document.dispatchEvent(new CustomEvent('barter:unread'));
    } catch (err) {
      console.warn('[unread]', err);
    }
  }

  async function markRead(exchangeId) {
    try {
      await api.markExchangeRead(exchangeId);
      unreadIds.delete(String(exchangeId));
      renderBadge();
    } catch (err) {
      console.warn('[read]', err);
    }
  }

  const onNews = ui.debounce(function () {
    refreshUnread();
    document.dispatchEvent(new CustomEvent('barter:news'));
  }, 500);

  function syncNews() {
    const uid = session && session.user ? session.user.id : null;
    if (uid === newsFor) return;
    if (stopNews) stopNews();
    stopNews = null;
    newsFor = uid;
    unreadIds = new Set();
    renderBadge();
    // 로그인 콜백 안에서 바로 요청하면 멈출 수 있어 한 박자 뒤에 시작합니다.
    if (uid) {
      window.setTimeout(function () {
        if (newsFor !== uid || stopNews) return;
        stopNews = api.subscribeNews(onNews);
        refreshUnread();
      }, 0);
    }
  }

  function applySession(nextSession) {
    const prevUid = session && session.user ? session.user.id : null;
    const nextUid = nextSession && nextSession.user ? nextSession.user.id : null;
    session = nextSession && nextSession.user ? nextSession : null;
    if (!session) {
      profile = null;
      profileFor = null;
    } else if (prevUid !== nextUid) {
      profile = null;
      profileFor = null;
    }
    syncNews();
    if (prevUid !== nextUid) refreshLikes();
  }

  async function refreshProfile() {
    if (!session || !session.user) {
      profile = null;
      profileFor = null;
      updateHeader();
      return;
    }
    const uid = session.user.id;
    try {
      const row = await api.fetchProfile(uid);
      if (session && session.user && session.user.id === uid) {
        const meta = session.user.user_metadata;
        const metaNick = meta && typeof meta.nickname === 'string' ? meta.nickname.trim() : '';
        profile = { nickname: (row && row.nickname) || metaNick || '학생' };
        profileFor = uid;
      }
    } catch (err) {
      console.warn('[profile]', err);
      if (session && session.user && session.user.id === uid && profileFor !== uid) {
        profile = { nickname: currentNickname() };
        profileFor = uid;
      }
    }
    updateHeader();
  }

  async function adoptSession(authSession) {
    applySession(authSession);
    updateHeader();
    await refreshProfile();
  }

  async function handleLogoutClick() {
    if (loggingOut) return;
    loggingOut = true;
    try {
      await api.signOut();
    } catch (err) {
      console.warn('[logout]', err);
    }
    loggingOut = false;
    applySession(null);
    updateHeader();
    ui.toast('로그아웃했어요.');
    if (currentRoute.path === '/') handleRoute();
    else navigate('/');
  }

  /* ================================================================== */
  /* 공통 화면 조각                                                        */
  /* ================================================================== */

  function showAlert(el, message) {
    if (!el) return;
    el.innerHTML = ui.icon('alert', 20) + '<span>' + ui.esc(message) + '</span>';
    el.hidden = false;
  }

  function hideAlert(el) {
    if (!el) return;
    el.hidden = true;
    el.innerHTML = '';
  }

  function setInputError(input, message) {
    if (!input) return;
    const field = input.closest('.field');
    input.setAttribute('aria-invalid', 'true');
    if (!field) return;
    field.classList.add('has-error');
    const err = field.querySelector('.field-error');
    if (err) {
      err.textContent = message;
      err.hidden = false;
    }
  }

  function clearInputError(input) {
    if (!input) return;
    const field = input.closest('.field');
    input.removeAttribute('aria-invalid');
    if (!field) return;
    if (!field.querySelector('[aria-invalid="true"]')) field.classList.remove('has-error');
    const err = field.querySelector('.field-error');
    if (err && !field.querySelector('[aria-invalid="true"]')) {
      err.textContent = '';
      err.hidden = true;
    }
  }

  function setGroupError(fieldset, message) {
    if (!fieldset) return;
    fieldset.classList.add('has-error');
    const err = fieldset.querySelector('.field-error');
    if (err) {
      err.textContent = message;
      err.hidden = false;
    }
  }

  function clearGroupError(fieldset) {
    if (!fieldset) return;
    fieldset.classList.remove('has-error');
    const err = fieldset.querySelector('.field-error');
    if (err) {
      err.textContent = '';
      err.hidden = true;
    }
  }

  function focusFirstInvalid(el) {
    if (!el) return;
    let target = el;
    if (el.matches && el.matches('fieldset')) target = el.querySelector('input[type="radio"]');
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
    }
    if (el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
  }

  function attachImageFallbacks(root) {
    if (!root) return;
    root.querySelectorAll('img[data-fallback]').forEach(function (img) {
      function markBroken() {
        if (img.dataset.broken === '1') return;
        img.dataset.broken = '1';
        const holder = img.closest('[data-photo-holder]');
        if (holder) {
          holder.classList.add('is-broken');
          holder.innerHTML =
            '<span class="media-fallback">' + ui.icon('image', 28) + '<span>사진을 불러오지 못했어요</span></span>';
        } else {
          img.remove();
        }
      }
      if (img.complete && img.naturalWidth === 0) {
        markBroken();
        return;
      }
      img.addEventListener('error', markBroken, { once: true });
    });
  }

  function skeletonGridHtml(count) {
    let out = '';
    for (let i = 0; i < count; i += 1) {
      out +=
        '<div class="item-skel" aria-hidden="true">' +
          '<div class="sk-media"></div>' +
          '<div class="sk-line sk-line--short"></div>' +
          '<div class="sk-line sk-line--title"></div>' +
          '<div class="sk-line sk-line--meta"></div>' +
        '</div>';
    }
    return out;
  }

  function emptyStateHtml(opts) {
    const o = opts || {};
    return (
      '<div class="empty">' +
        '<div class="empty-icon">' + ui.icon(o.icon || 'box', 30) + '</div>' +
        '<h3 class="empty-title">' + ui.esc(o.title || '') + '</h3>' +
        '<p class="empty-sub">' + ui.esc(o.sub || '') + '</p>' +
        (o.action ? '<div class="empty-action">' + o.action + '</div>' : '') +
      '</div>'
    );
  }

  function inlineErrorHtml(title, message) {
    return (
      '<div class="empty empty--error">' +
        '<div class="empty-icon empty-icon--danger">' + ui.icon('alert', 30) + '</div>' +
        '<h3 class="empty-title">' + ui.esc(title) + '</h3>' +
        '<p class="empty-sub">' + ui.esc(message) + '</p>' +
        '<div class="empty-action"><button class="btn btn-secondary" type="button" data-action="retry">다시 시도</button></div>' +
      '</div>'
    );
  }

  function itemCardHtml(item, opts) {
    const o = opts || {};
    const id = encodeURIComponent(String(item.id || ''));
    const title = ui.esc(item.title || '');
    const photo = ui.esc(api.photoUrl(item.photo_path));

    // 사진 오른쪽 위 모서리 표시: 예약 중/교환 완료가 우선, 아니면 '교환 가능!'
    let cornerBadge = '';
    if (item.status === 'reserved') {
      cornerBadge = '<span class="item-badge item-badge--corner item-badge--reserved">예약 중</span>';
    } else if (item.status === 'completed') {
      cornerBadge = '<span class="item-done">교환됐어요</span>';
    } else if (o.match) {
      cornerBadge = '<span class="item-badge item-badge--corner item-badge--match">교환 가능!</span>';
    }

    return (
      '<article class="item-card' + (item.status === 'completed' ? ' item-card--done' : '') + '">' +
        '<a class="item-card-link" href="#/item/' + id + '">' +
          '<div class="item-media" data-photo-holder>' +
            '<img src="' + photo + '" alt="' + title + ' 사진" loading="lazy" decoding="async" data-fallback>' +
            '<span class="item-badge">' + ui.esc(item.category) + '</span>' +
            cornerBadge +
          '</div>' +
          '<div class="item-body">' +
            '<p class="item-want"><span class="want-dot" aria-hidden="true"></span>받고 싶어요 · ' + ui.esc(ui.wantText(item)) + '</p>' +
            '<h3 class="item-title">' + title + '</h3>' +
            '<p class="item-meta">' + ui.esc(ui.metaText(item)) + '</p>' +
          '</div>' +
        '</a>' +
        '<div class="like-slot">' + likeButtonHtml(item) + '</div>' +
      '</article>'
    );
  }

  /* 두 물건을 나란히 보여 주는 공통 조각 (교환 화면 · 채팅 화면) */
  function pairSideHtml(item) {
    const it = item || {};
    const id = encodeURIComponent(String(it.id || ''));
    const title = ui.esc(it.title || '물건');
    const photo = it.photo_path ? api.photoUrl(it.photo_path) : '';
    const media = photo
      ? '<img src="' + ui.esc(photo) + '" alt="' + title + ' 사진" loading="lazy" decoding="async" data-fallback>'
      : '<span class="media-fallback">' + ui.icon('image', 24) + '<span>사진이 없어요</span></span>';
    const nick = it.profiles ? ui.nicknameOf(it) : '';
    return (
      '<a class="pair-side" href="#/item/' + id + '">' +
        '<span class="pair-media' + (photo ? '' : ' is-broken') + '" data-photo-holder>' + media + '</span>' +
        '<span class="pair-title">' + title + '</span>' +
        (nick ? '<span class="pair-nick">' + ui.esc(nick) + '</span>' : '') +
      '</a>'
    );
  }

  function pairHtml(a, b, opts) {
    const o = opts || {};
    const labels = o.labels || [];
    return (
      '<div class="pair">' +
        '<div class="pair-item">' +
          (labels[0] ? '<span class="pair-label">' + ui.esc(labels[0]) + '</span>' : '') +
          pairSideHtml(a) +
        '</div>' +
        '<span class="pair-arrow" aria-hidden="true">' + ui.icon('swap', 22) + '</span>' +
        '<div class="pair-item">' +
          (labels[1] ? '<span class="pair-label">' + ui.esc(labels[1]) + '</span>' : '') +
          pairSideHtml(b) +
        '</div>' +
      '</div>'
    );
  }

  function statusChip(status) {
    const labels = {
      pending: '대답 기다리는 중',
      accepted: '약속 중',
      completed: '교환 완료',
      cancelled: '취소됨',
      available: '교환 가능',
      reserved: '예약 중',
    };
    return (
      '<span class="status-chip status-chip--' + ui.esc(status) + '">' +
        ui.esc(labels[status] || status || '') +
      '</span>'
    );
  }

  function specRow(label, value) {
    return '<div class="spec-row"><dt>' + ui.esc(label) + '</dt><dd>' + ui.esc(value) + '</dd></div>';
  }

  function choiceHtml(group, value, id, checked, opts) {
    const o = opts || {};
    return (
      '<div class="choice' + (o.wide ? ' choice--wide' : '') + '">' +
        '<input type="radio" name="' + ui.esc(group) + '" id="' + ui.esc(id) + '" value="' + ui.esc(value) + '"' + (checked ? ' checked' : '') + '>' +
        '<label for="' + ui.esc(id) + '">' + ui.esc(o.label || value) + '</label>' +
      '</div>'
    );
  }

  function wirePasswordToggles(root) {
    if (!root) return;
    root.querySelectorAll('[data-pw-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const input = document.getElementById(btn.getAttribute('data-pw-toggle'));
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 보기');
        btn.innerHTML = ui.icon(show ? 'eye-off' : 'eye', 20);
        input.focus({ preventScroll: true });
      });
    });
  }

  function renderLoading(text) {
    APP.innerHTML =
      '<div class="state-loading" role="status">' +
        '<span class="spinner spinner--dark" aria-hidden="true"></span>' +
        '<p>' + ui.esc(text || '불러오는 중…') + '</p>' +
      '</div>';
  }

  function renderNotFound(title, sub) {
    setTitle('페이지를 찾을 수 없음');
    APP.innerHTML =
      '<section class="state-page view-enter">' +
        '<div class="state-icon">' + ui.icon('search', 30) + '</div>' +
        '<h1 class="state-title">' + ui.esc(title || '페이지를 찾을 수 없어요.') + '</h1>' +
        '<p class="state-sub">' + ui.esc(sub || '주소가 바뀌었거나 없는 페이지예요.') + '</p>' +
        '<div class="state-actions"><a class="btn btn-primary" href="#/">둘러보기</a></div>' +
      '</section>';
  }

  function renderForbidden() {
    setTitle('권한 없음');
    APP.innerHTML =
      '<section class="state-page view-enter">' +
        '<div class="state-icon">' + ui.icon('lock', 30) + '</div>' +
        '<h1 class="state-title">내가 올린 물건만 고칠 수 있어요.</h1>' +
        '<p class="state-sub">다른 친구가 올린 물건은 수정하거나 삭제할 수 없어요.</p>' +
        '<div class="state-actions">' +
          '<a class="btn btn-primary" href="#/my">내 물건 보기</a>' +
          '<a class="btn btn-secondary" href="#/">둘러보기</a>' +
        '</div>' +
      '</section>';
  }

  function renderErrorState(err) {
    if (err) console.error('[view]', err);
    const message = api.friendlyError(err, '잠시 후 다시 시도해 주세요.');
    setTitle('문제가 생겼어요');
    APP.innerHTML =
      '<section class="state-page view-enter">' +
        '<div class="state-icon state-icon--danger">' + ui.icon('alert', 30) + '</div>' +
        '<h1 class="state-title">불러오지 못했어요.</h1>' +
        '<p class="state-sub">' + ui.esc(message) + '</p>' +
        '<div class="state-actions">' +
          '<button class="btn btn-primary" type="button" data-action="reload-view">다시 시도</button>' +
          '<a class="btn btn-secondary" href="#/">둘러보기</a>' +
        '</div>' +
      '</section>';
  }

  async function deleteItemFlow(item, btn) {
    const user = session && session.user;
    if (!user) {
      ui.toast('다시 로그인해 주세요.', 'error');
      replaceRoute(loginRoute(safeNext(currentRoute.path, '/')));
      return false;
    }
    const ok = await ui.confirmDialog({
      title: '물건을 삭제할까요?',
      message: '‘' + item.title + '’ 물건을 삭제하면 되돌릴 수 없어요.',
      confirmText: '삭제',
    });
    if (!ok) return false;
    if (btn && btn.isConnected) ui.setButtonLoading(btn, true, '삭제하는 중…');
    try {
      await api.deleteItem(user.id, item);
      return true;
    } catch (err) {
      console.error(err);
      if (btn && btn.isConnected) ui.setButtonLoading(btn, false);
      ui.toast(api.friendlyError(err, '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.'), 'error');
      return false;
    }
  }

  /* ================================================================== */
  /* 라우터                                                              */
  /* ================================================================== */

  function guardAuth(route) {
    if (session && session.user) return true;
    replaceRoute(loginRoute(route.path));
    return false;
  }

  /** 지금 보고 있는 메뉴를 표시합니다. */
  function markCurrentNav() {
    document.querySelectorAll('#nav-links a[href], #tabbar a[href]').forEach(function (a) {
      if (a.getAttribute('href') === '#' + currentRoute.path) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function itemIdOf(path) {
    const m = /^\/item\/([0-9a-f-]{36})$/i.exec(path);
    return m ? m[1].toLowerCase() : '';
  }

  function cardMedia(id) {
    const link = APP.querySelector('.item-card-link[href="#/item/' + id + '"]');
    return link ? link.querySelector('.item-media') : null;
  }

  /**
   * 화면을 옮길 때 이전 화면이 사라지고 다음 화면이 떠오르게 이어 줍니다.
   * 목록과 상세 사이에서는 누른 사진이 그대로 커지거나 작아지며 따라갑니다.
   * 브라우저가 지원하지 않거나 움직임 줄이기를 켰으면 바로 화면만 바꿉니다.
   */
  function morphRoute() {
    const from = currentRoute.path;
    const to = parseHash(location.hash).path;
    if (REDUCE_MOTION || document.hidden || typeof document.startViewTransition !== 'function') {
      handleRoute();
      return;
    }
    const isList = function (path) { return path === '/' || path === '/likes'; };
    const opening = isList(from) && itemIdOf(to);
    const closing = isList(to) && itemIdOf(from);
    const source = opening ? cardMedia(opening) : (closing ? APP.querySelector('.detail-media') : null);
    if (source) source.style.viewTransitionName = 'item-photo';
    let landed = null;
    const move = document.startViewTransition(async function () {
      const wait = function (ms) { return new Promise(function (done) { window.setTimeout(done, ms); }); };
      if (source) source.style.viewTransitionName = '';
      // 인터넷이 느리면 오래 멈춰 있지 않고 바로 넘어갑니다.
      await Promise.race([handleRoute(), wait(source ? 700 : 250)]);
      if (!source) return;
      landed = opening ? APP.querySelector('.detail-media') : cardMedia(closing);
      if (!landed) return;
      const img = landed.querySelector('img');
      if (img && img.decode) await Promise.race([img.decode().catch(function () {}), wait(160)]);
      landed.style.viewTransitionName = 'item-photo';
    });
    const clear = function () { if (landed) landed.style.viewTransitionName = ''; };
    move.finished.then(clear, clear);
    move.ready.catch(function () {});
  }

  async function handleRoute() {
    const token = ++routeToken;
    runCleanups();

    const dialog = document.getElementById('confirm-dialog');
    if (dialog && dialog.open) {
      try { dialog.close(); } catch (err) { /* ignore */ }
    }

    const route = parseHash(location.hash);
    if (currentRoute.path !== route.path) previousPath = currentRoute.path;
    currentRoute = route;
    pendingScroll = 0;
    markCurrentNav();
    const segs = route.path.split('/').filter(Boolean);

    try {
      if (route.path === '/') {
        await views.home(route, token);
      } else if (segs.length === 2 && segs[0] === 'item' && UUID_RE.test(segs[1])) {
        await views.item(route, token, segs[1].toLowerCase());
      } else if (route.path === '/login') {
        await views.login(route, token);
      } else if (route.path === '/signup') {
        await views.signup(route, token);
      } else if (route.path === '/new') {
        if (!guardAuth(route)) return;
        await views.newItem(route, token);
      } else if (segs.length === 2 && segs[0] === 'edit' && UUID_RE.test(segs[1])) {
        if (!guardAuth(route)) return;
        await views.editItem(route, token, segs[1].toLowerCase());
      } else if (route.path === '/my') {
        if (!guardAuth(route)) return;
        await views.my(route, token);
      } else if (route.path === '/likes') {
        if (!guardAuth(route)) return;
        await views.likes(route, token);
      } else if (route.path === '/exchanges') {
        if (!guardAuth(route)) return;
        await views.exchanges(route, token);
      } else if (segs.length === 2 && segs[0] === 'exchange' && UUID_RE.test(segs[1])) {
        if (!guardAuth(route)) return;
        await views.exchange(route, token, segs[1].toLowerCase());
      } else {
        renderNotFound('페이지를 찾을 수 없어요.', '주소가 바뀌었거나 없는 페이지예요.');
      }
    } catch (err) {
      if (!isCurrent(token)) return;
      renderErrorState(err);
    }

    if (!isCurrent(token)) return;

    if (renderedOnce) {
      window.scrollTo(0, pendingScroll);
      try { APP.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
    renderedOnce = true;
  }

  /* ================================================================== */
  /* 시작                                                                */
  /* ================================================================== */

  async function init() {
    document.addEventListener('click', function (event) {
      if (event.target.closest('[data-action="reload-view"]')) {
        handleRoute();
        return;
      }
      const like = event.target.closest('[data-like]');
      if (like) {
        toggleLike(like);
        return;
      }
      // 로고나 메뉴로 홈에 가면 검색 조건을 비우고 처음부터 보여 줍니다.
      const home = event.target.closest('.site-header a[href="#/"], #tabbar a[href="#/"], a[data-home-list]');
      if (home) {
        views.homeReset(home.hasAttribute('data-home-list'));
        if (currentRoute.path === '/' && !event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          handleRoute();
        }
        return;
      }
      const btn = event.target.closest('[data-action="logout"]');
      if (!btn) return;
      event.preventDefault();
      handleLogoutClick();
    });

    api.onAuthStateChange(function (event, newSession) {
      const beforeUid = session && session.user ? session.user.id : null;
      applySession(newSession);
      updateHeader();
      const afterUid = session && session.user ? session.user.id : null;
      if (afterUid && profileFor !== afterUid) {
        window.setTimeout(function () { refreshProfile(); }, 0);
      }
      if (event === 'SIGNED_OUT' && beforeUid && !loggingOut && isProtectedPath(currentRoute.path)) {
        replaceRoute(loginRoute(safeNext(currentRoute.path, '/')));
      }
    });

    updateHeader();

    try {
      const { data } = await api.getSession();
      applySession(data && data.session ? data.session : null);
    } catch (err) {
      console.warn('[session]', err);
    }
    updateHeader();
    if (session) await refreshProfile();

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && session) onNews();
    });

    window.addEventListener('hashchange', function () {
      if (location.hash && location.hash.indexOf('#/') !== 0) return;
      morphRoute();
    });

    await handleRoute();
  }

  window.Barter.core = Object.freeze({
    PAGE_SIZE: PAGE_SIZE,
    REDUCE_MOTION: REDUCE_MOTION,
    scrollBehavior: scrollBehavior,
    setTitle: setTitle,
    restoreScroll: function (y) { pendingScroll = Math.max(0, Number(y) || 0); },
    navigate: navigate,
    replaceRoute: replaceRoute,
    loginRoute: loginRoute,
    safeNext: safeNext,
    isCurrent: isCurrent,
    addCleanup: addCleanup,
    getSession: function () { return session; },
    getNickname: currentNickname,
    refreshProfile: refreshProfile,
    adoptSession: adoptSession,
    renderLoading: renderLoading,
    renderNotFound: renderNotFound,
    renderForbidden: renderForbidden,
    renderErrorState: renderErrorState,
    showAlert: showAlert,
    hideAlert: hideAlert,
    setInputError: setInputError,
    clearInputError: clearInputError,
    setGroupError: setGroupError,
    clearGroupError: clearGroupError,
    focusFirstInvalid: focusFirstInvalid,
    attachImageFallbacks: attachImageFallbacks,
    skeletonGridHtml: skeletonGridHtml,
    emptyStateHtml: emptyStateHtml,
    inlineErrorHtml: inlineErrorHtml,
    itemCardHtml: itemCardHtml,
    likeButtonHtml: likeButtonHtml,
    previousPath: function () { return previousPath; },
    pairHtml: pairHtml,
    statusChip: statusChip,
    specRow: specRow,
    choiceHtml: choiceHtml,
    wirePasswordToggles: wirePasswordToggles,
    deleteItemFlow: deleteItemFlow,
    markRead: markRead,
    isUnread: function (id) { return unreadIds.has(String(id)); },
  });

  init();
})();
