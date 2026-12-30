/* Supabase 연결 데이터 계층 테스트 (Node 실행)
   사용법: node tools/supabase-test.mjs
   실제 서버 대신 가짜 클라이언트를 주입해 store.js의
   계정·랭킹·닉네임 검사·동기화 매핑을 검증한다. */
import { readFileSync } from "node:fs";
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

console.log("[로그인 병합 판정: 게스트 진행분 보호]");
function shopState(over) {
  return Object.assign({
    money: 20, level: 1, menuTier: 0, expansion: 0, capLv: 0,
    speedLv: 0, employees: 0, unlockedCount: 2, padPaid: {},
    pendingPassive: 0,
  }, over || {});
}
function saveOf(savedAt, burgerOver, extra) {
  return Object.assign({
    version: 4, savedAt, currentShop: "burger",
    shops: { burger: shopState(burgerOver) },
    unlockedShops: { burger: true },
  }, extra || {});
}
const guestProgressed = saveOf(1000, {
  money: 9874, level: 29, menuTier: 4, expansion: 5, capLv: 6,
  speedLv: 4, employees: 4, unlockedCount: 10,
}, {
  shops: {
    burger: shopState({ money: 50000, level: 38, menuTier: 5, expansion: 6, employees: 6, unlockedCount: 12 }),
    pizza: shopState({ money: 9874, level: 29, menuTier: 4, expansion: 5, employees: 4, unlockedCount: 10 }),
  },
  unlockedShops: { burger: true, pizza: true, donut: true, sushi: true },
  profileStats: { totalSales: 1190000, totalServed: 9707, bestLevel: 38 },
});
const freshServerNewer = saveOf(999999, {});
check("최신인 새 게임 서버 기록이 게스트 진행분을 덮지 않음",
  store.chooseMergeSave(guestProgressed, freshServerNewer).useServer === false &&
  store.chooseMergeSave(guestProgressed, freshServerNewer).reason ===
    "local-progress-ahead");
check("빈 서버 기록(shops 없음)은 진행분으로 치지 않음",
  store.chooseMergeSave(guestProgressed,
    { version: 4, savedAt: 999999, shops: {} }).useServer === false);
check("서버 기록 없으면 게스트 진행분 유지",
  store.chooseMergeSave(guestProgressed, null).useServer === false);
check("로컬 기록 없으면 서버 기록 사용",
  store.chooseMergeSave(null, guestProgressed).useServer === true);
check("최신인 새 게임 로컬이 서버 진행분을 덮지 않음",
  store.chooseMergeSave(freshServerNewer, guestProgressed).useServer === true);
const comparableLocal = saveOf(2000, { level: 10, menuTier: 2, expansion: 2, employees: 2, unlockedCount: 6, money: 3000 });
const comparableServer = saveOf(3000, { level: 10, menuTier: 2, expansion: 2, employees: 2, unlockedCount: 6, money: 3200 });
check("진행도 비슷하면 최신 서버 기록 사용",
  store.chooseMergeSave(comparableLocal, comparableServer).useServer === true);
check("진행도 비슷하면 최신 로컬 기록 사용",
  store.chooseMergeSave(comparableServer, comparableLocal).useServer === false);
const legacyGuest = Object.assign(shopState({
  money: 8000, level: 20, menuTier: 3, expansion: 4, employees: 3,
  unlockedCount: 8,
}), { version: 3 });
check("옛 저장분 게스트 진행분도 새 서버 기록에 안 덮임",
  store.chooseMergeSave(legacyGuest, freshServerNewer).useServer === false);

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
check("소유 표시 없는 기존 기록은 게스트 첫 연동으로 판정",
  store.planAccountMerge(guestProgressed, freshServerNewer, "user-1").mode ===
    "guest-first");
check("병합 확정 전에는 동기화를 열 수 없음",
  store.enableServerSync() === false && calls.upserts.length === 0);
