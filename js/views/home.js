(function () {
  'use strict';

  const { api, ui } = window.Barter;
  window.Barter.views = window.Barter.views || {};

  // 물건을 보고 돌아왔을 때 고르던 종류·검색어·위치를 그대로 살립니다.
  let saved = null;
  let forget = false;
  window.Barter.views.homeReset = function () { saved = null; forget = true; };

  window.Barter.views.home = async function (route, token) {
    const core = window.Barter.core;
    const appEl = document.getElementById('app');
    const PAGE_SIZE = core.PAGE_SIZE;

    core.setTitle('');

    const state = {
      category: '',
      q: '',
      items: [],
      count: 0,
      hasMore: false,
      started: false,
      seq: 0,
    };
    const matchSet = new Set();
    const back = saved;
    saved = null;
    forget = false;
    if (back) {
      state.category = back.category;
      state.q = back.q;
    }
    core.addCleanup(function () {
      if (state.started && !forget) saved = { category: state.category, q: state.q, loaded: state.items.length, y: window.scrollY };
    });

    const chipsHtml = [{ value: '', label: '전체' }]
      .concat(api.CATEGORIES.map(function (c) { return { value: c, label: c }; }))
      .map(function (c) {
        const active = c.value === '';
        return (
          '<button class="chip' + (active ? ' is-active' : '') + '" type="button" data-category="' +
          ui.esc(c.value) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + ui.esc(c.label) + '</button>'
        );
      })
      .join('');

    const heroArt =
      '<div class="hero-art reveal" aria-hidden="true">' +
        '<div class="art-card art-card--back">' +
          '<div class="art-thumb art-thumb--back">' + ui.icon('shirt', 72) + '</div>' +
          '<div class="art-foot"><span class="art-tag">내 물건</span><span class="art-sample">교복 · 95</span></div>' +
        '</div>' +
        '<div class="art-card art-card--front">' +
          '<div class="art-thumb art-thumb--front">' + ui.icon('book', 72) + '</div>' +
          '<div class="art-foot"><span class="art-tag">받고 싶은 것</span><span class="art-sample">문제집</span></div>' +
        '</div>' +
        '<div class="art-swap">' + ui.icon('swap', 30) + '</div>' +
      '</div>';

    appEl.innerHTML =
      '<div class="home view-enter">' +
        '<section class="hero" aria-labelledby="hero-title">' +
          '<div class="hero-copy">' +
            '<p class="eyebrow reveal">대전대신고 학생 물물교환</p>' +
            '<h1 class="hero-title reveal" id="hero-title">필요한 건,<br><span class="accent">다른 걸로.</span></h1>' +
            '<p class="hero-sub reveal">돈 없이, 가진 물건을 바꿔요.<br>교복부터 문제집까지 필요한 걸 찾아보세요.</p>' +
            '<div class="hero-actions reveal">' +
              '<a class="btn btn-primary btn-lg" href="#/new">물건 올리기</a>' +
              '<button class="btn btn-ghost btn-lg" type="button" id="hero-browse">둘러보기 ' + ui.icon('arrow-down', 18) + '</button>' +
            '</div>' +
          '</div>' +
          heroArt +
        '</section>' +

        '<section class="steps" aria-labelledby="steps-title">' +
          '<h2 class="sr-only" id="steps-title">이렇게 바꿔요</h2>' +
          '<ol class="steps-list">' +
            '<li><span class="steps-no" aria-hidden="true">1</span><div><strong>올리기</strong><p>안 쓰는 물건을 사진 1장과 함께 올려요.</p></div></li>' +
            '<li><span class="steps-no" aria-hidden="true">2</span><div><strong>신청하기</strong><p>마음에 드는 물건에 ‘교환할래요’를 눌러요.</p></div></li>' +
            '<li><span class="steps-no" aria-hidden="true">3</span><div><strong>만나서 바꾸기</strong><p>상대도 좋다고 하면 채팅으로 약속을 정해요.</p></div></li>' +
          '</ol>' +
        '</section>' +

        '<section class="browse" id="browse" aria-labelledby="browse-title">' +
          '<div class="browse-head">' +
            '<div>' +
              '<p class="eyebrow">둘러보기</p>' +
              '<h2 class="section-title" id="browse-title">지금 올라온 물건</h2>' +
            '</div>' +
            '<p class="browse-count" id="browse-count" aria-live="polite"></p>' +
          '</div>' +
          '<div class="filter-bar">' +
            '<form class="search" id="search-form" role="search">' +
              '<label class="sr-only" for="search-input">물건·과목·사이즈 검색</label>' +
              ui.icon('search', 20) +
              '<input id="search-input" type="search" name="q" placeholder="물건·과목·사이즈 검색" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="search" maxlength="50">' +
              '<button class="search-clear" id="search-clear" type="button" aria-label="검색어 지우기" hidden>' + ui.icon('x', 16) + '</button>' +
            '</form>' +
            '<div class="chips" id="category-chips" role="group" aria-label="종류로 고르기">' + chipsHtml + '</div>' +
          '</div>' +
          '<div class="item-grid" id="item-grid" aria-busy="true">' + core.skeletonGridHtml(4) + '</div>' +
          '<div class="browse-more" id="browse-more" hidden>' +
            '<button class="btn btn-secondary" type="button" id="browse-more-btn">더 보기</button>' +
          '</div>' +
        '</section>' +

        '<section class="ranking" aria-labelledby="ranking-title">' +
          '<div class="ranking-head">' +
            '<div>' +
              '<p class="eyebrow">인기 순위</p>' +
              '<h2 class="section-title" id="ranking-title">가장 많이 찾는 물건</h2>' +
            '</div>' +
            '<p class="ranking-note">받고 싶은 종류로 고른 학생 수예요.</p>' +
          '</div>' +
          '<div class="ranking-list" id="ranking-list" aria-busy="true">' +
            '<div class="ranking-skel" aria-hidden="true"></div>' +
            '<div class="ranking-skel" aria-hidden="true"></div>' +
            '<div class="ranking-skel" aria-hidden="true"></div>' +
          '</div>' +
        '</section>' +
      '</div>';

    const grid = appEl.querySelector('#item-grid');
    const countEl = appEl.querySelector('#browse-count');
    const moreWrap = appEl.querySelector('#browse-more');
    const moreBtn = appEl.querySelector('#browse-more-btn');
    const chipsEl = appEl.querySelector('#category-chips');
    const searchForm = appEl.querySelector('#search-form');
    const searchInput = appEl.querySelector('#search-input');
    const searchClear = appEl.querySelector('#search-clear');
    const heroBrowse = appEl.querySelector('#hero-browse');
    const rankingList = appEl.querySelector('#ranking-list');

    function setActiveChip(value) {
      chipsEl.querySelectorAll('.chip').forEach(function (chip) {
        const active = (chip.getAttribute('data-category') || '') === value;
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    function renderGrid() {
      grid.classList.remove('is-loading');
      grid.removeAttribute('aria-busy');

      moreBtn.disabled = false;
      moreBtn.textContent = '더 보기';
      countEl.textContent = state.count > 0 ? '총 ' + state.count + '개' : '';

      if (state.items.length === 0) {
        if (state.category || state.q) {
          grid.innerHTML = core.emptyStateHtml({
            icon: 'search',
            title: '찾는 물건이 없어요.',
            sub: '검색어나 종류를 바꿔서 다시 찾아보세요.',
            action: '<button class="btn btn-secondary" type="button" data-action="clear-filters">필터 지우기</button>',
          });
        } else {
          grid.innerHTML = core.emptyStateHtml({
            icon: 'box',
            title: '아직 올라온 물건이 없어요.',
            sub: '필요 없는 물건을 올려 첫 교환을 시작해 보세요.',
            action: '<a class="btn btn-primary" href="#/new">첫 물건 올리기</a>',
          });
        }
        moreWrap.hidden = true;
        return;
      }

      grid.innerHTML = state.items.map(function (item) {
        return core.itemCardHtml(item, { match: matchSet.has(String(item.id)) });
      }).join('');
      core.attachImageFallbacks(grid);
      moreWrap.hidden = !state.hasMore;
    }

    /* ------------------- 가장 많이 찾는 물건 순위 ------------------- */

    function renderRanking(rows) {
      rankingList.removeAttribute('aria-busy');
      if (!rows.length) {
        rankingList.innerHTML =
          '<p class="ranking-empty">' + ui.icon('trophy', 20) +
            '<span>아직 순위가 없어요. 물건을 올리고 받고 싶은 종류를 고르면 여기에 쌓여요.</span>' +
          '</p>';
        return;
      }
      let rank = 0;
      let prev = null;
      rankingList.innerHTML =
        '<ol class="ranking-ol">' +
          rows.map(function (row, index) {
            const count = Number(row.wanted_count || 0);
            const stock = Number(row.available_count || 0);
            if (count !== prev) rank = index + 1; // 찾는 사람 수가 같으면 같은 순위
            prev = count;
            return (
              '<li class="rank-row' + (rank <= 3 ? ' rank-row--top' : '') + '">' +
                '<button class="rank-link rank-link--cat" type="button" data-rank-category="' + ui.esc(row.category) + '">' +
                  '<span class="rank-no" aria-label="' + rank + '위">' + rank + '</span>' +
                  '<span class="rank-info">' +
                    '<span class="rank-title">' + ui.esc(row.category) + '</span>' +
                    '<span class="rank-meta">' +
                      (stock > 0 ? '지금 ' + stock + '개 올라와 있어요' : '아직 올린 사람이 없어요') +
                    '</span>' +
                  '</span>' +
                  '<span class="rank-count"><strong>' + count + '</strong>명이 찾고 있어요</span>' +
                '</button>' +
              '</li>'
            );
          }).join('') +
        '</ol>';
    }

    async function loadRanking() {
      try {
        const rows = await api.fetchPopularCategories();
        if (!core.isCurrent(token)) return;
        renderRanking(rows || []);
      } catch (err) {
        console.warn('[ranking]', err);
        if (!core.isCurrent(token)) return;
        rankingList.removeAttribute('aria-busy');
        rankingList.innerHTML = '<p class="ranking-empty">순위를 불러오지 못했어요. 잠시 후 다시 둘러봐 주세요.</p>';
      }
    }

    /* ------------- 로그인한 학생: 내 물건과 짝이 맞는 물건 표시 ------------- */

    function loadMatches() {
      const s = core.getSession();
      if (!s || !s.user) return Promise.resolve();
      return api.fetchMatchIds().then(function (ids) {
        if (!core.isCurrent(token)) return;
        matchSet.clear();
        (ids || []).forEach(function (v) { matchSet.add(String(v)); });
      }).catch(function (err) {
        console.warn('[match]', err);
      });
    }
    const matchPromise = loadMatches();

    async function load(options) {
      const append = !!(options && options.append);
      const seq = (state.seq += 1);

      if (!append) {
        if (!state.started) {
          grid.setAttribute('aria-busy', 'true');
          grid.innerHTML = core.skeletonGridHtml(4);
        } else {
          grid.classList.add('is-loading');
          grid.setAttribute('aria-busy', 'true');
        }
        moreWrap.hidden = true;
      }

      try {
        const from = append ? state.items.length : 0;
        const size = !append && !state.started && back ? Math.max(PAGE_SIZE, back.loaded) : PAGE_SIZE;
        const res = await api.fetchItems({
          category: state.category,
          q: state.q,
          from: from,
          to: from + size - 1,
        });
        if (seq !== state.seq || !core.isCurrent(token)) return 'stale';
        if (!append) await matchPromise;
        if (seq !== state.seq || !core.isCurrent(token)) return 'stale';

        state.started = true;
        state.count = res.count;
        if (append) {
          const seen = new Set(state.items.map(function (i) { return i.id; }));
          state.items = state.items.concat(res.items.filter(function (i) { return !seen.has(i.id); }));
        } else {
          state.items = res.items;
        }
        state.hasMore = res.items.length === size && state.items.length < state.count;
        renderGrid();
        return 'ok';
      } catch (err) {
        if (seq !== state.seq || !core.isCurrent(token)) return 'stale';
        console.error(err);
        grid.classList.remove('is-loading');
        grid.removeAttribute('aria-busy');
        moreWrap.hidden = true;
        countEl.textContent = '';
        grid.innerHTML = core.inlineErrorHtml(
          '물건을 불러오지 못했어요.',
          api.friendlyError(err, '잠시 후 다시 시도해 주세요.')
        );
        return 'error';
      }
    }

    chipsEl.addEventListener('click', function (event) {
      const btn = event.target.closest('.chip[data-category]');
      if (!btn) return;
      const next = btn.getAttribute('data-category') || '';
      if (next === state.category) return;
      state.category = next;
      setActiveChip(next);
      load();
    });

    const applySearch = ui.debounce(function () {
      const q = searchInput.value.trim();
      if (q === state.q) return;
      state.q = q;
      load();
    }, 320);
    core.addCleanup(function () { applySearch.cancel(); });

    searchInput.addEventListener('input', function () {
      searchClear.hidden = searchInput.value.length === 0;
      applySearch();
    });

    searchForm.addEventListener('submit', function (event) {
      event.preventDefault();
      applySearch.cancel();
      const q = searchInput.value.trim();
      if (q !== state.q) {
        state.q = q;
        load();
      }
      searchInput.blur();
    });

    searchClear.addEventListener('click', function () {
      applySearch.cancel();
      searchInput.value = '';
      searchClear.hidden = true;
      if (state.q !== '') {
        state.q = '';
        load();
      }
      searchInput.focus();
    });

    grid.addEventListener('click', function (event) {
      if (event.target.closest('[data-action="retry"]')) {
        load();
        return;
      }
      if (event.target.closest('[data-action="clear-filters"]')) {
        applySearch.cancel();
        state.category = '';
        state.q = '';
        searchInput.value = '';
        searchClear.hidden = true;
        setActiveChip('');
        load();
        searchInput.focus();
      }
    });

    moreBtn.addEventListener('click', async function () {
      if (moreBtn.disabled) return;
      moreBtn.disabled = true;
      moreBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span>불러오는 중…';
      const result = await load({ append: true });
      if (result !== 'ok' && moreBtn.isConnected) {
        moreBtn.disabled = false;
        moreBtn.textContent = '더 보기';
      }
    });

    rankingList.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-rank-category]');
      if (!btn) return;
      state.category = btn.getAttribute('data-rank-category');
      setActiveChip(state.category);
      load();
      const target = document.getElementById('browse');
      if (target) target.scrollIntoView({ behavior: core.scrollBehavior(), block: 'start' });
    });

    heroBrowse.addEventListener('click', function () {
      const target = document.getElementById('browse');
      if (target) target.scrollIntoView({ behavior: core.scrollBehavior(), block: 'start' });
    });

    if (back) {
      searchInput.value = state.q;
      searchClear.hidden = !state.q;
      setActiveChip(state.category);
    }

    loadRanking();
    await load();
    if (back && core.isCurrent(token)) core.restoreScroll(back.y);
  };
})();
