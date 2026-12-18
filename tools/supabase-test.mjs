/* Supabase 연결 데이터 계층 테스트 (Node 실행)
   사용법: node tools/supabase-test.mjs
   실제 서버 대신 가짜 클라이언트를 주입해 store.js의
   계정·랭킹·닉네임 검사·동기화 매핑을 검증한다. */
import { SUPABASE_CONFIG, isSupabaseConfigured } from "../js/data/supabase-config.js";

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("  통과:", name); }
  else { failed++; console.log("  실패:", name); }
}

/* localStorage / window 스텁 */
const storageMap = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k),
  },
  location: {
    protocol: "https:",
    origin: "https://delicate-pond-f4ec.hello-hywebstudio.workers.dev",
    pathname: "/",
    search: "",
    hash: "",
  },
  history: { replaceState() {} },
};

console.log("[설정값]");
check("URL/키 채워짐", isSupabaseConfigured());
check("redirectUrl은 배포 주소",
  SUPABASE_CONFIG.redirectUrl ===
    "https://delicate-pond-f4ec.hello-hywebstudio.workers.dev/");
check("secret/service_role 키 아님",
  !/service_role|sb_secret/.test(SUPABASE_CONFIG.anonKey));

console.log("[라이브러리 없을 때 게스트 동작]");
delete globalThis.window.supabase;
const guestStore = (await import("../js/data/store.js?guest=1")).DataStore;
const guestAccount = await guestStore.init(null, null);
check("게스트 상태", guestAccount.mode === "guest");
const guestRank = await guestStore.fetchRankings();
check("랭킹 연결 실패 안내용 응답", guestRank.ok === false && guestRank.rows.length === 0);
const guestNick = await guestStore.checkNicknameAvailable("버거요정", "");
check("오프라인 닉네임 검사는 막지 않음", guestNick.available === true);
const guestMail = await guestStore.requestEmailLink("a@example.com");
check("오프라인 인증 메일 발송 실패 응답", guestMail.ok === false);
check("인증번호 확인 API 제거됨",
  typeof guestStore.verifyEmailOtp === "undefined" &&
  typeof guestStore.requestEmailOtp === "undefined");
const guestGoogle = await guestStore.signInWithGoogle();
check("오프라인 구글 연동 실패 응답",
  guestGoogle.ok === false && guestGoogle.reason === "offline");
guestStore.saveProfileData({ nickname: "게스트사장" });
check("게스트 로컬 저장 유지",
  guestStore.loadProfileData().nickname === "게스트사장");

/* 가짜 Supabase 클라이언트 */
const calls = { upserts: [], deletes: [], otp: [], oauth: [], rpc: [] };
const session = { user: { id: "user-1", email: "boss@example.com",
  app_metadata: { provider: "google" } } };
function queryBuilder(table) {
  const q = {
    _op: null,
    select() { q._op = q._op || "select"; return q; },
    eq() {
      if (q._op === "delete") {
        calls.deletes.push(table);
        return Promise.resolve({ error: null });
      }
      return q;
    },
    order() { return q; },
    limit() {
      return Promise.resolve({
        data: [
          { nickname: "피자여제", shops_opened: 4, total_sales: 98000,
            owner_gender: "female", asset_tier: 3, equipped_costume: "pizza" },
          { nickname: "버거요정", shops_opened: 2, total_sales: 38000,
            owner_gender: "female", asset_tier: 1, equipped_costume: null },
        ],
        error: null,
      });
    },
    maybeSingle() {
      if (table === "profiles")
        return Promise.resolve({ data: { id: "user-1", nickname: "서버사장",
          owner_gender: "male", asset_tier: 2, owned_costumes: ["burger"],
          equipped_costume: "burger", owned_decorations: ["christmas"],
          equipped_decoration: "christmas", nickname_changed_at: null },
          error: null });
      if (table === "saves")
        return Promise.resolve({ data: { save_data: { version: 4, savedAt: 123 } },
          error: null });
      return Promise.resolve({ data: { user_id: "user-1", total_sales: 5000,
        best_level: 9 }, error: null });
    },
    upsert(row) {
      calls.upserts.push({ table, row });
      return Promise.resolve({ error: null });
    },
    delete() { q._op = "delete"; return q; },
    then(resolve) {
      if (q._op === "delete") calls.deletes.push(table);
      resolve({ error: null });
    },
  };
  return q;
}
globalThis.window.supabase = {
  createClient(url, key) {
    check("클라이언트에 설정값 전달",
      url === SUPABASE_CONFIG.url && key === SUPABASE_CONFIG.anonKey);
    return {
      auth: {
        onAuthStateChange() { return { data: { subscription: {} } }; },
        getSession: () => Promise.resolve({ data: { session } }),
        signInWithOtp: (opts) => {
          calls.otp.push(opts);
          return Promise.resolve({ error: null });
        },
        signInWithOAuth: (opts) => {
          calls.oauth.push(opts);
          return Promise.resolve({
            data: { provider: "google", url: "https://example.com/oauth" },
            error: null,
          });
        },
        signOut: () => Promise.resolve({ error: null }),
      },
      from: (table) => queryBuilder(table),
      rpc: (name, args) => {
        calls.rpc.push({ name, args });
        return Promise.resolve({
          data: args.p_nickname.replace(/\s+/g, "") !== "버거요정",
          error: null,
        });
      },
    };
  },
};