check("게스트 기록을 현재 계정 소유로 확정",
  store.claimLocalForAccount("user-1") === true &&
  store.getLocalOwnerUserId() === "user-1" &&
  JSON.parse(storageMap.get("hy-burger-profile-v1")).ownerUserId === "user-1" &&
  JSON.parse(storageMap.get("hy-burger-save-v1")).ownerUserId === "user-1");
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
check("로그아웃 후 활성 로컬 기록 분리",
  store.getLocalOwnerUserId() === null &&
  storageMap.get("hy-burger-profile-v1") === undefined &&
  storageMap.get("hy-burger-save-v1") === undefined);

console.log("[계정별 로컬 기록 분리]");
function cloneForTest(value) {
  return value ? JSON.parse(JSON.stringify(value)) : value;
}
async function loadStoreScenario(name, options) {
  storageMap.clear();
  if (options.localProfile)
    storageMap.set(
      "hy-burger-profile-v1",
      JSON.stringify(cloneForTest(options.localProfile)),
    );
  if (options.localSave)
    storageMap.set(
      "hy-burger-save-v1",
      JSON.stringify(cloneForTest(options.localSave)),
    );
  const scenarioCalls = { upserts: [], deletes: [], oauth: [], otp: [] };
  const server = options.server || {};
  globalThis.window.supabase = {
    createClient() {
      return {
        auth: {
          onAuthStateChange() { return { data: { subscription: {} } }; },
          getSession: () => Promise.resolve({
            data: {
              session: options.sessionUser
                ? { user: options.sessionUser }
                : null,
            },
          }),
          signInWithOAuth: (opts) => {
            scenarioCalls.oauth.push(opts);
            if (options.googleError)
              return Promise.resolve({ data: null, error: options.googleError });
            return Promise.resolve({
              data: { provider: "google", url: "https://example.com/oauth" },
              error: null,
            });
          },
          signInWithOtp: (opts) => {
            scenarioCalls.otp.push(opts);
            if (options.emailError)
              return Promise.resolve({ data: null, error: options.emailError });
            return Promise.resolve({ data: {}, error: null });
          },
          signOut: () => Promise.resolve({ error: null }),
        },
        from(table) {
          const q = {
            _op: null,
            select() { q._op = q._op || "select"; return q; },
            eq() {
              if (q._op === "delete") {
                scenarioCalls.deletes.push(table);
                return Promise.resolve({ error: null });
              }
              return q;
            },
            order() { return q; },
            limit() {
              const rows = cloneForTest(server.rankingRows || [])
                .sort((a, b) => b.total_sales - a.total_sales);
              return Promise.resolve({ data: rows, error: null });
            },
            maybeSingle() {
              if (server.error)
                return Promise.resolve({ data: null, error: { message: "down" } });
              if (table === "profiles")
                return Promise.resolve({ data: server.profileRow || null, error: null });
              if (table === "saves")
                return Promise.resolve({
                  data: server.saveData ? { save_data: server.saveData } : null,
                  error: null,
                });
              return Promise.resolve({ data: server.rankingRow || null, error: null });
            },
            upsert(row) {
              const stored = cloneForTest(row);
              scenarioCalls.upserts.push({ table, row: stored });
              if (table === "rankings") {
                server.rankingRows = (server.rankingRows || [])
                  .filter((r) => r.user_id !== stored.user_id);
                server.rankingRows.push(cloneForTest(stored));
              }
              if (table === "profiles") server.profileRow = cloneForTest(stored);
              if (table === "saves") server.saveData = cloneForTest(stored.save_data);
              return Promise.resolve({ error: null });
            },
            delete() { q._op = "delete"; return q; },
          };
          return q;
        },
        rpc: () => Promise.resolve({ data: true, error: null }),
      };
    },
  };
  const scenarioStore = (await import(`../js/data/store.js?${name}=1`)).DataStore;
  await scenarioStore.init(null, null);
  await new Promise((r) => setTimeout(r, 10));
  return { store: scenarioStore, calls: scenarioCalls, server };
}
async function waitForUploads(scenario, count) {
  for (let i = 0; i < 50 && scenario.calls.upserts.length < count; i++)
    await new Promise((r) => setTimeout(r, 10));
}
const user2 = { id: "user-2", email: "second@example.com",
  app_metadata: { provider: "google" } };
