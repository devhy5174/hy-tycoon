/* ============================================================
   데이터 계층 (DataStore) — Supabase 실제 연결 (2026-12-18)
   ------------------------------------------------------------
   게임 코드(game.js)는 저장·랭킹·계정을 직접 다루지 않고
   전부 이 파일의 DataStore를 통해서만 접근한다.

   동작 방식
   - 게스트: 지금처럼 이 기기 안(localStorage)에만 저장한다.
     네트워크가 끊기거나 라이브러리 로드에 실패해도 게스트
     플레이는 막히지 않는다.
   - 계정 연동 후: 프로필·게임 저장·랭킹 기록을
     Supabase(profiles / saves / rankings 테이블)에 주기적으로
     업서트하고, 로그인 시 서버 기록을 불러와 이어받는다.
     게스트 연동 유도는 구글 계정(OAuth)을 메인으로 둔다.
     이메일 매직 링크는 보조 경로이며, 게스트 기록을 이어받으려면
     지금 플레이 중인 같은 브라우저에서 링크를 열어야 한다.
     어느 쪽으로 로그인해도 세션·병합·동기화 흐름은 같다.
   - 전체 랭킹은 rankings 테이블 조회(게스트도 읽기 가능),
     닉네임 중복 검사는 check_nickname_available RPC를 쓴다.
   - 설정값은 js/data/supabase-config.js, 라이브러리는
     lib/supabase.min.js(로컬 포함)를 쓴다.
   - 테이블·RLS 정책·RPC SQL은 docs/supabase-setup.md 참고.
   ⚠️ service_role / secret 키는 절대 이 파일이나 게임 코드에
      넣지 말 것. publishable(anon) key + RLS 정책으로 보호한다.

   동기화 흐름
   - saveProfileData/saveSaveData는 로컬에 먼저 쓰고, 로그인
     상태면 디바운스(6초) 뒤 서버에 업서트한다.
   - 로그인 직후에는 game.js가 서버 기록 병합을 마칠 때까지
     enableServerSync()를 부르지 않으므로, 병합 전에 로컬
     기록이 서버를 덮어쓰는 일이 없다.
   - 로컬 프로필·게임 저장에는 ownerUserId 소유 표시를 남긴다.
     표시가 없는 기존 기록은 게스트 기록으로 취급해 처음 연동할
     때만 병합한다. 다른 계정 소유 기록은 새 계정에 병합·업로드
     하지 않고, game.js가 그 계정의 서버 기록만 불러온다.
     같은 계정 재로그인만 기존 진행도 병합 규칙을 쓴다.
   ============================================================ */

import { SUPABASE_CONFIG, isSupabaseConfigured } from "./supabase-config.js";

var PROFILE_KEY = "hy-burger-profile-v1";
var SAVE_KEY = "hy-burger-save-v1";
var SYNC_DELAY_MS = 6000; /* 변경 후 서버 저장까지 기다리는 시간 */