console.log("[로그인 상태와 조회]");
const store = (await import("../js/data/store.js?linked=1")).DataStore;
const events = [];
const account = await store.init((event) => events.push(event), null);
await new Promise((r) => setTimeout(r, 10));
check("연동 상태 + 이메일 + 구글 provider",
  account.mode === "linked" && account.email === "boss@example.com" &&
  account.provider === "google");
check("INITIAL 이벤트 알림", events.includes("INITIAL"));

const rank = await store.fetchRankings();
check("랭킹 행 변환",
  rank.ok && rank.rows.length === 2 &&
  rank.rows[0].nickname === "피자여제" && rank.rows[0].shops === 4 &&
  rank.rows[0].sales === 98000 && rank.rows[0].costume === "pizza" &&
  rank.rows[1].costume === "");

const dup = await store.checkNicknameAvailable("버거 요정", "다른이름");
check("닉네임 중복 RPC", dup.available === false && dup.reason === "duplicate");
const okNick = await store.checkNicknameAvailable("새사장", "다른이름");
check("닉네임 사용 가능 RPC", okNick.available === true);
const sameNick = await store.checkNicknameAvailable("새사장", "새 사장");
check("자기 이름은 중복 아님", sameNick.available === true && sameNick.reason === "same");

console.log("[닉네임 형식 규칙]");
check("띄어쓰기 닉네임 차단",
  store.validateNicknameChange({
    name: "따뜻한 버거사장", currentNickname: "", changedAt: 0,
  }).reason === "spaces");
check("자음/모음만 있는 닉네임 차단",
  store.validateNicknameFormat("ㄴㅇㄹ").reason === "jamo-only" &&
  store.validateNicknameFormat("ㅏㅏ1").reason === "jamo-only");
check("욕설·비속어 닉네임 차단",
  store.validateNicknameFormat("씨발사장").reason === "profanity" &&
  store.validateNicknameFormat("씨!발사장").reason === "profanity" &&
  store.validateNicknameFormat("fuck사장").reason === "profanity");
check("공백 없는 정상 닉네임 통과",
  store.validateNicknameFormat("칠한버거사장").ok === true);

console.log("[닉네임 추천]");
const suggestChecks = [];
const suggestRandom = [0, 0, 0.07, 0.1];
const suggested = await store.suggestNickname(
  "",
  "",
  () => suggestRandom.shift() ?? 0,
  async (name) => {
    suggestChecks.push(name);
    return name === "따뜻한버거사장"
      ? { available: false, reason: "duplicate" }
      : { available: true, reason: "ok" };
  },
);
check("중복 후보를 건너뛰고 다시 추천",
  suggested.ok && suggested.nickname === "포근한피자사장" &&
  suggestChecks.length === 2);
check("추천 닉네임은 공백 없이 10자 이내",
  !/\s/.test(suggested.nickname) && suggested.nickname.length <= 10);