const profileFor = (nickname, ownerUserId) => ({
  nickname, ownerUserId, ownerGender: "female", assetTier: 1,
  ownedCostumes: ["donut"], equippedCostume: "",
  ownedDecorations: [], equippedDecoration: "",
  totalSales: 7777, bestLevel: 12, nicknameChangedAt: 0,
});
const saveWithOwner = (save, ownerUserId) =>
  Object.assign(cloneForTest(save), { ownerUserId });

/* 표시 없는 기존 게스트 기록: 처음 연동할 때만 병합하고,
   병합 확정 뒤 소유 표시를 붙여 그 계정으로 업로드한다. */
const guestFirst = await loadStoreScenario("guest-first", {
  localProfile: profileFor("게스트사장", undefined),
  localSave: guestProgressed,
  sessionUser: user2,
  server: { saveData: freshServerNewer },
});
const guestPlan = guestFirst.store.planAccountMerge(
  guestProgressed, freshServerNewer, "user-2");
check("게스트 첫 연동은 로컬 병합 허용",
  guestPlan.mode === "guest-first" && guestPlan.mergeLocal === true &&
  guestPlan.useServer === false);
guestFirst.store.saveProfileData(profileFor("게스트사장", undefined));
guestFirst.store.saveSaveData(cloneForTest(guestProgressed));
check("게스트 첫 연동도 병합 확정 전 업로드 차단",
  guestFirst.store.enableServerSync() === false &&
  guestFirst.calls.upserts.length === 0);
guestFirst.store.claimLocalForAccount("user-2");
guestFirst.store.enableServerSync();
await waitForUploads(guestFirst, 3);
check("게스트 첫 연동 병합 결과는 새 계정으로 업로드",
  guestFirst.calls.upserts.length === 3 &&
  guestFirst.calls.upserts.every((u) =>
    (u.row.user_id || u.row.id) === "user-2") &&
  JSON.parse(storageMap.get("hy-burger-save-v1")).ownerUserId === "user-2");

/* 같은 계정 재로그인: 기존 진행도 병합 규칙을 유지한다. */
const sameAccount = await loadStoreScenario("same-account", {
  localProfile: profileFor("같은사장", "user-2"),
  localSave: saveWithOwner(comparableLocal, "user-2"),
  sessionUser: user2,
  server: { saveData: comparableServer },
});
const samePlan = sameAccount.store.planAccountMerge(
  comparableLocal, comparableServer, "user-2");
check("같은 계정 재로그인은 진행도 병합 유지",
  samePlan.mode === "same-account" && samePlan.mergeLocal === true &&
  samePlan.useServer === true && samePlan.reason === "server-newer");
sameAccount.store.claimLocalForAccount("user-2");
sameAccount.store.saveProfileData(profileFor("같은사장", "user-2"));
sameAccount.store.saveSaveData(cloneForTest(comparableServer));
sameAccount.store.enableServerSync();
await waitForUploads(sameAccount, 3);
check("같은 계정 병합 결과 업로드 허용",
  sameAccount.calls.upserts.length === 3 &&
  sameAccount.calls.upserts.every((u) =>
    (u.row.user_id || u.row.id) === "user-2"));

/* 다른 계정 전환: 진행도가 높아도 로컬을 병합·업로드하지 않고
   서버 기록만 적용한다. 서버가 비어 있으면 새 게임이다. */
