(function () {
  'use strict';

  const { api, ui } = window.Barter;
  const views = (window.Barter.views = window.Barter.views || {});

  /* ================================================================== */
  /* 내 물건                                                              */
  /* ================================================================== */

  views.my = async function (route, token) {
    const core = window.Barter.core;
    const appEl = document.getElementById('app');

    core.setTitle('내 물건');
    core.renderLoading('내 물건을 불러오는 중…');

    const session = core.getSession();
    const user = session && session.user;
    if (!user) {
      core.replaceRoute(core.loginRoute('/my'));
      return;
    }

    const loginId = api.idFromEmail(user.email || '');
    const nickname = core.getNickname();

    let items;
    try {
      items = await api.fetchMyItems(user.id);
    } catch (err) {
      if (!core.isCurrent(token)) return;
      core.renderErrorState(err);
      return;
    }
    if (!core.isCurrent(token)) return;

    appEl.innerHTML =
      '<section class="my-page view-enter">' +
        '<header class="my-head">' +
          '<p class="eyebrow">내 물건</p>' +
          '<h1 class="my-title"><span class="accent">' + ui.esc(nickname) + '</span>님이<br>올린 물건이에요.</h1>' +
          '<p class="my-sub">내가 올린 물건은 언제든 고치거나 지울 수 있어요.</p>' +
          '<div class="my-account">' +
            (loginId ? '<span class="id-chip">' + ui.icon('user', 15) + '아이디 <strong>' + ui.esc(loginId) + '</strong></span>' : '') +
            '<button class="btn btn-small btn-secondary" type="button" data-action="logout">' +
              ui.icon('logout', 16) + '로그아웃' +
            '</button>' +
          '</div>' +
        '</header>' +
        '<div id="my-list-root"></div>' +
      '</section>';

    const listRoot = appEl.querySelector('#my-list-root');
    if (!listRoot) return;

    function rowHtml(item) {
      const id = encodeURIComponent(String(item.id || ''));
      const title = ui.esc(item.title || '');
      const photo = ui.esc(api.photoUrl(item.photo_path));
      const state = item.status || 'available';
      const canEdit = state === 'available';
      return (
        '<li class="my-item" data-id="' + ui.esc(item.id) + '" data-status="' + ui.esc(state) + '">' +
          '<a class="my-thumb" href="#/item/' + id + '" data-photo-holder tabindex="-1" aria-hidden="true">' +
            '<img src="' + photo + '" alt="" loading="lazy" decoding="async" data-fallback>' +
          '</a>' +
          '<div class="my-info">' +
            '<p class="my-item-want"><span class="want-dot" aria-hidden="true"></span>받고 싶어요 · ' + ui.esc(ui.wantText(item)) +
              (canEdit ? '' : ' ' + core.statusChip(state)) +
            '</p>' +
            '<a class="my-item-title" href="#/item/' + id + '">' + title + '</a>' +
            '<p class="my-item-meta">' + ui.esc(ui.metaText(item)) + ' · ' + ui.esc(ui.timeAgo(item.created_at)) + '</p>' +
          '</div>' +
          '<div class="my-item-actions">' +
            (canEdit
              ? '<a class="btn btn-small btn-secondary" href="#/edit/' + id + '">' + ui.icon('edit', 16) + '수정</a>' +
                '<button class="btn btn-small btn-danger-soft" type="button" data-action="delete">' + ui.icon('trash', 16) + '삭제</button>'
              : '<span class="my-locked">' + ui.icon('lock', 15) + (state === 'reserved' ? '예약 중이라 고칠 수 없어요' : '교환 완료된 물건이에요') + '</span>' +
                '<a class="btn btn-small btn-secondary" href="#/exchanges">교환 보기</a>') +
          '</div>' +
        '</li>'
      );
    }

    function renderList() {
      if (items.length === 0) {
        listRoot.innerHTML = core.emptyStateHtml({
          icon: 'bag',
          title: '아직 올린 물건이 없어요.',
          sub: '안 쓰는 물건을 올려 보세요. 원하는 물건과 바꿀 수 있어요.',
          action: '<a class="btn btn-primary" href="#/new">첫 물건 올리기</a>',
        });
        return;
      }

      listRoot.innerHTML =
        '<p class="my-count">' + items.length + '개</p>' +
        '<ul class="my-list">' + items.map(rowHtml).join('') + '</ul>';

      core.attachImageFallbacks(listRoot);
    }

    listRoot.addEventListener('click', async function (event) {
      const btn = event.target.closest('[data-action="delete"]');
      if (!btn) return;

      const holder = btn.closest('.my-item');
      const id = holder && holder.getAttribute('data-id');
      if (!id) return;

      let index = -1;
      for (let i = 0; i < items.length; i += 1) {
        if (String(items[i].id) === String(id)) { index = i; break; }
      }
      if (index === -1) return;

      const deleted = await core.deleteItemFlow(items[index], btn);
      if (!deleted) return;
      if (!core.isCurrent(token)) return;

      items.splice(index, 1);
      ui.toast('물건을 삭제했어요.');
      renderList();
    });

    renderList();
  };
})();