const avoidRandom = [0, 0, 0.07, 0.1, 0.13, 0.19];
let avoidCheckCalls = 0;
const avoided = await store.suggestNickname(
  "따뜻한버거사장",
  "포근한피자사장",
  () => avoidRandom.shift() ?? 0,
  async () => {
    avoidCheckCalls++;
    return { available: true, reason: "ok" };
  },
);
check("현재 이름과 입력 중인 이름은 추천에서 제외",
  avoided.nickname === "귀여운도넛사장" && avoidCheckCalls === 1);

const numbered = await store.suggestNickname(
  "",
  "",
  () => 0,
  async (name) => ({
    available: /2$/.test(name),
    reason: /2$/.test(name) ? "ok" : "duplicate",
  }),
);
check("계속 겹치면 숫자 하나 붙여 추천",
  numbered.ok && numbered.nickname === "따뜻한버거사장2");

const serverData = await store.fetchServerData();
check("서버 기록 조회",
  serverData.ok && serverData.profileRow.nickname === "서버사장" &&
  serverData.saveData.savedAt === 123 && serverData.rankingRow.total_sales === 5000);

console.log("[동기화 매핑과 병합 전 차단]");
store.saveProfileData({
  nickname: "버거사장", ownerGender: "female", assetTier: 1,
  ownedCostumes: ["donut"], equippedCostume: "",
  ownedDecorations: [], equippedDecoration: "",
  totalSales: 7777, bestLevel: 12, nicknameChangedAt: 0,
});
store.saveSaveData({ version: 4, savedAt: 999, shops: {} });
store.setRankingMeta({ shopsOpened: 3 });
await store.flushServerSync();
check("병합 전에는 업로드 차단", calls.upserts.length === 0);
store.enableServerSync();
for (let i = 0; i < 50 && calls.upserts.length < 3; i++)
  await new Promise((r) => setTimeout(r, 10));
const byTable = Object.fromEntries(calls.upserts.map((u) => [u.table, u.row]));
check("saves 업서트", byTable.saves.user_id === "user-1" &&
  byTable.saves.save_data.savedAt === 999);
check("profiles 업서트 매핑",
  byTable.profiles.id === "user-1" &&
  byTable.profiles.nickname === "버거사장" &&
  byTable.profiles.equipped_costume === null &&
  byTable.profiles.owned_costumes[0] === "donut" &&
  byTable.profiles.nickname_changed_at === null);
check("rankings 업서트 매핑",
  byTable.rankings.total_sales === 7777 &&
  byTable.rankings.best_level === 12 &&
  byTable.rankings.shops_opened === 3 &&
  byTable.rankings.equipped_costume === null);

console.log("[매직 링크·구글 연동·초기화·로그아웃]");
const mail = await store.requestEmailLink("boss@example.com");
check("매직 링크 인증 메일 발송", mail.ok === true && calls.otp.length === 1 &&
  calls.otp[0].email === "boss@example.com" &&
  calls.otp[0].options.shouldCreateUser === true &&
  calls.otp[0].options.emailRedirectTo ===
    "https://delicate-pond-f4ec.hello-hywebstudio.workers.dev/");
const resend = await store.requestEmailLink("boss@example.com");
check("매직 링크 인증 메일 재발송 호출",
  resend.ok === true && calls.otp.length === 2);
const google = await store.signInWithGoogle();
check("구글 연동 OAuth 호출",
  google.ok === true && calls.oauth.length === 1 &&
  calls.oauth[0].provider === "google" &&
  calls.oauth[0].options.redirectTo ===
    "https://delicate-pond-f4ec.hello-hywebstudio.workers.dev/" &&
  calls.oauth[0].options.queryParams.prompt === "select_account");
await store.clearSaveData();
check("초기화 시 서버 saves 삭제", calls.deletes.includes("saves"));
check("초기화 후 로컬 저장 없음", store.loadSaveRaw() === null);
const out = await store.signOut();
check("로그아웃 후 게스트", out.ok && store.getAccountState().mode === "guest");

console.log(`\n결과: ${passed}개 통과, ${failed}개 실패`);
process.exit(failed ? 1 : 0);