const otherAccount = await loadStoreScenario("other-account", {
  localProfile: profileFor("첫째사장", "user-1"),
  localSave: saveWithOwner(guestProgressed, "user-1"),
  sessionUser: user2,
  server: {
    profileRow: { id: "user-2", nickname: "둘째사장" },
    saveData: comparableServer,
  },
});
const otherPlan = otherAccount.store.planAccountMerge(
  guestProgressed, comparableServer, "user-2");
const otherFreshPlan = otherAccount.store.planAccountMerge(
  guestProgressed, null, "user-2");
check("다른 계정 전환은 서버 기록만 사용",
  otherPlan.mode === "other-account" && otherPlan.mergeLocal === false &&
  otherPlan.allowLocalUpload === false && otherPlan.useServer === true);
check("다른 계정 서버 기록이 없으면 새 게임",
  otherFreshPlan.useServer === false && otherFreshPlan.useFresh === true);
otherAccount.store.saveProfileData(profileFor("첫째사장", "user-1"));
otherAccount.store.saveSaveData(saveWithOwner(guestProgressed, "user-1"));
check("다른 계정 로컬은 동기화를 열어도 업로드되지 않음",
  otherAccount.store.enableServerSync() === false);
await otherAccount.store.flushServerSync();
check("다른 계정 로컬 업로드 0건", otherAccount.calls.upserts.length === 0);
otherAccount.store.replaceLocalForAccount("user-2");
check("계정 교체 시 이전 로컬 활성 기록 제거",
  storageMap.get("hy-burger-profile-v1") === undefined &&
  storageMap.get("hy-burger-save-v1") === undefined &&
  otherAccount.store.getLocalOwnerUserId() === "user-2");
otherAccount.store.saveProfileData(profileFor("둘째사장", "user-2"));
otherAccount.store.saveSaveData(cloneForTest(comparableServer));
otherAccount.store.enableServerSync();
await waitForUploads(otherAccount, 3);
check("교체 뒤에는 현재 계정 서버 기록만 업로드",
  otherAccount.calls.upserts.length === 3 &&
  otherAccount.calls.upserts.every((u) =>
    (u.row.user_id || u.row.id) === "user-2") &&
  otherAccount.calls.upserts.find((u) => u.table === "profiles").row.nickname ===
    "둘째사장");

/* 프로필·저장 소유자가 서로 다르면 충돌로 보고 병합하지 않는다. */
const conflict = await loadStoreScenario("owner-conflict", {
  localProfile: profileFor("첫째사장", "user-1"),
  localSave: saveWithOwner(guestProgressed, "user-2"),
  sessionUser: user2,
  server: { saveData: comparableServer },
});
check("소유자 충돌 기록은 어떤 계정에도 병합하지 않음",
  conflict.store.planAccountMerge(
    guestProgressed, comparableServer, "user-2").mode === "other-account" &&
  conflict.store.claimLocalForAccount("user-2") === false &&
  conflict.store.enableServerSync() === false);

/* 서버 조회 실패: 소유자를 확정하지 않고 업로드를 계속 막는다.
   조회가 회복되면 그때 병합 확정 후 업로드한다. */
const fetchFailure = await loadStoreScenario("fetch-failure", {
  localProfile: profileFor("게스트사장", undefined),
  localSave: guestProgressed,
  sessionUser: user2,
  server: { error: true, saveData: freshServerNewer },
});
const failedFetch = await fetchFailure.store.fetchServerData();
fetchFailure.store.saveProfileData(profileFor("게스트사장", undefined));
fetchFailure.store.saveSaveData(cloneForTest(guestProgressed));
check("서버 조회 실패 시 업로드 차단 유지",
  failedFetch.ok === false &&
  fetchFailure.store.enableServerSync() === false);
await fetchFailure.store.flushServerSync();
check("서버 조회 실패 중 업로드 0건",
  fetchFailure.calls.upserts.length === 0 &&
  fetchFailure.store.getLocalOwnerUserId() === null);
