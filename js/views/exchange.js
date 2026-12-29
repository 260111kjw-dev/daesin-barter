(function () {
  'use strict';

  const { api, ui } = window.Barter;
  const views = (window.Barter.views = window.Barter.views || {});

  function loadingHtml(text) {
    return (
      '<div class="state-loading" role="status">' +
        '<span class="spinner spinner--dark" aria-hidden="true"></span>' +
        '<p>' + ui.esc(text || '불러오는 중…') + '</p>' +
      '</div>'
    );
  }

  /** 취소된 교환이 왜 끝났는지 내 입장에서 알려 줍니다. */
  function cancelText(ex, uid) {
    if (ex.declined) {
      return ex.owner_id === uid ? '내가 거절한 신청이에요.' : '상대방이 거절했어요. 다른 물건으로 제안해 보세요.';
    }
    const byMe = ex.cancelled_by === uid;
    if (ex.owner_agreed_at) {
      return (byMe ? '내가 약속을 취소했어요.' : '상대방이 약속을 취소했어요.') + ' 두 물건은 다시 교환할 수 있어요.';
    }
    if (ex.requester_id === uid && !byMe) return '둘 중 한 물건이 다른 교환으로 먼저 정해져서 자동으로 취소됐어요.';
    return '취소된 신청이에요.';
  }

  function phaseLabel(status) {
    if (status === 'pending') return '대기 중';
    if (status === 'accepted') return '약속 중';
    if (status === 'completed') return '교환 완료';
    return '취소됨';
  }

  /* ================================================================== */
  /* 내 교환 목록                                                         */
  /* ================================================================== */

  views.exchanges = async function (route, token) {
    const core = window.Barter.core;
    const appEl = document.getElementById('app');

    core.setTitle('내 교환');
    core.renderLoading('교환을 불러오는 중…');

    const session = core.getSession();
    const uid = session && session.user ? session.user.id : null;
    if (!uid) {
      core.replaceRoute(core.loginRoute('/exchanges'));
      return;
    }

    appEl.innerHTML =
      '<section class="exchanges-page view-enter">' +
        '<a class="back-link" href="#/">' + ui.icon('chevron-left', 18) + '둘러보기</a>' +
        '<header class="exchanges-head">' +
          '<p class="eyebrow">내 교환</p>' +
          '<h1 class="exchanges-title">교환을 한눈에 봐요.</h1>' +
          '<p class="exchanges-sub">둘 다 ‘교환할래요’를 누르면 성립되고, 그때부터 채팅할 수 있어요.</p>' +
        '</header>' +
        '<div id="exchanges-root" aria-live="polite">' + loadingHtml('교환을 불러오는 중…') + '</div>' +
      '</section>';

    const root = appEl.querySelector('#exchanges-root');
    let loading = false;

    function cardHtml(ex) {
      const id = ui.esc(ex.id);
      const mine = ex.requester_id === uid ? 'requester' : 'owner';
      const other = ui.esc(mine === 'requester' ? ui.nicknameOf(ex.item_b_item) : ui.nicknameOf(ex.item_a_item));
      let statusText = '';
      let actions = '';

      if (ex.status === 'pending' && mine === 'owner') {
        statusText = ex.kind === 'offer'
          ? '<strong>' + other + '</strong>님이 먼저 제안했어요. 받고 싶은 종류와는 달라요. 마음에 들면 ‘교환할래요’를 눌러 주세요.'
          : '<strong>' + other + '</strong>님이 ‘교환할래요’를 눌렀어요. 나도 누르면 성립해요.';
        actions =
          '<button class="btn btn-primary" type="button" data-ex-agree="' + id + '">교환할래요</button>' +
          '<button class="btn btn-ghost" type="button" data-ex-cancel="' + id + '">거절할게요</button>' +
          '<a class="btn btn-ghost" href="#/exchange/' + id + '">자세히 보기</a>';
      } else if (ex.status === 'pending' && mine === 'requester') {
        statusText = '<strong>' + other + '</strong>님의 대답을 기다리고 있어요.';
        actions =
          '<a class="btn btn-secondary" href="#/exchange/' + id + '">자세히 보기</a>' +
          '<button class="btn btn-ghost" type="button" data-ex-cancel="' + id + '">' + (ex.kind === 'offer' ? '제안 취소' : '신청 취소') + '</button>';
      } else if (ex.status === 'accepted') {
        const iDone = mine === 'requester' ? ex.requester_completed_at : ex.owner_completed_at;
        const youDone = mine === 'requester' ? ex.owner_completed_at : ex.requester_completed_at;
        statusText = iDone && !youDone
          ? '내가 ‘교환 완료’를 눌렀어요. <strong>' + other + '</strong>님의 확인을 기다리는 중이에요.'
          : '<strong>' + other + '</strong>님과 약속을 정해 보세요. 채팅에서 날짜와 장소를 보낼 수 있어요.';
        actions =
          '<a class="btn btn-primary" href="#/exchange/' + id + '">' + ui.icon('chat', 18) + '채팅하기</a>' +
          '<button class="btn btn-ghost" type="button" data-ex-cancel="' + id + '">약속 취소</button>';
      } else if (ex.status === 'completed') {
        statusText = '두 사람 모두 ‘교환 완료’를 눌렀어요. 기록이 남아 있어요.';
        actions = '<a class="btn btn-secondary" href="#/exchange/' + id + '">대화 보기</a>';
      } else {
        statusText = cancelText(ex, uid);
      }

      const labels = mine === 'requester' ? ['내 물건', '상대 물건'] : ['상대 물건', '내 물건'];
      return (
        '<li class="ex-card ex-card--' + ui.esc(ex.status) + (core.isUnread(ex.id) ? ' ex-card--new' : '') + '" data-exchange="' + id + '">' +
          '<div class="ex-card-top">' +
            '<span class="ex-when">' + (core.isUnread(ex.id) ? '<span class="new-tag">새 소식</span>' : '') + ui.esc(ui.timeAgo(ex.created_at)) + ' · ' + ui.esc(ui.formatDate(ex.created_at)) + '</span>' +
            '<span class="ex-chips">' + (ex.kind === 'offer' ? '<span class="status-chip status-chip--offer">제안</span>' : '') + core.statusChip(ex.status) + '</span>' +
          '</div>' +
          core.pairHtml(ex.item_a_item, ex.item_b_item, { labels: labels }) +
          '<div class="ex-card-foot">' +
            '<p class="ex-card-status">' + statusText + '</p>' +
            (actions ? '<div class="ex-actions">' + actions + '</div>' : '') +
          '</div>' +
        '</li>'
      );
    }

    function groupHtml(title, rows, hint) {
      if (!rows.length) return '';
      return (
        '<section class="ex-group">' +
          '<div class="ex-group-head">' +
            '<h2 class="ex-group-title">' + ui.esc(title) + ' <span class="ex-count">' + rows.length + '</span></h2>' +
            (hint ? '<p class="ex-group-hint">' + ui.esc(hint) + '</p>' : '') +
          '</div>' +
          '<ul class="ex-list">' + rows.map(cardHtml).join('') + '</ul>' +
        '</section>'
      );
    }

    function render(rows) {
      if (!rows.length) {
        root.innerHTML = core.emptyStateHtml({
          icon: 'chat',
          title: '아직 교환이 없어요.',
          sub: '마음에 드는 물건을 찾았다면 ‘교환할래요’를 눌러 보세요. 상대방도 누르면 성립돼요.',
          action: '<a class="btn btn-primary" href="#/">둘러보기</a> <a class="btn btn-secondary" href="#/new">내 물건 올리기</a>',
        });
        return;
      }

      const incoming = rows.filter(function (ex) { return ex.status === 'pending' && ex.owner_id === uid; });
      const outgoing = rows.filter(function (ex) { return ex.status === 'pending' && ex.requester_id === uid; });
      const accepted = rows.filter(function (ex) { return ex.status === 'accepted'; });
      const completed = rows.filter(function (ex) { return ex.status === 'completed'; });
      const cancelled = rows.filter(function (ex) { return ex.status === 'cancelled'; });

      root.innerHTML =
        groupHtml('받은 교환 신청', incoming, '내가 ‘교환할래요’를 누르면 바로 성립해요.') +
        groupHtml('내가 신청한 교환', outgoing, '상대방도 ‘교환할래요’를 누르면 성립해요.') +
        groupHtml('약속 중인 교환', accepted, '성립된 교환은 두 사람만 채팅할 수 있어요.') +
        groupHtml('교환 완료', completed, '') +
        groupHtml('취소된 교환', cancelled, '');
      core.attachImageFallbacks(root);
      // 취소 소식은 목록에서 본 것으로 충분하니 읽음으로 표시합니다.
      if (!document.hidden) {
        cancelled.forEach(function (ex) { if (core.isUnread(ex.id)) core.markRead(ex.id); });
      }
    }

    async function load() {
      if (loading) return;
      loading = true;
      try {
        const rows = await api.fetchExchanges();
        if (!core.isCurrent(token)) return;
        render(rows || []);
      } catch (err) {
        if (!core.isCurrent(token)) return;
        console.error(err);
        root.innerHTML = core.inlineErrorHtml(
          '교환을 불러오지 못했어요.',
          api.friendlyError(err, '잠시 후 다시 시도해 주세요.')
        );
      } finally {
        loading = false;
      }
    }

    root.addEventListener('click', async function (event) {
      const target = event.target;
      if (!target || !target.closest) return;

      if (target.closest('[data-action="retry"]')) {
        if (loading) return;
        root.innerHTML = loadingHtml('교환을 불러오는 중…');
        load();
        return;
      }

      const agreeBtn = target.closest('[data-ex-agree]');
      if (agreeBtn) {
        if (loading || agreeBtn.disabled) return;
        const exId = agreeBtn.getAttribute('data-ex-agree');
        ui.setButtonLoading(agreeBtn, true, '성립하는 중…');
        try {
          const ex = await api.agreeExchange(exId);
          if (!core.isCurrent(token)) return;
          ui.toast(ex && ex.status === 'accepted' ? '교환이 성립됐어요!' : '교환을 확인했어요.');
          core.navigate('/exchange/' + exId);
        } catch (err) {
          console.error(err);
          if (!core.isCurrent(token)) return;
          ui.setButtonLoading(agreeBtn, false);
          ui.toast(api.friendlyError(err, '교환을 성립시키지 못했어요. 잠시 후 다시 시도해 주세요.'), 'error');
        }
        return;
      }

      const cancelBtn = target.closest('[data-ex-cancel]');
      if (cancelBtn) {
        if (loading || cancelBtn.disabled) return;
        const exId = cancelBtn.getAttribute('data-ex-cancel');
        const card = cancelBtn.closest('.ex-card');
        const isAccepted = !!(card && card.classList.contains('ex-card--accepted'));
        const declining = !isAccepted && !!(card && card.querySelector('[data-ex-agree]'));
        const ok = await ui.confirmDialog({
          title: isAccepted ? '약속을 취소할까요?' : (declining ? '교환 신청을 거절할까요?' : '교환 신청을 취소할까요?'),
          message: isAccepted
            ? '취소하면 두 물건이 다시 교환 가능한 상태로 돌아가고, 이 대화는 더 이상 볼 수 없어요.'
            : (declining
              ? '상대방에게 거절했다고 알려 드려요. 같은 두 물건으로는 다시 신청받을 수 없어요.'
              : '이 신청을 취소해요. 물건은 그대로 남아 있어요.'),
          confirmText: isAccepted ? '약속 취소' : (declining ? '거절할게요' : '신청 취소'),
          cancelText: '닫기',
        });
        if (!ok || !core.isCurrent(token)) return;
        ui.setButtonLoading(cancelBtn, true, declining ? '거절하는 중…' : '취소하는 중…');
        try {
          await api.cancelExchange(exId);
          if (!core.isCurrent(token)) return;
          ui.toast(isAccepted ? '약속을 취소했어요. 물건을 다시 교환할 수 있어요.' : (declining ? '신청을 거절했어요.' : '신청을 취소했어요.'));
          await load();
        } catch (err) {
          console.error(err);
          if (!core.isCurrent(token)) return;
          if (cancelBtn.isConnected) ui.setButtonLoading(cancelBtn, false);
          ui.toast(api.friendlyError(err, '취소하지 못했어요. 잠시 후 다시 시도해 주세요.'), 'error');
        }
      }
    });

    // 새 소식이 오면 목록도 바로 바뀝니다. (버튼을 누르는 중에는 건드리지 않아요)
    function onNews() {
      if (!core.isCurrent(token) || root.querySelector('[aria-busy="true"]')) return;
      load();
    }
    document.addEventListener('barter:news', onNews);
    document.addEventListener('barter:unread', onNews);
    core.addCleanup(function () {
      document.removeEventListener('barter:news', onNews);
      document.removeEventListener('barter:unread', onNews);
    });

    await load();
  };

  /* ================================================================== */
  /* 교환 하나: 신청 확인 · 채팅 · 완료 · 취소                              */
  /* ================================================================== */

  views.exchange = async function (route, token, id) {
    const core = window.Barter.core;
    const appEl = document.getElementById('app');

    core.setTitle('교환');
    core.renderLoading('교환을 불러오는 중…');

    const session = core.getSession();
    const uid = session && session.user ? session.user.id : null;
    if (!uid) {
      core.replaceRoute(core.loginRoute('/exchange/' + id));
      return;
    }

    let exchange = null;
    let messages = [];
    let channelStatus = '';
    let disposed = false;
    let reportSent = false;
    let sending = false;
    let reportDialog = null;
    let unsubscribe = null;
    let planDay = '';
    let planTime = '';
    let planPlace = '';

    function planText() {
      return planDay && planTime && planPlace ? planDay + ' ' + planTime + '에 ' + planPlace + '에서 만나요' : '';
    }

    // 이 화면을 실제로 보고 있을 때만 '읽음'으로 표시합니다.
    function markSeen() {
      if (!disposed && !document.hidden) core.markRead(id);
    }

    function cleanupDialog() {
      if (!reportDialog) return;
      const dlg = reportDialog;
      reportDialog = null;
      try { if (dlg.open) dlg.close(); } catch (err) { /* ignore */ }
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
    }

    core.addCleanup(function () {
      disposed = true;
      if (unsubscribe) {
        try { unsubscribe(); } catch (err) { /* ignore */ }
        unsubscribe = null;
      }
      cleanupDialog();
    });

    function myRole() {
      return exchange && exchange.requester_id === uid ? 'requester' : 'owner';
    }

    function otherNick() {
      if (!exchange) return '상대방';
      return myRole() === 'requester'
        ? ui.nicknameOf(exchange.item_b_item)
        : ui.nicknameOf(exchange.item_a_item);
    }

    function myDone() {
      if (!exchange) return null;
      return myRole() === 'requester' ? exchange.requester_completed_at : exchange.owner_completed_at;
    }

    function otherDone() {
      if (!exchange) return null;
      return myRole() === 'requester' ? exchange.owner_completed_at : exchange.requester_completed_at;
    }

    function currentDraft() {
      const input = appEl.querySelector('#chat-input');
      return input ? input.value : '';
    }

    /* ------------------------------ 처음 불러오기 ------------------------------ */

    try {
      exchange = await api.fetchExchange(id);
    } catch (err) {
      if (!core.isCurrent(token)) return;
      core.renderErrorState(err);
      return;
    }
    if (!core.isCurrent(token)) return;
    if (!exchange) {
      core.renderNotFound('교환을 찾을 수 없어요.', '없는 교환이거나, 두 당사자만 볼 수 있는 대화예요.');
      return;
    }
    if (exchange.status === 'accepted' || exchange.status === 'completed') {
      try {
        messages = await api.fetchMessages(id);
      } catch (err) {
        console.warn('[chat] messages', err);
      }
    }
    if (!core.isCurrent(token)) return;

    appEl.innerHTML =
      '<section class="exchange-page view-enter">' +
        '<a class="back-link" href="#/exchanges">' + ui.icon('chevron-left', 18) + '내 교환</a>' +
        '<div id="exchange-root"></div>' +
      '</section>';
    const root = appEl.querySelector('#exchange-root');

    /* ------------------------------ 채팅 조각 ------------------------------ */

    function planRowHtml(label, kind, values, selected) {
      return (
        '<div class="plan-row" role="group" aria-label="약속 ' + label + '">' +
          '<span class="plan-label">' + label + '</span>' +
          values.map(function (item) {
            const v = item.value || item;
            const label = item.label || item;
            const on = v === selected;
            return '<button class="chip chip--place' + (on ? ' is-active' : '') + '" type="button" data-plan="' + kind + '" data-value="' + ui.esc(v) + '" aria-pressed="' + on + '">' + ui.esc(label) + '</button>';
          }).join('') +
        '</div>'
      );
    }

    function updatePlan() {
      // 오늘을 골랐으면 이미 지난 시간은 고를 수 없게 합니다.
      if (planDay && planTime && !api.isPlanOpen(planDay, planTime)) planTime = '';
      root.querySelectorAll('[data-plan="time"]').forEach(function (btn) {
        btn.disabled = !!planDay && !api.isPlanOpen(planDay, btn.getAttribute('data-value'));
      });
      root.querySelectorAll('[data-plan]').forEach(function (btn) {
        const on = btn.getAttribute('data-value') === { day: planDay, time: planTime, place: planPlace }[btn.getAttribute('data-plan')];
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
      const send = root.querySelector('#plan-send');
      if (!send) return;
      send.disabled = sending || !planText();
      send.textContent = planText() ? '‘' + planText() + '’ 보내기' : '날짜, 시간, 장소를 골라 주세요';
    }

    function chatPanelHtml(readOnly) {
      let liveText = '연결 중…';
      if (channelStatus === 'SUBSCRIBED') liveText = '실시간';
      else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') liveText = '다시 연결 중…';

      const reportBtn = reportSent
        ? '<button class="chat-report" id="chat-report" type="button" disabled>' + ui.icon('flag', 16) + '신고 접수됨</button>'
        : '<button class="chat-report" id="chat-report" type="button" aria-label="상대방 신고하기">' + ui.icon('flag', 16) + '신고</button>';

      const placesHtml = readOnly
        ? ''
        : '<div class="plan" id="plan">' +
            '<p class="plan-title">' + ui.icon('map-pin', 17) + '약속 정하기</p>' +
            planRowHtml('날짜', 'day', api.planDays(), planDay) +
            planRowHtml('시간', 'time', api.PLAN_TIMES, planTime) +
            planRowHtml('장소', 'place', api.PLAN_PLACES, planPlace) +
            '<button class="btn btn-secondary btn-small plan-send" type="button" id="plan-send"' + (planText() ? '' : ' disabled') + '>' +
              ui.esc(planText() ? '‘' + planText() + '’ 보내기' : '날짜, 시간, 장소를 골라 주세요') +
            '</button>' +
          '</div>';

      const composerHtml = readOnly
        ? '<p class="chat-closed">' + ui.icon('lock', 16) + '<span>교환을 완료해서 새 메시지는 보낼 수 없어요. 대화는 기록으로 남아 있어요.</span></p>'
        : '<form class="chat-form" id="chat-form" novalidate>' +
            '<label class="sr-only" for="chat-input">메시지</label>' +
            '<input id="chat-input" type="text" maxlength="500" placeholder="메시지를 입력해 주세요" autocomplete="off" enterkeyhint="send">' +
            '<button class="btn btn-primary chat-send" type="submit" id="chat-send">' + ui.icon('send', 17) + '보내기</button>' +
          '</form>';

      return (
        '<section class="chat' + (readOnly ? ' chat--readonly' : '') + '" aria-label="교환 채팅">' +
          '<div class="chat-safety" role="note">' +
            '<span class="chat-safety-icon" aria-hidden="true">' + ui.icon('shield', 22) + '</span>' +
            '<div>' +
              '<strong>전화번호를 보내지 마세요</strong>' +
              '<p>연락처나 개인정보를 묻지 말고, 약속은 이 채팅에서만 정해요.</p>' +
            '</div>' +
          '</div>' +
          '<div class="chat-head">' +
            '<h2 class="chat-title">' + ui.icon('chat', 20) + '채팅' +
              '<span class="chat-live" id="chat-live" data-state="' + ui.esc(channelStatus || 'connecting') + '">' +
                '<span class="live-dot" aria-hidden="true"></span>' + ui.esc(liveText) +
              '</span>' +
            '</h2>' +
            reportBtn +
          '</div>' +
          '<div class="chat-log" id="chat-log" role="log" aria-live="polite" aria-relevant="additions" tabindex="0"></div>' +
          placesHtml +
          composerHtml +
          '<p class="field-error" id="chat-error" role="alert" hidden></p>' +
        '</section>'
      );
    }

    function messageHtml(msg) {
      const mine = msg.sender_id === uid;
      const side = mine ? 'me' : 'them';
      const sender = mine ? '나' : otherNick();
      const time = ui.esc(ui.formatClock(msg.created_at));
      if (msg.kind === 'place') {
        const placeLabel = mine ? '내가 보낸 약속' : sender + '님이 보낸 약속';
        return (
          '<div class="msg msg--' + side + ' msg--place" data-msg-id="' + ui.esc(msg.id) + '">' +
            '<div class="msg-place">' +
              '<span class="msg-place-icon" aria-hidden="true">' + ui.icon('map-pin', 18) + '</span>' +
              '<span class="msg-place-body">' +
                '<span class="msg-place-label">' + ui.esc(placeLabel) + '</span>' +
                '<strong>' + ui.esc(msg.body) + '</strong>' +
              '</span>' +
            '</div>' +
            '<span class="msg-meta">' + time + '</span>' +
          '</div>'
        );
      }
      return (
        '<div class="msg msg--' + side + '" data-msg-id="' + ui.esc(msg.id) + '">' +
          (mine ? '' : '<span class="msg-sender">' + ui.esc(sender) + '</span>') +
          '<div class="msg-bubble">' + ui.esc(msg.body) + '</div>' +
          '<span class="msg-meta">' + time + '</span>' +
        '</div>'
      );
    }

    function renderMessages() {
      const log = root.querySelector('#chat-log');
      if (!log) return;
      if (!messages.length) {
        log.innerHTML = '<div class="chat-empty">아직 메시지가 없어요. 첫 인사를 건네 보세요.</div>';
        return;
      }
      let day = '';
      log.innerHTML = messages.map(function (msg) {
        const d = ui.formatDay(msg.created_at);
        const line = d === day ? '' : '<div class="chat-day"><span>' + ui.esc(d) + '</span></div>';
        day = d;
        return line + messageHtml(msg);
      }).join('');
      log.scrollTop = log.scrollHeight;
    }

    function addMessage(msg) {
      if (!msg) return;
      const key = String(msg.id);
      for (let i = 0; i < messages.length; i += 1) {
        if (String(messages[i].id) === key) return;
      }
      messages.push({
        id: msg.id,
        exchange_id: msg.exchange_id,
        sender_id: msg.sender_id,
        kind: msg.kind,
        body: msg.body,
        created_at: msg.created_at,
      });
      messages.sort(function (a, b) {
        const ta = new Date(a.created_at).getTime();
        const tb = new Date(b.created_at).getTime();
        if (ta !== tb) return ta - tb;
        const sa = String(a.id);
        const sb = String(b.id);
        if (/^\d+$/.test(sa) && /^\d+$/.test(sb) && sa.length !== sb.length) return sa.length - sb.length;
        return sa < sb ? -1 : (sa > sb ? 1 : 0);
      });
      renderMessages();
    }

    function updateLive() {
      const el = root.querySelector('#chat-live');
      if (!el) return;
      let text = '연결 중…';
      if (channelStatus === 'SUBSCRIBED') text = '실시간';
      else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') text = '다시 연결 중…';
      el.setAttribute('data-state', channelStatus || 'connecting');
      el.innerHTML = '<span class="live-dot" aria-hidden="true"></span>' + ui.esc(text);
    }

    /* ------------------------------ 전체 그리기 ------------------------------ */

    function renderAll(draftText) {
      if (!exchange) return;
      const status = exchange.status;
      const role = myRole();
      const other = ui.esc(otherNick());
      let stateHtml = '';
      let chatHtml = '';

      if (status === 'pending') {
        if (role === 'owner') {
          stateHtml =
            '<div class="ex-state ex-state--action">' +
              '<p class="ex-state-text"><strong>' + other + '</strong>님이 ' + (exchange.kind === 'offer' ? '먼저 제안했어요. 받고 싶은 종류와는 달라요.' : '먼저 ‘교환할래요’를 눌렀어요.') + '<br>나도 ‘교환할래요’를 누르면 교환이 성립하고 채팅할 수 있어요.</p>' +
              '<div class="ex-state-actions">' +
                '<button class="btn btn-primary btn-lg" type="button" id="ex-agree">교환할래요</button>' +
                '<button class="btn btn-ghost" type="button" id="ex-cancel">거절할게요</button>' +
              '</div>' +
            '</div>';
        } else {
          stateHtml =
            '<div class="ex-state">' +
              '<p class="ex-state-text"><span class="wait-dot" aria-hidden="true"></span><strong>' + other + '</strong>님의 대답을 기다리고 있어요.<br>상대방도 ‘교환할래요’를 누르면 성립되고, 그때부터 채팅할 수 있어요.</p>' +
              '<div class="ex-state-actions">' +
                '<button class="btn btn-ghost" type="button" id="ex-cancel">' + (exchange.kind === 'offer' ? '제안 취소' : '신청 취소') + '</button>' +
              '</div>' +
            '</div>';
        }
      } else if (status === 'accepted') {
        const iDone = !!myDone();
        const youDone = !!otherDone();
        const completeBtn = iDone
          ? '<button class="btn btn-secondary btn-lg" type="button" id="ex-complete" disabled>' + ui.icon('check', 18) + '상대방 확인을 기다리는 중</button>'
          : '<button class="btn btn-primary btn-lg" type="button" id="ex-complete">' + ui.icon('check', 18) + '교환 완료</button>';
        let progress = '';
        if (iDone && !youDone) {
          progress = '<p class="ex-progress">내가 ‘교환 완료’를 눌렀어요. ' + other + '님도 누르면 완료돼요.</p>';
        } else if (!iDone && youDone) {
          progress = '<p class="ex-progress">' + other + '님이 ‘교환 완료’를 눌렀어요. 나도 누르면 완료돼요.</p>';
        }
        stateHtml =
          '<div class="ex-state ex-state--accepted">' +
            '<p class="ex-state-text">교환이 성립됐어요! 아래 채팅에서 만날 약속을 정해요. ‘교환 완료’는 만나서 물건을 바꾼 다음에 눌러요.</p>' +
            '<div class="ex-state-actions">' +
              completeBtn +
              '<button class="btn btn-ghost" type="button" id="ex-cancel">약속 취소</button>' +
            '</div>' +
            progress +
          '</div>';
        chatHtml = chatPanelHtml(false);
      } else if (status === 'completed') {
        stateHtml =
          '<div class="ex-done">' +
            '<span class="ex-done-icon" aria-hidden="true">' + ui.icon('check-circle', 30) + '</span>' +
            '<div>' +
              '<h2 class="ex-done-title">교환 완료!</h2>' +
              '<p class="ex-done-sub">두 사람 모두 ‘교환 완료’를 눌러 기록이 남았어요. 두 물건은 다시 교환할 수 없어요.</p>' +
            '</div>' +
          '</div>';
        chatHtml = chatPanelHtml(true);
      } else {
        stateHtml =
          '<div class="ex-done ex-done--cancelled">' +
            '<span class="ex-done-icon" aria-hidden="true">' + ui.icon('info', 30) + '</span>' +
            '<div>' +
              '<h2 class="ex-done-title">' + (exchange.declined ? '거절된 신청이에요.' : (exchange.owner_agreed_at ? '취소된 약속이에요.' : '취소된 신청이에요.')) + '</h2>' +
              '<p class="ex-done-sub">' + ui.esc(cancelText(exchange, uid)) + '</p>' +
            '</div>' +
          '</div>';
      }

      let heading = '이 교환은 끝났어요.';
      if (status === 'pending') {
        heading = role === 'owner' ? (exchange.kind === 'offer' ? '교환 제안이 왔어요.' : '교환 신청이 왔어요.') : '상대방의 대답을 기다리는 중이에요.';
      } else if (status === 'accepted') {
        heading = '약속을 정해 보세요.';
      } else if (status === 'completed') {
        heading = '교환을 마쳤어요.';
      }

      root.innerHTML =
        '<header class="exchange-head">' +
          '<p class="eyebrow">교환 · ' + ui.esc(phaseLabel(status)) + '</p>' +
          '<h1 class="exchange-title">' + ui.esc(heading) + '</h1>' +
        '</header>' +
        '<section class="exchange-card" aria-label="교환할 물건">' +
          core.pairHtml(exchange.item_a_item, exchange.item_b_item, {
            labels: [ui.nicknameOf(exchange.item_a_item) + '님의 물건', ui.nicknameOf(exchange.item_b_item) + '님의 물건'],
          }) +
          stateHtml +
        '</section>' +
        chatHtml;

      core.attachImageFallbacks(root);
      if (chatHtml) {
        renderMessages();
        updatePlan();
        if (draftText) {
          const input = root.querySelector('#chat-input');
          if (input) input.value = draftText;
        }
      }
    }

    async function reloadExchange(loadMsgs, draftText) {
      let row;
      try {
        row = await api.fetchExchange(id);
      } catch (err) {
        console.warn('[exchange] refresh', err);
        return;
      }
      if (disposed || !core.isCurrent(token)) return;
      if (!row) return;
      exchange = row;
      if (loadMsgs && (exchange.status === 'accepted' || exchange.status === 'completed')) {
        try {
          const rows = await api.fetchMessages(id);
          if (disposed || !core.isCurrent(token)) return;
          messages = rows || [];
        } catch (err) {
          console.warn('[chat] messages', err);
        }
      } else if (exchange.status === 'pending') {
        messages = [];
      }
      renderAll(draftText || '');
    }

    /* ------------------------------ 동작들 ------------------------------ */

    function setChatError(message) {
      const el = root.querySelector('#chat-error');
      if (!el) return;
      el.textContent = message || '';
      el.hidden = !message;
    }

    async function submitText() {
      const input = root.querySelector('#chat-input');
      if (!input || sending || !exchange) return;
      if (exchange.status !== 'accepted') return;
      const text = input.value.trim();
      if (!text) {
        setChatError('메시지를 입력해 주세요.');
        input.focus();
        return;
      }
      if (text.length > 500) {
        setChatError('메시지는 500자 이하로 입력해 주세요.');
        return;
      }
      if (ui.hasPhoneNumber(text)) {
        setChatError('전화번호는 보내지 마세요. 약속은 이 채팅에서만 정해요.');
        input.focus();
        return;
      }
      setChatError('');
      sending = true;
      const sendBtn = root.querySelector('#chat-send');
      if (sendBtn) ui.setButtonLoading(sendBtn, true, '보내는 중…');
      try {
        const row = await api.sendMessage(id, uid, 'text', text);
        if (disposed || !core.isCurrent(token)) return;
        if (input.isConnected) input.value = '';
        addMessage(row);
      } catch (err) {
        console.error(err);
        if (disposed || !core.isCurrent(token)) return;
        setChatError(api.friendlyError(err, '메시지를 보내지 못했어요. 잠시 후 다시 시도해 주세요.'));
      } finally {
        sending = false;
        if (!disposed && core.isCurrent(token)) {
          const btn = root.querySelector('#chat-send');
          if (btn) ui.setButtonLoading(btn, false);
          const inp = root.querySelector('#chat-input');
          if (inp && inp.isConnected) inp.focus();
        }
      }
    }

    async function submitPlan() {
      const text = planText();
      if (!text || sending || !exchange || exchange.status !== 'accepted') return;
      // 화면을 오래 열어 둔 사이에 시간이 지났으면 날짜부터 새로 그립니다.
      if (!api.isPlanOpen(planDay, planTime)) {
        planDay = '';
        planTime = '';
        renderAll(currentDraft());
        setChatError('이미 지난 시간이에요. 날짜와 시간을 다시 골라 주세요.');
        return;
      }
      sending = true;
      setChatError('');
      updatePlan();
      try {
        const row = await api.sendMessage(id, uid, 'place', text);
        if (disposed || !core.isCurrent(token)) return;
        planDay = '';
        planTime = '';
        planPlace = '';
        addMessage(row);
      } catch (err) {
        console.error(err);
        if (disposed || !core.isCurrent(token)) return;
        setChatError(api.friendlyError(err, '약속을 보내지 못했어요. 잠시 후 다시 시도해 주세요.'));
      } finally {
        sending = false;
        if (!disposed && core.isCurrent(token)) updatePlan();
      }
    }

    async function onAgree(btn) {
      if (!btn || btn.disabled) return;
      ui.setButtonLoading(btn, true, '성립하는 중…');
      try {
        const row = await api.agreeExchange(id);
        if (disposed || !core.isCurrent(token)) return;
        ui.toast(row && row.status === 'accepted' ? '교환이 성립됐어요! 이제 채팅할 수 있어요.' : '신청을 확인했어요.');
        await reloadExchange(true, '');
      } catch (err) {
        console.error(err);
        if (disposed || !core.isCurrent(token)) return;
        if (btn.isConnected) ui.setButtonLoading(btn, false);
        ui.toast(api.friendlyError(err, '교환을 성립시키지 못했어요. 잠시 후 다시 시도해 주세요.'), 'error');
      }
    }

    async function onComplete(btn) {
      if (!btn || btn.disabled) return;
      const ok = await ui.confirmDialog({
        title: '물건을 바꿨나요?',
        message: '만나서 물건을 받은 다음에 눌러 주세요. 누르면 되돌릴 수 없어요.',
        confirmText: '네, 바꿨어요',
        cancelText: '아직이에요',
        tone: 'primary',
      });
      if (!ok || disposed || !core.isCurrent(token)) return;
      ui.setButtonLoading(btn, true, '완료하는 중…');
      try {
        const row = await api.completeExchange(id);
        if (disposed || !core.isCurrent(token)) return;
        ui.toast(
          row && row.status === 'completed'
            ? '교환을 완료했어요! 기록이 남았어요.'
            : '‘교환 완료’를 눌렀어요. 상대방도 누르면 완료돼요.'
        );
        await reloadExchange(false, '');
      } catch (err) {
        console.error(err);
        if (disposed || !core.isCurrent(token)) return;
        if (btn.isConnected) ui.setButtonLoading(btn, false);
        ui.toast(api.friendlyError(err, '완료하지 못했어요. 잠시 후 다시 시도해 주세요.'), 'error');
      }
    }

    async function onCancel(btn) {
      if (!btn || btn.disabled || !exchange) return;
      const status = exchange.status;
      const accepted = status === 'accepted';
      const declining = status === 'pending' && myRole() === 'owner';
      const ok = await ui.confirmDialog({
        title: accepted ? '약속을 취소할까요?' : (declining ? '교환 신청을 거절할까요?' : '교환 신청을 취소할까요?'),
        message: accepted
          ? '취소하면 두 물건이 다시 교환 가능한 상태로 돌아가고, 이 대화는 더 이상 볼 수 없어요.'
          : (declining
            ? '상대방에게 거절했다고 알려 드려요. 같은 두 물건으로는 다시 신청받을 수 없어요.'
            : '이 신청을 취소해요. 물건은 그대로 남아 있어요.'),
        confirmText: accepted ? '약속 취소' : (declining ? '거절할게요' : '신청 취소'),
        cancelText: '닫기',
      });
      if (!ok || disposed || !core.isCurrent(token)) return;
      if (btn.isConnected) ui.setButtonLoading(btn, true, '취소하는 중…');
      try {
        await api.cancelExchange(id);
        if (disposed || !core.isCurrent(token)) return;
        ui.toast(
          accepted
            ? '약속을 취소했어요. 두 물건을 다시 교환할 수 있어요.'
            : (declining ? '교환 신청을 거절했어요.' : '교환 신청을 취소했어요.')
        );
        await reloadExchange(false, '');
      } catch (err) {
        console.error(err);
        if (disposed || !core.isCurrent(token)) return;
        if (btn.isConnected) ui.setButtonLoading(btn, false);
        ui.toast(api.friendlyError(err, '취소하지 못했어요. 잠시 후 다시 시도해 주세요.'), 'error');
      }
    }

    /* ------------------------------ 신고 대화상자 ------------------------------ */

    function openReportDialog() {
      if (reportSent) {
        ui.toast('이미 신고를 접수했어요.');
        return;
      }
      cleanupDialog();

      const dlg = document.createElement('dialog');
      dlg.className = 'dialog report-dialog';
      dlg.setAttribute('aria-labelledby', 'report-title');
      dlg.innerHTML =
        '<form class="dialog-body report-form" id="report-form" novalidate>' +
          '<h2 class="dialog-title" id="report-title">신고하기</h2>' +
          '<p class="dialog-desc">불편한 점을 알려 주세요. 신고 내용은 운영자만 확인하고, 상대방에게는 보이지 않아요.</p>' +
          '<div class="field">' +
            '<label for="report-reason">어떤 점이 문제였나요?</label>' +
            '<select id="report-reason" name="reason" aria-describedby="report-reason-error">' +
              '<option value="">신고 사유를 골라 주세요</option>' +
              api.REPORT_REASONS.map(function (r) {
                return '<option value="' + ui.esc(r) + '">' + ui.esc(r) + '</option>';
              }).join('') +
            '</select>' +
            '<p class="field-error" id="report-reason-error" role="alert" hidden></p>' +
          '</div>' +
          '<div class="field">' +
            '<label for="report-detail">자세한 내용 <span class="field-optional">(선택)</span></label>' +
            '<textarea id="report-detail" name="detail" rows="3" maxlength="200" placeholder="예: 전화번호를 계속 물어봐요"></textarea>' +
            '<p class="field-error" id="report-detail-error" role="alert" hidden></p>' +
          '</div>' +
          '<div class="alert alert-error" id="report-alert" role="alert" hidden></div>' +
          '<div class="dialog-actions">' +
            '<button class="btn btn-secondary" type="button" id="report-cancel">닫기</button>' +
            '<button class="btn btn-danger" type="submit" id="report-submit">신고 접수</button>' +
          '</div>' +
        '</form>';
      document.body.appendChild(dlg);
      reportDialog = dlg;

      const form = dlg.querySelector('#report-form');
      const cancelBtn = dlg.querySelector('#report-cancel');
      const submitBtn = dlg.querySelector('#report-submit');
      const reasonSel = dlg.querySelector('#report-reason');
      const detailInput = dlg.querySelector('#report-detail');
      const alertEl = dlg.querySelector('#report-alert');
      const reasonErr = dlg.querySelector('#report-reason-error');
      const detailErr = dlg.querySelector('#report-detail-error');
      let busy = false;

      cancelBtn.addEventListener('click', cleanupDialog);
      dlg.addEventListener('cancel', function (event) {
        event.preventDefault();
        cleanupDialog();
      });
      dlg.addEventListener('click', function (event) {
        if (event.target === dlg) cleanupDialog();
      });
      reasonSel.addEventListener('change', function () {
        reasonErr.hidden = true;
        reasonErr.textContent = '';
      });

      form.addEventListener('submit', async function (event) {
        event.preventDefault();
        if (busy) return;
        core.hideAlert(alertEl);
        reasonErr.hidden = true;
        detailErr.hidden = true;
        const reason = reasonSel.value;
        const detail = detailInput.value.trim();
        if (!reason) {
          reasonErr.textContent = '신고 사유를 골라 주세요.';
          reasonErr.hidden = false;
          reasonSel.focus();
          return;
        }
        if (detail.length > 200) {
          detailErr.textContent = '자세한 내용은 200자 이하로 적어 주세요.';
          detailErr.hidden = false;
          detailInput.focus();
          return;
        }
        busy = true;
        ui.setButtonLoading(submitBtn, true, '접수하는 중…');
        try {
          await api.reportExchange(id, reason, detail || null);
          if (disposed || !core.isCurrent(token)) return;
          reportSent = true;
          cleanupDialog();
          ui.toast('신고를 접수했어요. 운영자가 확인할게요.');
          const btn = root.querySelector('#chat-report');
          if (btn) {
            btn.disabled = true;
            btn.innerHTML = ui.icon('flag', 16) + '신고 접수됨';
          }
        } catch (err) {
          console.error(err);
          if (disposed || !core.isCurrent(token)) return;
          busy = false;
          if (submitBtn.isConnected) ui.setButtonLoading(submitBtn, false);
          if (dlg.isConnected) {
            core.showAlert(alertEl, api.friendlyError(err, '신고를 접수하지 못했어요. 잠시 후 다시 시도해 주세요.'));
          }
        }
      });

      if (typeof dlg.showModal === 'function') dlg.showModal();
      else dlg.setAttribute('open', '');
      reasonSel.focus();
    }

    /* ------------------------- 화면 안 이벤트 (한 번만 연결) ------------------------- */

    root.addEventListener('click', function (event) {
      const target = event.target;
      if (!target || !target.closest) return;

      const agreeBtn = target.closest('#ex-agree');
      if (agreeBtn) { onAgree(agreeBtn); return; }

      const completeBtn = target.closest('#ex-complete');
      if (completeBtn) { onComplete(completeBtn); return; }

      const cancelBtn = target.closest('#ex-cancel');
      if (cancelBtn) { onCancel(cancelBtn); return; }

      const reportBtn = target.closest('#chat-report');
      if (reportBtn) { openReportDialog(); return; }

      const planBtn = target.closest('[data-plan]');
      if (planBtn) {
        const value = planBtn.getAttribute('data-value');
        if (planBtn.getAttribute('data-plan') === 'day') planDay = planDay === value ? '' : value;
        else if (planBtn.getAttribute('data-plan') === 'time') planTime = planTime === value ? '' : value;
        else planPlace = planPlace === value ? '' : value;
        updatePlan();
        return;
      }

      if (target.closest('#plan-send')) submitPlan();
    });

    root.addEventListener('submit', function (event) {
      const form = event.target.closest ? event.target.closest('#chat-form') : null;
      if (!form) return;
      event.preventDefault();
      submitText();
    });

    root.addEventListener('input', function (event) {
      if (event.target && event.target.id === 'chat-input') {
        const err = root.querySelector('#chat-error');
        if (err) {
          err.hidden = true;
          err.textContent = '';
        }
      }
    });

    /* ------------------------------ 첫 그리기 + 실시간 ------------------------------ */

    renderAll('');
    markSeen();
    document.addEventListener('visibilitychange', markSeen);
    core.addCleanup(function () { document.removeEventListener('visibilitychange', markSeen); });

    // 학교 와이파이처럼 실시간 연결이 막힌 곳에서도 새 메시지를 놓치지 않게 확인합니다.
    const poll = window.setInterval(async function () {
      if (disposed || document.hidden || channelStatus === 'SUBSCRIBED' || !exchange || sending) return;
      if (exchange.status !== 'accepted' && exchange.status !== 'pending') return;
      if (root.querySelector('[aria-busy="true"]') || document.querySelector('dialog[open]')) return;
      try {
        const row = await api.fetchExchange(id);
        if (disposed || !row) return;
        if (row.status !== exchange.status || row.requester_completed_at !== exchange.requester_completed_at ||
            row.owner_completed_at !== exchange.owner_completed_at) {
          await reloadExchange(true, currentDraft());
        } else if (row.status === 'accepted') {
          const before = messages.length;
          (await api.fetchMessages(id)).forEach(function (m) { if (!disposed) addMessage(m); });
          if (!disposed && messages.length > before) markSeen();
        }
      } catch (err) {
        console.warn('[poll]', err);
      }
    }, 8000);
    core.addCleanup(function () { window.clearInterval(poll); });

    unsubscribe = api.subscribeExchange(id, {
      onMessage: function (msg) {
        if (disposed || !core.isCurrent(token)) return;
        if (!exchange || exchange.status !== 'accepted') return;
        addMessage(msg);
        markSeen();
      },
      onExchange: function (row) {
        if (disposed || !core.isCurrent(token)) return;
        if (!exchange || !row || String(row.id) !== String(exchange.id)) return;
        const changed =
          row.status !== exchange.status ||
          String(row.owner_agreed_at || '') !== String(exchange.owner_agreed_at || '') ||
          String(row.requester_completed_at || '') !== String(exchange.requester_completed_at || '') ||
          String(row.owner_completed_at || '') !== String(exchange.owner_completed_at || '');
        if (!changed) return;
        const draft = currentDraft();
        const loadMsgs = row.status === 'accepted' || row.status === 'completed';
        reloadExchange(loadMsgs, draft);
        markSeen();
      },
      onStatus: function (status) {
        if (disposed || !core.isCurrent(token)) return;
        channelStatus = status;
        updateLive();
        if (status === 'SUBSCRIBED') {
          // 연결이 새로 맺어지면 그사이 놓친 메시지·상태 변화를 다시 받아옵니다.
          reloadExchange(true, currentDraft());
        }
      },
    });
  };
})();
