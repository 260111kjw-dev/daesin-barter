(function () {
  'use strict';

  const { api, ui } = window.Barter;
  window.Barter.views = window.Barter.views || {};

  /** 로그인이 필요한 화면에서 넘어왔을 때 이유를 알려 줍니다. */
  function reasonText(next) {
    if (next === '/new') return '물건을 올리려면 로그인이 필요해요.';
    if (next.indexOf('/item/') === 0) return '교환을 신청하려면 로그인이 필요해요.';
    if (next !== '/') return '이 화면을 보려면 로그인이 필요해요.';
    return '';
  }

  /* ================================================================== */
  /* 로그인                                                              */
  /* ================================================================== */

  window.Barter.views.login = async function (route, token) {
    const core = window.Barter.core;
    const appEl = document.getElementById('app');
    const next = core.safeNext(route.query.get('next'), '/');

    if (core.getSession()) {
      core.replaceRoute(next);
      return;
    }

    core.setTitle('로그인');
    const nextQuery = route.query.get('next') ? '?next=' + encodeURIComponent(next) : '';

    appEl.innerHTML =
      '<section class="auth-page view-enter">' +
        '<div class="auth-card">' +
          '<p class="eyebrow">로그인</p>' +
          '<h1 class="auth-title">다시 만나요.</h1>' +
          '<p class="auth-sub">' + ui.esc(reasonText(next) || '아이디와 비밀번호로 로그인하세요.') + '</p>' +
          '<form id="login-form" novalidate>' +
            '<div class="field">' +
              '<label for="login-id">아이디</label>' +
              '<input id="login-id" name="loginId" type="text" inputmode="latin" autocapitalize="none" autocomplete="username" autocorrect="off" spellcheck="false" maxlength="20" placeholder="예: daesin_student" aria-describedby="login-id-hint login-id-error">' +
              '<p class="field-hint" id="login-id-hint">영문 소문자, 숫자, 밑줄(_) 4~20자</p>' +
              '<p class="field-error" id="login-id-error" hidden></p>' +
            '</div>' +
            '<div class="field">' +
              '<label for="login-pw">비밀번호</label>' +
              '<div class="input-wrap">' +
                '<input id="login-pw" name="password" type="password" autocomplete="current-password" maxlength="72" placeholder="비밀번호" aria-describedby="login-pw-error">' +
                '<button class="pw-toggle" type="button" data-pw-toggle="login-pw" aria-label="비밀번호 보기">' + ui.icon('eye', 20) + '</button>' +
              '</div>' +
              '<p class="field-error" id="login-pw-error" hidden></p>' +
            '</div>' +
            '<div class="alert alert-error" role="alert" hidden></div>' +
            '<button class="btn btn-primary btn-block btn-lg" type="submit" id="login-submit">로그인</button>' +
          '</form>' +
          '<p class="auth-switch">처음이라면 <a href="#/signup' + nextQuery + '">가입하기</a></p>' +
          '<p class="auth-help">비밀번호를 잊으면 찾을 수 없어요. 새 아이디로 다시 가입해 주세요.</p>' +
        '</div>' +
      '</section>';

    const form = appEl.querySelector('#login-form');
    const alertEl = form.querySelector('.alert');
    const idInput = form.querySelector('#login-id');
    const pwInput = form.querySelector('#login-pw');
    const submitBtn = form.querySelector('#login-submit');

    core.wirePasswordToggles(form);

    form.addEventListener('input', function (event) {
      const target = event.target;
      if (target && target.matches && target.matches('input')) {
        core.clearInputError(target);
        core.hideAlert(alertEl);
      }
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (submitBtn.disabled) return;

      core.hideAlert(alertEl);
      core.clearInputError(idInput);
      core.clearInputError(pwInput);

      const id = api.normalizeId(idInput.value);
      const pw = pwInput.value;
      let firstInvalid = null;

      if (!id) {
        core.setInputError(idInput, '아이디를 입력해 주세요.');
        firstInvalid = firstInvalid || idInput;
      } else if (!api.isValidId(id)) {
        core.setInputError(idInput, '아이디는 영문 소문자, 숫자, 밑줄(_) 4~20자예요.');
        firstInvalid = firstInvalid || idInput;
      }
      if (!pw) {
        core.setInputError(pwInput, '비밀번호를 입력해 주세요.');
        firstInvalid = firstInvalid || pwInput;
      }
      if (firstInvalid) {
        core.focusFirstInvalid(firstInvalid);
        return;
      }

      ui.setButtonLoading(submitBtn, true, '로그인 중…');
      try {
        const result = await api.signIn({ id: id, password: pw });
        if (result.error) throw result.error;
        if (!result.data || !result.data.session) throw new Error('로그인 응답에 세션이 없어요.');

        await core.adoptSession(result.data.session);
        ui.toast(core.getNickname() + '님, 어서 오세요!');
        if (core.isCurrent(token)) {
          if (next === '/') window.Barter.views.homeReset(true);
          core.navigate(next);
        }
      } catch (err) {
        if (!core.isCurrent(token)) return;
        core.showAlert(alertEl, api.friendlyError(err, '로그인하지 못했어요. 잠시 후 다시 시도해 주세요.'));
        ui.setButtonLoading(submitBtn, false);
        pwInput.focus({ preventScroll: true });
        pwInput.select();
      }
    });
  };

  /* ================================================================== */
  /* 회원가입                                                             */
  /* ================================================================== */

  window.Barter.views.signup = async function (route, token) {
    const core = window.Barter.core;
    const appEl = document.getElementById('app');
    const next = core.safeNext(route.query.get('next'), '/');

    if (core.getSession()) {
      core.replaceRoute(next);
      return;
    }

    core.setTitle('회원가입');
    const nextQuery = route.query.get('next') ? '?next=' + encodeURIComponent(next) : '';

    appEl.innerHTML =
      '<section class="auth-page view-enter">' +
        '<div class="auth-card">' +
          '<p class="eyebrow">회원가입</p>' +
          '<h1 class="auth-title">처음이죠?</h1>' +
          '<p class="auth-sub">아이디, 비밀번호, 별명만 있으면 돼요.</p>' +
          '<div class="notice" role="note" aria-label="가입 전 꼭 지켜 주세요">' +
            '<span class="notice-icon" aria-hidden="true">' + ui.icon('shield', 24) + '</span>' +
            '<ul>' +
              '<li>학번이나 실명을 쓰지 마세요</li>' +
              '<li>다른 사이트에서 쓰는 비밀번호를 쓰지 마세요</li>' +
            '</ul>' +
          '</div>' +
          '<form id="signup-form" novalidate>' +
            '<div class="field">' +
              '<label for="signup-id">아이디</label>' +
              '<input id="signup-id" name="loginId" type="text" inputmode="latin" autocapitalize="none" autocomplete="username" autocorrect="off" spellcheck="false" maxlength="20" placeholder="예: daesin_student" aria-describedby="signup-id-hint signup-id-error">' +
              '<p class="field-hint" id="signup-id-hint">로그인에만 써요. 영문 소문자, 숫자, 밑줄(_) 4~20자</p>' +
              '<p class="field-error" id="signup-id-error" hidden></p>' +
            '</div>' +
            '<div class="field">' +
              '<label for="signup-pw">비밀번호</label>' +
              '<div class="input-wrap">' +
                '<input id="signup-pw" name="password" type="password" autocomplete="new-password" maxlength="72" placeholder="8자 이상" aria-describedby="signup-pw-hint signup-pw-error">' +
                '<button class="pw-toggle" type="button" data-pw-toggle="signup-pw" aria-label="비밀번호 보기">' + ui.icon('eye', 20) + '</button>' +
              '</div>' +
              '<p class="field-hint" id="signup-pw-hint">8자 이상이에요. 잊으면 찾을 수 없으니 꼭 기억해 두세요.</p>' +
              '<p class="field-error" id="signup-pw-error" hidden></p>' +
            '</div>' +
            '<div class="field">' +
              '<label for="signup-nickname">별명</label>' +
              '<input id="signup-nickname" name="nickname" type="text" autocomplete="nickname" maxlength="12" placeholder="예: 파란사과" aria-describedby="signup-nickname-hint signup-nickname-error">' +
              '<p class="field-hint" id="signup-nickname-hint">다른 학생에게 보여요. 2~12자이고 나중에 바꿀 수 있어요.</p>' +
              '<p class="field-error" id="signup-nickname-error" hidden></p>' +
            '</div>' +
            '<div class="alert alert-error" role="alert" hidden></div>' +
            '<button class="btn btn-primary btn-block btn-lg" type="submit" id="signup-submit">가입하기</button>' +
          '</form>' +
          '<p class="auth-switch">이미 계정이 있나요? <a href="#/login' + nextQuery + '">로그인</a></p>' +
        '</div>' +
      '</section>';

    const form = appEl.querySelector('#signup-form');
    const alertEl = form.querySelector('.alert');
    const idInput = form.querySelector('#signup-id');
    const pwInput = form.querySelector('#signup-pw');
    const nicknameInput = form.querySelector('#signup-nickname');
    const submitBtn = form.querySelector('#signup-submit');

    core.wirePasswordToggles(form);

    form.addEventListener('input', function (event) {
      const target = event.target;
      if (target && target.matches && target.matches('input')) {
        core.clearInputError(target);
        core.hideAlert(alertEl);
      }
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (submitBtn.disabled) return;

      core.hideAlert(alertEl);
      core.clearInputError(idInput);
      core.clearInputError(pwInput);
      core.clearInputError(nicknameInput);

      const id = api.normalizeId(idInput.value);
      const pw = pwInput.value;
      const nickname = nicknameInput.value.trim().replace(/\s+/g, ' ');
      let firstInvalid = null;

      if (!id) {
        core.setInputError(idInput, '아이디를 입력해 주세요.');
        firstInvalid = firstInvalid || idInput;
      } else if (!api.isValidId(id)) {
        core.setInputError(idInput, '아이디는 영문 소문자, 숫자, 밑줄(_) 4~20자로 정해 주세요.');
        firstInvalid = firstInvalid || idInput;
      }

      if (!pw) {
        core.setInputError(pwInput, '비밀번호를 입력해 주세요.');
        firstInvalid = firstInvalid || pwInput;
      } else if (pw.length < 8) {
        core.setInputError(pwInput, '비밀번호는 8자 이상이어야 해요.');
        firstInvalid = firstInvalid || pwInput;
      }

      const nickProblem = api.nicknameProblem(nickname);
      if (nickProblem) {
        core.setInputError(nicknameInput, nickProblem);
        firstInvalid = firstInvalid || nicknameInput;
      }

      if (firstInvalid) {
        core.focusFirstInvalid(firstInvalid);
        return;
      }

      ui.setButtonLoading(submitBtn, true, '가입하는 중…');
      try {
        const result = await api.signUp({ id: id, password: pw, nickname: nickname });
        if (result.error) throw result.error;

        if (!result.data || !result.data.session) {
          if (!core.isCurrent(token)) return;
          core.showAlert(
            alertEl,
            '가입은 접수됐지만 이메일 확인 설정이 켜져 있어 바로 로그인할 수 없어요. 운영자에게 문의해 주세요.'
          );
          ui.setButtonLoading(submitBtn, false);
          return;
        }

        await core.adoptSession(result.data.session);
        ui.toast('환영해요, ' + core.getNickname() + '님!');
        if (core.isCurrent(token)) {
          if (next === '/') window.Barter.views.homeReset(true);
          core.navigate(next);
        }
      } catch (err) {
        if (!core.isCurrent(token)) return;
        const message = api.friendlyError(err, '가입하지 못했어요. 잠시 후 다시 시도해 주세요.');
        core.showAlert(alertEl, message);
        ui.setButtonLoading(submitBtn, false);
        if (message.indexOf('아이디') !== -1) {
          idInput.focus({ preventScroll: true });
          idInput.select();
        } else if (pw.length < 8 || message.indexOf('비밀번호') !== -1) {
          pwInput.focus({ preventScroll: true });
          pwInput.select();
        } else {
          nicknameInput.focus({ preventScroll: true });
        }
      }
    });
  };
})();