check("서버 조회 실패 시 게스트 기록 보존",
  JSON.parse(storageMap.get("hy-burger-profile-v1")).nickname === "게스트사장" &&
  JSON.parse(storageMap.get("hy-burger-save-v1")).shops.pizza.level === 29 &&
  JSON.parse(storageMap.get("hy-burger-save-v1")).ownerUserId === null);
fetchFailure.server.error = false;
const recoveredFetch = await fetchFailure.store.fetchServerData();
fetchFailure.store.claimLocalForAccount("user-2");
fetchFailure.store.enableServerSync();
await waitForUploads(fetchFailure, 3);
check("서버 조회 회복 뒤 병합 확정하고 업로드",
  recoveredFetch.ok === true && fetchFailure.calls.upserts.length === 3);

/* 로그아웃 뒤 게스트 기록은 이전 계정으로 업로드되지 않는다. */
const logoutGuest = await loadStoreScenario("logout-guest", {
  localProfile: profileFor("둘째사장", "user-2"),
  localSave: saveWithOwner(comparableServer, "user-2"),
  sessionUser: user2,
  server: { saveData: comparableServer },
});
logoutGuest.store.saveProfileData(profileFor("둘째사장", "user-2"));
logoutGuest.store.saveSaveData(cloneForTest(comparableServer));
logoutGuest.store.enableServerSync();
await waitForUploads(logoutGuest, 3);
await logoutGuest.store.signOut();
const uploadsBeforeLogout = logoutGuest.calls.upserts.length;
logoutGuest.store.saveProfileData(profileFor("새게스트", undefined));
logoutGuest.store.saveSaveData(cloneForTest(freshServerNewer));
await logoutGuest.store.flushServerSync();
check("로그아웃 뒤 새 게스트 기록은 이전 계정에 업로드되지 않음",
  logoutGuest.store.getAccountState().mode === "guest" &&
  logoutGuest.store.getLocalOwnerUserId() === null &&
  JSON.parse(storageMap.get("hy-burger-profile-v1")).ownerUserId === null &&
  logoutGuest.calls.upserts.length === uploadsBeforeLogout);

console.log("[게스트 → 랭킹 → 구글 연동 흐름]");
const guestFlowProfile = Object.assign(profileFor("게스트사장", undefined), {
  totalSales: 1190000, bestLevel: 38, assetTier: 3,
});
const otherRankingRow = {
  user_id: "other-user", nickname: "피자여제", shops_opened: 4,
  total_sales: 98000, best_level: 20, asset_tier: 3,
  owner_gender: "female", equipped_costume: "pizza",
};

/* 게스트가 랭킹을 열면 본인 기록은 서버 목록에 없고,
   구글 로그인 시작 자체가 로컬 게스트 기록을 바꾸지 않는다. */
const guestRanking = await loadStoreScenario("guest-ranking-google", {
  localProfile: guestFlowProfile,
  localSave: guestProgressed,
  sessionUser: null,
  server: { rankingRows: [otherRankingRow] },
});
const guestRankingRows = await guestRanking.store.fetchRankings();
const guestRawBeforeGoogle = storageMap.get("hy-burger-save-v1");
const guestProfileBeforeGoogle = storageMap.get("hy-burger-profile-v1");
const guestGoogleStart = await guestRanking.store.signInWithGoogle();
check("게스트 랭킹에는 본인 서버 행이 아직 없음",
  guestRankingRows.ok &&
  !guestRankingRows.rows.some((r) => r.nickname === "게스트사장"));
check("구글 로그인 시작 전 게스트 기록 보존",
  guestGoogleStart.ok === true &&
  guestRanking.calls.oauth.length === 1 &&
  storageMap.get("hy-burger-save-v1") === guestRawBeforeGoogle &&
  storageMap.get("hy-burger-profile-v1") === guestProfileBeforeGoogle &&
  guestRanking.calls.upserts.length === 0);

