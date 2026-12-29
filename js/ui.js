(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* 아이콘 (직접 그린 선 아이콘)                                           */
  /* ------------------------------------------------------------------ */

  const ICONS = {
    heart: '<path d="M12 20.3S3.6 15.4 3.6 9.3A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8.4 2.6c0 6.1-8.4 11-8.4 11Z"/>',
    swap: '<path d="M4 9h15m-4-4 4 4-4 4M20 15H5m4-4-4 4 4 4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    'arrow-right': '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    'arrow-down': '<path d="M12 5v14m-6-6 6 6 6-6"/>',
    'chevron-left': '<path d="m14 6-6 6 6 6"/>',
    'chevron-right': '<path d="m10 6 6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    shield: '<path d="M12 3 5 6v5c0 4.4 2.9 8.2 7 9.5 4.1-1.3 7-5.1 7-9.5V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-4.5-4.5L7 20"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="m4 4 16 16M10.6 6.1A9.7 9.7 0 0 1 12 6c6 0 9.5 6 9.5 6a17.6 17.6 0 0 1-3.2 3.9M6.2 7.7A16.8 16.8 0 0 0 2.5 12S6 18 12 18c1.2 0 2.4-.2 3.4-.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>',
    trash: '<path d="M4 7h16M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7m3 0-.8 12.1a2 2 0 0 1-2 1.9H8.8a2 2 0 0 1-2-1.9L6 7M10 11v6M14 11v6"/>',
    edit: '<path d="M4 20h4L19.5 8.5a2.12 2.12 0 0 0-3-3L5 17v3Z"/><path d="m14.5 8 3 3"/>',
    logout: '<path d="M10 5H6.5A2.5 2.5 0 0 0 4 7.5v9A2.5 2.5 0 0 0 6.5 19H10M15 8l4 4-4 4M19 12H9"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/>',
    shirt: '<path d="M8.5 4 4 6.5l2 4 2.5-1V20h7V9.5l2.5 1 2-4L15.5 4a3.5 3.5 0 0 1-7 0Z"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21V5.5Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/><path d="M8 7.5h7"/>',
    bag: '<path d="M5 8h14l1 12H4L5 8Z"/><path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8"/>',
    box: '<path d="M3.5 8 12 3.5 20.5 8v8L12 20.5 3.5 16V8Z"/><path d="M3.5 8 12 12.5 20.5 8M12 12.5v8"/>',
    reset: '<path d="M4 5v5h5"/><path d="M4.6 10A8 8 0 1 1 6 16.7"/>',
    flag: '<path d="M5 21V4m0 0h11l-2 4 2 4H5"/>',
    'map-pin': '<path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
    chat: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5v-7Z"/>',
    send: '<path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3Z"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5a2 2 0 0 0 2 4h1M16 6h3a2 2 0 0 1-2 4h-1M12 13v4m-3 3h6m-5-3h4"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 9.5"/>',
  };

  function icon(name, size, className) {
    const body = ICONS[name] || '';
    const px = size || 20;
    const cls = className ? ' ' + className : '';
    return (
      '<svg class="icon' + cls + '" width="' + px + '" height="' + px +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      body + '</svg>'
    );
  }

  /* ------------------------------------------------------------------ */
  /* 글자/날짜 도우미                                                       */
  /* ------------------------------------------------------------------ */

  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ESC_MAP[ch];
    });
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
  }

  function timeAgo(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const diff = Math.max(0, Date.now() - d.getTime()) / 1000;
    if (diff < 60) return '방금 전';
    if (diff < 3600) return Math.floor(diff / 60) + '분 전';
    if (diff < 86400) return Math.floor(diff / 3600) + '시간 전';
    if (diff < 86400 * 7) return Math.floor(diff / 86400) + '일 전';
    return formatDate(iso);
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes)) return '';
    if (bytes < 1024) return bytes + 'B';
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + 'KB';
    return (bytes / 1024 / 1024).toFixed(1) + 'MB';
  }

  function nicknameOf(item) {
    if (!item || !item.profiles) return '학생';
    const p = Array.isArray(item.profiles) ? item.profiles[0] : item.profiles;
    return p && p.nickname ? p.nickname : '학생';
  }

  /** 받고 싶은 조건의 세부 값 (받고 싶은 과목 / 받고 싶은 사이즈) */
  function wantedDetail(item) {
    if (!item) return '';
    if (item.wanted_category === '문제집') return item.wanted_subject || '';
    if (item.wanted_category === '교복' || item.wanted_category === '체육복') {
      return item.wanted_uniform_size || '';
    }
    return '';
  }

  /** '교복 · 95' 처럼 받고 싶은 종류와 세부 조건을 붙여 보여 줍니다. */
  function wantText(item) {
    if (!item || !item.wanted_category) return '';
    const detail = wantedDetail(item);
    return detail ? item.wanted_category + ' · ' + detail : item.wanted_category;
  }

  function extraText(item) {
    if (!item) return '';
    if (item.category === '문제집' && item.subject) return '과목 ' + item.subject;
    if ((item.category === '교복' || item.category === '체육복') && item.size) {
      return '사이즈 ' + item.size;
    }
    return '';
  }

  function formatClock(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return hh + ':' + mm;
  }

  function metaText(item) {
    const extra = extraText(item);
    return extra ? item.condition + ' · ' + extra : item.condition;
  }

  // 휴대폰 번호는 숫자 사이에 띄어쓰기·기호가 3개까지 끼거나 한글 숫자(공일공)로 적어도 찾습니다.
  // supabase/migrations/0009 와 같은 규칙이라 한쪽을 고치면 다른 쪽도 함께 고칩니다.
  const PHONE_GAP = '[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]{0,3}';
  const MOBILE_RE = new RegExp(
    '(?:^|[^0-9])(?:82' + PHONE_GAP + '[0공영]?|[0공영])' + PHONE_GAP + '[1일]' + PHONE_GAP + '[016789공영일육칠팔구]' +
    '(?:' + PHONE_GAP + '[0-9공영일이삼사오육칠팔구]){7,8}(?![0-9])'
  );
  const PHONE_RE = /(?:^|[^0-9])0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}(?:[^0-9]|$)/;

  /** 전화번호처럼 보이는 숫자가 있는지 */
  function hasPhoneNumber(text) {
    const value = String(text || '').normalize('NFKC');
    return MOBILE_RE.test(value) || PHONE_RE.test(value);
  }

  /** 채팅 날짜 줄에 쓰는 '12월 29일 화요일' */
  function formatDay(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + ['일', '월', '화', '수', '목', '금', '토'][d.getDay()] + '요일';
  }

  function debounce(fn, wait) {
    let timer = null;
    function debounced() {
      const args = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        fn.apply(null, args);
      }, wait);
    }
    debounced.cancel = function () {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    return debounced;
  }

  /* ------------------------------------------------------------------ */
  /* 버튼 로딩                                                            */
  /* ------------------------------------------------------------------ */

  function setButtonLoading(btn, loading, loadingText) {
    if (!btn) return;
    if (loading) {
      if (!btn.dataset.originalHtml) btn.dataset.originalHtml = btn.innerHTML;
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.innerHTML =
        '<span class="spinner" aria-hidden="true"></span><span>' + esc(loadingText || '잠시만요…') + '</span>';
    } else {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      if (btn.dataset.originalHtml) {
        btn.innerHTML = btn.dataset.originalHtml;
        delete btn.dataset.originalHtml;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 토스트                                                              */
  /* ------------------------------------------------------------------ */

  function toast(message, type) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const isError = type === 'error';
    const el = document.createElement('div');
    el.className = 'toast ' + (isError ? 'toast--error' : 'toast--success');
    el.innerHTML = icon(isError ? 'alert' : 'check', 18) + '<span>' + esc(message) + '</span>';
    while (root.children.length >= 3) root.firstElementChild.remove();
    root.appendChild(el);
    window.requestAnimationFrame(function () {
      el.classList.add('is-visible');
    });
    window.setTimeout(function () {
      el.classList.remove('is-visible');
      el.classList.add('is-leaving');
      window.setTimeout(function () {
        el.remove();
      }, 260);
    }, 3200);
  }

  /* ------------------------------------------------------------------ */
  /* 확인 대화상자                                                         */
  /* ------------------------------------------------------------------ */

  function confirmDialog(options) {
    const opts = options || {};
    const dialog = document.getElementById('confirm-dialog');
    const title = opts.title || '계속할까요?';
    const message = opts.message || '';

    if (!dialog || typeof dialog.showModal !== 'function') {
      return Promise.resolve(window.confirm(title + '\n\n' + message));
    }

    return new Promise(function (resolve) {
      const titleEl = document.getElementById('confirm-title');
      const descEl = document.getElementById('confirm-desc');
      const okBtn = document.getElementById('confirm-ok');
      const cancelBtn = document.getElementById('confirm-cancel');

      titleEl.textContent = title;
      descEl.textContent = message;
      okBtn.className = 'btn ' + (opts.tone === 'primary' ? 'btn-primary' : 'btn-danger');
      okBtn.textContent = opts.confirmText || '삭제';
      cancelBtn.textContent = opts.cancelText || '취소';

      let settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancel);
        dialog.removeEventListener('cancel', onCancelEvent);
        dialog.removeEventListener('click', onBackdrop);
        dialog.removeEventListener('close', onClose);
        if (dialog.open) dialog.close();
        resolve(value);
      }
      function onOk() { finish(true); }
      function onCancel() { finish(false); }
      function onCancelEvent(event) { event.preventDefault(); finish(false); }
      function onBackdrop(event) { if (event.target === dialog) finish(false); }
      function onClose() { finish(false); }

      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancel);
      dialog.addEventListener('cancel', onCancelEvent);
      dialog.addEventListener('click', onBackdrop);
      dialog.addEventListener('close', onClose);

      dialog.showModal();
      cancelBtn.focus();
    });
  }

  window.Barter = window.Barter || {};
  window.Barter.ui = Object.freeze({
    icon,
    esc,
    formatDate,
    timeAgo,
    formatBytes,
    nicknameOf,
    wantedDetail,
    wantText,
    extraText,
    metaText,
    formatClock,
    formatDay,
    hasPhoneNumber,
    debounce,
    setButtonLoading,
    toast,
    confirmDialog,
  });
})();
