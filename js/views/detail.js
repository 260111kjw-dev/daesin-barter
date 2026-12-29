(function () {
  'use strict';

  const { api, ui } = window.Barter;
  const views = (window.Barter.views = window.Barter.views || {});
  const UNIFORM = api.UNIFORM_CATEGORIES;

  /* ================================================================== */
  /* 물건 자세히 보기                                                      */
  /* ================================================================== */

  views.item = async function (route, token, id) {
    const core = window.Barter.core;
    const appEl = document.getElementById('app');

    core.setTitle('물건 보기');
    core.renderLoading('물건을 불러오는 중…');

    let item;
    try {
      item = await api.fetchItem(id);
    } catch (err) {
      if (!core.isCurrent(token)) return;
      core.renderErrorState(err);
      return;
    }
    if (!core.isCurrent(token)) return;
    if (!item) {
      core.renderNotFound('물건을 찾을 수 없어요.', '삭제됐거나 주소가 잘못됐어요.');
      return;
    }

    const session = core.getSession();
    const uid = session && session.user ? session.user.id : null;
    const isOwner = !!uid && uid === item.user_id;
    const isAvailable = item.status === 'available';

    /* 곁들인 자료 (실패해도 상세 화면은 그대로 보여 줍니다) */
    let matchIds = [];      // 이 물건과 짝이 맞는(서로 원하는) 다른 사람 물건 id
    let otherMatches = [];  // 그 물건들의 실제 내용 (물건 주인에게 보여 줄 목록)
    let myItems = [];       // 내가 올린 물건 (내가 주인이 아닐 때)
    let incoming = [];      // 내 물건에 온 대기 중 교환 신청
    const pairState = new Map(); // 내 물건 id → 이 물건과의 진행 상황 (대기 중 · 거절됨)

    const jobs = [];
    if (isAvailable) {
      jobs.push(
        api.findMatchIds(item.id).then(async function (ids) {
          matchIds = ids || [];
          if (isOwner && matchIds.length) {
            const rows = await api.fetchItemsByIds(matchIds);
            const byId = new Map(rows.map(function (r) { return [String(r.id), r]; }));
            otherMatches = matchIds.map(function (mid) { return byId.get(String(mid)); }).filter(Boolean);
          }
        }).catch(function (err) { console.warn('[match]', err); })
      );
    }
    if (uid && !isOwner && isAvailable) {
      jobs.push(
        api.fetchMyItems(uid).then(function (rows) { myItems = rows || []; })
          .catch(function (err) { console.warn('[my items]', err); })
      );
    }
    if (uid && !isOwner && isAvailable) {
      jobs.push(
        api.fetchExchanges().then(function (rows) {
          (rows || []).forEach(function (ex) {
            const sent = ex.requester_id === uid && String(ex.item_b) === String(item.id);
            const got = ex.owner_id === uid && String(ex.item_a) === String(item.id);
            if (!sent && !got) return;
            const mineId = String(sent ? ex.item_a : ex.item_b);
            if (ex.status === 'pending') pairState.set(mineId, { type: sent ? 'sent' : 'got', id: ex.id });
            else if (sent && ex.declined && !pairState.has(mineId)) pairState.set(mineId, { type: 'declined' });
          });
        }).catch(function (err) { console.warn('[pairs]', err); })
      );
    }
    if (isOwner && isAvailable) {
      jobs.push(
        api.fetchExchanges().then(function (rows) {
          incoming = (rows || []).filter(function (ex) {
            return ex.status === 'pending' && ex.owner_id === uid && String(ex.item_b) === String(item.id);
          });
        }).catch(function (err) { console.warn('[incoming]', err); })
      );
    }
    if (jobs.length) await Promise.all(jobs);
    if (!core.isCurrent(token)) return;

    const matchSet = new Set(matchIds.map(String));
    const myMatches = isOwner
      ? []
      : myItems.filter(function (m) {
          return m.status === 'available' && matchSet.has(String(m.id));
        });

    const offerItems = isOwner
      ? []
      : myItems.filter(function (m) {
          return m.status === 'available' && !matchSet.has(String(m.id));
        });

    const isUniform = UNIFORM.indexOf(item.category) !== -1;
    const title = item.title || '물건';
    const titleEsc = ui.esc(title);
    const ownerNickname = ui.nicknameOf(item);

    core.setTitle(title);

    /* ---------------------------- 기본 정보 ---------------------------- */

    const specs = [core.specRow('상태', item.condition || '-')];
    if (item.category === '문제집' && item.subject) {
      specs.push(core.specRow('과목', item.subject));
    }
    if (isUniform && item.size) {
      specs.push(core.specRow('사이즈', item.size));
    }
    if (item.wanted_category === '문제집' && item.wanted_subject) {
      specs.push(core.specRow('받고 싶은 과목', item.wanted_subject));
    }
    if (UNIFORM.indexOf(item.wanted_category) !== -1 && item.wanted_uniform_size) {
      specs.push(core.specRow('받고 싶은 사이즈', item.wanted_uniform_size));
    }
    specs.push(core.specRow('올린 사람', ownerNickname));
    specs.push(core.specRow('올린 때', ui.formatDate(item.created_at)));

    const photoHolderClass = item.photo_path ? '' : ' is-broken';
    const photoInner = item.photo_path
      ? '<img src="' + ui.esc(api.photoUrl(item.photo_path)) + '" alt="' + titleEsc + ' 사진" decoding="async" data-fallback>'
      : '<span class="media-fallback">' + ui.icon('image', 28) + '<span>사진이 없어요</span></span>';

    /* ------------------------- 주인일 때 버튼 ------------------------- */

    const actionsHtml = isOwner && isAvailable
      ? '<div class="detail-actions">' +
          '<a class="btn btn-primary" href="#/edit/' + encodeURIComponent(String(item.id)) + '">' +
            ui.icon('edit', 18) + '수정하기' +
          '</a>' +
          '<button class="btn btn-danger-soft" type="button" id="detail-delete">' +
            ui.icon('trash', 18) + '삭제하기' +
          '</button>' +
        '</div>'
      : '';

    /* -------------------- 아래쪽 넓은 영역 조각들 -------------------- */

    let extraHtml = '';

    if (!isAvailable) {
      const reserved = item.status === 'reserved';
      extraHtml +=
        '<div class="status-panel status-panel--' + ui.esc(item.status) + '">' +
          '<span class="status-panel-icon" aria-hidden="true">' + ui.icon(reserved ? 'info' : 'check-circle', 26) + '</span>' +
          '<div class="status-panel-body">' +
            '<strong>' + (reserved ? '지금 예약 중인 물건이에요.' : '교환을 마친 물건이에요.') + '</strong>' +
            '<p>' +
              (reserved
                ? '다른 친구와 교환 약속을 잡고 있어서 다른 교환에는 쓸 수 없어요. 약속이 취소되면 다시 교환할 수 있어요.'
                : '두 사람 모두 ‘교환 완료’를 눌러 기록이 남았어요. 이 물건은 다시 교환하거나 고칠 수 없어요.') +
            '</p>' +
          '</div>' +
          (uid ? '<a class="btn btn-small btn-secondary" href="#/exchanges">내 교환 보기</a>' : '') +
        '</div>';
    }

    if (isOwner && isAvailable && incoming.length > 0) {
      extraHtml +=
        '<section class="panel panel--request" aria-labelledby="incoming-title">' +
          '<div class="panel-head">' +
            '<p class="eyebrow">받은 교환 신청</p>' +
            '<h2 class="panel-title" id="incoming-title">‘교환할래요’를 기다리고 있어요.</h2>' +
            '<p class="panel-sub">상대방이 먼저 마음을 보냈어요. ‘교환할래요’를 누르면 바로 성립하고 채팅할 수 있어요.</p>' +
          '</div>' +
          '<ul class="ex-list">' +
            incoming.map(function (ex) {
              const reqNick = ui.nicknameOf(ex.item_a_item);
              return (
                '<li class="ex-card" data-exchange="' + ui.esc(ex.id) + '">' +
                  core.pairHtml(ex.item_a_item, ex.item_b_item, { labels: ['신청한 물건', '내 물건'] }) +
                  '<div class="ex-card-foot">' +
                    '<p class="ex-card-status"><strong>' + ui.esc(reqNick) + '</strong>님이 ' + (ex.kind === 'offer' ? '먼저 제안했어요. 받고 싶은 종류와는 달라요.' : '교환을 신청했어요.') + '</p>' +
                    '<div class="ex-actions">' +
                      '<button class="btn btn-primary" type="button" data-agree="' + ui.esc(ex.id) + '">교환할래요</button>' +
                      '<button class="btn btn-ghost" type="button" data-decline="' + ui.esc(ex.id) + '">거절할게요</button>' +
                    '</div>' +
                  '</div>' +
                '</li>'
              );
            }).join('') +
          '</ul>' +
        '</section>';
    }

    function matchRowHtml(m, myItemId, targetItemId, mine, offer) {
      const itemUrl = '#/item/' + encodeURIComponent(String(m.id));
      const mTitle = ui.esc(m.title || '물건');
      const photo = m.photo_path ? api.photoUrl(m.photo_path) : '';
      const thumbInner = photo
        ? '<img src="' + ui.esc(photo) + '" alt="" loading="lazy" decoding="async" data-fallback>'
        : '<span class="media-fallback">' + ui.icon('image', 22) + '</span>';
      const nick = ui.nicknameOf(m);
      const metaParts = [];
      if (mine) metaParts.push('내 물건');
      if (m.category) metaParts.push(m.category);
      if (!mine && nick) metaParts.push(nick);
      metaParts.push('받고 싶어요 · ' + ui.wantText(m));
      return (
        '<li class="match-row" data-item="' + ui.esc(m.id) + '">' +
          '<a class="match-thumb' + (photo ? '' : ' is-broken') + '" href="' + itemUrl + '" data-photo-holder tabindex="-1" aria-hidden="true">' +
            thumbInner +
          '</a>' +
          '<div class="match-info">' +
            (offer ? '<span class="match-flag match-flag--offer">제안</span>' : '<span class="match-flag">교환 가능!</span>') +
            '<a class="match-title" href="' + itemUrl + '">' + mTitle + '</a>' +
            '<p class="match-meta">' + ui.esc(metaParts.join(' · ')) + '</p>' +
          '</div>' +
          rowActionHtml(m, myItemId, targetItemId, mine, offer) +
        '</li>'
      );
    }

    function rowActionHtml(m, myItemId, targetItemId, mine, offer) {
      const st = mine ? pairState.get(String(m.id)) : null;
      if (st && st.type === 'declined') {
        return '<button class="btn btn-secondary btn-small match-btn" type="button" disabled>거절된 조합</button>';
      }
      if (st) {
        return '<a class="btn btn-secondary btn-small match-btn" href="#/exchange/' + encodeURIComponent(String(st.id)) + '">' +
          (st.type === 'sent' ? '대답 기다리는 중' : '받은 신청 보기') + '</a>';
      }
      return '<button class="btn ' + (offer ? 'btn-secondary' : 'btn-primary') + ' btn-small match-btn" type="button" data-my-item="' +
        ui.esc(myItemId) + '" data-target-item="' + ui.esc(targetItemId) + '"' + (offer ? ' data-offer="1"' : '') + '>' +
        (offer ? '제안하기' : '교환할래요') + '</button>';
    }

    if (isAvailable) {
      if (isOwner) {
        if (otherMatches.length > 0) {
          extraHtml +=
            '<section class="panel panel--match" aria-labelledby="match-title">' +
              '<div class="panel-head">' +
                '<p class="eyebrow">짝 찾기</p>' +
                '<h2 class="panel-title" id="match-title">짝이 맞는 물건이 있어요.</h2>' +
                '<p class="panel-sub">서로 받고 싶은 게 맞으면 ‘교환 가능!’으로 보여요. ‘교환할래요’를 누르면 상대방에게 신청이 가요.</p>' +
              '</div>' +
              '<ul class="match-list">' +
                otherMatches.map(function (m) { return matchRowHtml(m, item.id, m.id, false); }).join('') +
              '</ul>' +
            '</section>';
        } else {
          extraHtml +=
            '<section class="panel panel--soft" aria-label="짝 찾기 안내">' +
              '<h2 class="panel-title">아직 짝이 맞는 물건이 없어요.</h2>' +
              '<p class="panel-sub">다른 친구가 내 물건을 원하고, 내가 그 친구의 물건을 원하면 여기에 ‘교환 가능!’으로 보여요. 받고 싶은 조건을 ‘아무거나’나 ‘상관없음’으로 열어 두면 짝을 찾기 쉬워요.</p>' +
            '</section>';
        }
      } else if (uid) {
        if (myMatches.length > 0) {
          extraHtml +=
            '<section class="panel panel--match" aria-labelledby="match-title">' +
              '<div class="panel-head">' +
                '<p class="eyebrow">짝 찾기</p>' +
                '<h2 class="panel-title" id="match-title">내 물건과 짝이 맞아요.</h2>' +
                '<p class="panel-sub">‘교환할래요’를 누르면 상대방에게 신청이 가요. 상대방도 ‘교환할래요’를 눌러야 성립해요.</p>' +
              '</div>' +
              '<ul class="match-list">' +
                myMatches.map(function (m) { return matchRowHtml(m, m.id, item.id, true); }).join('') +
              '</ul>' +
            '</section>';
        } else if (!offerItems.length) {
          extraHtml +=
            '<section class="panel panel--soft" aria-label="짝 찾기 안내">' +
              '<h2 class="panel-title">바꿀 내 물건을 먼저 올려 주세요.</h2>' +
              '<p class="panel-sub">물건을 올리면 서로 짝이 맞는지 알려 드리고, 짝이 안 맞아도 먼저 제안할 수 있어요.</p>' +
              '<div class="panel-actions">' +
                '<a class="btn btn-secondary btn-small" href="#/my">내 물건 보기</a>' +
                '<a class="btn btn-primary btn-small" href="#/new">물건 올리기</a>' +
              '</div>' +
            '</section>';
        }
        if (offerItems.length > 0) {
          extraHtml +=
            '<section class="panel panel--soft" aria-labelledby="offer-title">' +
              '<div class="panel-head">' +
                '<p class="eyebrow">먼저 제안하기</p>' +
                '<h2 class="panel-title" id="offer-title">이 물건이랑 바꾸자고 해 볼까요?</h2>' +
                '<p class="panel-sub">받고 싶은 종류와 달라도 제안할 수 있어요. 상대방이 ‘교환할래요’를 눌러야 성립해요.</p>' +
              '</div>' +
              '<ul class="match-list">' +
                offerItems.map(function (m) { return matchRowHtml(m, m.id, item.id, true, true); }).join('') +
              '</ul>' +
            '</section>';
        }
      } else {
        extraHtml +=
          '<section class="panel panel--soft" aria-label="짝 찾기 안내">' +
            '<h2 class="panel-title">내 물건과 짝이 맞는지 확인해 볼까요?</h2>' +
            '<p class="panel-sub">로그인하면 내 물건과 서로 짝이 맞을 때 ‘교환 가능!’으로 알려 드려요.</p>' +
            '<div class="panel-actions">' +
              '<a class="btn btn-primary btn-small" href="#' + core.loginRoute('/item/' + item.id) + '">로그인하고 확인하기</a>' +
            '</div>' +
          '</section>';
      }
    }

    appEl.innerHTML =
      '<section class="detail view-enter">' +
        (core.previousPath() === '/likes'
          ? '<a class="back-link" href="#/likes">' + ui.icon('chevron-left', 18) + '좋아요</a>'
          : '<a class="back-link" href="#/">' + ui.icon('chevron-left', 18) + '둘러보기</a>') +
        '<div class="detail-grid">' +
          '<div class="detail-media' + photoHolderClass + (item.status === 'completed' ? ' detail-media--done' : '') + '" data-photo-holder>' +
            photoInner +
            (item.status === 'completed' ? '<span class="item-done">교환됐어요</span>' : '') +
          '</div>' +
          '<div class="detail-info">' +
            '<div class="detail-eyebrow">' +
              '<p class="eyebrow">' + ui.esc(item.category) + '</p>' +
              (!isAvailable ? core.statusChip(item.status) : '') +
            '</div>' +
            '<h1 class="detail-title">' + titleEsc + '</h1>' +
            '<p class="detail-want"><span class="want-dot" aria-hidden="true"></span>받고 싶어요 · ' + ui.esc(ui.wantText(item)) + '</p>' +
            (item.note ? '<p class="detail-memo">' + ui.esc(item.note) + '</p>' : '') +
            core.likeButtonHtml(item, true) +
            '<dl class="spec-list">' + specs.join('') + '</dl>' +
            '<p class="detail-note">' +
              ui.icon('shield', 20) +
              '<span>돈은 오가지 않아요. 마음에 드는 물건이 있으면 직접 만나서 서로 바꿔요.</span>' +
            '</p>' +
            actionsHtml +
            (isOwner && !isAvailable
              ? '<p class="detail-locked">' + ui.icon('lock', 16) + '<span>예약 중이거나 교환 완료된 물건은 고치거나 삭제할 수 없어요.</span></p>'
              : '') +
          '</div>' +
        '</div>' +
        (extraHtml ? '<div class="detail-extra" id="detail-extra">' + extraHtml + '</div>' : '') +
      '</section>';

    core.attachImageFallbacks(appEl);

    /* ------------------------------ 동작 ------------------------------ */

    if (isOwner && isAvailable) {
      const deleteBtn = appEl.querySelector('#detail-delete');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', async function () {
          const deleted = await core.deleteItemFlow(item, deleteBtn);
          if (!deleted) return;
          if (!core.isCurrent(token)) return;
          ui.toast('물건을 삭제했어요.');
          core.navigate('/my');
        });
      }
    }

    const extraEl = appEl.querySelector('#detail-extra');
    if (extraEl) {
      extraEl.addEventListener('click', async function (event) {
        const swapBtn = event.target.closest('[data-my-item][data-target-item]');
        if (swapBtn) {
          if (swapBtn.disabled) return;
          const myItemId = swapBtn.getAttribute('data-my-item');
          const targetItemId = swapBtn.getAttribute('data-target-item');
          const isOffer = swapBtn.hasAttribute('data-offer');
          ui.setButtonLoading(swapBtn, true, isOffer ? '제안하는 중…' : '신청하는 중…');
          try {
            const ex = await api.requestExchange(myItemId, targetItemId);
            if (!core.isCurrent(token)) return;
            ui.toast(ex && ex.status === 'accepted' ? '교환이 성립됐어요!' : (isOffer ? '제안을 보냈어요.' : '교환할래요를 보냈어요.'));
            core.navigate('/exchange/' + ex.id);
          } catch (err) {
            console.error(err);
            if (!core.isCurrent(token)) return;
            ui.setButtonLoading(swapBtn, false);
            ui.toast(api.friendlyError(err, '교환을 신청하지 못했어요. 잠시 후 다시 시도해 주세요.'), 'error');
          }
          return;
        }

        const agreeBtn = event.target.closest('[data-agree]');
        if (agreeBtn) {
          if (agreeBtn.disabled) return;
          const exId = agreeBtn.getAttribute('data-agree');
          ui.setButtonLoading(agreeBtn, true, '성립하는 중…');
          try {
            const ex = await api.agreeExchange(exId);
            if (!core.isCurrent(token)) return;
            ui.toast(ex && ex.status === 'accepted' ? '교환이 성립됐어요!' : '교환할래요를 보냈어요.');
            core.navigate('/exchange/' + ex.id);
          } catch (err) {
            console.error(err);
            if (!core.isCurrent(token)) return;
            ui.setButtonLoading(agreeBtn, false);
            ui.toast(api.friendlyError(err, '교환을 성립시키지 못했어요. 잠시 후 다시 시도해 주세요.'), 'error');
          }
          return;
        }

        const declineBtn = event.target.closest('[data-decline]');
        if (declineBtn) {
          if (declineBtn.disabled) return;
          const exId = declineBtn.getAttribute('data-decline');
          const ok = await ui.confirmDialog({
            title: '교환 신청을 거절할까요?',
            message: '상대방에게 거절했다고 알려 드려요. 같은 두 물건으로는 다시 신청받을 수 없어요.',
            confirmText: '거절할게요',
            cancelText: '닫기',
          });
          if (!ok || !core.isCurrent(token)) return;
          ui.setButtonLoading(declineBtn, true, '거절하는 중…');
          try {
            await api.cancelExchange(exId);
            if (!core.isCurrent(token)) return;
            ui.toast('교환 신청을 거절했어요.');
            await views.item(route, token, id);
          } catch (err) {
            console.error(err);
            if (!core.isCurrent(token)) return;
            ui.setButtonLoading(declineBtn, false);
            ui.toast(api.friendlyError(err, '신청을 거절하지 못했어요. 잠시 후 다시 시도해 주세요.'), 'error');
          }
        }
      });
    }
  };
})();
