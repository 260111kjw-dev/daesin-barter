(function () {
  'use strict';

  const { api, ui, image } = window.Barter;
  const views = (window.Barter.views = window.Barter.views || {});
  const UNIFORM = api.UNIFORM_CATEGORIES;
  const SUBJECTS = api.SUBJECTS;
  const SIZES = api.UNIFORM_SIZES;
  const WANTED_SUBJECTS = SUBJECTS.concat(api.ANY);
  const WANTED_SIZES = SIZES.concat(api.ANY);

  function choicesHtml(group, values, selected, wideValue) {
    const core = window.Barter.core;
    return values.map(function (value, index) {
      return core.choiceHtml(group, value, group + '-' + index, value === selected, {
        wide: value === wideValue,
      });
    }).join('');
  }

  /** <select> 안의 <option>들. 목록에 없는 예전 값(수정 중)은 맨 뒤에 붙여 그대로 보여 줍니다. */
  function optionsHtml(values, selected, placeholder, current) {
    const list = values.slice();
    if (current && list.indexOf(current) === -1) list.push(current);
    let html = '<option value="">' + ui.esc(placeholder) + '</option>';
    return html + list.map(function (v) {
      return '<option value="' + ui.esc(v) + '"' + (v === selected ? ' selected' : '') + '>' + ui.esc(v) + '</option>';
    }).join('');
  }

  // 올리다가 다른 화면에 다녀와도 쓰던 내용이 남도록 이 탭 안에서만 기억합니다.
  let draft = null;

  views.newItem = async function (route, token) {
    window.Barter.core.setTitle('물건 올리기');
    renderForm({ mode: 'new', item: null, token: token });
  };

  views.editItem = async function (route, token, id) {
    const core = window.Barter.core;
    const appEl = document.getElementById('app');
    core.setTitle('물건 수정');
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
    if (!session || !session.user || session.user.id !== item.user_id) {
      core.renderForbidden();
      return;
    }

    if (item.status !== 'available') {
      core.renderNotFound('지금은 고칠 수 없는 물건이에요.', '예약 중이거나 교환을 마친 물건은 고칠 수 없어요.');
      return;
    }

    renderForm({ mode: 'edit', item: item, token: token });
  };

  function renderForm(opts) {
    const core = window.Barter.core;
    const appEl = document.getElementById('app');
    const isEdit = opts.mode === 'edit';
    const item = opts.item;
    const token = opts.token;

    const existingPhotoPath = isEdit ? item.photo_path : null;
    const existingPhotoUrl = isEdit ? api.photoUrl(existingPhotoPath) : '';
    const pageBase = isEdit ? '#/item/' + encodeURIComponent(item.id) : '#/';
    const initCategory = isEdit ? item.category : '';
    const initCondition = isEdit ? item.condition : '';
    const initWanted = isEdit ? item.wanted_category : '아무거나';
    const initSize = isEdit ? (item.size || '') : '';
    const initNote = isEdit ? (item.note || '') : '';
    const initSubject = isEdit ? (item.subject || '') : '';
    const initWantedSubject = isEdit ? (item.wanted_subject || '') : '';
    const initWantedUniformSize = isEdit ? (item.wanted_uniform_size || '') : '';

    const photoSection =
      '<section class="form-section" aria-labelledby="sec-photo">' +
        '<h2 class="form-section-title" id="sec-photo"><span class="step">01</span>사진</h2>' +
        '<div class="photo-picker" id="photo-picker">' +
          '<input type="file" id="photo-input" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif" hidden>' +
          '<button class="photo-drop" id="photo-pick" type="button">' +
            '<span class="photo-drop-icon" aria-hidden="true">' + ui.icon('image', 28) + '</span>' +
            '<span class="photo-drop-title">사진 1장을 올려 주세요</span>' +
            '<span class="photo-drop-sub">눌러서 찍거나 앨범에서 골라요</span>' +
          '</button>' +
          '<div class="photo-preview" id="photo-preview" hidden>' +
            '<div class="photo-preview-media" id="photo-preview-media">' +
              '<img id="photo-preview-img" alt="올릴 사진 미리보기">' +
            '</div>' +
            '<div class="photo-preview-bar">' +
              '<span class="photo-info" id="photo-info"></span>' +
              '<div class="photo-preview-actions">' +
                '<button class="btn btn-small btn-secondary" id="photo-change" type="button">사진 바꾸기</button>' +
                '<button class="btn btn-small btn-ghost" id="photo-remove" type="button" hidden>빼기</button>' +
                '<button class="btn btn-small btn-ghost" id="photo-restore" type="button" hidden>원래 사진으로</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="photo-status" id="photo-status" role="status" hidden>' +
            '<span class="spinner spinner--dark" aria-hidden="true"></span>' +
            '<span>사진을 줄이고 위치 정보를 지우는 중…</span>' +
          '</div>' +
        '</div>' +
        '<p class="field-error" id="photo-error" role="alert" hidden></p>' +
        '<p class="privacy-note">' + ui.icon('lock', 18) +
          '<span>사진에 담긴 촬영 위치 정보는 올리기 전에 자동으로 지워요. 얼굴이나 이름표가 보이지 않게 찍어 주세요.</span>' +
        '</p>' +
      '</section>';

    const basicsSection =
      '<section class="form-section" aria-labelledby="sec-basics">' +
        '<h2 class="form-section-title" id="sec-basics"><span class="step">02</span>기본 정보</h2>' +
        '<div class="field">' +
          '<label for="item-title">제목</label>' +
          '<input id="item-title" name="title" type="text" maxlength="50" placeholder="예: 95 사이즈 겨울 교복" autocomplete="off" aria-describedby="item-title-error">' +
          '<div class="field-foot">' +
            '<p class="field-error" id="item-title-error" role="alert" hidden></p>' +
            '<span class="counter" id="title-count" aria-hidden="true">0/50</span>' +
          '</div>' +
        '</div>' +
        '<fieldset class="field" id="category-fieldset">' +
          '<legend>종류</legend>' +
          '<div class="choice-grid choice-grid--3">' + choicesHtml('category', api.CATEGORIES, initCategory, '기타') + '</div>' +
          '<p class="field-error" role="alert" hidden></p>' +
        '</fieldset>' +
        '<fieldset class="field" id="condition-fieldset">' +
          '<legend>상태</legend>' +
          '<div class="choice-grid choice-grid--4">' + choicesHtml('condition', api.CONDITIONS, initCondition) + '</div>' +
          '<p class="field-error" role="alert" hidden></p>' +
        '</fieldset>' +
        '<div id="uniform-fields" hidden>' +
          '<div class="field">' +
            '<label for="item-size">내 물건 사이즈</label>' +
            '<select id="item-size" name="size" aria-describedby="item-size-error">' +
              optionsHtml(SIZES, initSize, '사이즈를 골라 주세요', initSize) +
            '</select>' +
            '<p class="field-error" id="item-size-error" role="alert" hidden></p>' +
          '</div>' +
        '</div>' +
        '<div id="subject-fields" hidden>' +
          '<div class="field">' +
            '<label for="item-subject">과목</label>' +
            '<select id="item-subject" name="subject" aria-describedby="item-subject-error">' +
              optionsHtml(SUBJECTS, initSubject, '과목을 골라 주세요', initSubject) +
            '</select>' +
            '<p class="field-error" id="item-subject-error" role="alert" hidden></p>' +
          '</div>' +
        '</div>' +
        '<div class="field">' +
          '<label for="item-note">한 줄 설명 <span class="field-optional">(선택)</span></label>' +
          '<input id="item-note" name="note" type="text" maxlength="60" placeholder="예: 앞 10쪽만 풀었어요" autocomplete="off" aria-describedby="item-note-error">' +
          '<div class="field-foot">' +
            '<p class="field-error" id="item-note-error" role="alert" hidden></p>' +
            '<span class="counter" id="note-count" aria-hidden="true">0/60</span>' +
          '</div>' +
        '</div>' +
      '</section>';

    const wantedSection =
      '<section class="form-section" aria-labelledby="sec-wanted">' +
        '<h2 class="form-section-title" id="sec-wanted"><span class="step">03</span>받고 싶은 것</h2>' +
        '<fieldset class="field" id="wanted-fieldset">' +
          '<legend>받고 싶은 종류</legend>' +
          '<div class="choice-grid choice-grid--4">' + choicesHtml('wanted_category', api.WANTED_CATEGORIES, initWanted) + '</div>' +
          '<p class="field-hint">정하지 못했으면 ‘아무거나’를 골라도 돼요.</p>' +
          '<p class="field-error" role="alert" hidden></p>' +
        '</fieldset>' +
        '<div id="wanted-subject-fields" hidden>' +
          '<div class="field">' +
            '<label for="item-wanted-subject">받고 싶은 과목</label>' +
            '<select id="item-wanted-subject" name="wanted_subject" aria-describedby="item-wanted-subject-hint item-wanted-subject-error">' +
              optionsHtml(WANTED_SUBJECTS, initWantedSubject, '과목을 골라 주세요', initWantedSubject) +
            '</select>' +
            '<p class="field-hint" id="item-wanted-subject-hint">‘상관없음’을 고르면 어떤 과목 문제집이든 좋아요.</p>' +
            '<p class="field-error" id="item-wanted-subject-error" role="alert" hidden></p>' +
          '</div>' +
        '</div>' +
        '<div id="wanted-size-fields" hidden>' +
          '<div class="field">' +
            '<label for="item-wanted-uniform-size">받고 싶은 사이즈</label>' +
            '<select id="item-wanted-uniform-size" name="wanted_uniform_size" aria-describedby="item-wanted-uniform-size-hint item-wanted-uniform-size-error">' +
              optionsHtml(WANTED_SIZES, initWantedUniformSize, '사이즈를 골라 주세요', initWantedUniformSize) +
            '</select>' +
            '<p class="field-hint" id="item-wanted-uniform-size-hint">‘상관없음’을 고르면 어떤 사이즈 교복·체육복이든 좋아요.</p>' +
            '<p class="field-error" id="item-wanted-uniform-size-error" role="alert" hidden></p>' +
          '</div>' +
        '</div>' +
      '</section>';

    appEl.innerHTML =
      '<section class="form-page view-enter">' +
        '<a class="back-link" href="' + pageBase + '">' + ui.icon('chevron-left', 18) +
          (isEdit ? '물건으로 돌아가기' : '둘러보기') +
        '</a>' +
        '<header class="form-head">' +
          '<p class="eyebrow">' + (isEdit ? '물건 수정' : '물건 올리기') + '</p>' +
          '<h1 class="form-title">' + (isEdit ? '물건 정보를<br>고쳐요.' : '바꿀 물건을<br>소개해 주세요.') + '</h1>' +
          '<p class="form-sub">' +
            (isEdit
              ? '바꿀 내용만 저장하면 돼요. 사진은 그대로 두거나 새로 고를 수 있어요.'
              : '돈은 적지 않아요. 무엇을 주고, 무엇을 받고 싶은지만 알려 주세요.') +
          '</p>' +
        '</header>' +
        '<form id="item-form" class="item-form" novalidate>' +
          photoSection +
          basicsSection +
          wantedSection +
          '<div class="alert alert-error" id="form-alert" role="alert" hidden></div>' +
          '<div class="form-actions">' +
            '<button class="btn btn-primary btn-block btn-lg" type="submit" id="item-submit">' +
              (isEdit ? '수정 저장' : '올리기') +
            '</button>' +
            '<a class="btn btn-ghost btn-block" id="form-cancel" href="' + pageBase + '">취소</a>' +
          '</div>' +
        '</form>' +
      '</section>';

    const form = appEl.querySelector('#item-form');
    const formAlert = appEl.querySelector('#form-alert');
    const submitBtn = appEl.querySelector('#item-submit');

    const titleInput = appEl.querySelector('#item-title');
    const titleCount = appEl.querySelector('#title-count');
    const noteInput = appEl.querySelector('#item-note');
    const noteCount = appEl.querySelector('#note-count');
    const categoryFieldset = appEl.querySelector('#category-fieldset');
    const conditionFieldset = appEl.querySelector('#condition-fieldset');
    const wantedFieldset = appEl.querySelector('#wanted-fieldset');
    const sizeInput = appEl.querySelector('#item-size');
    const subjectInput = appEl.querySelector('#item-subject');
    const wantedSubjectInput = appEl.querySelector('#item-wanted-subject');
    const wantedUniformSizeInput = appEl.querySelector('#item-wanted-uniform-size');
    const uniformWrap = appEl.querySelector('#uniform-fields');
    const subjectWrap = appEl.querySelector('#subject-fields');
    const wantedSubjectWrap = appEl.querySelector('#wanted-subject-fields');
    const wantedSizeWrap = appEl.querySelector('#wanted-size-fields');

    const photoPicker = appEl.querySelector('#photo-picker');
    const fileInput = appEl.querySelector('#photo-input');
    const dropBtn = appEl.querySelector('#photo-pick');
    const preview = appEl.querySelector('#photo-preview');
    const previewMedia = appEl.querySelector('#photo-preview-media');
    const previewImg = appEl.querySelector('#photo-preview-img');
    const infoEl = appEl.querySelector('#photo-info');
    const changeBtn = appEl.querySelector('#photo-change');
    const removeBtn = appEl.querySelector('#photo-remove');
    const restoreBtn = appEl.querySelector('#photo-restore');
    const statusEl = appEl.querySelector('#photo-status');
    const photoErrorEl = appEl.querySelector('#photo-error');

    let photo = isEdit ? { kind: 'existing', previewUrl: existingPhotoUrl, blob: null } : null;
    let newPreviewUrl = null;
    let processing = false;
    let submitting = false;
    let finished = false;
    const draftUser = (core.getSession() && core.getSession().user && core.getSession().user.id) || '';

    function isDirty() {
      if (finished) return false;
      if (isEdit) {
        return !!(photo && photo.kind === 'new') || titleInput.value !== (item.title || '') || noteInput.value !== initNote;
      }
      return !!(photo || titleInput.value.trim() || noteInput.value.trim());
    }

    function saveDraft() {
      if (isEdit) return;
      if (!isDirty()) { draft = null; return; }
      draft = { user: draftUser, photo: photo, title: titleInput.value, note: noteInput.value, radios: {}, selects: {} };
      ['category', 'condition', 'wanted_category'].forEach(function (n) { draft.radios[n] = selectedValue(n); });
      form.querySelectorAll('select').forEach(function (el) { draft.selects[el.id] = el.value; });
    }
    core.addCleanup(saveDraft);

    function onBeforeUnload(event) {
      if (!isDirty()) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    core.addCleanup(function () { window.removeEventListener('beforeunload', onBeforeUnload); });

    appEl.querySelector('#form-cancel').addEventListener('click', function () { finished = true; });

    function revokeNewPreview() {
      if (newPreviewUrl) {
        URL.revokeObjectURL(newPreviewUrl);
        newPreviewUrl = null;
      }
    }
    core.addCleanup(revokeNewPreview);

    function selectedValue(name) {
      const el = form.querySelector('input[name="' + name + '"]:checked');
      return el ? el.value : '';
    }

    function updateTitleCount() {
      titleCount.textContent = titleInput.value.length + '/50';
      noteCount.textContent = noteInput.value.length + '/60';
    }

    function updateConditional(clearHidden) {
      const cat = selectedValue('category');
      const isUniform = UNIFORM.indexOf(cat) !== -1;
      const isBook = cat === '문제집';
      uniformWrap.hidden = !isUniform;
      subjectWrap.hidden = !isBook;
      if (clearHidden) {
        if (!isUniform) {
          sizeInput.value = '';
          core.clearInputError(sizeInput);
        }
        if (!isBook) {
          subjectInput.value = '';
          core.clearInputError(subjectInput);
        }
      }
    }

    /* 받고 싶은 세부 조건(과목/사이즈)은 내가 주는 물건 종류와 상관없이
       '받고 싶은 종류'에 따라 보여 줍니다. */
    function updateWantedConditional(clearHidden) {
      const wanted = selectedValue('wanted_category');
      const wantsBook = wanted === '문제집';
      const wantsUniform = UNIFORM.indexOf(wanted) !== -1;
      wantedSubjectWrap.hidden = !wantsBook;
      wantedSizeWrap.hidden = !wantsUniform;
      if (clearHidden) {
        if (!wantsBook) {
          wantedSubjectInput.value = '';
          core.clearInputError(wantedSubjectInput);
        }
        if (!wantsUniform) {
          wantedUniformSizeInput.value = '';
          core.clearInputError(wantedUniformSizeInput);
        }
      }
    }

    function syncSubmitDisabled() {
      submitBtn.disabled = submitting || processing;
    }

    /* --------------------------- 사진 --------------------------- */

    function setPhotoError(message) {
      photoErrorEl.textContent = message || '';
      photoErrorEl.hidden = !message;
    }

    function renderPhoto() {
      if (!photo) {
        dropBtn.hidden = false;
        preview.hidden = true;
        removeBtn.hidden = true;
        restoreBtn.hidden = true;
        return;
      }
      dropBtn.hidden = true;
      preview.hidden = false;
      previewMedia.classList.remove('is-broken');
      previewImg.src = photo.previewUrl;
      previewImg.alt = photo.kind === 'new' ? '올릴 사진 미리보기' : '지금 올라가 있는 사진';

      if (photo.kind === 'new') {
        infoEl.textContent =
          '위치 정보를 지웠어요 · ' + ui.formatBytes(photo.bytes);
        removeBtn.hidden = isEdit;
        restoreBtn.hidden = !isEdit;
      } else {
        infoEl.textContent = '지금 올라가 있는 사진이에요. 바꾸려면 ‘사진 바꾸기’를 눌러 주세요.';
        removeBtn.hidden = true;
        restoreBtn.hidden = true;
      }
    }

    previewImg.addEventListener('error', function () {
      if (!preview.hidden) previewMedia.classList.add('is-broken');
    });

    function openFilePicker() {
      if (processing) return;
      fileInput.value = '';
      fileInput.click();
    }

    dropBtn.addEventListener('click', openFilePicker);
    changeBtn.addEventListener('click', openFilePicker);

    removeBtn.addEventListener('click', function () {
      if (processing) return;
      revokeNewPreview();
      photo = null;
      setPhotoError('');
      renderPhoto();
    });

    restoreBtn.addEventListener('click', function () {
      if (processing) return;
      revokeNewPreview();
      photo = { kind: 'existing', previewUrl: existingPhotoUrl, blob: null };
      setPhotoError('');
      renderPhoto();
    });

    fileInput.addEventListener('change', function () {
      const file = fileInput.files && fileInput.files[0];
      if (file) handleFile(file);
    });

    async function handleFile(file) {
      if (!file || processing) return;
      setPhotoError('');
      core.hideAlert(formAlert);
      processing = true;
      photoPicker.classList.add('is-loading');
      dropBtn.disabled = true;
      statusEl.hidden = false;
      syncSubmitDisabled();

      try {
        const result = await image.processImage(file);
        if (!core.isCurrent(token)) return;
        const url = URL.createObjectURL(result.blob);
        revokeNewPreview();
        newPreviewUrl = url;
        photo = {
          kind: 'new',
          previewUrl: url,
          blob: result.blob,
          width: result.width,
          height: result.height,
          bytes: result.bytes,
        };
        renderPhoto();
      } catch (err) {
        if (!core.isCurrent(token)) return;
        console.warn('[image]', err);
        setPhotoError(
          err && err.userMessage ? err.message : '사진을 처리하지 못했어요. 다른 사진으로 시도해 주세요.'
        );
      } finally {
        processing = false;
        if (core.isCurrent(token)) {
          photoPicker.classList.remove('is-loading');
          photoPicker.classList.remove('is-dragover');
          dropBtn.disabled = false;
          statusEl.hidden = true;
          fileInput.value = '';
          syncSubmitDisabled();
        }
      }
    }

    /* ----------------------- 끌어다 놓기 ----------------------- */

    photoPicker.addEventListener('dragover', function (event) {
      const types = event.dataTransfer && event.dataTransfer.types;
      const hasFiles = types && Array.prototype.indexOf.call(types, 'Files') !== -1;
      if (!hasFiles) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      if (!processing && !photoPicker.classList.contains('is-dragover')) {
        photoPicker.classList.add('is-dragover');
      }
    });

    photoPicker.addEventListener('dragleave', function (event) {
      if (!photoPicker.contains(event.relatedTarget)) photoPicker.classList.remove('is-dragover');
    });

    photoPicker.addEventListener('drop', function (event) {
      event.preventDefault();
      photoPicker.classList.remove('is-dragover');
      if (processing) return;
      const files = event.dataTransfer && event.dataTransfer.files;
      if (files && files.length) handleFile(files[0]);
    });

    function preventWindowDrop(event) {
      event.preventDefault();
    }
    document.addEventListener('dragover', preventWindowDrop);
    document.addEventListener('drop', preventWindowDrop);
    core.addCleanup(function () {
      document.removeEventListener('dragover', preventWindowDrop);
      document.removeEventListener('drop', preventWindowDrop);
    });

    /* ------------------------- 입력칸 ------------------------- */

    function checkRadio(name, value) {
      form.querySelectorAll('input[name="' + name + '"]').forEach(function (radio) {
        radio.checked = radio.value === value;
      });
    }

    if (isEdit) {
      titleInput.value = item.title || '';
      noteInput.value = initNote;
      checkRadio('category', initCategory);
      checkRadio('condition', initCondition);
      checkRadio('wanted_category', initWanted);
    } else if (draft && draft.user === draftUser) {
      titleInput.value = draft.title;
      noteInput.value = draft.note;
      Object.keys(draft.radios).forEach(function (n) { checkRadio(n, draft.radios[n]); });
      Object.keys(draft.selects).forEach(function (sid) { form.querySelector('#' + sid).value = draft.selects[sid]; });
      if (draft.photo) {
        newPreviewUrl = URL.createObjectURL(draft.photo.blob);
        photo = Object.assign({}, draft.photo, { previewUrl: newPreviewUrl });
      }
      ui.toast('쓰던 내용을 불러왔어요.');
    }
    if (!isEdit) draft = null;
    updateConditional(false);
    updateWantedConditional(false);
    updateTitleCount();
    renderPhoto();

    titleInput.addEventListener('input', function () {
      updateTitleCount();
      core.clearInputError(titleInput);
      core.hideAlert(formAlert);
    });

    noteInput.addEventListener('input', updateTitleCount);

    form.addEventListener('input', function (event) {
      const target = event.target;
      if (target && target.matches && target.matches('input[type="text"]')) {
        core.clearInputError(target);
      }
      core.hideAlert(formAlert);
    });

    form.addEventListener('change', function (event) {
      const target = event.target;
      if (target && target.matches && target.matches('select')) {
        core.clearInputError(target);
        core.hideAlert(formAlert);
        return;
      }
      if (!target || !target.matches || !target.matches('input[type="radio"]')) return;
      if (target.name === 'category') {
        updateConditional(true);
        core.clearGroupError(categoryFieldset);
      } else if (target.name === 'condition') {
        core.clearGroupError(conditionFieldset);
      } else if (target.name === 'wanted_category') {
        updateWantedConditional(true);
        core.clearGroupError(wantedFieldset);
      }
      core.hideAlert(formAlert);
    });

    /* ------------------------ 검증/저장 ------------------------ */

    function clearAllErrors() {
      core.hideAlert(formAlert);
      form.querySelectorAll('.field-error').forEach(function (el) {
        el.textContent = '';
        el.hidden = true;
      });
      form.querySelectorAll('.field').forEach(function (el) {
        el.classList.remove('has-error');
      });
      form.querySelectorAll('[aria-invalid="true"]').forEach(function (el) {
        el.removeAttribute('aria-invalid');
      });
    }

    function collect() {
      clearAllErrors();
      let firstInvalid = null;
      function fail(el) {
        if (!firstInvalid) firstInvalid = el;
      }

      if (!photo || (photo.kind === 'new' && !photo.blob)) {
        setPhotoError('사진을 1장 올려 주세요.');
        fail(photoPicker);
      }

      const title = titleInput.value.trim();
      if (!title) {
        core.setInputError(titleInput, '제목을 적어 주세요.');
        fail(titleInput);
      } else if (title.length > 50) {
        core.setInputError(titleInput, '제목은 50자 이하로 적어 주세요.');
        fail(titleInput);
      } else if (ui.hasPhoneNumber(title)) {
        core.setInputError(titleInput, '전화번호는 적지 마세요. 약속은 교환이 성립된 뒤 채팅으로 정해요.');
        fail(titleInput);
      }

      const note = noteInput.value.trim();
      if (note.length > 60) {
        core.setInputError(noteInput, '한 줄 설명은 60자 이하로 적어 주세요.');
        fail(noteInput);
      } else if (ui.hasPhoneNumber(note)) {
        core.setInputError(noteInput, '전화번호는 적지 마세요. 약속은 교환이 성립된 뒤 채팅으로 정해요.');
        fail(noteInput);
      }

      const category = selectedValue('category');
      if (!category) {
        core.setGroupError(categoryFieldset, '종류를 골라 주세요.');
        fail(categoryFieldset);
      }

      const condition = selectedValue('condition');
      if (!condition) {
        core.setGroupError(conditionFieldset, '상태를 골라 주세요.');
        fail(conditionFieldset);
      }

      let size = null;
      let subject = null;
      let wantedSubject = null;
      let wantedUniformSize = null;

      if (UNIFORM.indexOf(category) !== -1) {
        size = sizeInput.value.trim();
        if (!size) {
          core.setInputError(sizeInput, '사이즈를 골라 주세요.');
          fail(sizeInput);
        } else if (size.length > 20) {
          core.setInputError(sizeInput, '사이즈는 20자 이하로 골라 주세요.');
          fail(sizeInput);
        }
      }

      if (category === '문제집') {
        subject = subjectInput.value.trim();
        if (!subject) {
          core.setInputError(subjectInput, '과목을 골라 주세요.');
          fail(subjectInput);
        } else if (subject.length > 30) {
          core.setInputError(subjectInput, '과목은 30자 이하로 골라 주세요.');
          fail(subjectInput);
        }
      }

      const wanted = selectedValue('wanted_category');
      if (!wanted) {
        core.setGroupError(wantedFieldset, '받고 싶은 종류를 골라 주세요.');
        fail(wantedFieldset);
      } else if (wanted === '문제집') {
        wantedSubject = wantedSubjectInput.value.trim();
        if (!wantedSubject) {
          core.setInputError(wantedSubjectInput, '받고 싶은 과목을 골라 주세요. 모르면 ‘상관없음’을 골라도 돼요.');
          fail(wantedSubjectInput);
        }
      } else if (UNIFORM.indexOf(wanted) !== -1) {
        wantedUniformSize = wantedUniformSizeInput.value.trim();
        if (!wantedUniformSize) {
          core.setInputError(wantedUniformSizeInput, '받고 싶은 사이즈를 골라 주세요. 모르면 ‘상관없음’을 골라도 돼요.');
          fail(wantedUniformSizeInput);
        }
      }

      if (firstInvalid) {
        core.focusFirstInvalid(firstInvalid);
        return null;
      }

      return {
        fields: {
          title: title,
          note: note || null,
          category: category,
          condition: condition,
          wanted_category: wanted,
          size: size,
          subject: subject,
          wanted_subject: wantedSubject,
          wanted_uniform_size: wantedUniformSize,
        },
        blob: photo.kind === 'new' ? photo.blob : null,
      };
    }

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (submitting) return;

      if (processing) {
        core.showAlert(formAlert, '사진을 처리하고 있어요. 잠시만 기다려 주세요.');
        return;
      }

      const session = core.getSession();
      if (!session || !session.user) {
        ui.toast('다시 로그인해 주세요.', 'error');
        core.replaceRoute(core.loginRoute(isEdit ? '/edit/' + item.id : '/new'));
        return;
      }

      const result = collect();
      if (!result) return;

      submitting = true;
      syncSubmitDisabled();
      ui.setButtonLoading(submitBtn, true, isEdit ? '저장하는 중…' : '올리는 중…');

      try {
        if (isEdit) {
          await api.updateItem(session.user.id, item.id, existingPhotoPath, result.fields, result.blob);
          finished = true;
          ui.toast('수정했어요.');
          if (core.isCurrent(token)) core.navigate('/item/' + item.id);
        } else {
          const created = await api.createItem(session.user.id, result.fields, result.blob);
          finished = true;
          ui.toast('물건을 올렸어요.');
          if (core.isCurrent(token)) core.navigate('/item/' + created.id);
        }
      } catch (err) {
        console.error(err);
        if (!core.isCurrent(token)) return;
        submitting = false;
        ui.setButtonLoading(submitBtn, false);
        syncSubmitDisabled();
        core.showAlert(
          formAlert,
          api.friendlyError(
            err,
            isEdit ? '수정하지 못했어요. 잠시 후 다시 시도해 주세요.' : '올리지 못했어요. 잠시 후 다시 시도해 주세요.'
          )
        );
        formAlert.scrollIntoView({ block: 'center', behavior: core.scrollBehavior() });
      }
    });
  }
})();