/* 구글 로그인에서 같은 브라우저로 돌아온 상태: 서버가 새 게임이어도
   방금 하던 게스트 기록이 계정 저장·프로필·랭킹으로 올라간다. */
const guestLinked = await loadStoreScenario("guest-linked-google", {
  localProfile: guestFlowProfile,
  localSave: guestProgressed,
  sessionUser: user2,
  server: {
    saveData: freshServerNewer,
    rankingRows: [otherRankingRow],
  },
});
const guestLinkedServer = await guestLinked.store.fetchServerData();
const guestLinkedPlan = guestLinked.store.planAccountMerge(
  guestProgressed, guestLinkedServer.saveData, "user-2");
check("구글 연동 후 게스트 기록이 서버 새 게임보다 우선",
  guestLinkedServer.ok && guestLinkedPlan.mode === "guest-first" &&
  guestLinkedPlan.useServer === false);
guestLinked.store.claimLocalForAccount("user-2");
guestLinked.store.saveProfileData(cloneForTest(guestFlowProfile));
guestLinked.store.setRankingMeta({ shopsOpened: 4 });
guestLinked.store.saveSaveData(cloneForTest(guestProgressed));
guestLinked.store.enableServerSync();
await waitForUploads(guestLinked, 3);
const guestLinkedUploads = Object.fromEntries(
  guestLinked.calls.upserts.map((u) => [u.table, u.row]));
const guestLinkedRankings = await guestLinked.store.fetchRankings();
check("게스트 기록이 계정 saves/profiles/rankings에 업로드",
  guestLinkedUploads.saves.user_id === "user-2" &&
  guestLinkedUploads.saves.save_data.shops.pizza.level === 29 &&
  guestLinkedUploads.saves.save_data.profileStats.totalSales === 1190000 &&
  guestLinkedUploads.profiles.id === "user-2" &&
  guestLinkedUploads.profiles.nickname === "게스트사장" &&
  guestLinkedUploads.rankings.user_id === "user-2" &&
  guestLinkedUploads.rankings.total_sales === 1190000 &&
  guestLinkedUploads.rankings.shops_opened === 4);
check("연동 후 전체 랭킹에 본인 행 표시",
  guestLinkedRankings.ok &&
  guestLinkedRankings.rows[0].nickname === "게스트사장" &&
  guestLinkedRankings.rows[0].sales === 1190000);

/* 서버 기록이 더 진행됐으면 낮은 게스트 기록으로 덮지 않는다. */
const serverAheadProfile = Object.assign(profileFor("서버사장", undefined), {
  totalSales: 1190000, bestLevel: 38, assetTier: 3,
});
const serverAhead = await loadStoreScenario("guest-server-ahead", {
  localProfile: Object.assign(profileFor("게스트사장", undefined), {
    totalSales: 3000, bestLevel: 10,
  }),
  localSave: comparableLocal,
  sessionUser: user2,
  server: {
    profileRow: { id: "user-2", nickname: "서버사장" },
    saveData: guestProgressed,
    rankingRow: {
      user_id: "user-2", nickname: "서버사장", total_sales: 1190000,
      best_level: 38, shops_opened: 4,
    },
    rankingRows: [otherRankingRow],
  },
});
const serverAheadData = await serverAhead.store.fetchServerData();
const serverAheadPlan = serverAhead.store.planAccountMerge(
  comparableLocal, serverAheadData.saveData, "user-2");
check("서버 기록이 더 높으면 서버 기록 유지 판정",
  serverAheadData.ok && serverAheadPlan.mode === "guest-first" &&
  serverAheadPlan.useServer === true);
