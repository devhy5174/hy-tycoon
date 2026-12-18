/* ============================================================
   데이터 계층 (DataStore)
   ------------------------------------------------------------
   게임 코드(game.js)는 저장·랭킹·계정을 직접 다루지 않고
   전부 이 파일의 DataStore를 통해서만 접근한다.

   지금 구현: 전부 이 기기 안(localStorage) + 가짜 랭킹 데이터.
   실제 데이터베이스는 아직 연결하지 않았다.

   ▶ Supabase를 붙일 때 교체할 곳은 이 파일 안뿐이다.
     - getAccountState()   : supabase.auth.getSession() 결과로 교체
     - requestEmailLink()  : supabase.auth.signInWithOtp({ email }) 로 교체
                             (인증 메일 발송 → 링크 클릭 시 로그인 완료)
     - loadProfileData() / saveProfileData()
                           : profiles 테이블 한 줄 조회/업서트로 교체
                             (owned_costumes/owned_decorations 구매 목록,
                              equipped_costume 착용·equipped_decoration
                              장식 적용 상태 포함)
     - loadSaveRaw() / saveSaveData() / clearSaveData()
                           : saves 테이블의 JSON 한 덩어리(data 컬럼)
                             조회/업서트/삭제로 교체.
                             게스트 기록을 연동 계정으로 옮길 때도
                             이 JSON을 그대로 올리면 된다.
     - fetchRankings()     : rankings 테이블 조회로 교체
                             (sales 내림차순, 아래 가짜 데이터와 같은 모양.
                              equipped_costume을 costume으로 변환해
                              다른 사람 프로필 장면에 마스코트 옷을 반영)
     - checkNicknameAvailable()
                           : profiles 테이블에서 닉네임 중복 조회로 교체
                             (정규화한 닉네임 기준 unique 검사)
     게임 쪽 호출부(game.js)는 건드릴 필요가 없다.
     단, 서버 호출은 비동기라 그때는 이 함수들을 async로 바꾸고
     호출부에 await를 붙이는 작업이 함께 필요하다.

   ▶ 연결 준비 틀 (2026-12-18 마련, 실제 연결 전)
     - js/data/supabase-config.js : URL/anon key 빈칸 + 설명 주석.
       지금은 어디에서도 import하지 않아 게임 동작에 영향이 없다.
       연결할 때 값을 채우고 여기서 import해 클라이언트를 만든다.
     - .env.example : 필요한 값 목록 메모 (브라우저는 .env를 못 읽음).
     - docs/supabase-setup.md : 현재 상태, 연결 순서 체크리스트,
       테이블 생성 SQL(profiles/saves/rankings), RLS 정책,
       닉네임 중복 검사 RPC, 클라이언트 코드 예시.
     ⚠️ service_role 키는 절대 이 파일이나 게임 코드에 넣지 말 것.
        anon key + RLS 정책으로 보호하는 구조다.
   ============================================================ */

var PROFILE_KEY = "hy-burger-profile-v1";
var SAVE_KEY = "hy-burger-save-v1";

function readRaw(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}
function writeRaw(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch (e) {
    /* 저장 공간이 막힌 환경에서는 조용히 넘어간다 */
  }
}
function removeRaw(key) {
  try {
    window.localStorage.removeItem(key);
  } catch (e) {}
}
function readJSON(key) {
  var raw = readRaw(key);
  if (!raw) return null;
  try {
    var data = JSON.parse(raw);
    return data && typeof data === "object" ? data : null;
  } catch (e) {
    return null;
  }
}

/* 닉네임 비교용 정규화: 공백을 모두 빼고 소문자로 맞춘다.
   "버거 요정"과 "버거요정", "Burger"와 "burger"는 같은 이름이다. */
function normalizeNickname(name) {
  return String(name || "").replace(/\s+/g, "").toLowerCase();
}

