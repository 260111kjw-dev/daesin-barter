'use strict';

/**
 * 공개 설정입니다.
 *
 * SUPABASE_PUBLISHABLE_KEY는 브라우저에 노출되어도 되는 공개 키(publishable key)입니다.
 * 실제 접근 권한은 Supabase의 RLS 정책이 결정합니다.
 * service_role 키나 secret 키는 절대 이 파일이나 저장소에 넣지 마세요.
 */
window.APP_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://rllholhhcevshlhrysqr.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_hI_gulu7LBISnB3-gZ4A9w_TDAKc6d0',
  // 아이디는 내부적으로 "<아이디>@260111kjw-dev.github.io" 이메일 모양으로 바꿔 Supabase Auth에 전달합니다.
  // 사이트 주소가 바뀌어도 이 값은 그대로 두어야 이미 가입한 학생이 로그인할 수 있습니다.
  AUTH_EMAIL_DOMAIN: '260111kjw-dev.github.io',
  STORAGE_BUCKET: 'item-photos',
  PAGE_SIZE: 24,
});