serverAhead.store.claimLocalForAccount("user-2");
serverAhead.store.saveProfileData(cloneForTest(serverAheadProfile));
serverAhead.store.setRankingMeta({ shopsOpened: 4 });
serverAhead.store.saveSaveData(cloneForTest(guestProgressed));
serverAhead.store.enableServerSync();
await waitForUploads(serverAhead, 3);
const serverAheadUploads = Object.fromEntries(
  serverAhead.calls.upserts.map((u) => [u.table, u.row]));
check("서버 기록이 낮은 게스트 기록에 덮이지 않음",
  serverAheadUploads.saves.save_data.profileStats.totalSales === 1190000 &&
  serverAheadUploads.rankings.nickname === "서버사장" &&
  serverAheadUploads.rankings.total_sales === 1190000);

/* 로그인 취소·실패와 이메일 발송 실패는 게스트 기록을 지우거나
   빈 기록으로 바꾸지 않는다. */
const loginFailure = await loadStoreScenario("guest-login-failure", {
  localProfile: guestFlowProfile,
  localSave: guestProgressed,
  sessionUser: null,
  googleError: { code: "access_denied", message: "access denied" },
  emailError: { code: "email_send_failed", message: "sending failed" },
  server: { rankingRows: [otherRankingRow] },
});
const failureRawBefore = storageMap.get("hy-burger-save-v1");
const failureProfileBefore = storageMap.get("hy-burger-profile-v1");
const cancelledGoogle = await loginFailure.store.signInWithGoogle();
const failedEmail = await loginFailure.store.requestEmailLink("boss@example.com");
check("구글 취소·이메일 실패 시 게스트 기록 보존",
  cancelledGoogle.ok === false && cancelledGoogle.reason === "cancelled" &&
  failedEmail.ok === false &&
  loginFailure.store.getAccountState().mode === "guest" &&
  storageMap.get("hy-burger-save-v1") === failureRawBefore &&
  storageMap.get("hy-burger-profile-v1") === failureProfileBefore &&
  loginFailure.calls.upserts.length === 0);

/* 화면 흐름: 랭킹·시작·설정 모두 구글이 메인, 이메일은 보조이며
   로그인 시작 직전에 현재 기록을 저장한다. */
const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const gameJs = readFileSync(new URL("../js/game.js", import.meta.url), "utf8");
function appearsBefore(source, first, second) {
  const a = source.indexOf(first);
  const b = source.indexOf(second);
  return a >= 0 && b >= 0 && a < b;
}
check("랭킹 게스트 안내와 구글 메인 버튼",
  indexHtml.includes("지금은 게스트예요") &&
  indexHtml.includes("랭킹 등록과 다른 기기 이어하기는 연동이 필요해요") &&
  indexHtml.includes("연동하지") &&
  indexHtml.includes("이 브라우저에만 저장되고") &&
  appearsBefore(indexHtml, 'id="grankGoogleLinkBtn"', 'id="grankEmailLinkBtn"'));
check("시작·설정도 구글 메인, 이메일 보조",
  appearsBefore(indexHtml, 'id="startGoogleLinkBtn"', 'id="startEmailLinkBtn"') &&
  appearsBefore(indexHtml, 'id="setGoogleLinkBtn"', 'id="setEmailLinkBtn"'));
check("이메일 링크 같은 브라우저 안내",
  indexHtml.includes("지금 플레이 중인 같은") &&
  indexHtml.includes("다른 브라우저나 새 창에서 열면 지금") &&
  gameJs.includes("지금 플레이 중인 같은 브라우저에서 열어 주세요"));
check("로그인 시작 직전 현재 기록 저장",
  appearsBefore(gameJs,
    "preserveLocalRecordBeforeLink();\n  emailLinkSending = true;",
    "DataStore.requestEmailLink(email)") &&
  appearsBefore(gameJs,
    "preserveLocalRecordBeforeLink();\n  googleLinkStarting = true;",
    "DataStore.signInWithGoogle()"));


console.log(`\n결과: ${passed}개 통과, ${failed}개 실패`);
process.exit(failed ? 1 : 0);
