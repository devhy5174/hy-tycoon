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
     연동 방식은 두 가지다: 이메일 매직 링크(인증 메일 속 링크를
     눌러 게임으로 돌아오는 방식)와 구글 계정(OAuth).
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
  var next = user
    ? {
        mode: "linked",
        email: user.email || null,
        userId: user.id,
        provider: sessionProvider(user),
      }
    : { mode: "guest", email: null, userId: null, provider: null };
  var changed =
    next.mode !== account.mode || next.userId !== account.userId;
  account = next;
  if (changed && next.mode === "linked") {
    /* 병합이 끝날 때까지 서버 업로드를 막는다 (game.js가
       mergeServerData 뒤 enableServerSync()를 부른다) */
    syncEnabled = false;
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

function scheduleServerSync() {
  if (account.mode !== "linked" || !syncEnabled) {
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
function profileRow(profile) {
  return {
    id: account.userId,
    email: account.email,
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
function rankingRow(profile) {
  return {
    user_id: account.userId,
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
  if (!sb || account.mode !== "linked" || !syncEnabled) return false;
  if (!lastProfile && !lastSaveData) return true;
  var profile = cloneJSON(lastProfile);
  var saveData = cloneJSON(lastSaveData);
  try {
    if (saveData) {
      var saveRes = await sb
        .from("saves")
        .upsert({ user_id: account.userId, save_data: saveData });
      if (saveRes.error) throw saveRes.error;
    }
    if (profile) {
      var profRes = await sb.from("profiles").upsert(profileRow(profile));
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
        var rankRes = await sb.from("rankings").upsert(rankingRow(profile));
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

export var DataStore = {
  normalizeNickname: normalizeNickname,
  validateNicknameFormat: validateNicknameFormat,
  suggestNickname: suggestNickname,

  /* 앱 시작 시 한 번 부른다. 저장된 세션을 복원하고 이후
     로그인/로그아웃 변화를 onAccountChange(event, account)로 알린다.
     event: "INITIAL" | "SIGNED_IN" | "SIGNED_OUT" | 기타 Auth 이벤트.
     연결이 안 되면 게스트 상태로 resolve되어 플레이를 막지 않는다. */
  init: function (onAccountChange, onSyncError) {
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
        applySession(res && res.data ? res.data.session : null);
        cleanAuthHash();
        notifyAccount("INITIAL");
        return DataStore.getAccountState();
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

  /* 이메일 연동: 매직 링크가 담긴 인증 메일 발송.
     Supabase 이메일 템플릿에 {{ .ConfirmationURL }} 링크가 있어야
     하며, 링크를 누르면 emailRedirectTo 주소로 돌아와
     detectSessionInUrl이 세션을 잡고 기존 로그인 병합 흐름이
     이어진다. */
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

  /* 구글 계정 연동: 구글 로그인 화면으로 이동했다가 게임 주소로
     돌아온다. 성공하면 detectSessionInUrl이 세션을 잡고 기존
     로그인 병합 흐름(onAccountChange("SIGNED_IN"))이 이어진다.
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

  signOut: function () {
    var sb = getClient();
    if (!sb) return Promise.resolve({ ok: true });
    return sb.auth
      .signOut()
      .then(function () {
        applySession(null);
        notifyAccount("SIGNED_OUT");
        return { ok: true };
      })
      .catch(function () {
        return { ok: false, reason: "offline" };
      });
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
    var data = readJSON(PROFILE_KEY);
    if (data && !lastProfile) lastProfile = data;
    return data;
  },
  saveProfileData: function (profile) {
    lastProfile = profile;
    writeRaw(PROFILE_KEY, JSON.stringify(profile));
    scheduleServerSync();
  },

  /* ── 게임 진행 저장 ────────────────────────────────────
     저장분은 JSON 한 덩어리다. 버전 변환·검증은 game.js
     loadSave가 하고, 여기서는 원본을 주고받는다. */
  loadSaveRaw: function () {
    return readRaw(SAVE_KEY);
  },
  saveSaveData: function (data) {
    lastSaveData = data;
    writeRaw(SAVE_KEY, JSON.stringify(data));
    scheduleServerSync();
  },
  /* 저장분이 깨졌을 때 로컬만 지우는 용도 (서버 기록은 유지) */
  removeSaveData: function () {
    removeRaw(SAVE_KEY);
  },
  /* 데이터 초기화: 로컬 + 서버 saves 행 삭제.
     닉네임·랭킹 기록(profiles/rankings)은 남는다.
     새로고침 전에 삭제가 끝나도록 Promise를 돌려준다. */
  clearSaveData: function () {
    removeRaw(SAVE_KEY);
    lastSaveData = null;
    var sb = getClient();
    if (!sb || account.mode !== "linked") return Promise.resolve(true);
    return sb
      .from("saves")
      .delete()
      .eq("user_id", account.userId)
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
    syncEnabled = true;
    if (syncDirty) flushServerSync();
  },
  /* 지금 바로 서버 저장 시도 (랭킹 열기 전, 백그라운드 전환 등) */
  flushServerSync: flushServerSync,

  /* 로그인 계정의 서버 기록 조회 (병합용).
     { ok, profileRow, saveData, rankingRow } — 없는 기록은 null. */
  fetchServerData: function () {
    var sb = getClient();
    if (!sb || account.mode !== "linked")
      return Promise.resolve({ ok: false, reason: "guest" });
    var uid = account.userId;
    return Promise.all([
      sb.from("profiles").select("*").eq("id", uid).maybeSingle(),
      sb.from("saves").select("save_data").eq("user_id", uid).maybeSingle(),
      sb.from("rankings").select("*").eq("user_id", uid).maybeSingle(),
    ])
      .then(function (results) {
        var prof = results[0],
          save = results[1],
          rank = results[2];
        if (prof.error || save.error || rank.error)
          return { ok: false, reason: "error" };
        return {
          ok: true,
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
        "nickname, shops_opened, total_sales, owner_gender, " +
          "asset_tier, equipped_costume",
      )
      .order("total_sales", { ascending: false })
      .limit(100)
      .then(function (res) {
        if (res && res.error)
          return { ok: false, reason: "error", rows: [] };
        var rows = (res.data || []).map(function (row) {
          return {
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
