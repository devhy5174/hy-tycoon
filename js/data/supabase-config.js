/* ============================================================
   Supabase 연결 설정 (2026-12-18 실제 연결 완료)
   ------------------------------------------------------------
   프로젝트 "HY Food Tycoon"의 공개 설정값이다.
   테이블(profiles / saves / rankings), RLS 정책, 닉네임 중복
   검사 RPC, 가입 시 프로필 자동 생성 트리거는 대시보드에서
   실행 완료 상태다 (SQL 전문은 docs/supabase-setup.md).

   실제 연결 코드는 js/data/store.js의 DataStore 안에 있다.
   Supabase JS 라이브러리는 lib/supabase.min.js로 로컬에 포함해
   CDN 장애와 무관하게 불러오고, 네트워크가 끊기면 게스트
   플레이(localStorage)로 그대로 동작한다.

   ⚠️ 키 주의
     - publishable key(예전 anon key)는 브라우저에 넣어도 되는
       공개용 키다. 데이터 보호는 키 은닉이 아니라 RLS 정책으로 한다.
     - service_role / secret 키는 RLS를 우회하는 관리자 키다.
       ❗절대로❗ 이 파일이나 게임 코드 어디에도 넣지 말 것.

   ⚠️ 대시보드 설정
     - 이메일 매직 링크: Authentication → Email Templates →
       Magic Link or OTP 템플릿에 {{ .ConfirmationURL }} 링크가
       있어야 메일 속 링크를 눌러 연동할 수 있다.
     - 구글 연동: Authentication → Providers → Google 활성화 +
       Google Cloud OAuth 클라이언트 ID/시크릿 등록이 필요하다.
       Google Cloud 쪽 승인된 리디렉션 URI에는
       https://dkqpzhfptzvtcyvoiywp.supabase.co/auth/v1/callback
       를 넣는다. (순서는 docs/supabase-setup.md 참고)
     - Authentication → URL Configuration에서
         Site URL      : https://delicate-pond-f4ec.hello-hywebstudio.workers.dev/
         Redirect URLs : 같은 주소 등록
       로컬 테스트 주소(http://localhost:포트/)도 Redirect URLs에
       추가하면 로컬에서도 이메일·구글 로그인이 된다.
   ============================================================ */

export var SUPABASE_CONFIG = {
  /* Supabase 프로젝트 URL
     가져오는 곳: 대시보드 → Settings → API → Project URL */
  url: "https://dkqpzhfptzvtcyvoiywp.supabase.co",

  /* publishable key (공개용, 예전 anon public 키와 같은 역할)
     가져오는 곳: 대시보드 → Settings → API Keys → Publishable key
     ⚠️ secret / service_role 키를 넣으면 안 된다. */
  anonKey: "sb_publishable_R8BEfKY5YPMejWtmWvLkWw_esTjYQA1",

  /* 매직 링크·구글 로그인 뒤 돌아올 게임 주소 (배포 주소).
     로컬에서 테스트할 때는 store.js가 현재 주소(origin)를 우선 쓰므로
     이 값은 배포 주소 기준으로 둔다. 대시보드 Authentication →
     URL Configuration의 Site URL / Redirect URLs에도 등록해야 한다. */
  redirectUrl: "https://delicate-pond-f4ec.hello-hywebstudio.workers.dev/",
};

/* 설정이 채워졌는지 확인하는 헬퍼.
   store.js가 이 값과 라이브러리 로드 여부로 연결 가능 여부를 가른다. */
export function isSupabaseConfigured() {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}