export var DataStore = {
  normalizeNickname: normalizeNickname,

  /* 닉네임 중복 검사. 지금은 전체 랭킹(가짜 데이터)에 있는 이름과
     비교한다. 서버 연결 시 이 함수 안쪽만 profiles 테이블 조회로
     교체하면 된다. 자기 현재 닉네임은 중복으로 치지 않는다. */
  checkNicknameAvailable: function (name, currentNickname) {
    var target = normalizeNickname(name);
    if (!target) return { available: false, reason: "empty" };
    if (target === normalizeNickname(currentNickname))
      return { available: true, reason: "same" };
    var taken = DataStore.fetchRankings().some(function (entry) {
      return normalizeNickname(entry.nickname) === target;
    });
    return taken
      ? { available: false, reason: "duplicate" }
      : { available: true, reason: "ok" };
  },

  /* 닉네임 설정/변경 규칙 판정 (순수 함수, 단위 확인 가능).
     - 처음 설정(현재 닉네임 없음)은 주 1회 제한 없음
     - 같은 이름으로 다시 저장하는 건 변경이 아님
     - 중복 이름은 차단
     - 변경한 뒤 7일이 안 지났으면 차단하고 남은 일수를 알려줌 */
  validateNicknameChange: function (input) {
    var name = String((input && input.name) || "").trim();
    var current = String((input && input.currentNickname) || "").trim();
    var changedAt = Number(input && input.changedAt) || 0;
    var now = Number(input && input.now) || Date.now();
    var cooldownMs = 7 * 24 * 60 * 60 * 1000;
    if (!name) return { ok: false, reason: "empty" };
    if (current && normalizeNickname(name) === normalizeNickname(current))
      return { ok: true, reason: "same", isSame: true };
    if (input && input.taken) return { ok: false, reason: "duplicate" };
    if (current && changedAt > 0 && now - changedAt < cooldownMs) {
      var nextChangeAt = changedAt + cooldownMs;
      return {
        ok: false,
        reason: "cooldown",
        nextChangeAt: nextChangeAt,
        daysLeft: Math.ceil((nextChangeAt - now) / (24 * 60 * 60 * 1000)),
      };
    }
    return { ok: true, reason: "ok", isFirst: !current };
  },

  /* ── 계정 ──────────────────────────────────────────────
     지금은 항상 게스트다. 연동이 끝나면
     { mode: "linked", email: "hello@example.com" } 모양으로 돌려준다.
     설정 팝업의 계정 표시가 이 값만 보고 그려진다. */
  getAccountState: function () {
    return { mode: "guest", email: null };
  },

  /* 이메일 연동(인증 메일 발송) 자리.
     아직 실제 발송은 하지 않으므로 준비 중 상태를 돌려준다.
     입력받은 이메일은 저장하지 않는다. */
  requestEmailLink: function (email) {
    void email;
    return Promise.resolve({ ok: false, reason: "not-ready" });
  },

  /* ── 프로필 (닉네임·누적 기록·설정) ───────────────────
     검증·정규화는 game.js loadProfile이 하고, 여기서는
     원본 객체를 읽고 쓰는 것만 맡는다. */
  loadProfileData: function () {
    return readJSON(PROFILE_KEY);
  },
  saveProfileData: function (profile) {
    writeRaw(PROFILE_KEY, JSON.stringify(profile));
  },

  /* ── 게임 진행 저장 ────────────────────────────────────
     저장분은 JSON 한 덩어리다. 버전 변환·검증은 game.js
     loadSave가 하고, 여기서는 원본 문자열을 주고받는다. */
  loadSaveRaw: function () {
    return readRaw(SAVE_KEY);
  },
  saveSaveData: function (data) {
    writeRaw(SAVE_KEY, JSON.stringify(data));
  },
  /* 저장분이 깨졌을 때 지우는 용도 */
  removeSaveData: function () {
    removeRaw(SAVE_KEY);
  },
  /* 데이터 초기화 */
  clearSaveData: function () {
    removeRaw(SAVE_KEY);
  },

  /* ── 전체 랭킹 ─────────────────────────────────────────
     지금은 가짜 데이터다. 각 행 모양:
     { nickname, shops(연 가게 수), sales(누적 매출), gender, assetTier,
       costume(착용 중인 마스코트 옷 id, 없으면 생략/빈 문자열) }
     자산 장면은 이 값만으로 보는 사람 기기에서 다시 그린다.
     서버 연결 시 rankings.equipped_costume을 costume으로 변환한다. */
  fetchRankings: function () {
    return [
      { nickname: "치즈버거왕", shops: 5, sales: 142000, gender: "male", assetTier: 4 },
      { nickname: "피자여제", shops: 4, sales: 98000, gender: "female", assetTier: 3 },
      { nickname: "도넛장인", shops: 3, sales: 75000, gender: "female", assetTier: 3 },
      { nickname: "스시명인", shops: 4, sales: 61000, gender: "male", assetTier: 2 },
      { nickname: "라멘킹", shops: 3, sales: 48000, gender: "male", assetTier: 2 },
      { nickname: "버거요정", shops: 2, sales: 38000, gender: "female", assetTier: 1 },
      { nickname: "맛집사장님", shops: 2, sales: 29000, gender: "female", assetTier: 1 },
      { nickname: "푸드마스터", shops: 3, sales: 22000, gender: "male", assetTier: 0 },
      { nickname: "새벽의식신", shops: 1, sales: 17000, gender: "male", assetTier: 0 },
      { nickname: "새내기사장", shops: 1, sales: 11000, gender: "female", assetTier: -1 },
    ];
  },
};