function storage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch (e) {
    return null;
  }
}
function readRaw(key) {
  var ls = storage();
  if (!ls) return null;
  try {
    return ls.getItem(key);
  } catch (e) {
    return null;
  }
}
function writeRaw(key, value) {
  var ls = storage();
  if (!ls) return;
  try {
    ls.setItem(key, value);
  } catch (e) {
    /* 저장 공간이 막힌 환경에서는 조용히 넘어간다 */
  }
}
function removeRaw(key) {
  var ls = storage();
  if (!ls) return;
  try {
    ls.removeItem(key);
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
function cloneJSON(value) {
  if (!value || typeof value !== "object") return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch (e) {
    return null;
  }
}

/* ── 로컬 기록 소유자 ─────────────────────────────────────
   프로필과 게임 저장 JSON 양쪽에 ownerUserId를 남긴다.
   - null/표시 없음: 게스트 기록 (기존 기록도 여기에 해당)
   - 계정 id: 그 계정 소유 기록
   - 서로 다른 id가 섞여 있으면 충돌로 보고 어떤 계정에도
     병합·업로드하지 않는다. 서버 기록으로 교체한 뒤에야
     새 소유자로 바뀐다. */
var OWNER_CONFLICT = "__owner_conflict__";
var localOwnerUserId = null;
var localOwnerInitialized = false;
function ownerMarker(data) {
  if (!data || typeof data !== "object") return null;
  return typeof data.ownerUserId === "string" && data.ownerUserId
    ? data.ownerUserId
    : null;
}
function readLocalOwnerUserId() {
  var profileOwner = ownerMarker(readJSON(PROFILE_KEY));
  var saveOwner = ownerMarker(readJSON(SAVE_KEY));
  if (profileOwner && saveOwner && profileOwner !== saveOwner)
    return OWNER_CONFLICT;
  return profileOwner || saveOwner || null;
}
function ensureLocalOwnerInitialized() {
  if (!localOwnerInitialized) {
    localOwnerUserId = readLocalOwnerUserId();
    localOwnerInitialized = true;
  }
  return localOwnerUserId;
}
function stampLocalOwner(data) {
  ensureLocalOwnerInitialized();
  if (data && typeof data === "object") data.ownerUserId = localOwnerUserId;
  return data;
}
function clearSyncTimer() {
  if (typeof syncTimer !== "undefined" && syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
}

/* 닉네임 비교용 정규화: 공백을 모두 빼고 소문자로 맞춘다.
   "버거 요정"과 "버거요정", "Burger"와 "burger"는 같은 이름이다.
   서버 RPC/unique 인덱스도 같은 규칙을 쓴다. */
function normalizeNickname(name) {
  return String(name || "").replace(/\s+/g, "").toLowerCase();
}

/* 닉네임 형식 규칙:
   - 띄어쓰기(공백)는 어디에 있어도 사용할 수 없다.
   - 자음/모음(한글 자모)만으로 된 이름은 사용할 수 없다.
     숫자·기호가 붙어 있어도 완성된 글자가 없으면 같은 취급이다.
   - 욕설·비속어가 포함된 이름은 사용할 수 없다.
   추천 닉네임도 이 규칙을 통과하는 공백 없는 조합만 만든다. */
var NICKNAME_PROFANITY = [
  "씨발", "시발", "씨팔", "시팔", "쉬발", "ㅅㅂ", "ㅆㅂ",
  "병신", "븅신", "ㅂㅅ", "개새끼", "새끼", "좆", "좃", "존나",
  "졸라", "지랄", "미친놈", "미친년", "미친새끼", "등신",
  "호로새끼", "개년", "개놈", "썅", "염병", "후레자식", "또라이",
  "빡대가리", "꺼져", "닥쳐", "엿먹어", "좆같", "개같", "씹새끼",
  "씹년", "씹놈", "보지", "자지", "걸레년", "창녀",
  "fuck", "fucking", "motherfucker", "shit", "bitch", "asshole",
  "bastard", "dickhead", "pussy", "whore", "slut", "cunt",
  "nigger", "nigga", "faggot", "porn",
];
function validateNicknameFormat(name) {
  var raw = String(name || "");
  if (!raw.trim()) return { ok: false, reason: "empty" };
  if (/\s/.test(raw)) return { ok: false, reason: "spaces" };

  /* 숫자·기호를 빼고 남은 글자가 전부 한글 자모면 초성/자모만 있는 이름 */
  var lettersOnly = raw.replace(
    /[^0-9a-zA-Z\u1100-\u11FF\u3130-\u318F\uA960-\uA97F\uAC00-\uD7A3\uD7B0-\uD7FF]/g,
    "",
  );
  var withoutDigits = lettersOnly.replace(/[0-9]/g, "");
  if (
    withoutDigits &&
    /^[\u1100-\u11FF\u3130-\u318F\uA960-\uA97F\uD7B0-\uD7FF]+$/.test(
      withoutDigits,
    )
  )
    return { ok: false, reason: "jamo-only" };

  /* 기호를 끼워 넣거나 글자를 늘려 쓴 욕설도 잡도록
     영문/숫자/한글만 남기고, 반복 글자를 줄인 형태도 함께 본다. */
  var compact = raw
    .toLowerCase()
    .replace(/[@]/g, "a")
    .replace(/[$]/g, "s")
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(
      /[^0-9a-z\u1100-\u11FF\u3130-\u318F\uA960-\uA97F\uAC00-\uD7A3\uD7B0-\uD7FF]/g,
      "",
    );
  var collapsed = compact.replace(/(.)\1+/g, "$1");
  for (var i = 0; i < NICKNAME_PROFANITY.length; i++) {
    var word = NICKNAME_PROFANITY[i];
    if (compact.indexOf(word) >= 0 || collapsed.indexOf(word) >= 0)
      return { ok: false, reason: "profanity" };
  }
  return { ok: true, reason: "ok" };
}

/* 닉네임 중복 검사 (RPC). 연결이 안 되면 막지 않고 통과시킨다
   (최종 방지는 profiles 닉네임 unique 인덱스가 한다).
   자기 현재 닉네임은 중복으로 치지 않는다. */
function checkNicknameAvailable(name, currentNickname) {
  var target = normalizeNickname(name);
  if (!target)
    return Promise.resolve({ available: false, reason: "empty" });
  if (target === normalizeNickname(currentNickname))
    return Promise.resolve({ available: true, reason: "same" });
  var sb = getClient();
  if (!sb)
    return Promise.resolve({ available: true, reason: "offline" });
  return sb
    .rpc("check_nickname_available", { p_nickname: name })
    .then(function (res) {
      if (res && res.error)
        return { available: true, reason: "offline" };
      return res && res.data
        ? { available: true, reason: "ok" }
        : { available: false, reason: "duplicate" };
    })
    .catch(function () {
      return { available: true, reason: "offline" };
    });
}

/* 닉네임 추천: 따뜻한 말투와 요즘 말투를 섞고 음식명도 넣되,
   공백 없이 10자 이내로 만든다. 중복이면 다른 조합을 다시 뽑고,
   여러 번 겹치면 뒤에 숫자 하나를 붙인 후보까지 확인한다. */
var NICKNAME_SUGGEST_PREFIXES = [
  "따뜻한", "포근한", "귀여운", "말랑한", "반짝이는", "행복한",
  "달콤한", "씩씩한", "칠한", "힙한", "갓생", "럭키", "쿨한",
  "핫한", "찐", "폼나는",
];
var NICKNAME_SUGGEST_SUFFIXES = [
  "버거사장", "피자사장", "도넛사장", "스시사장", "라멘사장",
  "디저트사장", "붕어빵사장", "아이스크림사장",
  "사장님", "가게지기", "점장님",
];
function pickNicknamePart(parts, randomFn) {
  var index = Math.floor(randomFn() * parts.length);
  if (index < 0) index = 0;
  if (index >= parts.length) index = parts.length - 1;
  return parts[index];
}
function randomNicknameCandidate(randomFn) {
  for (var i = 0; i < 24; i++) {
    var candidate =
      pickNicknamePart(NICKNAME_SUGGEST_PREFIXES, randomFn) +
      pickNicknamePart(NICKNAME_SUGGEST_SUFFIXES, randomFn);
    if (candidate.length <= 10 && validateNicknameFormat(candidate).ok)
      return candidate;
  }
  return "칠한버거사장";
}
async function suggestNickname(
  currentNickname,
  avoidNickname,
  randomFn,
  checkFn,
) {
  var random = typeof randomFn === "function" ? randomFn : Math.random;
  var check =
    typeof checkFn === "function" ? checkFn : checkNicknameAvailable;
  var blocked = {};
  [currentNickname, avoidNickname].forEach(function (name) {
    var normalized = normalizeNickname(name);
    if (normalized) blocked[normalized] = true;
  });
  var seen = {};
  var bases = [];

  async function tryCandidate(candidate) {
    var normalized = normalizeNickname(candidate);
    if (!normalized || blocked[normalized] || seen[normalized]) return null;
    seen[normalized] = true;
    if (candidate.length <= 9) bases.push(candidate);
    try {
      var result = await check(candidate, currentNickname);
      if (result && result.available)
        return {
          ok: true,
          nickname: candidate,
          reason: result.reason || "ok",
        };
    } catch (e) {
      /* 검사 연결이 끊기면 추천 자체는 막지 않는다.
         실제 적용 시 중복 검사와 unique 인덱스가 최종 방어선이다. */
      return { ok: true, nickname: candidate, reason: "offline" };
    }
    return null;
  }

  for (var attempt = 0; attempt < 18; attempt++) {
    var suggested = await tryCandidate(randomNicknameCandidate(random));
    if (suggested) return suggested;
  }

  /* 조합이 계속 겹치면 숫자 하나를 붙인 후보를 확인한다. */
  var numberedBases = bases.slice(0, 4);
  for (var b = 0; b < numberedBases.length; b++) {
    for (var digit = 2; digit <= 9; digit++) {
      var numbered = await tryCandidate(numberedBases[b] + digit);
      if (numbered) return numbered;
    }
  }
  return { ok: false, reason: "duplicate" };
}

/* ── Supabase 클라이언트 ──────────────────────────────────
   라이브러리(lib/supabase.min.js)가 로드되지 않았거나 설정이
   비어 있으면 null을 돌려주고 게임은 게스트로 동작한다. */
var client = null;
var clientTried = false;
function getClient() {
  if (client) return client;
  if (clientTried) return null;
  clientTried = true;
  if (!isSupabaseConfigured()) return null;
  var lib =
    (typeof window !== "undefined" && window.supabase) ||
    (typeof globalThis !== "undefined" && globalThis.supabase);
  if (!lib || typeof lib.createClient !== "function") return null;
  try {
    client = lib.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
      auth: {
        persistSession: true, /* 새로고침해도 로그인 유지 */
        autoRefreshToken: true,
        detectSessionInUrl: true, /* 매직 링크·구글 로그인에서 돌아오면 자동 로그인 */
      },
    });
  } catch (e) {
    client = null;
  }
  return client;
}

/* ── 계정 상태 ────────────────────────────────────────────
   { mode: "guest"|"linked", email, userId, provider }
   provider: "email" | "google" | null (연동 방식 표시용)
   설정 팝업의 계정 표시가 이 값만 보고 그려진다. */
var account = { mode: "guest", email: null, userId: null, provider: null };
var accountListener = null; /* game.js가 등록: (event, account) => void */
var syncErrorListener = null; /* game.js가 등록: (kind) => void */
var initPromise = null;

function sessionProvider(user) {
  if (!user) return null;
  var meta = user.app_metadata || {};
  if (meta.provider) return String(meta.provider);
  var identities = user.identities || [];
  if (identities.length && identities[0].provider)
    return String(identities[0].provider);
  return null;
}
function applySession(session) {
  var user = session && session.user;
  var isAnon = user && (user.is_anonymous === true || (!user.email && (!user.identities || !user.identities.length)));
  var next = user
    ? {
        mode: isAnon ? "anon" : "linked",
        email: user.email || null,
        userId: user.id,
        provider: isAnon ? null : sessionProvider(user),
      }
    : { mode: "guest", email: null, userId: null, provider: null };
  var changed =
    next.mode !== account.mode || next.userId !== account.userId;
  account = next;
  if (changed) {
    /* 계정이 바뀌거나 로그아웃하면 이전 계정용 예약 업로드를
       취소한다. 새 계정은 병합이 끝나 소유자가 일치할 때까지
       업로드가 열리지 않는다. */
    syncEnabled = false;
    clearSyncTimer();
  }
  return changed;
}
function notifyAccount(event) {
  if (!accountListener) return;
  var snapshot = {
    mode: account.mode,
    email: account.email,
    userId: account.userId,
    provider: account.provider,
  };
  /* onAuthStateChange 콜백 안에서 다른 Supabase 호출을 하면
     교착이 생길 수 있어 한 틱 뒤로 미뤄 알린다. */
  setTimeout(function () {
    if (accountListener) accountListener(event, snapshot);
  }, 0);
}
/* 로그인에서 돌아온 주소의 토큰·코드를 지운다.
   주소창·공유 링크에 토큰이 남지 않게 하기 위함이다.
   매직 링크(#access_token=...), 구글 OAuth(?code=...),
   취소·실패(?error=...) 모두 정리하되 devUnlock 같은
   게임용 쿼리는 남긴다. */
function cleanAuthHash() {
  try {
    if (typeof window === "undefined" || !window.location) return;
    var url = new URL(window.location.href);
    var changed = false;
    ["code", "error", "error_code", "error_description"].forEach(
      function (key) {
        if (url.searchParams.has(key)) {
          url.searchParams.delete(key);
          changed = true;
        }
      },
    );
    if (/access_token=|refresh_token=|error=/.test(url.hash)) {
      url.hash = "";
      changed = true;
    }
    if (changed)
      window.history.replaceState(
        null,
        "",
        url.pathname + url.search + url.hash,
      );
  } catch (e) {}
}

/* ── 서버 동기화 ──────────────────────────────────────────
   마지막으로 저장한 프로필/게임 저장/랭킹 메타를 모아 두고
   디바운스 뒤 한 번에 업서트한다. */
var lastProfile = null;
var lastSaveData = null;
var rankingMeta = { shopsOpened: 1 };
var syncEnabled = false;
var syncTimer = null;
var syncInFlight = false;
var syncDirty = false;
var lastNicknameConflict = "";

function canSyncToCurrentAccount() {
  ensureLocalOwnerInitialized();
  return (
    (account.mode === "linked" || account.mode === "anon") &&
    !!account.userId &&
    localOwnerUserId === account.userId
  );
}
function scheduleServerSync() {
  if (!canSyncToCurrentAccount() || !syncEnabled) {
    syncDirty = true;
    return;
  }
  syncDirty = true;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(function () {
    syncTimer = null;
    flushServerSync();
  }, SYNC_DELAY_MS);
}
function profileRow(profile, userId, email) {
  return {
    id: userId,
    email: email,
    nickname: profile.nickname ? profile.nickname : null,
    owner_gender:
      profile.ownerGender === "male" ? "male" : "female",
    asset_tier:
      typeof profile.assetTier === "number" ? profile.assetTier : -1,
    owned_costumes: Array.isArray(profile.ownedCostumes)
      ? profile.ownedCostumes.slice()
      : [],
    equipped_costume: profile.equippedCostume || null,
    owned_decorations: Array.isArray(profile.ownedDecorations)
      ? profile.ownedDecorations.slice()
      : [],
    equipped_decoration: profile.equippedDecoration || null,
    nickname_changed_at: profile.nicknameChangedAt
      ? new Date(profile.nicknameChangedAt).toISOString()
      : null,
  };
}
function rankingRow(profile, userId) {
  return {
    user_id: userId,
    nickname: profile.nickname,
    total_sales: Math.max(0, Math.floor(profile.totalSales || 0)),
    best_level: Math.max(1, Math.floor(profile.bestLevel || 1)),
    shops_opened: Math.max(0, Math.floor(rankingMeta.shopsOpened || 0)),
    asset_tier:
      typeof profile.assetTier === "number" ? profile.assetTier : -1,
    owner_gender: profile.ownerGender === "male" ? "male" : "female",
    equipped_costume: profile.equippedCostume || null,
  };
}
async function runServerSync() {
  var sb = getClient();
  if (!sb || !canSyncToCurrentAccount() || !syncEnabled) return false;
  if (!lastProfile && !lastSaveData) return true;
  /* 업로드 도중 계정이 바뀌어도 이전 계정 기록이 새 계정으로
     가지 않게 시작 시점의 계정을 고정하고 단계마다 확인한다. */
  var syncUserId = account.userId;
  var syncEmail = account.email;
  function stillSameAccount() {
    return (
      (account.mode === "linked" || account.mode === "anon") &&
      account.userId === syncUserId &&
      localOwnerUserId === syncUserId
    );
  }
  var profile = cloneJSON(lastProfile);
  var saveData = cloneJSON(lastSaveData);
  if (profile) profile.ownerUserId = syncUserId;
  if (saveData) saveData.ownerUserId = syncUserId;
  try {
    if (saveData) {
      if (!stillSameAccount()) return "retry";
      var saveRes = await sb
        .from("saves")
        .upsert({ user_id: syncUserId, save_data: saveData });
      if (saveRes.error) throw saveRes.error;
    }
    if (profile) {
      if (!stillSameAccount()) return "retry";
      var profRes = await sb
        .from("profiles")
        .upsert(profileRow(profile, syncUserId, syncEmail));
      if (profRes.error) {
        /* 닉네임 unique 충돌: 다른 사장님이 쓰는 이름이면
           프로필/랭킹만 건너뛰고 게임 저장은 이미 끝난 상태다. */
        if (
          profRes.error.code === "23505" &&
          lastNicknameConflict !== profile.nickname
        ) {
          lastNicknameConflict = profile.nickname;
          if (syncErrorListener) syncErrorListener("nickname-duplicate");
        }
        return false;
      }
      if (profile.nickname) {
        if (!stillSameAccount()) return "retry";
        var rankRes = await sb
          .from("rankings")
          .upsert(rankingRow(profile, syncUserId));
        if (rankRes.error) throw rankRes.error;
      }
    }
    return true;
  } catch (e) {
    /* 오프라인 등: 다음 변경/주기 저장 때 다시 시도한다 */
    return false;
  }
}
function flushServerSync() {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (syncInFlight || !syncDirty) return Promise.resolve(false);
  syncDirty = false;
  syncInFlight = true;
  return runServerSync()
    .then(function (ok) {
      syncInFlight = false;
      if (ok === "retry") {
        /* 계정 전환으로 중단된 업로드 뒤에 새 계정 기록이
           쌓였으면 그 기록만 다시 올린다. */
        syncDirty = true;
        if (canSyncToCurrentAccount() && syncEnabled)
          return flushServerSync();
        return false;
      }
      if (!ok) syncDirty = true; /* 실패분은 다음 기회에 재시도 */
      else if (syncDirty) return flushServerSync();
      return ok;
    })
    .catch(function () {
      syncInFlight = false;
      syncDirty = true;
      return false;
    });
}

/* Supabase Auth 오류를 화면에서 한국어로 안내할 수 있는
   이유 코드로 바꾼다. 원문 메시지는 디버깅용으로만 함께 둔다. */
function authErrorResult(error) {
  var status = Number(error && error.status) || 0;
  var code = String((error && error.code) || "").toLowerCase();
  var message = String((error && error.message) || "");
  var lower = message.toLowerCase();
  var reason = "error";
  if (
    code.indexOf("provider_disabled") >= 0 ||
    code.indexOf("unsupported_provider") >= 0 ||
    lower.indexOf("provider is not enabled") >= 0 ||
    lower.indexOf("unsupported provider") >= 0
  ) {
    reason = "provider-disabled";
  } else if (
    code.indexOf("access_denied") >= 0 ||
    lower.indexOf("access denied") >= 0 ||
    lower.indexOf("cancel") >= 0
  ) {
    reason = "cancelled";
  } else if (
    status === 429 ||
    code.indexOf("rate_limit") >= 0 ||
    lower.indexOf("rate limit") >= 0 ||
    lower.indexOf("too many") >= 0 ||
    lower.indexOf("for security purposes") >= 0
  ) {
    reason = "rate-limit";
  } else if (
    code.indexOf("email") >= 0 ||
    lower.indexOf("email") >= 0 ||
    lower.indexOf("sending") >= 0
  ) {
    reason = "send-failed";
  }
  return { ok: false, reason: reason, status: status, message: message };
}

/* 로그인 뒤 돌아올 주소: 지금 게임 주소(origin+pathname)를 우선 쓰고,
   file:// 등에서는 배포 주소 설정을 쓴다. 이 주소가 Supabase
   Authentication → URL Configuration의 Redirect URLs에 등록돼
   있어야 매직 링크·구글 로그인 모두 이 주소로 돌아온다. */
function authRedirectTo() {
  try {
    if (
      typeof window !== "undefined" &&
      window.location &&
      /^https?:$/.test(window.location.protocol)
    ) {
      return window.location.origin + window.location.pathname;
    }
  } catch (e) {}
  return SUPABASE_CONFIG.redirectUrl;
}

/* ── 로그인 병합 판정 ──────────────────────────────────────
   savedAt(저장 시각)만 비교하면 위험하다. 게스트로 오래 플레이한
   기기보다, 다른 브라우저/기기에서 같은 계정으로 먼저 로그인해
   만들어진 "새 게임" 서버 기록의 savedAt이 더 최신일 수 있고,
   그 경우 게스트 진행분이 빈 기록에 덮여 사라진다.
   그래서 진행도 점수를 먼저 비교한다.
   - 한쪽 진행도가 확실히 앞서면 시각과 무관하게 그쪽을 쓴다.
   - 진행도가 비슷하면(같은 계정을 다른 기기에서 이어 플레이한
     경우 등) savedAt이 최신인 쪽을 쓴다.
   - 비어 있거나 깨진 서버 기록(shops 없음 등)은 진행분으로
     치지 않는다.
   점수는 되돌아가지 않는 성장 요소(레벨·메뉴·확장·직원·테이블·
   업그레이드·연 지점 수) 위주로 매기고, 돈은 써서 줄어들 수
   있어 로그 스케일로 작게만 반영한다. */
function finiteNum(v) {
  return typeof v === "number" && isFinite(v) ? v : null;
}
function shopProgressScore(state) {
  if (!state || typeof state !== "object") return null;
  var money = finiteNum(state.money);
  var level = finiteNum(state.level);
  var menuTier = finiteNum(state.menuTier);
  var expansion = finiteNum(state.expansion);
  var capLv = finiteNum(state.capLv);
  var speedLv = finiteNum(state.speedLv);
  var employees = finiteNum(state.employees);
  if (
    money === null || level === null || menuTier === null ||
    expansion === null || capLv === null || speedLv === null ||
    employees === null
  )
    return null; /* game.js normalizeShopState와 같은 필수 필드 기준 */
  var tables = finiteNum(state.unlockedCount);
  return (
    Math.max(0, level - 1) * 10 +
    Math.max(0, menuTier) * 40 +
    Math.max(0, expansion) * 60 +
    Math.max(0, employees) * 30 +
    Math.max(0, (tables === null ? 2 : tables) - 2) * 20 +
    Math.max(0, capLv) * 15 +
    Math.max(0, speedLv) * 15 +
    Math.log10(Math.max(0, money) + 1) * 5
  );
}
function saveProgressScore(save) {
  if (!save || typeof save !== "object") return null;
  var score = null;
  if (save.shops && typeof save.shops === "object") {
    Object.keys(save.shops).forEach(function (id) {
      var s = shopProgressScore(save.shops[id]);
      if (s !== null) score = (score === null ? 0 : score) + s;
    });
    if (score !== null && save.unlockedShops &&
        typeof save.unlockedShops === "object") {
      var opened = Object.keys(save.unlockedShops).filter(function (id) {
        return !!save.unlockedShops[id];
      }).length;
      score += Math.max(0, opened - 1) * 200;
    }
  } else {
    /* v1~v3 옛 저장분: 가게 상태가 최상위에 있다 */
    score = shopProgressScore(save);
  }
  if (score === null) return null;
  var stats = save.profileStats;
  if (stats && typeof stats === "object") {
    var best = finiteNum(stats.bestLevel);
    var sales = finiteNum(stats.totalSales);
    if (best !== null) score += Math.max(0, best - 1) * 5;
    if (sales !== null) score += Math.log10(Math.max(0, sales) + 1) * 10;
  }
  return score;
}
function chooseMergeSave(localSave, serverSave) {
  var localScore = saveProgressScore(localSave);
  var serverScore = saveProgressScore(serverSave);
  var result = {
    useServer: false,
    reason: "local",
    localScore: localScore,
    serverScore: serverScore,
  };
  if (serverScore === null) {
    result.reason = localScore === null ? "both-empty" : "server-empty";
    return result;
  }
  if (localScore === null) {
    result.useServer = true;
    result.reason = "local-empty";
    return result;
  }
  /* 진행도가 확실히 앞선 쪽 우선: 빈/새 기록이 최신이라는
     이유만으로 많이 플레이한 기록을 덮지 못하게 한다. */
  if (localScore >= serverScore + Math.max(80, serverScore * 0.35)) {
    result.reason = "local-progress-ahead";
    return result;
  }
  if (serverScore >= localScore + Math.max(80, localScore * 0.35)) {
    result.useServer = true;
    result.reason = "server-progress-ahead";
    return result;
  }
  var serverAt = finiteNum(serverSave.savedAt) || 0;
  var localAt = finiteNum(localSave.savedAt) || 0;
  result.useServer = serverAt > localAt;
  result.reason = result.useServer ? "server-newer" : "local-newer";
  return result;
}

/* 계정 소유자까지 포함한 로그인 처리 계획.
   - guest-first: 표시 없는/게스트 기록이라 처음 연동 때만 병합
   - same-account: 같은 계정 재로그인이라 기존 진행도 병합
   - other-account: 다른 계정(또는 소유자 충돌) 기록이라 로컬을
     병합·업로드하지 않고 서버 기록만 쓰며, 서버가 비어 있으면
     새 게임으로 시작한다. */
function planAccountMerge(localSave, serverSave, accountUserId) {
  ensureLocalOwnerInitialized();
  var targetUserId =
    typeof accountUserId === "string" && accountUserId
      ? accountUserId
      : account.userId;
  var mode =
    !localOwnerUserId
      ? "guest-first"
      : localOwnerUserId === targetUserId
        ? "same-account"
        : "other-account";
  if (mode === "other-account") {
    var serverScore = saveProgressScore(serverSave);
    return {
      mode: mode,
      localOwnerUserId: localOwnerUserId,
      accountUserId: targetUserId,
      mergeLocal: false,
      allowLocalUpload: false,
      useServer: serverScore !== null,
      useFresh: serverScore === null,
      reason: serverScore === null ? "other-account-fresh" : "other-account-server",
      localScore: saveProgressScore(localSave),
      serverScore: serverScore,
    };
  }
  var choice = chooseMergeSave(localSave, serverSave);
  return {
    mode: mode,
    localOwnerUserId: localOwnerUserId,
    accountUserId: targetUserId,
    mergeLocal: true,
    allowLocalUpload: true,
    useServer: choice.useServer,
    useFresh: false,
    reason: choice.reason,
    localScore: choice.localScore,
    serverScore: choice.serverScore,
  };
}
function stampStoredLocalOwner() {
  [PROFILE_KEY, SAVE_KEY].forEach(function (key) {
    var data = readJSON(key);
    if (data) {
      data.ownerUserId = localOwnerUserId;
      writeRaw(key, JSON.stringify(data));
    }
  });
  if (lastProfile) lastProfile.ownerUserId = localOwnerUserId;
  if (lastSaveData) lastSaveData.ownerUserId = localOwnerUserId;
}
function claimLocalForAccount(userId) {
  ensureLocalOwnerInitialized();
  if (!userId) return false;
  if (localOwnerUserId && localOwnerUserId !== userId) return false;
  localOwnerUserId = userId;
  localOwnerInitialized = true;
  stampStoredLocalOwner();
  return true;
}
function replaceLocalForAccount(userId) {
  if (!userId) return false;
  removeRaw(PROFILE_KEY);
  removeRaw(SAVE_KEY);
  lastProfile = null;
  lastSaveData = null;
  localOwnerUserId = userId;
  localOwnerInitialized = true;
  syncEnabled = false;
  syncDirty = false;
  clearSyncTimer();
  return true;
}
function resetLocalToGuest() {
  removeRaw(PROFILE_KEY);
  removeRaw(SAVE_KEY);
  lastProfile = null;
  lastSaveData = null;
  localOwnerUserId = null;
  localOwnerInitialized = true;
  syncEnabled = false;
  syncDirty = false;
  clearSyncTimer();
}

export var DataStore = {
  normalizeNickname: normalizeNickname,
  validateNicknameFormat: validateNicknameFormat,
  suggestNickname: suggestNickname,
  saveProgressScore: saveProgressScore,
  chooseMergeSave: chooseMergeSave,
  planAccountMerge: planAccountMerge,
  getLocalOwnerUserId: function () {
    return ensureLocalOwnerInitialized();
  },
  claimLocalForAccount: claimLocalForAccount,
  replaceLocalForAccount: replaceLocalForAccount,
  resetLocalToGuest: resetLocalToGuest,

  /* 앱 시작 시 한 번 부른다. 저장된 세션을 복원하고 이후
     로그인/로그아웃 변화를 onAccountChange(event, account)로 알린다.
     event: "INITIAL" | "SIGNED_IN" | "SIGNED_OUT" | 기타 Auth 이벤트.
     연결이 안 되면 게스트 상태로 resolve되어 플레이를 막지 않는다. */
  init: function (onAccountChange, onSyncError) {
    ensureLocalOwnerInitialized();
    accountListener = onAccountChange || null;
    syncErrorListener = onSyncError || null;
    if (initPromise) return initPromise;
    var sb = getClient();
    if (!sb) {
      initPromise = Promise.resolve(DataStore.getAccountState());
      return initPromise;
    }
    sb.auth.onAuthStateChange(function (event, session) {
      var changed = applySession(session);
      if (event === "SIGNED_IN") cleanAuthHash();
      if (changed || event === "SIGNED_IN" || event === "SIGNED_OUT")
        notifyAccount(event);
    });
    initPromise = sb.auth
      .getSession()
      .then(function (res) {
        var session = res && res.data ? res.data.session : null;
        if (session) {
          applySession(session);
          cleanAuthHash();
          notifyAccount("INITIAL");
          return DataStore.getAccountState();
        }
        /* 세션이 없으면 익명 로그인으로 게스트에게도 user_id를 부여한다.
           이렇게 하면 rankings 테이블에 바로 기록을 올릴 수 있다.
           실패해도 게스트 모드로 계속 플레이할 수 있다. */
        return sb.auth.signInAnonymously()
          .then(function (anonRes) {
            var anonSession = anonRes && anonRes.data ? anonRes.data.session : null;
            applySession(anonSession);
            cleanAuthHash();
            notifyAccount("INITIAL");
            return DataStore.getAccountState();
          })
          .catch(function () {
            applySession(null);
            cleanAuthHash();
            notifyAccount("INITIAL");
            return DataStore.getAccountState();
          });
      })
      .catch(function () {
        notifyAccount("INITIAL");
        return DataStore.getAccountState();
      });
    return initPromise;
  },

  getAccountState: function () {
    return {
      mode: account.mode,
      email: account.email,
      userId: account.userId,
      provider: account.provider,
    };
  },

  /* 이메일 연동(보조): 매직 링크가 담긴 인증 메일 발송.
     이미 이메일로 연동한 사용자의 로그인 경로는 유지한다.
     게스트 기록은 같은 브라우저에서 링크를 열 때만 병합 대상이
     되며, 발송 실패 시 로컬 게스트 기록은 건드리지 않는다. */
  requestEmailLink: function (email) {
    var sb = getClient();
    if (!sb) return Promise.resolve({ ok: false, reason: "offline" });
    var redirectTo = authRedirectTo();
    return sb.auth
      .signInWithOtp({
        email: String(email || "").trim(),
        options: { emailRedirectTo: redirectTo, shouldCreateUser: true },
      })
      .then(function (res) {
        if (res && res.error) return authErrorResult(res.error);
        return { ok: true };
      })
      .catch(function () {
        return { ok: false, reason: "offline" };
      });
  },

  /* 구글 계정 연동(메인): game.js가 호출 직전에 현재 게스트
     기록을 로컬에 확정 저장한다. 구글 로그인 화면으로 이동했다가
     게임 주소로 돌아오면 detectSessionInUrl이 세션을 잡고 기존
     로그인 병합 흐름(onAccountChange("SIGNED_IN"))이 이어진다.
     시작 실패·취소 시 로컬 게스트 기록은 건드리지 않는다.
     이메일로 연동해 둔 기존 사용자는 세션이 그대로 유지되며,
     같은 이메일의 구글 계정으로 로그인하면 Supabase가 같은
     사용자로 이어준다(자동 연결은 대시보드 설정에 따름).
     대시보드에서 Google provider가 꺼져 있으면 이동한 화면에서
     오류가 보이므로, 배포 전에 provider 활성화가 필요하다. */
  signInWithGoogle: function () {
    var sb = getClient();
    if (!sb || !sb.auth || typeof sb.auth.signInWithOAuth !== "function")
      return Promise.resolve({ ok: false, reason: "offline" });
    return sb.auth
      .signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: authRedirectTo(),
          /* 계정이 여러 개면 고를 수 있게 매번 계정 선택을 띄운다 */
          queryParams: { prompt: "select_account" },
        },
      })
      .then(function (res) {
        if (res && res.error) return authErrorResult(res.error);
        return { ok: true, url: res && res.data ? res.data.url : null };
      })
      .catch(function () {
        return { ok: false, reason: "offline" };
      });
  },

  /* 명시적 로그아웃: 먼저 현재 계정 기록을 서버에 올릴 기회를
     주고, 로그아웃이 성공하면 이 기기의 활성 기록을 비워 새
     게스트로 분리한다. 계정 기록 자체는 서버에 남아 다시
     연동하면 불러온다. game.js는 SIGNED_OUT을 받아 화면 상태도
     새 게스트로 되돌린다. */
  signOut: async function () {
    var sb = getClient();
    if (!sb) {
      resetLocalToGuest();
      applySession(null);
      notifyAccount("SIGNED_OUT");
      return { ok: true };
    }
    try {
      if (canSyncToCurrentAccount() && syncEnabled) {
        syncDirty = true;
        await flushServerSync();
      }
      var res = await sb.auth.signOut();
      if (res && res.error) return authErrorResult(res.error);
      resetLocalToGuest();
      applySession(null);
      notifyAccount("SIGNED_OUT");
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: "offline" };
    }
  },

  checkNicknameAvailable: checkNicknameAvailable,

  /* 닉네임 설정/변경 규칙 판정 (순수 함수, 단위 확인 가능).
     - 공백, 자음/모음만 있는 이름, 욕설·비속어 포함 이름은 차단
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
    var format = validateNicknameFormat(input && input.name);
    if (!format.ok) return format;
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

  /* ── 프로필 (닉네임·누적 기록·설정) ───────────────────
     검증·정규화는 game.js loadProfile이 하고, 여기서는
     로컬 원본을 읽고 쓰며 서버 동기화를 예약한다. */
  loadProfileData: function () {
    ensureLocalOwnerInitialized();
    var data = readJSON(PROFILE_KEY);
    if (data && !lastProfile) lastProfile = data;
    return data;
  },
  saveProfileData: function (profile) {
    stampLocalOwner(profile);
    lastProfile = profile;
    writeRaw(PROFILE_KEY, JSON.stringify(profile));
    scheduleServerSync();
  },

  /* ── 게임 진행 저장 ────────────────────────────────────
     저장분은 JSON 한 덩어리다. 버전 변환·검증은 game.js
     loadSave가 하고, 여기서는 원본을 주고받는다. */
  loadSaveRaw: function () {
    ensureLocalOwnerInitialized();
    return readRaw(SAVE_KEY);
  },
  saveSaveData: function (data) {
    stampLocalOwner(data);
    lastSaveData = data;
    writeRaw(SAVE_KEY, JSON.stringify(data));
    scheduleServerSync();
  },
  /* 저장분이 깨졌을 때 로컬만 지우는 용도 (서버 기록은 유지) */
  removeSaveData: function () {
    removeRaw(SAVE_KEY);
    lastSaveData = null;
  },
  /* 데이터 초기화: 로컬 + 서버 saves 행 삭제.
     닉네임·랭킹 기록(profiles/rankings)은 남는다.
     새로고침 전에 삭제가 끝나도록 Promise를 돌려준다. */
  clearSaveData: function () {
    removeRaw(SAVE_KEY);
    lastSaveData = null;
    var sb = getClient();
    /* 다른 계정 소유 로컬을 초기화하는 중이면 현재 로그인 계정의
       서버 저장을 지우지 않는다. */
    if (!sb || !canSyncToCurrentAccount()) return Promise.resolve(true);
    var uid = account.userId;
    return sb
      .from("saves")
      .delete()
      .eq("user_id", uid)
      .then(function () {
        return true;
      })
      .catch(function () {
        return false;
      });
  },

  /* 랭킹 행에 함께 올릴 메타(연 가게 수)를 game.js가 알려준다 */
  setRankingMeta: function (meta) {
    if (meta && typeof meta.shopsOpened === "number")
      rankingMeta.shopsOpened = meta.shopsOpened;
  },

  /* 로그인 병합이 끝난 뒤 game.js가 부른다. 그 전에는 서버
     업로드가 막혀 있어 로컬 기록이 서버를 덮지 않는다. */
  enableServerSync: function () {
    /* 병합 뒤 소유자가 현재 계정과 일치할 때만 연다. 서버 조회
       실패나 다른 계정 로컬 상태에서는 호출돼도 업로드되지 않는다. */
    if (!canSyncToCurrentAccount()) {
      syncEnabled = false;
      return false;
    }
    syncEnabled = true;
    if (syncDirty) flushServerSync();
    return true;
  },
  /* 지금 바로 서버 저장 시도 (랭킹 열기 전, 백그라운드 전환 등) */
  flushServerSync: flushServerSync,

  /* 로그인 계정의 서버 기록 조회 (병합용).
     { ok, profileRow, saveData, rankingRow } — 없는 기록은 null. */
  fetchServerData: function () {
    var sb = getClient();
    if (!sb || (account.mode !== "linked" && account.mode !== "anon"))
      return Promise.resolve({ ok: false, reason: "guest" });
    var uid = account.userId;
    return Promise.all([
      sb.from("profiles").select("*").eq("id", uid).maybeSingle(),
      sb.from("saves").select("save_data").eq("user_id", uid).maybeSingle(),
      sb.from("rankings").select("*").eq("user_id", uid).maybeSingle(),
    ])
      .then(function (results) {
        var currentMode = account.mode;
        if ((currentMode !== "linked" && currentMode !== "anon") || account.userId !== uid)
          return { ok: false, reason: "account-changed" };
        var prof = results[0],
          save = results[1],
          rank = results[2];
        if (prof.error || save.error || rank.error)
          return { ok: false, reason: "error" };
        return {
          ok: true,
          userId: uid,
          profileRow: prof.data || null,
          saveData:
            save.data && save.data.save_data ? save.data.save_data : null,
          rankingRow: rank.data || null,
        };
      })
      .catch(function () {
        return { ok: false, reason: "offline" };
      });
  },

  /* ── 전체 랭킹 ─────────────────────────────────────────
     rankings 테이블 조회 (게스트도 읽기 가능). 각 행 모양:
     { nickname, shops(연 가게 수), sales(누적 매출), gender,
       assetTier, costume(착용 중인 마스코트 옷 id) }
     자산 장면은 이 값만으로 보는 사람 기기에서 다시 그린다.
     연결 실패 시 { ok:false, rows:[] }로 안내 표시를 맡긴다. */
  fetchRankings: function () {
    var sb = getClient();
    if (!sb) return Promise.resolve({ ok: false, reason: "offline", rows: [] });
    return sb
      .from("rankings")
      .select(
        "user_id, nickname, shops_opened, total_sales, owner_gender, " +
          "asset_tier, equipped_costume",
      )
      .order("total_sales", { ascending: false })
      .limit(100)
      .then(function (res) {
        if (res && res.error)
          return { ok: false, reason: "error", rows: [] };
        var rows = (res.data || []).map(function (row) {
          return {
            userId: row.user_id || "",
            nickname: row.nickname,
            shops: row.shops_opened,
            sales: row.total_sales,
            gender: row.owner_gender === "male" ? "male" : "female",
            assetTier:
              typeof row.asset_tier === "number" ? row.asset_tier : -1,
            costume: row.equipped_costume || "",
          };
        });
        return { ok: true, rows: rows };
      })
      .catch(function () {
        return { ok: false, reason: "offline", rows: [] };
      });
  },
};
