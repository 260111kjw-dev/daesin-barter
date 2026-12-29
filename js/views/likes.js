(function () {
  'use strict';

  const { api, ui } = window.Barter;
  const views = (window.Barter.views = window.Barter.views || {});

  /* ================================================================== */
  /* 좋아요한 물건                                                         */
  /* ================================================================== */

  views.likes = async function (route, token) {
    const core = window.Barter.core;
    const appEl = document.getElementById('app');

    core.setTitle('좋아요한 물건');
    core.renderLoading('좋아요한 물건을 불러오는 중…');

    let items;
    const matches = new Set();
    try {
      const jobs = await Promise.all([
        api.fetchLikedItems(),
        api.fetchMatchIds().catch(function () { return []; }),
      ]);
      items = jobs[0];
      (jobs[1] || []).forEach(function (v) { matches.add(String(v)); });
    } catch (err) {
      if (!core.isCurrent(token)) return;
      core.renderErrorState(err);
      return;
    }
    if (!core.isCurrent(token)) return;

    const open = items.filter(function (i) { return i.status === 'available'; }).length;
    appEl.innerHTML =
      '<section class="likes-page view-enter">' +
        '<header class="my-head">' +
          '<h1 class="my-title">좋아요한 물건</h1>' +
          '<p class="my-sub">' +
            (items.length
              ? '지금 바꿀 수 있는 물건이 ' + open + '개 있어요. 내가 누른 좋아요는 나만 볼 수 있어요.'
              : '내가 누른 좋아요는 나만 볼 수 있어요.') +
          '</p>' +
        '</header>' +
        '<div class="item-grid" id="likes-grid">' +
          (items.length
            ? items.map(function (item) { return core.itemCardHtml(item, { match: matches.has(String(item.id)) }); }).join('')
            : core.emptyStateHtml({
                icon: 'heart',
                title: '아직 좋아요한 물건이 없어요.',
                sub: '마음에 드는 물건의 하트를 누르면 여기에 모여요.',
                action: '<a class="btn btn-primary" href="#/" data-home-list>물건 둘러보기</a>',
              })) +
        '</div>' +
      '</section>';
    core.attachImageFallbacks(appEl);
  };
})();
