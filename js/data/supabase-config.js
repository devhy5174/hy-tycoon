/* ============================================================
   Supabase 연결 설정 (아직 연결 안 함 — 빈 틀)
   ------------------------------------------------------------
   지금 상태: 아래 값이 비어 있어 게임은 게스트 모드(localStorage)로
   그대로 동작한다. 이 파일은 아직 어디에서도 import하지 않으므로
   게임 동작에 아무 영향이 없다.

   ▶ 실제 연결할 때 할 일
     1. Supabase 대시보드 → Settings → API 에서
        Project URL과 anon public 키를 복사해 아래 빈칸에 넣는다.
        (.env.example에도 같은 값을 메모해 두면 관리가 쉽다.
         브라우저 게임은 .env를 직접 읽지 못하므로 이 파일이 실제 자리다.)
     2. docs/supabase-setup.md의 SQL을 Supabase SQL Editor에서 실행해
        테이블(profiles / saves / rankings)과 RLS 정책을 만든다.
     3. Supabase JS 라이브러리를 불러온다. 예:
          <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
        를 index.html에 추가하거나, ES 모듈로 import한다.
     4. 클라이언트를 만든다. 예:
          var supabase = window.supabase.createClient(
            SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
     5. js/data/store.js의 DataStore 안쪽을 서버 호출로 교체한다.
        교체 지점 목록은 store.js 맨 위 주석과
        docs/supabase-setup.md의 "교체 지점" 섹션 참고.
        서버 호출은 비동기라 store.js 함수를 async로 바꾸고
        game.js 호출부에 await를 붙이는 작업이 함께 필요하다.

   ⚠️ 키 주의
     - anon key는 브라우저에 넣어도 되는 공개용 키다.
       데이터 보호는 키 은닉이 아니라 RLS 정책으로 한다.
     - service_role 키는 RLS를 우회하는 관리자 키다.
       ❗절대로❗ 이 파일이나 게임 코드 어디에도 넣지 말 것.
   ============================================================ */

export var SUPABASE_CONFIG = {
  /* Supabase 프로젝트 URL (예: "https://xxxxxxxxxxxx.supabase.co")
     가져오는 곳: 대시보드 → Settings → API → Project URL */
  url: "",

  /* anon public 키 (공개용)
     가져오는 곳: 대시보드 → Settings → API → Project API keys → anon public
     ⚠️ service_role 키를 넣으면 안 된다. */
  anonKey: "",

  /* 이메일 인증 링크를 눌렀을 때 돌아올 게임 주소.
     비워 두면 현재 페이지 주소(window.location.origin)를 쓰는 것으로
     연결 시 구현하면 된다. 대시보드 Authentication → URL Configuration의
     Site URL / Redirect URLs에도 같은 주소를 등록해야 한다. */
  redirectUrl: "",
};

/* 설정이 채워졌는지 확인하는 헬퍼.
   연결 후에는 store.js에서 이 값으로 "연결됨/게스트"를 가르면 된다.
   지금은 항상 false라 게임은 게스트 모드로 동작한다. */
export function isSupabaseConfigured() {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}
