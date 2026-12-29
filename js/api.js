(function () {
  'use strict';

  const cfg = window.APP_CONFIG;
  if (!cfg || !window.supabase || typeof window.supabase.createClient !== 'function') {
    throw new Error('Supabase 설정을 불러오지 못했어요.');
  }

  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'barter-auth-v1',
    },
  });

  const CATEGORIES = Object.freeze(['생활용품', '필기구', '학용품', '문제집', '교복', '체육복', '기타']);
  const WANTED_CATEGORIES = Object.freeze([...CATEGORIES, '아무거나']);
  const CONDITIONS = Object.freeze(['새것', '거의 새것', '사용감 적음', '사용감 많음']);
  const UNIFORM_CATEGORIES = Object.freeze(['교복', '체육복']);
  const SUBJECTS = Object.freeze([
    '국어', '수학', '영어', '한국사', '통합사회', '통합과학',
    '사회탐구', '과학탐구', '정보', '한문', '제2외국어', '기타',
  ]);
  const UNIFORM_SIZES = Object.freeze(['85', '90', '95', '100', '105', '110', '115', '120', 'S', 'M', 'L', 'XL']);
  const ANY = '상관없음';
  const PLAN_TIMES = Object.freeze(['점심시간', '저녁시간', '종례 후']);
  // 오늘 약속은 이 시각(시)이 지나면 고를 수 없습니다. 학교 시간표에 맞게 바꿔 주세요.
  const PLAN_TIME_ENDS = Object.freeze({ '점심시간': 14, '저녁시간': 20, '종례 후': 22 });
  const PLAN_PLACES = Object.freeze(['도서관 앞', '급식실 앞', '교실 앞']);
  // 날짜가 해마다 같은 공휴일 (약속 날짜에서 뺍니다)
  const HOLIDAYS = Object.freeze(['1/1', '3/1', '5/5', '6/6', '8/15', '10/3', '10/9', '12/25']);
  const REPORT_REASONS = Object.freeze([
    '전화번호·개인정보를 물어봐요',
    '불쾌한 말을 해요',
    '약속을 지키지 않아요',
    '기타',
  ]);
  const ID_PATTERN = /^[a-z0-9_]{4,20}$/;
  const ITEM_SELECT =
    'id,user_id,title,category,condition,wanted_category,size,wanted_size,subject,wanted_subject,wanted_uniform_size,note,photo_path,status,created_at,updated_at,profiles(nickname)';
  const EXCHANGE_SELECT =
    'id,item_a,item_b,requester_id,owner_id,status,kind,declined,requester_agreed_at,owner_agreed_at,requester_completed_at,owner_completed_at,completed_at,cancelled_at,cancelled_by,created_at,updated_at,' +
    'item_a_item:items!item_a(id,title,photo_path,category,condition,size,subject,status,user_id,profiles(nickname)),' +
    'item_b_item:items!item_b(id,title,photo_path,category,condition,size,subject,status,user_id,profiles(nickname))';
  const MESSAGE_SELECT = 'id,exchange_id,sender_id,kind,body,created_at';

  /* ------------------------------------------------------------------ */
  /* 아이디 ↔ 내부 이메일                                                  */
  /* ------------------------------------------------------------------ */

  function normalizeId(raw) {
    return String(raw == null ? '' : raw).trim().toLowerCase();
  }

  function isValidId(id) {
    return ID_PATTERN.test(normalizeId(id));
  }

  function loginToEmail(id) {
    return normalizeId(id) + '@' + cfg.AUTH_EMAIL_DOMAIN;
  }

  function idFromEmail(email) {
    const value = String(email == null ? '' : email);
    const at = value.indexOf('@');
    return at === -1 ? value : value.slice(0, at);
  }

  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return (
      hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' +
      hex.slice(16, 20) + '-' + hex.slice(20)
    );
  }

  /* ------------------------------------------------------------------ */
  /* 인증 (비밀번호는 Supabase Auth에만 맡깁니다)                           */
  /* ------------------------------------------------------------------ */

  function getSession() {
    return sb.auth.getSession();
  }

  function onAuthStateChange(callback) {
    return sb.auth.onAuthStateChange((event, session) => callback(event, session));
  }

  function signUp({ id, password, nickname }) {
    return sb.auth.signUp({
      email: loginToEmail(id),
      password,
      options: { data: { nickname } },
    });
  }

  function signIn({ id, password }) {
    return sb.auth.signInWithPassword({
      email: loginToEmail(id),
      password,
    });
  }

  function signOut() {
    return sb.auth.signOut();
  }

  async function fetchProfile(userId) {
    const { data, error } = await sb
      .from('profiles')
      .select('nickname')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async function updateNickname(userId, nickname) {
    const { data, error } = await sb
      .from('profiles')
      .update({ nickname: nickname })
      .eq('id', userId)
      .select('nickname')
      .single();
    if (error) throw error;
    return data;
  }

  /** 별명이 괜찮은지 보고, 문제가 있으면 안내 문장을 돌려줍니다. */
  function nicknameProblem(nickname) {
    if (!nickname) return '별명을 입력해 주세요.';
    if (nickname.length < 2) return '별명은 2자 이상이어야 해요.';
    if (nickname.length > 12) return '별명은 12자 이하로 적어 주세요.';
    if (/\d{5,}/.test(nickname)) return '학번이나 전화번호처럼 보이는 숫자는 쓸 수 없어요.';
    return '';
  }

  /** 약속 날짜로 고를 수 있는 앞으로의 평일 5일 (오늘은 고를 시간이 남았을 때만) */
  function planDays() {
    const names = ['일', '월', '화', '수', '목', '금', '토'];
    const out = [];
    const today = new Date();
    for (let i = 0; out.length < 5; i += 1) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      if (d.getDay() === 0 || d.getDay() === 6) continue;
      if (HOLIDAYS.includes((d.getMonth() + 1) + '/' + d.getDate())) continue;
      if (i === 0 && PLAN_TIMES.every(function (t) { return today.getHours() >= PLAN_TIME_ENDS[t]; })) continue;
      const value = (d.getMonth() + 1) + '월 ' + d.getDate() + '일(' + names[d.getDay()] + ')';
      const short = (d.getMonth() + 1) + '/' + d.getDate() + '(' + names[d.getDay()] + ')';
      out.push({ value: value, label: i === 0 ? '오늘' : (i === 1 ? '내일' : short) });
    }
    return out;
  }

  /** 고른 날짜와 시간이 아직 지나지 않았는지 */
  function isPlanOpen(dayValue, time) {
    const day = planDays().find(function (d) { return d.value === dayValue; });
    if (!day) return false;
    return day.label !== '오늘' || new Date().getHours() < PLAN_TIME_ENDS[time];
  }

  /* ------------------------------------------------------------------ */
  /* 물건                                                                 */
  /* ------------------------------------------------------------------ */

  function escapeLike(value) {
    return String(value).replace(/[\\%_]/g, '\\$&');
  }

  async function fetchItems({ category = '', q = '', from = 0, to = 23 } = {}) {
    // 교환 가능 → 예약 중 → 교환 완료 순서로 보여 주고, 끝난 지 일주일이 넘은 물건은 뺍니다.
    const week = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    let query = sb.from('items').select(ITEM_SELECT, { count: 'exact' }).or('status.neq.completed,updated_at.gte.' + week);
    if (CATEGORIES.includes(category)) query = query.eq('category', category);
    const term = String(q == null ? '' : q).trim().slice(0, 50);
    if (term) {
      const like = '"' + ('%' + escapeLike(term) + '%').replace(/[\\"]/g, '\\$&') + '"';
      query = query.or(['title', 'note', 'subject', 'size'].map(function (c) { return c + '.ilike.' + like; }).join(','));
    }

    const { data, error, count } = await query
      .order('list_rank', { ascending: true })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to);

    if (error) throw error;
    return { items: data || [], count: count == null ? (data || []).length : count };
  }

  /* 좋아요 (본인 것만 읽고 쓸 수 있습니다) */
  async function fetchLikedIds() {
    const { data, error } = await sb.from('likes').select('item_id');
    if (error) throw error;
    return (data || []).map(function (row) { return String(row.item_id); });
  }

  async function fetchLikedItems() {
    const { data, error } = await sb
      .from('likes')
      .select('created_at,items(' + ITEM_SELECT + ')')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data || []).map(function (row) { return row.items; }).filter(Boolean);
  }

  async function setLike(itemId, on) {
    if (on) {
      const { error } = await sb.from('likes').insert({ item_id: itemId });
      if (error && error.code !== '23505') throw error; // 이미 눌러 둔 좋아요는 성공으로 봅니다.
    } else {
      const { error } = await sb.from('likes').delete().eq('item_id', itemId);
      if (error) throw error;
    }
  }

  async function fetchItem(id) {
    const { data, error } = await sb
      .from('items')
      .select(ITEM_SELECT)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async function fetchMyItems(userId) {
    const { data, error } = await sb
      .from('items')
      .select(ITEM_SELECT)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async function fetchItemsByIds(ids) {
    const list = (Array.isArray(ids) ? ids : []).map(String).filter(Boolean).slice(0, 50);
    if (!list.length) return [];
    const { data, error } = await sb.from('items').select(ITEM_SELECT).in('id', list);
    if (error) throw error;
    return data || [];
  }

  function photoUrl(path) {
    if (!path) return '';
    return sb.storage.from(cfg.STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  async function uploadPhoto(userId, blob) {
    const path = userId + '/' + uuid() + '.jpg';
    const { error } = await sb.storage.from(cfg.STORAGE_BUCKET).upload(path, blob, {
      contentType: 'image/jpeg',
      cacheControl: '31536000',
      upsert: false,
    });
    if (error) throw error;
    return path;
  }

  async function removePhoto(path) {
    if (!path) return;
    try {
      const { error } = await sb.storage.from(cfg.STORAGE_BUCKET).remove([path]);
      if (error) console.warn('[storage] 사진 정리에 실패했어요.', error);
    } catch (err) {
      console.warn('[storage] 사진 정리에 실패했어요.', err);
    }
  }

  /**
   * 사진을 먼저 올린 뒤 물건 줄을 만듭니다. 줄 만들기가 실패하면 올린 사진을 지웁니다.
   */
  async function createItem(userId, fields, photoBlob) {
    const photoPath = await uploadPhoto(userId, photoBlob);
    const { data, error } = await sb
      .from('items')
      .insert(Object.assign({}, fields, { user_id: userId, photo_path: photoPath }))
      .select('id')
      .single();

    if (error) {
      await removePhoto(photoPath);
      throw error;
    }
    return data;
  }

  /**
   * 새 사진이 있으면 새로 올리고, 줄 고치기가 성공하면 예전 사진을 지웁니다.
   */
  async function updateItem(userId, itemId, oldPhotoPath, fields, newPhotoBlob) {
    let newPhotoPath = null;
    if (newPhotoBlob) newPhotoPath = await uploadPhoto(userId, newPhotoBlob);

    const { data, error } = await sb
      .from('items')
      .update(Object.assign({}, fields, { photo_path: newPhotoPath || oldPhotoPath }))
      .eq('id', itemId)
      .eq('user_id', userId)
      .select('id')
      .single();

    if (error) {
      if (newPhotoPath) await removePhoto(newPhotoPath);
      throw error;
    }
    if (newPhotoPath && oldPhotoPath && newPhotoPath !== oldPhotoPath) {
      await removePhoto(oldPhotoPath);
    }
    return data;
  }

  /**
   * 물건 줄을 지운 뒤 사진을 정리합니다. (줄 삭제가 우선)
   */
  async function deleteItem(userId, item) {
    const { data, error } = await sb
      .from('items')
      .delete()
      .eq('id', item.id)
      .eq('user_id', userId)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      const notOwner = new Error('본인이 올린 물건만 삭제할 수 있어요.');
      notOwner.code = 'NOT_OWNER';
      throw notOwner;
    }
    await removePhoto(item.photo_path);
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* 짝 찾기 · 가장 많이 찾는 물건 · 교환                                   */
  /* ------------------------------------------------------------------ */

  function firstRow(data) {
    return Array.isArray(data) ? (data[0] || null) : (data || null);
  }

  function idList(data) {
    return (Array.isArray(data) ? data : []).map(function (v) { return String(v); });
  }

  /** 내 교환 가능한 물건과 서로 짝이 맞는 다른 학생 물건 id 목록 */
  async function fetchMatchIds() {
    const { data, error } = await sb.rpc('my_match_ids');
    if (error) throw error;
    return idList(data);
  }

  /** 이 물건과 짝이 맞는(서로 원하는) 교환 가능 물건 id 목록 */
  async function findMatchIds(itemId) {
    const { data, error } = await sb.rpc('find_match_ids', { p_item_id: itemId });
    if (error) throw error;
    return idList(data);
  }

  /** 종류별로 가장 많이 찾는 물건 (받고 싶은 종류로 고른 학생 수) */
  async function fetchPopularCategories() {
    const { data, error } = await sb.rpc('popular_categories');
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  }

  /** 새 소식(새 신청 · 수락 · 안 읽은 채팅 · 상대의 완료)이 있는 교환 목록 */
  async function fetchUnread() {
    const { data, error } = await sb.rpc('my_unread_exchanges');
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  }

  /** 교환 화면을 봤다고 표시 */
  async function markExchangeRead(exchangeId) {
    const { error } = await sb.rpc('mark_exchange_read', { p_exchange_id: exchangeId });
    if (error) throw error;
  }

  /** 교환 신청(또는 상대가 이미 신청했으면 바로 성립) */
  async function requestExchange(myItemId, targetItemId) {
    const { data, error } = await sb.rpc('request_exchange', {
      p_my_item: myItemId,
      p_target_item: targetItemId,
    });
    if (error) throw error;
    return firstRow(data);
  }

  /** 받은 사람이 '교환할래요'를 눌러 성립 */
  async function agreeExchange(exchangeId) {
    const { data, error } = await sb.rpc('agree_exchange', { p_exchange_id: exchangeId });
    if (error) throw error;
    return firstRow(data);
  }

  /** 약속 취소 (물건을 다시 교환 가능으로 복구) */
  async function cancelExchange(exchangeId) {
    const { data, error } = await sb.rpc('cancel_exchange', { p_exchange_id: exchangeId });
    if (error) throw error;
    return firstRow(data);
  }

  /** 교환 완료 (두 사람 모두 눌러야 완료) */
  async function completeExchange(exchangeId) {
    const { data, error } = await sb.rpc('complete_exchange', { p_exchange_id: exchangeId });
    if (error) throw error;
    return firstRow(data);
  }

  /** 채팅 신고 */
  async function reportExchange(exchangeId, reason, detail) {
    const args = { p_exchange_id: exchangeId, p_reason: reason };
    if (detail) args.p_detail = detail;
    const { data, error } = await sb.rpc('report_exchange', args);
    if (error) throw error;
    return data;
  }

  /** 내가 당사자인 교환 목록 (RLS가 당사자 것만 돌려줍니다) */
  async function fetchExchanges() {
    const { data, error } = await sb
      .from('exchanges')
      .select(EXCHANGE_SELECT)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async function fetchExchange(id) {
    const { data, error } = await sb
      .from('exchanges')
      .select(EXCHANGE_SELECT)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data || null;
  }

  /* ------------------------------------------------------------------ */
  /* 채팅 (성립된 교환의 두 당사자만 RLS로 읽고 씁니다)                      */
  /* ------------------------------------------------------------------ */

  async function fetchMessages(exchangeId) {
    const { data, error } = await sb
      .from('messages')
      .select(MESSAGE_SELECT)
      .eq('exchange_id', exchangeId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  async function sendMessage(exchangeId, senderId, kind, body) {
    const { data, error } = await sb
      .from('messages')
      .insert({ exchange_id: exchangeId, sender_id: senderId, kind: kind, body: body })
      .select(MESSAGE_SELECT)
      .single();
    if (error) throw error;
    return data;
  }

  /**
   * 교환 하나의 실시간 소식(새 메시지 · 교환 상태 변화)을 구독합니다.
   * 돌려주는 함수를 부르면 구독을 끊습니다.
   */
  function subscribeExchange(exchangeId, handlers) {
    const h = handlers || {};
    const channel = sb
      .channel('exchange-' + exchangeId + '-' + uuid())
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: 'exchange_id=eq.' + exchangeId },
        function (payload) {
          if (h.onMessage && payload && payload.new) h.onMessage(payload.new);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'exchanges', filter: 'id=eq.' + exchangeId },
        function (payload) {
          if (h.onExchange && payload && payload.new) h.onExchange(payload.new);
        }
      )
      .subscribe(function (status) {
        if (h.onStatus) h.onStatus(status);
      });

    return function () {
      try { sb.removeChannel(channel); } catch (err) { console.warn('[realtime]', err); }
    };
  }

  /** 내 모든 교환의 새 소식을 구독합니다. (RLS가 당사자 것만 보내 줍니다) */
  function subscribeNews(onNews) {
    const channel = sb
      .channel('news-' + uuid())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exchanges' }, function () { onNews(); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, function () { onNews(); })
      .subscribe(function (status) { if (status === 'SUBSCRIBED') onNews(); });
    return function () {
      try { sb.removeChannel(channel); } catch (err) { console.warn('[realtime]', err); }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 오류 메시지                                                           */
  /* ------------------------------------------------------------------ */

  function friendlyError(error, fallback) {
    const defaultMessage = fallback || '문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
    if (!error) return defaultMessage;

    const code = String(error.code || error.error_code || error.name || '');
    const status = Number(error.status || error.statusCode || 0);
    const message = String(error.message || error.msg || '');
    const lower = message.toLowerCase();

    if (code === 'invalid_credentials' || lower.includes('invalid login credentials')) {
      return '아이디 또는 비밀번호가 올바르지 않아요.';
    }
    if (
      code === 'user_already_exists' || code === 'email_exists' ||
      lower.includes('already registered') || lower.includes('already been registered')
    ) {
      return '이미 사용 중인 아이디예요.';
    }
    if (code === 'weak_password' || lower.includes('password should be at least')) {
      return '비밀번호는 8자 이상으로 정해 주세요.';
    }
    if (code === 'email_not_confirmed') {
      return '이메일 확인이 켜져 있어 로그인할 수 없어요. 운영자에게 문의해 주세요.';
    }
    if (
      code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' ||
      status === 429 || lower.includes('rate limit')
    ) {
      return '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.';
    }
    // 교환 기능이 내려 주는 쉬운 안내 (BX101~BX108)
    if (/^BX10[1-8]$/.test(code)) {
      return message || defaultMessage;
    }
    if (code === '23514') {
      return '입력한 내용을 다시 확인해 주세요.';
    }
    if (code === '23503') {
      return '로그인 정보를 확인하지 못했어요. 다시 로그인해 주세요.';
    }
    if (code === 'NOT_OWNER' || code === 'PGRST116' || lower.includes('0 rows')) {
      return '본인이 올린 물건만 수정하거나 삭제할 수 있어요.';
    }
    if (
      code === '42501' || status === 401 || status === 403 ||
      lower.includes('row-level security') || lower.includes('row level security')
    ) {
      return '권한이 없어요. 본인이 올린 물건만 바꿀 수 있어요.';
    }
    if (
      lower.includes('payload too large') || lower.includes('maximum allowed size') ||
      lower.includes('exceeded the maximum') || lower.includes('file size')
    ) {
      return '사진이 너무 커요. 더 작은 사진으로 다시 시도해 주세요.';
    }
    if (lower.includes('mime type') || lower.includes('invalid mime')) {
      return 'JPG, PNG 사진만 올릴 수 있어요.';
    }
    if (lower.includes('bucket not found')) {
      return '사진 저장소를 찾지 못했어요. 운영자에게 문의해 주세요.';
    }
    if (
      lower.includes('failed to fetch') || lower.includes('networkerror') ||
      lower.includes('load failed') || lower.includes('network request failed')
    ) {
      return '인터넷 연결을 확인하고 다시 시도해 주세요.';
    }
    if (lower.includes('jwt') || lower.includes('token is expired') || lower.includes('invalid token')) {
      return '로그인이 만료됐어요. 다시 로그인해 주세요.';
    }
    if (code === 'anonymous_provider_disabled' || code === 'email_provider_disabled' || code === 'signup_disabled') {
      return '지금은 새 가입을 받을 수 없어요. 운영자에게 문의해 주세요.';
    }
    return defaultMessage;
  }

  window.Barter = window.Barter || {};
  window.Barter.api = Object.freeze({
    CATEGORIES,
    WANTED_CATEGORIES,
    CONDITIONS,
    UNIFORM_CATEGORIES,
    SUBJECTS,
    UNIFORM_SIZES,
    ANY,
    PLAN_TIMES,
    PLAN_PLACES,
    REPORT_REASONS,
    ITEM_SELECT,
    EXCHANGE_SELECT,
    MESSAGE_SELECT,
    normalizeId,
    isValidId,
    loginToEmail,
    idFromEmail,
    uuid,
    getSession,
    onAuthStateChange,
    signUp,
    signIn,
    signOut,
    fetchProfile,
    fetchLikedIds,
    fetchLikedItems,
    setLike,
    updateNickname,
    nicknameProblem,
    planDays,
    isPlanOpen,
    fetchItems,
    fetchItem,
    fetchItemsByIds,
    fetchMyItems,
    photoUrl,
    createItem,
    updateItem,
    deleteItem,
    fetchMatchIds,
    findMatchIds,
    fetchPopularCategories,
    fetchUnread,
    markExchangeRead,
    subscribeNews,
    requestExchange,
    agreeExchange,
    cancelExchange,
    completeExchange,
    reportExchange,
    fetchExchanges,
    fetchExchange,
    fetchMessages,
    sendMessage,
    subscribeExchange,
    friendlyError,
  });
})();
