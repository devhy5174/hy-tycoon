import { THEMES, themeById, menuTierInfo } from "./data/themes.js";
import {
  BALANCE,
  shopBalance,
  padCostFn,
  menuCostFn,
  expandCostFn,
  shopPriceFor,
  storeStarLevel,
  starAutoBonus,
  autoIncomePerMin,
  autoIncomePerHour,
  deliveryDelaySec,
  deliveryOrderCount,
  deliveryReward,
} from "./data/balance.js"; /* 경제 밸런스 중앙 설정 */
import { DataStore } from "./data/store.js"; /* 저장·랭킹·계정 데이터 계층 */
import { makeFood, makeSideItem, makeCompanionDrink } from "./themes/shapes.js";
import {
  INTRO_BURGER_COUNT,
  introBurgerState,
  introShouldFinish,
  introTypingText,
} from "./design/intro.js"; /* 접속 인트로 타이밍·타이핑 로직 */

("use strict");
window.addEventListener("error", function (e) {
  var b = document.getElementById("errBox");
  b.style.display = "block";
  b.textContent = "오류: " + (e.message || e.type);
});
/* 가게별 진행 상태. 현재 가게는 G에 펼쳐져 있고, 나머지는 여기에 보관된다.
   pendingPassive: 다른 가게에서 플레이하는 동안 쌓인 자동 수익 */
var SHOPS = {};
function freshShopState(theme) {
  return {
    money: shopBalance(theme.id).startMoney,
    level: 1,
    menuTier: 0,
    expansion: 0,
    capLv: 0,
    speedLv: 0,
    employees: 0,
    unlockedCount: 2,
    padPaid: {},
    pendingPassive: 0,
  };
}
/* 지점 잠금 임시 해제 스위치 (기본 false = 원래 해금 조건 적용)
   개발 환경(localhost 또는 file://)에서 주소 뒤에 ?devUnlock=1 을
   붙였을 때만 전 지점이 열린다. 배포 주소에서는 동작하지 않는다.
   DEV로 연 지점은 UNLOCKED_SHOPS에 기록하지 않으므로, 정상 해금과
   구분되고 임시 해제를 끄면 조건 미달성 지점은 다시 잠긴다.
   진행 데이터는 보존되어 조건을 달성하면 그대로 이어진다. */
var DEV_UNLOCK_ALL =
  (location.protocol === "file:" ||
    location.hostname === "localhost" ||
    location.hostname === "127.0.0.1") &&
  /[?&]devUnlock=1(?:&|$)/.test(location.search);
/* 한 번 정상 해금한 지점 기록 (저장 데이터에 함께 보관).
   조건이 바뀌어도 이미 연 지점이 다시 잠기지 않게 한다. */
var UNLOCKED_SHOPS = { burger: true };
function shopStateLike(theme) {
  if (theme.id === G.themeId && G.applied) {
    return {
      level: G.level,
      menuTier: G.menuTier,
      expansion: G.expansion,
      employees: G.employees.length,
      unlockedCount: tableCount(),
    };
  }
  return SHOPS[theme.id] || null;
}
function unlockRequirement(theme) {
  return BALANCE.unlocks[theme.id] || theme.unlock || null;
}
/* 해금 조건 달성 여부 (기록·DEV 우회 제외, 순수 조건만) */
function unlockConditionMet(theme) {
  var u = unlockRequirement(theme);
  if (!u) return true;
  var from = themeById(u.from || u.shop);
  if (!isThemeUnlocked(from)) return false;
  var st = shopStateLike(from);
  if (!st) return false;
  return st.expansion >= u.expansion && st.menuTier >= u.menuTier;
}
function isThemeUnlocked(theme) {
  if (DEV_UNLOCK_ALL) return true; /* 임시 해제 중: 전 지점 개방 (기록 안 함) */
  if (!unlockRequirement(theme)) return true;
  if (UNLOCKED_SHOPS[theme.id]) return true; /* 한 번 연 지점은 다시 안 잠김 */
  if (unlockConditionMet(theme)) {
    UNLOCKED_SHOPS[theme.id] = true; /* 정상 해금 기록 */
    return true;
  }
  return false;
}
/* 실제로 열린 가게 수 (잠긴 테스트 진행분은 세지 않음) */
function openedShopCount() {
  return THEMES.filter(function (theme) {
    return isThemeUnlocked(theme) && (SHOPS[theme.id] || theme.id === G.themeId);
  }).length;
}
/* 잠긴 지점 달성도: 현재값/목표값과 부족한 조건을 한눈에 보여준다 */
function unlockProgress(theme) {
  var u = unlockRequirement(theme);
  if (!u) return null;
  var from = themeById(u.from || u.shop);
  var st = shopStateLike(from) || { expansion: 0, menuTier: 0 };
  var expCur = Math.min(st.expansion, u.expansion);
  var menuCur = Math.min(st.menuTier, u.menuTier);
  var parts = [
    from.name + " 확장 " + expCur + "/" + u.expansion + "차" +
      (st.expansion >= u.expansion ? " ✓" : ""),
    "메뉴 " + menuCur + "/" + u.menuTier + "티어" +
      (st.menuTier >= u.menuTier ? " ✓" : ""),
  ];
  var missing = [];
  if (st.expansion < u.expansion)
    missing.push("확장 " + (u.expansion - st.expansion) + "차 더");
  if (st.menuTier < u.menuTier)
    missing.push("메뉴 " + (u.menuTier - st.menuTier) + "티어 더");
  return {
    from: from,
    text: parts.join(" · "),
    missingText: missing.length ? missing.join(", ") + " 필요해요" : "",
    ratio:
      (expCur / u.expansion + menuCur / u.menuTier) / 2,
  };
}
function unlockDesc(theme) {
  var prog = unlockProgress(theme);
  if (!prog) return "";
  return prog.text + (prog.missingText ? "<br>" + prog.missingText : "");
}
/* 매장 별 단계와 표시 문자열 (★ 채운 별, ☆ 빈 별) */
function shopStar(theme, state) {
  var st = state || shopStateLike(theme);
  if (!st) return 0;
  return storeStarLevel(st, theme.menuTiers.length);
}
function starText(star) {
  var out = "";
  for (var i = 1; i <= 5; i++) out += i <= star ? "★" : "☆";
  return out;
}
function shopPrice(theme, state) {
  return shopPriceFor(theme.id, state, theme.menuTiers.length);
}
/* 자동 수익: 분당 자동 서빙 수 기반 (balance.js 공식, 별 보너스 포함).
   직원 0명이면 0. 직접 플레이 중인 매장에는 지급하지 않는다. */
function passiveRatePerMin(theme, state) {
  return autoIncomePerMin(theme.id, state, theme.menuTiers.length);
}
function passiveRatePerHour(theme, state) {
  return Math.round(autoIncomePerHour(theme.id, state, theme.menuTiers.length));
}

/* ============================================================ 상태 */
var G = {
  started: false,
  applied: false, /* applyShopState로 라이브 상태가 펼쳐졌는지 */
  themeId: "burger",
  theme: THEMES[0],
  money: shopBalance("burger").startMoney,
  price: shopBalance("burger").basePrice,
  menuTier: 0,
  carryCap: 5,
  speedLv: 0,
  capLv: 0,
  level: 1,
  expansion: 0,
  zoomExp: 0,
  expandAnim: null,
  tables: [],
  customers: [],
  employees: [],
  pads: [],
  spawnTimer: 0,
  time: 0,
  objective: "",
  pendingMoney: 0,
  saveTimer: 0,
};
/* ---- 개발용 측정 (밸런스 검증용) ----
   주소 뒤에 ?devMetrics=1 을 붙이면 화면 왼쪽 위에 측정값이 뜬다.
   분당 서빙·수집, 직원별 서빙량, 손님 대기시간, 테이블 회전율,
   업그레이드 구매 간격을 잰다. 일반 플레이에는 영향이 없다. */
var DEV_METRICS =
  (location.protocol === "file:" ||
    location.hostname === "localhost" ||
    location.hostname === "127.0.0.1") &&
  /[?&]devMetrics=1(?:&|$)/.test(location.search);
var metrics = {
  servedAt: [], /* 서빙 시각(초) 최근 60초 */
  collectedAt: [], /* 수집 금액 {t, v} 최근 60초 */
  employeeServed: {}, /* 직원 idx -> 서빙 횟수 */
  waits: [], /* 손님 대기시간(초) 최근 30건 */
  ordersDoneAt: [], /* 주문 완료 시각 최근 60분 (회전율) */
  purchases: [], /* {t, padId} 구매 기록 */
  lastPurchaseT: null,
};
function recordServe(stack) {
  metrics.servedAt.push(G.time);
  G.employees.forEach(function (emp) {
    if (emp.stack === stack)
      metrics.employeeServed[emp.idx] =
        (metrics.employeeServed[emp.idx] || 0) + 1;
  });
}
function recordCollect(value) {
  metrics.collectedAt.push({ t: G.time, v: value });
}
function recordWait(seconds) {
  metrics.waits.push(seconds);
  if (metrics.waits.length > 30) metrics.waits.shift();
  metrics.ordersDoneAt.push(G.time);
}
function recordPurchase(padId) {
  metrics.purchases.push({ t: G.time, padId: padId });
  metrics.lastPurchaseT = G.time;
}
function metricsSnapshot() {
  var now = G.time;
  metrics.servedAt = metrics.servedAt.filter(function (t) { return now - t <= 60; });
  metrics.collectedAt = metrics.collectedAt.filter(function (e) { return now - e.t <= 60; });
  metrics.ordersDoneAt = metrics.ordersDoneAt.filter(function (t) { return now - t <= 3600; });
  var collected = metrics.collectedAt.reduce(function (a, e) { return a + e.v; }, 0);
  var avgWait = metrics.waits.length
    ? metrics.waits.reduce(function (a, v) { return a + v; }, 0) / metrics.waits.length
    : 0;
  var tables = Math.max(1, tableCount());
  var gaps = [];
  for (var i = 1; i < metrics.purchases.length; i++)
    gaps.push(metrics.purchases[i].t - metrics.purchases[i - 1].t);
  return {
    servingsPerMin: metrics.servedAt.length,
    collectedPerMin: collected,
    employeeServed: metrics.employeeServed,
    avgWaitSec: Math.round(avgWait * 10) / 10,
    tableTurnoverPerHour:
      Math.round((metrics.ordersDoneAt.length / tables) * 10) / 10,
    avgPurchaseGapSec: gaps.length
      ? Math.round(gaps.reduce(function (a, v) { return a + v; }, 0) / gaps.length)
      : null,
    purchases: metrics.purchases.length,
  };
}
window.__hyMetrics = metricsSnapshot;
var metricsEl = null;
var metricsTimer = 0;
function updateDevMetrics(dt) {
  if (!DEV_METRICS) return;
  metricsTimer += dt;
  if (metricsTimer < 0.5) return;
  metricsTimer = 0;
  if (!metricsEl) {
    metricsEl = document.createElement("div");
    metricsEl.style.cssText =
      "position:fixed;left:8px;top:8px;z-index:9999;background:rgba(20,16,12,.82);" +
      "color:#ffe9c9;font:12px/1.5 monospace;padding:8px 10px;border-radius:8px;" +
      "pointer-events:none;white-space:pre";
    document.body.appendChild(metricsEl);
  }
  var m = metricsSnapshot();
  metricsEl.textContent =
    "DEV 측정\n분당 서빙 " + m.servingsPerMin + "개 · 수집 " + m.collectedPerMin +
    "\n직원별 서빙 " + JSON.stringify(m.employeeServed) +
    "\n평균 대기 " + m.avgWaitSec + "초 · 회전율 " + m.tableTurnoverPerHour + "/테이블·시간" +
    "\n구매 " + m.purchases + "회 · 평균 간격 " +
    (m.avgPurchaseGapSec === null ? "-" : m.avgPurchaseGapSec + "초");
}

/* 레벨이 오를 때마다 단가가 최소 1씩 오른다 (레벨업 보상) */
function recalcPrice() {
  var base = menuTierInfo(G.theme, G.menuTier).price;
  G.price =
    base +
    Math.floor(
      (G.level - 1) *
        Math.max(BALANCE.levelBonus.minPerLevel, base * BALANCE.levelBonus.rate),
    );
  return G.price;
}
function maxEmployees() {
  return (
    BALANCE.upgradeCaps.employeeBase +
    G.expansion * BALANCE.upgradeCaps.employeePerExpansion
  );
}
/* 매장 확장은 공간(테이블 최대 개수·직원 최대 인원)만 늘리고,
   테이블 자체는 테이블 추가 패드에서 하나씩 따로 산다 */
function maxTables() {
  return (
    BALANCE.upgradeCaps.tableBase +
    G.expansion * BALANCE.upgradeCaps.tablePerExpansion
  );
}
function tableCount() {
  var n = 0;
  G.tables.forEach(function (t) {
    if (t.unlocked) n++;
  });
  return n;
}
/* 다음에 살 테이블 자리: 초기 자리부터, 그다음 확장으로 생긴 자리 순 */
function nextGhostTable() {
  for (var i = 0; i < G.tables.length; i++)
    if (!G.tables[i].unlocked) return G.tables[i];
  return null;
}
/* 직원 적재량: 플레이어 적재량의 절반 (최소 1개) — 적재량 업그레이드와 함께 늘어난다 */
function employeeCap() {
  return Math.max(1, Math.floor(G.carryCap * 0.5));
}
function fmtNum(v) {
  if (v >= 100000000)
    return (v / 100000000).toFixed(1).replace(/\.0$/, "") + "억";
  if (v >= 10000) return (v / 10000).toFixed(1).replace(/\.0$/, "") + "만";
  return String(v);
}
var SQUARE_STEP = 1.35; /* 정사각형 한 변이 확장 1회마다 늘어나는 폭 */
var BASE_W = 13.4,
  BASE_D = 10.6; /* 기본 공간 크기 (주방·패드 위치는 확장해도 그대로) */
var STORE_NW = {
  x: -6.7,
  z: -5.3,
}; /* 북서쪽 모서리 고정: 동쪽·남쪽으로 균형 있게 넓어진다 */
/* 주방 뒤쪽 한 줄 확장(알코브): 요리사가 카운터와 뒤쪽 벽 사이에
   끼지 않게, 주방·사이드 스테이션 뒤 바닥만 북쪽으로 한 줄(0.75)
   넓히고 그 구간의 뒤쪽 벽을 뒤로 물린다. 홀·테이블·패드 좌표와
   매장 확장(동쪽·남쪽)은 그대로라 기존 배치와 충돌하지 않는다. */
var KITCHEN_ALCOVE_DEPTH = 0.75; /* 바닥 한 줄 깊이 */
var KITCHEN_ALCOVE_EAST_X = 2.35; /* 알코브 동쪽 끝(꺾인 벽 중심) */
var KITCHEN_WALL_Z = STORE_NW.z - KITCHEN_ALCOVE_DEPTH - 0.02; /* 주방 뒤쪽 벽 중심 z=-6.07 */
/* 이동 가능 범위. 서쪽 벽(x=-6.72, 안쪽면 -6.58)과 북쪽은 확장과
   무관하게 고정이고, 동쪽(x)·남쪽(zMax)만 확장에 따라 넓어진다.
   서쪽을 -x로 계산하면 확장할수록 서쪽 경계가 벽 밖으로 밀려나
   캐릭터가 서쪽 벽을 통과하므로 xMin을 따로 고정한다. */
var BOUNDS = { xMin: -6.05, x: 6.05, zMin: -4.55, zMax: 4.65 };
var KITCHEN_ZONE = { x1: -5.6, x2: -0.4, z1: -3.7, z2: -2.15 };
var ENTRANCE = { x: 3.9, z: 5.9 };

/* ============================================================ 렌더러/씬 */
var stage = document.getElementById("stage");
var renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
if ("outputColorSpace" in renderer && THREE.SRGBColorSpace)
  renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
stage.appendChild(renderer.domElement);

var scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd8ef);
scene.fog = new THREE.Fog(0x9fd8ef, 34, 60);

var camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
var camTarget = new THREE.Vector3(0, 0, 0.2);
var camGoal = new THREE.Vector3(0, 0, 0.2);
/* 사용자 줌 배율: 1=기본 시야, 0.6=축소, 2.2=확대.
   매장 확장 줌아웃(G.zoomExp) 위에 배율로 곱해져서 기존 동작은 그대로다.
   userZoomTarget을 향해 프레임마다 부드럽게 따라간다. */
var ZOOM_MIN = 0.6,
  ZOOM_MAX = 2.2;
var userZoom = 1;
var userZoomTarget = 1;
function placeCamera() {
  camera.position.set(camTarget.x + 16, 17, camTarget.z + 16);
  camera.lookAt(camTarget.x, 0, camTarget.z);
}
function applyCameraFrustum() {
  var aspect = window.innerWidth / window.innerHeight;
  var halfH =
    (aspect < 0.62 ? 8.6 : aspect < 0.95 ? 7.6 : aspect < 1.45 ? 6.9 : 6.3) +
    Math.min(G.zoomExp, 6) * 0.34;
  halfH /= userZoom;
  camera.left = -halfH * aspect;
  camera.right = halfH * aspect;
  camera.top = halfH;
  camera.bottom = -halfH;
  camera.updateProjectionMatrix();
}
function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  applyCameraFrustum();
}
window.addEventListener("resize", resize);
resize();
placeCamera();

var hemiLight = new THREE.HemisphereLight(0xfff6e0, 0x7fae5a, 0.95);
scene.add(hemiLight);
var sun = new THREE.DirectionalLight(0xfff1d6, 1.9);
sun.position.set(9, 16, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -13;
sun.shadow.camera.right = 13;
sun.shadow.camera.top = 13;
sun.shadow.camera.bottom = -13;
sun.shadow.camera.far = 45;
sun.shadow.bias = -0.0006;
scene.add(sun);
var warm = new THREE.PointLight(0xffb45e, 12, 9, 1.8);
warm.position.set(-3, 2.6, -3.6);
scene.add(warm);

/* 가게 월드(환경·주방·테이블·패드·손님·직원)는 worldGroup 안에 짓는다.
   가게를 전환하면 통째로 걷어내고 새 테마로 다시 짓는다.
   사장 캐릭터·컨페티·하트는 테마와 무관해서 scene에 남는다. */
var worldGroup = new THREE.Group();
scene.add(worldGroup);
function resetWorld() {
  if (worldGroup) {
    scene.remove(worldGroup);
    worldGroup.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      /* 텍스처가 있는 재질(간판·메뉴판·바닥·말풍선 등)은 캐시 재질이 아니라서 함께 정리 */
      if (o.material && o.material.map) {
        o.material.map.dispose();
        o.material.dispose();
      }
    });
  }
  worldGroup = new THREE.Group();
  scene.add(worldGroup);
  G.tables = [];
  G.customers = [];
  G.employees = [];
  G.pads = [];
  G.expandAnim = null;
  G.pendingExpand = null;
  G.pendingMoney = 0;
  tableObstacles = [];
  grillItems = [];
  kitchenFood = [];
  flyPool = [];
  envRefs = null;
  decorAnim = null;
  decorGroup = null;
  menuMesh = null;
  cook = null;
  sideStation = null;
  guideArrow = null;
  guideRing = null;
  bubbleRedraws = [];
  /* 배달원·보상 돈 더미도 월드와 함께 걷어낸다 (돈은 스냅샷에 합산됨) */
  if (typeof deliveryState !== "undefined" && deliveryState) {
    deliveryState.rider = null;
    deliveryState.pile = null;
    deliveryState.timer = deliveryDelaySec(true);
  }
}

/* ============================================================ 헬퍼 */
var matCache = {};
function mat(color, rough) {
  var k = color + "_" + (rough || 0.8);
  if (!matCache[k])
    matCache[k] = new THREE.MeshStandardMaterial({
      color: color,
      roughness: rough || 0.8,
      metalness: 0,
      flatShading: true,
    });
  return matCache[k];
}
function box(parent, w, h, d, x, y, z, color, rough) {
  var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, rough));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function cyl(parent, rt, rb, h, x, y, z, color, seg) {
  var m = new THREE.Mesh(
    new THREE.CylinderGeometry(rt, rb, h, seg || 20),
    mat(color),
  );
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function sph(parent, r, x, y, z, color, sx, sy, sz) {
  var m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat(color));
  m.position.set(x, y, z);
  m.scale.set(sx || 1, sy || 1, sz || 1);
  m.castShadow = true;
  parent.add(m);
  return m;
}
function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
function dist2d(ax, az, bx, bz) {
  var dx = ax - bx,
    dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}
function lerpAngle(a, b, t) {
  var d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* 패드 아이콘: SVG 패스(24x24)를 캔버스에 라인 아이콘으로 그린다 */
var PAD_ICON_PATHS = {
  person:
    "M12 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7 M5 20.5c.7-3.8 3.5-5.7 7-5.7s6.3 1.9 7 5.7",
  box: "M12 3 21 8v8l-9 5-9-5V8z M3 8l9 5 9-5 M12 13v8",
  bolt: "M13 2.5 5 13.5h5.5L9 21.5l8.5-11H12z",
  burger:
    "M5 10a7 5.5 0 0 1 14 0z M4 14c2.7 1.8 5.3-1.8 8 0s5.3-1.8 8 0 M5 17h14v1.5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18.5z",
  pizza:
    "M12 21.5 4.2 8.6a10.5 10.5 0 0 1 15.6 0z M4.2 8.6a10.5 10.5 0 0 1 15.6 0 M9.2 11.4h.01 M13.8 13.6h.01 M11.4 16.4h.01",
  donut: "M12 3a9 9 0 1 0 0 18A9 9 0 0 0 12 3z M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  sushi: "M7 15a5 3 0 0 1 10 0H7z M7 15h10v1.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 16.5V15z M9 10c0-1.8 1.3-3 3-3s3 1.2 3 3",
  ramen: "M5 13h14 M5 13c0 3.5 3.1 6 7 6s7-2.5 7-6 M8 10c0-1.5 1-2.5 2-2.5 M12 10c0-1.5 1-2.5 2-2.5",
  cake: "M12 3c-1.5 0-3 1-3 2.5V7H6a2 2 0 0 0-2 2v9h16V9a2 2 0 0 0-2-2h-3V5.5C15 4 13.5 3 12 3z M4 14h16 M9 7h6",
  icecream: "M7 10a5 5 0 0 1 10 0 M6.5 10.5h11L12 21z M9 14.5h6",
  bungeoppang: "M4 12c2.5-3.5 6-5.5 9.5-5.5 3 0 5.5 2 7.5 5.5-2 3.5-4.5 5.5-7.5 5.5C10 17.5 6.5 15.5 4 12z M4 12 2 8.5 M4 12l-2 3.5 M16.5 10.5h.01",
  table: "M3 8h18 M6 8v12 M18 8v12 M6 14.5h12",
  house: "M4 11.5 12 4l8 7.5 M6.5 9.8V20h11V9.8 M10.2 20v-4.8h3.6V20",
};
function drawPadIcon(ctx, icon, cx, cy, size, color, lineWidth) {
  var d = PAD_ICON_PATHS[icon];
  if (!d) return;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth || 2.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(new Path2D(d));
  ctx.restore();
}
/* 바닥 패드 중앙에 크게 그려진 아이콘 (패드 표면 데칼) */
function makePadIconMesh(icon) {
  var cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  var ctx = cv.getContext("2d");
  /* 어두운 그림자를 살짝 깔아 어떤 패드 색 위에서도 또렷하게 */
  drawPadIcon(ctx, icon, 128, 135, 198, "rgba(43,26,14,.5)", 3.6);
  drawPadIcon(ctx, icon, 128, 128, 198, "#fffbf0", 3.0);
  var tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  var mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.26, 1.26),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z =
    Math.PI / 4; /* 아이소메트릭 화면에서 아이콘이 똑바로 서게 */
  mesh.position.y = 0.145; /* 진행 채움(윗면 0.13) 위에 얹혀 항상 보인다 */
  mesh.renderOrder = 3;
  return mesh;
}

/* 말풍선 공통 스타일: 크림 배경 + 진한 테두리 + 아래 꼬리,
   제목은 진한 굵은 글씨, 설명은 기본 굵기의 작은 글씨 */
var BUBBLE_BG = "#fffbf0",
  BUBBLE_LINE = "#3a2417",
  BUBBLE_TITLE = "#241207",
  BUBBLE_DESC = "#654628";
var bubbleRedraws = [];
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(function () {
    bubbleRedraws.forEach(function (f) {
      f();
    });
  });
}
function bubbleBox(ctx, x, y, w, h, fill) {
  ctx.save();
  ctx.shadowColor = "rgba(58,36,23,.35)";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 7;
  rr(ctx, x, y, w, h, 36);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 36);
  ctx.lineWidth = 9;
  ctx.strokeStyle = BUBBLE_LINE;
  ctx.stroke();
  var cx = x + w / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 21, y + h - 4);
  ctx.lineTo(cx + 21, y + h - 4);
  ctx.lineTo(cx, y + h + 34);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = BUBBLE_LINE;
  ctx.stroke();
  /* 꼬리 위쪽 테두리 선을 배경색으로 덮어 말풍선이 한 덩어리로 보이게 */
  ctx.beginPath();
  ctx.moveTo(cx - 17, y + h - 6);
  ctx.lineTo(cx + 17, y + h - 6);
  ctx.lineWidth = 10;
  ctx.strokeStyle = fill;
  ctx.stroke();
}

/* 텍스트 스프라이트 (패드 라벨 등): 제목 + 간단 설명 + 가격 */
function makeLabel(scaleX, scaleY) {
  var cv = document.createElement("canvas");
  cv.width = 448;
  cv.height = 256;
  var ctx = cv.getContext("2d");
  var tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  var sp = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      depthWrite: false,
      depthTest: false,
      transparent: true,
    }),
  );
  sp.scale.set(scaleX || 1.95, scaleY || 1.11, 1);
  sp.renderOrder = 5;
  var last = null;
  function draw(title, desc, price, done) {
    last = [title, desc, price, done];
    ctx.clearRect(0, 0, 448, 256);
    var lines = 1 + (desc ? 1 : 0) + (price ? 1 : 0);
    var boxY = lines === 3 ? 14 : lines === 2 ? 38 : 64;
    var boxH = lines === 3 ? 186 : lines === 2 ? 152 : 118;
    bubbleBox(ctx, 44, boxY, 360, boxH, done ? "#58b368" : BUBBLE_BG);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    function fitFont(text, weight, size, minSize, extra) {
      var sz = size;
      ctx.font =
        weight +
        " " +
        sz +
        "px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      while (sz > minSize && ctx.measureText(text).width + (extra || 0) > 332) {
        sz -= 2;
        ctx.font =
          weight +
          " " +
          sz +
          "px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      }
      return sz;
    }
    var titleY = boxY + (lines === 1 ? boxH / 2 : 50);
    ctx.fillStyle = done ? "#ffffff" : BUBBLE_TITLE;
    fitFont(title, 800, 57, 34);
    ctx.fillText(title, 224, titleY);
    var y = titleY + 54;
    if (desc) {
      ctx.fillStyle = done ? "#eaffea" : BUBBLE_DESC;
      fitFont(desc, 400, 36, 26);
      ctx.fillText(desc, 224, y);
      y += 52;
    }
    if (price) {
      fitFont(price, 800, 47, 30, 58);
      var w = ctx.measureText(price).width;
      var cx = 224 - w / 2 - 29;
      ctx.beginPath();
      ctx.arc(cx, y - 2, 18, 0, Math.PI * 2);
      ctx.fillStyle = "#f5b81e";
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#8a5c00";
      ctx.stroke();
      ctx.fillStyle = done ? "#ffffff" : "#a86a04";
      ctx.textAlign = "left";
      ctx.fillText(price, cx + 29, y);
    }
    tex.needsUpdate = true;
  }
  bubbleRedraws.push(function () {
    if (last) draw(last[0], last[1], last[2], last[3]);
  });
  return { sprite: sp, draw: draw };
}

/* 주문 말풍선 */
function makeBubble() {
  var cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 176;
  var ctx = cv.getContext("2d");
  var tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  var sp = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      depthWrite: false,
      transparent: true,
    }),
  );
  sp.scale.set(1.25, 0.86, 1);
  sp.renderOrder = 6;
  var lastBubble = null;
  /* opts.deliveryRatio(0~1)가 있으면 배달 주문 말풍선: 손님 주문과 같은
     아이콘×개수에 "배달" 배지와 남은 시간 게이지를 얹는다. */
  function draw(n, happy, opts) {
    lastBubble = [n, happy, opts || null];
    ctx.clearRect(0, 0, 256, 176);
    /* 말풍선 너비를 내용 길이에 맞춘다: 아이콘 왼쪽 끝~"×개수" 오른쪽 끝
       + 앞뒤 패딩 14px. 개수가 늘면 그만큼만 넓어진다. */
    var iconLeft = {
      iceCreamCone: 60, bungeoppang: 42, cakePlate: 54, ramenBowl: 52,
      sushiTray: 54, donut: 58, pizzaBox: 54,
    }[G.theme.stackShape];
    if (iconLeft === undefined) iconLeft = 56; /* 버거 */
    ctx.font = "800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
    var contentLeft = happy ? 70 : iconLeft;
    var contentRight = happy ? 186 : 140 + ctx.measureText("×" + n).width;
    var boxPad = 14;
    var boxX = contentLeft - boxPad;
    var boxW = contentRight - contentLeft + boxPad * 2;
    /* 두 자리 개수 등으로 캔버스 가장자리에 닿으면 내용째로 살짝 민다 */
    var shiftX = 0;
    if (boxX < 8) shiftX = 8 - boxX;
    if (boxX + boxW > 248) shiftX = 248 - (boxX + boxW);
    ctx.save();
    ctx.translate(shiftX, 0);
    bubbleBox(ctx, boxX, 12, boxW, 118, BUBBLE_BG);
    if (happy) {
      ctx.fillStyle = "#e33e2b";
      ctx.beginPath();
      ctx.moveTo(128, 108);
      ctx.bezierCurveTo(70, 66, 88, 26, 112, 40);
      ctx.bezierCurveTo(122, 46, 128, 54, 128, 60);
      ctx.bezierCurveTo(128, 54, 134, 46, 144, 40);
      ctx.bezierCurveTo(168, 26, 186, 66, 128, 108);
      ctx.fill();
    } else if (G.theme.stackShape === "iceCreamCone") {
      /* 아이스크림 아이콘 — 콘 + 티어별 스쿱 */
      var scoopC = ["#fff3d6","#ff9eb5","#6b4226","#9fe8c9","#ffd23e","#ffc93e","#fff3c4"][Math.min(G.menuTier,6)];
      ctx.fillStyle = "#d99a4e";
      ctx.beginPath(); ctx.moveTo(62, 74); ctx.lineTo(118, 74); ctx.lineTo(90, 118); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = "#3a2417"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(72, 88); ctx.lineTo(108, 88); ctx.moveTo(80, 102); ctx.lineTo(100, 102); ctx.stroke();
      if (G.menuTier === 4) {
        ctx.fillStyle = "#ff9eb5"; ctx.beginPath(); ctx.arc(90, 66, 27, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffd23e"; ctx.beginPath(); ctx.arc(90, 48, 22, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#9fe8c9"; ctx.beginPath(); ctx.arc(90, 33, 17, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = scoopC; ctx.beginPath(); ctx.arc(90, 58, 30, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 4; ctx.strokeStyle = "#3a2417"; ctx.stroke();
        ctx.fillStyle = "#e33e2b"; ctx.beginPath(); ctx.arc(90, 32, 8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = BUBBLE_TITLE; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.font = "800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×" + n, 140, 74);
    } else if (G.theme.stackShape === "bungeoppang") {
      /* 붕어빵 아이콘 — 봉투 + 크림 얹힌 붕어 */
      var creamC = ["#7a2e3a","#fff3d6","#4a2912","#ff8c42","#c22e1f","#ffc93e","#ff9eb5"][Math.min(G.menuTier,6)];
      ctx.fillStyle = "#f7e8c9"; rr(ctx, 58, 78, 64, 42, 6); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = "#3a2417"; ctx.stroke();
      ctx.fillStyle = "#14555a"; rr(ctx, 58, 78, 64, 10, 5); ctx.fill();
      ctx.fillStyle = "#e8a94e";
      ctx.beginPath(); ctx.ellipse(92, 60, 34, 22, -0.08, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = "#3a2417"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(60, 60); ctx.lineTo(42, 44); ctx.lineTo(44, 76); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = creamC;
      ctx.beginPath(); ctx.ellipse(92, 50, 30, 14, -0.08, Math.PI, 0); ctx.fill();
      var sprB = ["#e33e2b","#58b368","#4aa3df","#ffd23e","#ff6b8a"];
      [[76,44],[92,40],[108,46],[84,52],[100,54]].forEach(function(p,i){
        ctx.fillStyle = sprB[i % sprB.length];
        ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(i * 0.8);
        ctx.beginPath(); ctx.ellipse(0, 0, 6, 2.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      });
      ctx.fillStyle = "#3a2417"; ctx.beginPath(); ctx.arc(112, 62, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = BUBBLE_TITLE; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.font = "800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×" + n, 140, 74);
    } else if (G.theme.stackShape === "cakePlate") {
      /* 케이크 아이콘 — 접시 + 조각 케이크 + 토핑 */
      var cakeC = ["#fce4ec","#8b4513","#fff3c4","#c5e8b0","#ffc9d6","#ffd23e","#fff3c4"][Math.min(G.menuTier,6)];
      var tpC   = ["#e33e5a","#3b2412","#ffa62b","#58b368","#ff6b8a","#ffffff","#e33e2b"][Math.min(G.menuTier,6)];
      /* 접시 */
      ctx.fillStyle="#ffeef5"; ctx.beginPath(); ctx.ellipse(90,82,36,20,0,0,Math.PI*2); ctx.fill();
      ctx.lineWidth=4; ctx.strokeStyle="#3a2417"; ctx.stroke();
      /* 케이크 조각 (부채꼴) */
      ctx.fillStyle=cakeC;
      ctx.beginPath(); ctx.moveTo(90,82); ctx.arc(90,82,28,-0.6,0.6); ctx.closePath(); ctx.fill();
      ctx.lineWidth=3; ctx.strokeStyle="#3a2417"; ctx.stroke();
      /* 크림 층 */
      ctx.fillStyle="#ffffff"; ctx.lineWidth=2;
      ctx.beginPath(); ctx.moveTo(90+28*Math.cos(-0.6),82+28*Math.sin(-0.6));
      ctx.arc(90,82,22,-0.6,0.6); ctx.stroke();
      /* 토핑 */
      ctx.fillStyle=tpC; ctx.beginPath(); ctx.arc(90+22*Math.cos(0),82+22*Math.sin(0)-4,7,0,Math.PI*2); ctx.fill();
      ctx.fillStyle=BUBBLE_TITLE; ctx.textAlign="left"; ctx.textBaseline="middle";
      ctx.font="800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×"+n, 140, 74);
    } else if (G.theme.stackShape === "ramenBowl") {
      /* 라멘 아이콘 — 그릇 + 국물 + 면 */
      var soupC = ["#8a5a2b","#d9a441","#f3e5c3","#c22e1f","#6b4a2f","#ffc93e","#ffd23e"][Math.min(G.menuTier,6)];
      var bowlC = ["#2e4a6b","#2e4a6b","#c22e1f","#1e2b26","#3b2f4a","#ffc93e","#fff3c4"][Math.min(G.menuTier,6)];
      /* 그릇 몸통 */
      ctx.fillStyle = bowlC;
      ctx.beginPath(); ctx.ellipse(90,82,36,20,0,0,Math.PI); ctx.closePath(); ctx.fill();
      ctx.lineWidth=4; ctx.strokeStyle="#3a2417"; ctx.stroke();
      /* 테두리 */
      ctx.fillStyle="#ffffff";
      ctx.beginPath(); ctx.ellipse(90,62,38,8,0,Math.PI,0); ctx.fill();
      ctx.lineWidth=3; ctx.strokeStyle="#3a2417"; ctx.stroke();
      /* 국물 + 면 */
      ctx.fillStyle=soupC;
      ctx.beginPath(); ctx.ellipse(90,62,34,6,0,Math.PI,0); ctx.fill();
      ctx.fillStyle="#f7d774";
      ctx.beginPath(); ctx.ellipse(84,60,16,5,0.3,Math.PI,0); ctx.fill();
      ctx.fillStyle=BUBBLE_TITLE;
      ctx.textAlign="left"; ctx.textBaseline="middle";
      ctx.font="800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×"+n, 140, 74);
    } else if (G.theme.stackShape === "sushiTray") {
      /* 스시 아이콘 — 흰 밥 위에 티어별 네타 */
      var sushiC = ["#ff9e7a","#e33e5a","#ffb3a0","#8a5a3b","#ffa62b","#ffc93e","#ffd23e"][Math.min(G.menuTier,6)];
      ctx.fillStyle = "#f8f8f8"; /* 밥 */
      ctx.beginPath(); ctx.ellipse(90, 80, 36, 22, 0, 0, Math.PI*2); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = "#3a2417"; ctx.stroke();
      ctx.fillStyle = sushiC; /* 네타 */
      ctx.beginPath(); ctx.ellipse(90, 63, 32, 14, 0, 0, Math.PI*2); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = "#3a2417"; ctx.stroke();
      ctx.fillStyle = BUBBLE_TITLE;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.font = "800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×" + n, 140, 74);
    } else if (G.theme.stackShape === "donut") {
      /* 도넛 아이콘 */
      var frostC = ["#ffd23e","#ff9eb5","#4a2912","#ff6b8a","#c77dff","#ffc93e","#ffd23e"][Math.min(G.menuTier,6)];
      ctx.fillStyle = "#f5c27a";
      ctx.beginPath(); ctx.arc(92, 74, 34, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = "#3a2417"; ctx.stroke();
      ctx.fillStyle = frostC;
      ctx.beginPath(); ctx.arc(92, 74, 25, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = BUBBLE_BG;
      ctx.beginPath(); ctx.arc(92, 74, 12, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = "#3a2417"; ctx.stroke();
      ctx.fillStyle = BUBBLE_TITLE;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.font = "800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×" + n, 140, 74);
    } else if (G.theme.stackShape === "pizzaBox") {
      /* 피자 아이콘 */
      ctx.fillStyle = "#e8a94e";
      ctx.beginPath();
      ctx.arc(92, 74, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      ctx.fillStyle = G.menuTier >= 5 ? "#ffc93e" : "#ffd23e";
      ctx.beginPath();
      ctx.arc(92, 74, 29, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c22e1f";
      [
        [78, 60],
        [104, 66],
        [88, 88],
      ].forEach(function (p) {
        ctx.beginPath();
        ctx.arc(p[0], p[1], 8, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = "#3e9e5f";
      [
        [98, 50],
        [72, 82],
      ].forEach(function (p) {
        ctx.beginPath();
        ctx.ellipse(p[0], p[1], 7, 4.5, 0.6, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = BUBBLE_TITLE;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = "800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×" + n, 140, 74);
    } else {
      /* 버거 아이콘 */
      ctx.fillStyle =
        G.menuTier >= 6 ? "#ffc93e" : G.menuTier >= 5 ? "#8a5a3b" : "#f0a94e";
      ctx.beginPath();
      ctx.arc(92, 72, 34, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      ctx.fillStyle = "#58b368";
      rr(ctx, 56, 74, 72, 11, 5);
      ctx.fill();
      ctx.fillStyle = "#7a4322";
      rr(ctx, 58, 86, 68, 12, 6);
      ctx.fill();
      ctx.fillStyle = "#f0a94e";
      rr(ctx, 58, 99, 68, 13, 6);
      ctx.fill();
      ctx.fillStyle = BUBBLE_TITLE;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = "800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×" + n, 140, 74);
    }
    if (opts && typeof opts.deliveryRatio === "number" && !happy) {
      /* 배달 배지 (왼쪽 위) */
      ctx.fillStyle = "#2ec4b6";
      rr(ctx, boxX + 10, 20, 62, 34, 17);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = BUBBLE_LINE;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "800 24px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("배달", boxX + 41, 38);
      /* 남은 시간 게이지 (말풍선 아래쪽, 얼마 안 남으면 빨갛게) */
      var ratio = clamp(opts.deliveryRatio, 0, 1);
      var gaugeX = boxX + 18;
      var gaugeW = boxW - 36;
      ctx.fillStyle = "rgba(58,36,23,.16)";
      rr(ctx, gaugeX, 108, gaugeW, 13, 6);
      ctx.fill();
      if (ratio > 0) {
        ctx.fillStyle = ratio < 0.25 ? "#e33e2b" : "#58b368";
        rr(ctx, gaugeX, 108, Math.max(13, gaugeW * ratio), 13, 6);
        ctx.fill();
      }
    }
    ctx.restore();
    tex.needsUpdate = true;
  }
  /* 기다림 말풍선: 주문 말풍선과 같은 크림 배경·테두리·꼬리, 가운데 이모티콘 표정만 크게 */
  function drawWait(text) {
    lastBubble = ["wait", text];
    ctx.clearRect(0, 0, 256, 176);
    ctx.fillStyle = BUBBLE_TITLE;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    var sz = 76;
    ctx.font =
      "800 " + sz + "px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
    while (sz > 40 && ctx.measureText(text).width > 150) {
      sz -= 4;
      ctx.font =
        "800 " + sz + "px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
    }
    /* 주문 말풍선과 같은 기준으로 표정 너비 + 앞뒤 패딩만큼만 */
    var waitW = ctx.measureText(text).width + 28;
    bubbleBox(ctx, 128 - waitW / 2, 12, waitW, 118, BUBBLE_BG);
    ctx.fillStyle = BUBBLE_TITLE;
    ctx.fillText(text, 128, 74);
    tex.needsUpdate = true;
  }
  bubbleRedraws.push(function () {
    if (!lastBubble) return;
    if (lastBubble[0] === "wait") drawWait(lastBubble[1]);
    else draw(lastBubble[0], lastBubble[1], lastBubble[2]);
  });
  return { sprite: sp, draw: draw, drawWait: drawWait };
}

/* 손님 기다림 말풍선: 문구 없이 곤란하고 화난 이모티콘 표정만, 순수 연출(페널티 없음) */
function pickWaitPhrase(prev) {
  var phrases = ["😤", "🙄", "😑", "💢", "⏳"];
  var pick = phrases[Math.floor(Math.random() * phrases.length)];
  if (pick === prev && phrases.length > 1)
    pick = phrases[(phrases.indexOf(pick) + 1) % phrases.length];
  return pick;
}

/* ============================================================ 음식/돈 모델 */
/* makeFood / makeSideItem / 버거·피자 도형 → js/themes/shapes.js */
function makeMoneyBundle() {
  var g = new THREE.Group();
  box(g, 0.44, 0.13, 0.27, 0, 0.065, 0, 0x2e9e4f);
  box(g, 0.13, 0.145, 0.285, 0, 0.065, 0, 0xffd23e);
  cyl(g, 0.07, 0.07, 0.02, 0.13, 0.135, 0, 0x57c878, 14);
  return g;
}
/* 적재 스택: 사장은 머리 위, 직원은 앞쪽 쟁반 위에 쌓는다.
   opts.tray=true면 쟁반 모형까지 함께 만들고, opts.char는
   날아가는 음식의 도착/출발 지점(anchorWorld) 계산에 쓴다. */
function makeStack(parent, max, opts) {
  opts = opts || {};
  var tray = !!opts.tray;
  /* 스택 기준점(캐릭터 로컬 좌표): 머리 위 vs 쟁반 위 */
  var anchor = tray
    ? { x: 0, y: 1.06, z: 0.58 }
    : { x: 0, y: 1.98, z: 0 };
  var baseScale = tray ? 0.9 : 1;
  var group = new THREE.Group();
  group.position.set(anchor.x, anchor.y, anchor.z);
  parent.add(group);
  if (tray) {
    /* 타원 쟁반: 나무 테두리 + 크림색 안쪽, 손이 닿는 아래쪽은 살짝 두껍게 */
    var trayBase = cyl(group, 0.47, 0.42, 0.045, 0, -0.035, 0, 0x8a5a3b, 28);
    trayBase.scale.z = 0.84;
    var trayInner = cyl(group, 0.425, 0.425, 0.02, 0, -0.012, 0, 0xfff3d6, 28);
    trayInner.scale.z = 0.84;
    var trayRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.455, 0.022, 10, 36),
      mat(0x6e4526),
    );
    trayRim.position.y = -0.012;
    trayRim.rotation.x = Math.PI / 2;
    trayRim.scale.y = 0.84;
    trayRim.castShadow = true;
    group.add(trayRim);
  }
  var items = [],
    pops = [];
  function spacingFor(n) {
    var baseSpacing = G.theme.stackSpacing || 0.215;
    if (tray) {
      /* 쟁반 탑이 얼굴을 가리지 않게 8개부터 간격을 좁힌다 */
      return n > 8 ? Math.max(0.085, Math.min(baseSpacing, 1.55 / (n - 1))) : baseSpacing;
    }
    /* 많이 쌓일수록 간격을 좁혀 탑이 화면 밖으로 나가지 않게 */
    return n > 12 ? Math.max(0.09, (baseSpacing / 0.215) * 2.7 / n) : baseSpacing;
  }
  function addItem(i) {
    var holder = new THREE.Group();
    var food = makeFood(G.theme, G.menuTier);
    holder.add(food);
    var side = makeSideItem(G.theme);
    side.visible = false;
    holder.add(side);
    holder.position.y = i * (G.theme.stackSpacing || 0.215);
    holder.rotation.y = i * (tray ? 0.16 : 0.4);
    holder.scale.set(baseScale, baseScale, baseScale);
    holder.visible = false;
    group.add(holder);
    items.push({ holder: holder, food: food, side: side });
    pops.push(0);
  }
  for (var i = 0; i < max; i++) addItem(i);
  var stack = {
    group: group,
    count: 0,
    items: items,
    tray: tray,
    anchor: anchor,
    /* idx번째 음식이 놓이는 월드 좌표 (날아가는 음식 도착/출발점).
       쟁반은 캐릭터 앞쪽이라 바라보는 방향까지 반영한다. */
    anchorWorld: function (idx) {
      var spacing = spacingFor(Math.max(this.count, idx + 1));
      var localY = anchor.y + idx * spacing;
      var c = opts.char;
      if (!c) return new THREE.Vector3(anchor.x, localY, anchor.z);
      var p = c.group.position;
      var cos = Math.cos(c.facing),
        sin = Math.sin(c.facing);
      return new THREE.Vector3(
        p.x + anchor.x * cos + anchor.z * sin,
        localY,
        p.z - anchor.x * sin + anchor.z * cos,
      );
    },
    ensure: function (n) {
      while (items.length < n) addItem(items.length);
    },
    setCount: function (n, popIndex) {
      this.ensure(n);
      this.count = n;
      var spacing = spacingFor(n);
      for (var i = 0; i < items.length; i++) {
        items[i].holder.position.y = i * spacing;
        items[i].holder.visible = i < n;
        var isSide = G.menuTier >= 1 && i % 2 === 1;
        items[i].food.visible = !isSide;
        items[i].side.visible = isSide;
      }
      if (popIndex !== undefined && popIndex >= 0 && popIndex < items.length)
        pops[popIndex] = 1;
    },
    setTier: function (tier) {
      for (var i = 0; i < items.length; i++) {
        var wasVisible = items[i].food.visible;
        items[i].holder.remove(items[i].food);
        items[i].food.traverse(function (o) {
          if (o.geometry) o.geometry.dispose();
        });
        items[i].food = makeFood(G.theme, tier);
        items[i].food.visible = wasVisible;
        items[i].holder.add(items[i].food);
      }
      this.setCount(this.count);
    },
    refresh: function () {
      this.setCount(this.count);
    },
    update: function (dt, phase, moving) {
      /* 쟁반은 손으로 받치고 있어 머리 위 탑보다 흔들림을 작게 */
      var sway = tray ? 0.45 : 1;
      group.rotation.z =
        (moving ? Math.sin(phase) * 0.055 : Math.sin(G.time * 1.6) * 0.012) *
        sway;
      group.rotation.x = moving ? Math.cos(phase * 0.5) * 0.03 * sway : 0;
      for (var i = 0; i < items.length; i++) {
        if (pops[i] > 0) {
          pops[i] = Math.max(0, pops[i] - dt * 5);
          var s = 1 + Math.sin(pops[i] * Math.PI) * 0.28;
          items[i].holder.scale.set(
            s * baseScale,
            (2 - s > 0.6 ? 1 - (s - 1) * 0.6 : 0.6) * baseScale,
            s * baseScale,
          );
        } else items[i].holder.scale.set(baseScale, baseScale, baseScale);
      }
    },
  };
  return stack;
}

/* 등 뒤 돈 스택 */
function makeMoneyStack(parent, countFn) {
  var group = new THREE.Group();
  group.position.set(0, 0.95, -0.42);
  group.rotation.x = -0.1;
  parent.add(group);
  var bundles = [];
  for (var i = 0; i < 12; i++) {
    var b = makeMoneyBundle();
    b.position.y = i * 0.135;
    b.rotation.y = i % 2 ? 0.06 : -0.06;
    b.visible = false;
    group.add(b);
    bundles.push(b);
  }
  return {
    group: group,
    update: function () {
      var n = clamp(countFn ? countFn() : Math.round(G.money / 10), 0, 12);
      for (var i = 0; i < bundles.length; i++) bundles[i].visible = i < n;
      group.rotation.z = Math.sin(G.time * 2.1) * 0.02;
    },
  };
}

/* ============================================================ 캐릭터 */
/* 디자인: 둥글고 통통한 몸매, 큰 머리, 점 눈, 볼터치, 짧은 팔.
   사장(일할 때): 남색 배색 흰 티셔츠 + HY TYCOON 로고 + 빨간 허리 앞치마.
     여자 = 귀 뒤에서 어깨를 넘어 가슴 앞으로 내려오는 양갈래 땋은 머리.
   직원: 흰 줄무늬 반팔 셔츠 + 가슴 포켓 음식 아이콘 + 허리 앞치마 리본.
     디자인은 공통, 색만 테마별로 다르다. */
var SKIN = [0xffd9b3, 0xf2c094, 0xc98a5e, 0x8a5a3b];
var STAFF_STYLE = {
  burger:  { stripe: 0xe33e2b, apron: 0xe33e2b, hat: 0x35507a, icon: "burger" },
  pizza:   { stripe: 0x3e9e5f, apron: 0x3e9e5f, hat: 0xc22e1f, icon: "pizza" },
  donut:   { stripe: 0xa855f7, apron: 0xc77dff, hat: 0x7c3aed, icon: "donut" },
  sushi:   { stripe: 0x2e4a6b, apron: 0x2e4a6b, hat: 0x1e2b40, icon: "sushi" },
  ramen:   { stripe: 0x2e2e2e, apron: 0xc22e1f, hat: 0x1e1e1e, icon: "ramen" },
  dessert: { stripe: 0xe85d75, apron: 0xf06a8a, hat: 0xe85d75, icon: "cake" },
  icecream: { stripe: 0x1fa89a, apron: 0x63d6c5, hat: 0x1fa89a, icon: "icecream" },
  bungeoppang: { stripe: 0xd9822b, apron: 0x14555a, hat: 0xd9822b, icon: "bungeoppang" },
};
function shinyMat(color, rough, metal) {
  /* 환경맵이 없어 metalness가 높으면 금색은 탁하고 검은 차는 실루엣처럼
     어둡게 보인다. 금속감은 낮게 캡을 씌우고 색 자체를 살짝 발광시켜
     작은 화면에서도 차체 색과 형태가 읽히게 한다. */
  var m = metal === undefined ? 0.55 : metal;
  return new THREE.MeshStandardMaterial({
    color: color,
    roughness: Math.max(rough === undefined ? 0.35 : rough, 0.28),
    metalness: Math.min(m * 0.4, 0.3),
    emissive: color,
    emissiveIntensity: 0.16,
  });
}
var _logoTex = null;
function logoTexture() {
  if (_logoTex) return _logoTex;
  var cv = document.createElement("canvas");
  cv.width = 512;
  cv.height = 288;
  var ctx = cv.getContext("2d");
  ctx.clearRect(0, 0, 512, 288);
  /* 왕관 아이콘 */
  ctx.fillStyle = "#ffd23e";
  ctx.strokeStyle = "#3a2417";
  ctx.lineWidth = 10;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(196, 118);
  ctx.lineTo(196, 52);
  ctx.lineTo(232, 88);
  ctx.lineTo(256, 38);
  ctx.lineTo(280, 88);
  ctx.lineTo(316, 52);
  ctx.lineTo(316, 118);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#e33e2b";
  ctx.beginPath();
  ctx.arc(256, 96, 13, 0, Math.PI * 2);
  ctx.fill();
  /* HY TYCOON 글자 */
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 84px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillStyle = "#e33e2b";
  ctx.fillText("HY", 168, 196);
  ctx.fillStyle = "#24406e";
  ctx.fillText("TYCOON", 348, 196);
  ctx.strokeStyle = "#24406e";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(96, 248);
  ctx.quadraticCurveTo(256, 232, 416, 248);
  ctx.stroke();
  _logoTex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) _logoTex.colorSpace = THREE.SRGBColorSpace;
  _logoTex.anisotropy = 4;
  return _logoTex;
}
var _stripeTexCache = {};
function stripeTexture(color) {
  if (_stripeTexCache[color]) return _stripeTexCache[color];
  var cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 256;
  var ctx = cv.getContext("2d");
  ctx.fillStyle = "#fffdf6";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = hexCss(color);
  for (var x = 6; x < 256; x += 32) ctx.fillRect(x, 0, 7, 256);
  var tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _stripeTexCache[color] = tex;
  return tex;
}
var _iconTexCache = {};
function iconTexture(icon, color) {
  var k = icon + "_" + color;
  if (_iconTexCache[k]) return _iconTexCache[k];
  var cv = document.createElement("canvas");
  cv.width = cv.height = 192;
  var ctx = cv.getContext("2d");
  drawPadIcon(ctx, icon, 96, 96, 150, hexCss(color), 3.2);
  var tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _iconTexCache[k] = tex;
  return tex;
}
function texPlane(parent, w, h, x, y, z, tex, rotY) {
  var m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      roughness: 0.7,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  m.position.set(x, y, z);
  if (rotY) m.rotation.y = rotY;
  parent.add(m);
  return m;
}
/* 허리 앞치마 + 앞 리본 매듭 */
function addWaistApron(rig, color) {
  var band = cyl(rig, 0.435, 0.475, 0.38, 0, 0.66, 0, color, 24);
  band.scale.z = 0.9;
  var panel = box(rig, 0.58, 0.44, 0.05, 0, 0.6, 0.4, color);
  panel.rotation.x = 0.06;
  /* 리본 */
  sph(rig, 0.075, 0, 0.84, 0.46, color, 1, 0.85, 0.7);
  var bowL = sph(rig, 0.11, -0.15, 0.86, 0.45, color, 1.35, 0.62, 0.55);
  bowL.rotation.z = 0.45;
  var bowR = sph(rig, 0.11, 0.15, 0.86, 0.45, color, 1.35, 0.62, 0.55);
  bowR.rotation.z = -0.45;
  var tailL = box(rig, 0.09, 0.2, 0.035, -0.1, 0.68, 0.46, color);
  tailL.rotation.z = 0.3;
  var tailR = box(rig, 0.09, 0.2, 0.035, 0.1, 0.68, 0.46, color);
  tailR.rotation.z = -0.3;
}
/* 양갈래 땋은 머리: 귀 뒤에서 시작해 어깨를 넘어 가슴 앞으로 */
function addBraids(rig, hair) {
  [-1, 1].forEach(function (side) {
    var pts = [
      [0.33, 1.64, -0.1],
      [0.42, 1.44, -0.06],
      [0.45, 1.24, 0.06],
      [0.43, 1.05, 0.2],
      [0.38, 0.87, 0.31],
      [0.34, 0.7, 0.37],
    ];
    pts.forEach(function (p, i) {
      var seg = sph(
        rig,
        0.105 - i * 0.008,
        side * p[0] + (i % 2 ? side * 0.022 : -side * 0.022),
        p[1],
        p[2],
        hair,
        1,
        1.18,
        1,
      );
      seg.rotation.z = side * (i % 2 ? 0.5 : -0.5);
    });
    /* 분홍 머리끈 + 머리 꼬리 */
    var tie = new THREE.Mesh(
      new THREE.TorusGeometry(0.062, 0.028, 10, 18),
      mat(0xff6b9d),
    );
    tie.position.set(side * 0.335, 0.6, 0.39);
    tie.rotation.x = Math.PI / 2 - 0.25;
    tie.castShadow = true;
    rig.add(tie);
    sph(rig, 0.055, side * 0.33, 0.5, 0.4, hair, 0.9, 1.5, 0.9);
  });
}

/* ============================================================ 마스코트 옷 */
/* 음식 모형 나열 페이지 스타일 탭 마스코트 옷을 수치 그대로 이식한 전신 옷.
   나열 페이지 기준 좌표(얼굴 중심 y=1.14, 몸통 중심 y=0.55)를 게임
   캐릭터(얼굴 중심 y=1.54, 몸통 중심 y=0.89)에 맞춰 머리 장식은
   +0.40, 몸통 장식은 +0.34만 이동하고 형태·비율·색·개수는 바꾸지 않는다.
   재질도 나열과 같은 텍스처 없는 단색·매끈한 피규어 질감이다
   (roughness 0.42~0.55, metalness 0.02, flatShading 없음).
   가격은 balance.js BALANCE.styles.costumePrice로 통일한다. */
var COSTUME_STYLES = {
  burger:      { name: "버거 마스코트 옷",     main: 0xf2b96e, hood: 0xf2b96e, ring: 0x7ac74f, pants: 0xf2b96e, shoe: 0xd92b1f, bg: ["#ffe9c9", "#fff6e8"] },
  pizza:       { name: "피자 마스코트 옷",     main: 0xffd23e, hood: 0xe8a94e, ring: 0xffd23e, pants: 0xffd23e, shoe: 0xc22e1f, bg: ["#fff3e0", "#ffe3c2"] },
  donut:       { name: "도넛 마스코트 옷",     main: 0xf2b96e, hood: 0xff9eb5, ring: 0xff9eb5, pants: 0xf2b96e, shoe: 0xff6b8a, bg: ["#fce7ff", "#fff3ff"] },
  sushi:       { name: "스시 마스코트 옷",     main: 0xffffff, hood: 0xff9e7a, ring: 0xffffff, pants: 0xffffff, shoe: 0x1e2b26, bg: ["#f5f0e0", "#e8f3e4"] },
  ramen:       { name: "라멘 마스코트 옷",     main: 0x2e4a6b, hood: 0xf7d774, ring: 0xffffff, pants: 0x2e4a6b, shoe: 0xc22e1f, bg: ["#f7efe3", "#ffe9d6"] },
  dessert:     { name: "디저트 마스코트 옷",   main: 0xffc9d6, hood: 0xfff0f3, ring: 0xffc9d6, pants: 0xffc9d6, shoe: 0xe33e5a, bg: ["#fff0f3", "#ffe3ec"] },
  icecream:    { name: "아이스크림 마스코트 옷", main: 0xd99a4e, hood: 0x9fe8d4, ring: 0x9fe8d4, pants: 0xd99a4e, shoe: 0xff6b8a, bg: ["#d8f7ee", "#eafaf3"] },
  bungeoppang: { name: "붕어빵 마스코트 옷",   main: 0xe0a458, hood: 0xe0a458, ring: 0xb97a34, pants: 0xe0a458, shoe: 0x17616b, bg: ["#fdeeda", "#fff3e0"] },
};
var COSTUME_IDS = Object.keys(COSTUME_STYLES);
function costumeStyle(id) {
  return COSTUME_STYLES[id] || null;
}
var _costumeMatCache = {};
function costumeMat(color, rough) {
  var r = rough === undefined ? 0.5 : rough;
  var k = color + "_" + r;
  if (!_costumeMatCache[k])
    _costumeMatCache[k] = new THREE.MeshStandardMaterial({
      color: color,
      roughness: r,
      metalness: 0.02,
    });
  return _costumeMatCache[k];
}
function cMesh(parent, geo, x, y, z, color, rough) {
  var m = new THREE.Mesh(geo, costumeMat(color, rough));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function cSph(parent, r, x, y, z, color, sx, sy, sz, rough) {
  var m = cMesh(parent, new THREE.SphereGeometry(r, 20, 14), x, y, z, color, rough);
  m.scale.set(sx || 1, sy || 1, sz || 1);
  return m;
}
function cBox(parent, w, h, d, x, y, z, color, rough) {
  return cMesh(parent, new THREE.BoxGeometry(w, h, d), x, y, z, color, rough);
}
function cCyl(parent, rt, rb, h, x, y, z, color, rough) {
  return cMesh(parent, new THREE.CylinderGeometry(rt, rb, h, 24), x, y, z, color, rough);
}
function cTorus(parent, radius, tube, x, y, z, color, rough) {
  return cMesh(
    parent,
    new THREE.TorusGeometry(radius, tube, 14, 36),
    x, y, z, color, rough === undefined ? 0.48 : rough,
  );
}
function cCapsule(parent, r, len, x, y, z, color, rough) {
  return cMesh(
    parent,
    new THREE.CapsuleGeometry(r, len, 6, 16),
    x, y, z, color, rough,
  );
}
/* 마스코트 옷 앞 반짝이: 음식 모형 나열 페이지처럼 캐릭터 앞쪽(+z)에
   금색 별 스파클을 띄운다. 자산 장면 반짝이와 같은 sparkTexture()를
   재사용하고, 옷을 입었을 때만 makeCharacter가 rig에 붙인다.
   스프라이트 7개뿐이라 성능 부담은 거의 없다. 뒤를 볼 때는 깊이 검사로
   몸통 뒤에 가려져 앞쪽에서만 보인다. */
var COSTUME_SPARKLE_SPOTS = [
  [-0.52, 1.84, 0.42, 0.19],
  [0.53, 1.73, 0.42, 0.15],
  [-0.6, 1.3, 0.46, 0.14],
  [0.6, 1.17, 0.46, 0.18],
  [-0.48, 0.79, 0.54, 0.15],
  [0.49, 0.65, 0.54, 0.13],
  [0.02, 2.14, 0.34, 0.16],
];
function addCostumeSparkles(rig) {
  return COSTUME_SPARKLE_SPOTS.map(function (spot, i) {
    var sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sparkTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      }),
    );
    sp.position.set(spot[0], spot[1], spot[2]);
    sp.scale.set(spot[3], spot[3], 1);
    sp.renderOrder = 5;
    sp.userData.baseY = spot[1];
    sp.userData.baseScale = spot[3];
    sp.userData.ph = i * 0.91;
    sp.userData.costumeSparkle = true;
    rig.add(sp);
    return sp;
  });
}
function animateCostumeSparkles(sparks, t) {
  if (!sparks) return;
  sparks.forEach(function (sp) {
    var ph = sp.userData.ph || 0;
    var tw = 0.72 + Math.abs(Math.sin(t * 2.7 + ph)) * 0.42;
    sp.position.y = sp.userData.baseY + Math.sin(t * 2.2 + ph) * 0.035;
    sp.scale.set(sp.userData.baseScale * tw, sp.userData.baseScale * tw, 1);
    sp.material.opacity = 0.52 + Math.abs(Math.sin(t * 2.7 + ph)) * 0.43;
    sp.material.rotation = Math.sin(t * 1.9 + ph) * 0.45;
  });
}
/* 마스코트 옷 후드·얼굴 링·앞 장식. 몸통·팔·다리·신발·얼굴의 둥근
   실루엣은 makeCharacter의 costume 분기가 같은 수치로 만든다. */
function addCostume(rig, id) {
  var c = COSTUME_STYLES[id];
  if (!c) return;
  var SPR = [0xe33e2b, 0x58b368, 0x4aa3df, 0xffd23e, 0xff6b8a, 0xffffff];
  function sprinkle(x, y, z, rz, ry) {
    var sp = cBox(rig, 0.055, 0.017, 0.017, x, y, z, SPR[sprinkle.i++ % SPR.length], 0.45);
    sp.rotation.z = rz || 0;
    sp.rotation.y = ry || 0;
    return sp;
  }
  sprinkle.i = 0;
  function band(y, radius, tube, color) {
    var b = cTorus(rig, radius, tube, 0, y, 0.02, color, 0.48);
    b.rotation.x = Math.PI / 2;
    b.scale.set(1, 0.88, 1);
    return b;
  }
  function disc(x, y, z, r, color, innerR, innerColor) {
    var d = cCyl(rig, r, r, 0.035, x, y, z, color, 0.45);
    d.rotation.x = Math.PI / 2;
    if (innerR) {
      var inner = cCyl(rig, innerR, innerR, 0.04, x, y, z + 0.004, innerColor, 0.45);
      inner.rotation.x = Math.PI / 2;
    }
    return d;
  }
  function cherry(x, y, z) {
    cSph(rig, 0.075, x, y, z, 0xe33e2b, 1, 0.95, 1, 0.42);
    cSph(rig, 0.022, x - 0.025, y + 0.03, z + 0.06, 0xffffff, 1, 1, 0.5, 0.35);
    var stem = cCyl(rig, 0.011, 0.011, 0.13, x + 0.045, y + 0.1, z, 0x58b368, 0.45);
    stem.rotation.z = -0.45;
  }
  function strawberry(x, y, z) {
    cSph(rig, 0.085, x, y, z, 0xe33e5a, 0.92, 1.18, 0.92, 0.42);
    cSph(rig, 0.055, x, y + 0.095, z, 0x58b368, 1.35, 0.45, 1, 0.45);
    [[-0.035, 0.025], [0.035, 0.01], [0, -0.045]].forEach(function (p) {
      cSph(rig, 0.011, x + p[0], y + p[1], z + 0.075, 0xfff3c4, 1, 1.3, 0.45, 0.45);
    });
  }

  /* 공통 후드 껍데기 + 두꺼운 도넛형 얼굴 링 + 볼 볼록 + 목둘레 */
  cSph(rig, 0.47, 0, 1.57, -0.17, c.hood, 1, 1.03, 0.95, 0.5);
  var ring = cTorus(rig, 0.345, 0.095, 0, 1.54, 0.15, c.ring, 0.48);
  ring.scale.y = 1.06;
  [-1, 1].forEach(function (side) {
    cSph(rig, 0.15, side * 0.37, 1.4, 0.1, c.ring, 0.8, 1.1, 0.9, 0.48);
  });
  var neck = cCyl(rig, 0.3, 0.36, 0.2, 0, 1.22, 0, c.main, 0.5);
  neck.scale.z = 0.86;

  /* 앞 지퍼 + 금별 지퍼손잡이 */
  var zipper = cBox(rig, 0.032, 0.46, 0.02, 0, 0.84, 0.345, 0x8a7a66, 0.48);
  zipper.rotation.x = 0.1;
  var starShape = new THREE.Shape();
  for (var si = 0; si < 10; si++) {
    var sa = -Math.PI / 2 + si * Math.PI / 5;
    var sr = si % 2 ? 0.02 : 0.042;
    var sx = Math.cos(sa) * sr, sy = Math.sin(sa) * sr;
    if (si === 0) starShape.moveTo(sx, sy);
    else starShape.lineTo(sx, sy);
  }
  starShape.closePath();
  var star = cMesh(rig, new THREE.ShapeGeometry(starShape), 0, 1.1, 0.325, 0xffd23e, 0.42);
  star.material = costumeMat(0xffd23e, 0.42).clone();
  star.material.side = THREE.DoubleSide;

  if (id === "burger") {
    /* 크림 깨 7개 */
    [[-0.24, 1.94, 0.12], [-0.08, 2.0, 0.18], [0.1, 2.01, 0.16], [0.25, 1.93, 0.1],
     [-0.17, 1.88, 0.25], [0.02, 1.92, 0.28], [0.2, 1.86, 0.24]].forEach(function (p) {
      cSph(rig, 0.03, p[0], p[1], p[2], 0xfff3c4, 1, 0.55, 1.5, 0.45);
    });
    /* 얼굴 링을 따라 양상추 물결 14개 */
    for (var i = 0; i < 14; i++) {
      var a = (i / 14) * Math.PI * 2;
      cSph(rig, 0.062, Math.cos(a) * 0.4, 1.54 + Math.sin(a) * 0.43, 0.16,
        i % 2 ? 0x94d66e : 0x7ac74f, 1, 1, 0.55, 0.45);
    }
    /* 토마토·치즈·패티 층 띠 + 치즈 흘러내림 4개 */
    band(1.06, 0.365, 0.05, 0xe33e2b);
    band(0.96, 0.375, 0.055, 0xffc93e);
    band(0.8, 0.37, 0.065, 0x7a4a26);
    [[-0.24, 0.9], [-0.08, 0.86], [0.09, 0.9], [0.24, 0.87]].forEach(function (p) {
      cSph(rig, 0.055, p[0], p[1], 0.36, 0xffc93e, 0.82, 1.55, 0.55, 0.45);
    });
  } else if (id === "pizza") {
    band(1.12, 0.345, 0.045, 0xc22e1f); /* 목둘레 토마토소스 띠 */
    /* 가슴·배 페퍼로니 4개 + 후드 양옆 1개씩 */
    [[-0.17, 1.02], [0.16, 0.94], [-0.05, 0.76], [0.24, 1.14]].forEach(function (p) {
      disc(p[0], p[1], 0.36, 0.085, 0xc22e1f, 0.06, 0xd94f3d);
    });
    [-1, 1].forEach(function (side) {
      var sidePep = disc(side * 0.43, 1.62, 0.02, 0.085, 0xc22e1f, 0.06, 0xd94f3d);
      sidePep.rotation.set(0, side * Math.PI / 2, 0);
    });
    /* 바질 잎 3개 */
    [[-0.02, 1.14, 0.35], [0.25, 0.82, 0.34], [-0.25, 0.86, 0.34]].forEach(function (p, i) {
      var leaf = cSph(rig, 0.055, p[0], p[1], p[2], 0x3e9e5f, 1.4, 0.75, 0.35, 0.45);
      leaf.rotation.z = i * 0.7 - 0.5;
    });
    /* 밑단 치즈 흘러내림 9개 */
    for (var pi = 0; pi < 9; pi++) {
      var pa = (pi / 8 - 0.5) * 2.3;
      cSph(rig, 0.055, Math.sin(pa) * 0.35, 0.62 - (pi % 2) * 0.045,
        0.02 + Math.cos(pa) * 0.3, 0xffd23e, 0.85, 1.55, 0.7, 0.45);
    }
  } else if (id === "donut") {
    /* 후드 위 스프링클 9개 */
    for (var di = 0; di < 9; di++) {
      var da = (di / 9) * Math.PI * 2;
      sprinkle(Math.cos(da) * 0.27, 1.91 + Math.sin(da * 2) * 0.035,
        0.08 + Math.sin(da) * 0.18, da + di * 0.55, da);
    }
    /* 배 전체 분홍 프로스팅 패널 + 스프링클 7개 + 도넛 구멍 */
    cSph(rig, 0.28, 0, 0.92, 0.2, 0xff9eb5, 1.05, 1.12, 0.55, 0.45);
    for (var dj = 0; dj < 7; dj++) {
      var db = (dj / 7) * Math.PI * 2;
      sprinkle(Math.cos(db) * 0.2, 0.92 + Math.sin(db) * 0.22, 0.365,
        db + dj * 0.6, 0);
    }
    cTorus(rig, 0.095, 0.04, 0, 0.91, 0.36, 0xfff3c4, 0.45);
    disc(0, 0.91, 0.355, 0.07, 0xf2b96e);
    /* 목둘레 프로스팅 흘러내림 8개 */
    for (var dk = 0; dk < 8; dk++) {
      var dc = (dk / 7 - 0.5) * 2.2;
      cSph(rig, 0.055, Math.sin(dc) * 0.34, 1.16 - (dk % 2) * 0.04,
        0.02 + Math.cos(dc) * 0.28, 0xff9eb5, 0.85, 1.5, 0.7, 0.45);
    }
  } else if (id === "sushi") {
    /* 후드 위 흰 줄무늬 3줄 */
    [-0.16, 0, 0.16].forEach(function (x) {
      var stripe = cBox(rig, 0.05, 0.03, 0.42, x, 2.0 - Math.abs(x) * 0.18, -0.08, 0xffe3d3, 0.45);
      stripe.rotation.z = 0.42;
      stripe.rotation.x = -0.18;
    });
    /* 가슴 연어 패널 + 대각 흰 줄 3개 */
    cSph(rig, 0.29, 0, 1.0, 0.18, 0xff9e7a, 1.08, 0.95, 0.55, 0.45);
    [-0.15, 0, 0.15].forEach(function (x) {
      var line = cBox(rig, 0.045, 0.34, 0.025, x, 1.0, 0.355, 0xffe3d3, 0.45);
      line.rotation.z = 0.55;
    });
    band(0.74, 0.375, 0.085, 0x1e2b26); /* 두꺼운 김 띠 */
    cSph(rig, 0.07, -0.3, 1.2, 0.2, 0x7ac74f, 1, 0.9, 1, 0.45); /* 와사비 */
    cSph(rig, 0.075, 0.31, 1.18, 0.18, 0xffc9d6, 1.2, 0.6, 1, 0.45); /* 초생강 */
  } else if (id === "ramen") {
    /* 얼굴 링을 따라 면발 16개 */
    for (var ri = 0; ri < 16; ri++) {
      var ra = (ri / 16) * Math.PI * 2;
      var noodle = cSph(rig, 0.055, Math.cos(ra) * 0.4, 1.54 + Math.sin(ra) * 0.43, 0.16,
        ri % 2 ? 0xfbe38e : 0xf7d774, 1.25, 0.8, 0.6, 0.45);
      noodle.rotation.z = ra + Math.PI / 2;
    }
    /* 양옆 면발 늘어짐 3개씩 */
    [-1, 1].forEach(function (side) {
      for (var rj = 0; rj < 3; rj++)
        cSph(rig, 0.05, side * (0.43 + rj * 0.025), 1.32 - rj * 0.13, 0.12,
          rj % 2 ? 0xfbe38e : 0xf7d774, 0.75, 1.45, 0.6, 0.45);
    });
    /* 후드 왼쪽 김 한 장 */
    var noriSheet = cBox(rig, 0.2, 0.26, 0.025, -0.4, 1.82, 0.05, 0x1e2b26, 0.45);
    noriSheet.rotation.z = 0.28;
    noriSheet.rotation.y = -0.35;
    /* 계란 + 나루토마키 + 파 4개 */
    disc(-0.16, 1.0, 0.35, 0.11, 0xffffff, 0.058, 0xffa62b);
    disc(0.18, 0.92, 0.35, 0.085, 0xffffff);
    cTorus(rig, 0.04, 0.018, 0.18, 0.92, 0.375, 0xff8fab, 0.45);
    [[-0.03, 1.12], [0.05, 0.78], [-0.25, 0.82], [0.28, 1.08]].forEach(function (p) {
      disc(p[0], p[1], 0.36, 0.032, 0x58b368, 0.016, 0xd9f2c2);
    });
    band(0.64, 0.36, 0.04, 0xffffff);
    band(0.58, 0.35, 0.04, 0xc22e1f);
  } else if (id === "dessert") {
    /* 얼굴 링을 따라 크림 흘러내림 12개 */
    for (var ki = 0; ki < 12; ki++) {
      var ka = (ki / 12) * Math.PI * 2;
      cSph(rig, 0.06, Math.cos(ka) * 0.4,
        1.54 + Math.sin(ka) * 0.43 - (ki % 2) * 0.025, 0.16,
        0xffffff, 1, 1.15, 0.6, 0.45);
    }
    strawberry(0.14, 2.02, 0.05);
    cherry(-0.18, 1.96, 0.1);
    /* 케이크 층 띠 3줄 + 앞 베리 점 5개 */
    band(1.02, 0.37, 0.045, 0xffffff);
    band(0.84, 0.375, 0.045, 0xff9eb5);
    band(0.68, 0.36, 0.045, 0xffffff);
    [[-0.22, 0.94], [-0.08, 0.76], [0.08, 0.94], [0.22, 0.76], [0, 0.62]].forEach(function (p, i) {
      cSph(rig, 0.045, p[0], p[1], 0.36, i % 2 ? 0xe33e5a : 0x5a4a8a, 1, 1, 0.55, 0.42);
    });
    /* 목 리본 */
    [-1, 1].forEach(function (side) {
      var wing = cSph(rig, 0.075, side * 0.1, 1.2, 0.3, 0xe33e5a, 1.4, 0.75, 0.5, 0.45);
      wing.rotation.z = side * 0.35;
    });
    cSph(rig, 0.045, 0, 1.2, 0.32, 0xffffff, 1, 1, 0.6, 0.45);
  } else if (id === "icecream") {
    /* 후드 스프링클 9개 + 체리 */
    for (var mi = 0; mi < 9; mi++) {
      var ma = (mi / 9) * Math.PI * 2;
      sprinkle(Math.cos(ma) * 0.27, 1.93 + Math.sin(ma * 2) * 0.035,
        0.08 + Math.sin(ma) * 0.18, ma + mi * 0.55, ma);
    }
    cherry(0.16, 2.0, 0.08);
    /* 링 아래쪽 녹아내리는 방울 9개 */
    for (var mj = 0; mj < 9; mj++) {
      var mb = Math.PI + (mj / 8) * Math.PI;
      cSph(rig, 0.052, Math.cos(mb) * 0.4,
        1.54 + Math.sin(mb) * 0.43 - (mj % 2) * 0.035, 0.17,
        0x9fe8d4, 0.85, 1.5, 0.6, 0.45);
    }
    /* 아래로 좁아지는 와플 콘 + 입구 띠 + 앞 격자 6줄 */
    var cone = cCyl(rig, 0.36, 0.17, 0.52, 0, 0.76, 0.02, 0xd99a4e, 0.5);
    cone.scale.z = 0.88;
    band(1.02, 0.365, 0.04, 0xc98a44);
    [-0.16, 0, 0.16].forEach(function (x) {
      [-0.72, 0.72].forEach(function (rz) {
        var lattice = cBox(rig, 0.028, 0.52, 0.025, x, 0.76, 0.31 - Math.abs(x) * 0.22, 0xb97a34, 0.48);
        lattice.rotation.z = rz;
      });
    });
  } else if (id === "bungeoppang") {
    /* 등지느러미 + 옆지느러미 + 후드 양옆 물고기 눈 */
    cSph(rig, 0.16, 0, 2.02, -0.14, 0xc98a44, 0.45, 0.85, 1.5, 0.48);
    [-1, 1].forEach(function (side) {
      var fin = cSph(rig, 0.15, side * 0.46, 0.94, 0.05, 0xc98a44, 0.5, 1.15, 0.95, 0.48);
      fin.rotation.z = side * 0.35;
      cSph(rig, 0.035, side * 0.42, 1.68, 0.18, 0x2b2118, 0.55, 1, 1, 0.42);
      cSph(rig, 0.012, side * 0.445, 1.7, 0.205, 0xffffff, 0.5, 1, 1, 0.35);
    });
    /* 뒤 꼬리 + 아래 꼬리갈래 2개 */
    cSph(rig, 0.24, 0, 0.76, -0.42, 0xb97a34, 1.35, 1.05, 0.35, 0.48);
    [-1, 1].forEach(function (side) {
      var fork = cSph(rig, 0.15, side * 0.18, 0.55, -0.44, 0xb97a34, 1.1, 0.8, 0.32, 0.48);
      fork.rotation.z = side * 0.45;
    });
    /* 앞 비늘 무늬 8개 + 목 아가미 띠 */
    [[-0.2, 1.02], [0, 1.06], [0.2, 1.02], [-0.24, 0.88],
     [-0.08, 0.9], [0.1, 0.9], [0.24, 0.86], [0, 0.74]].forEach(function (p) {
      cSph(rig, 0.052, p[0], p[1], 0.35, 0xc98a44, 1.25, 0.8, 0.4, 0.48);
    });
    band(1.2, 0.34, 0.04, 0xb97a34);
  }
}
function makeCharacter(opt) {
  opt = opt || {};
  var role = opt.role || "customer";
  var g = new THREE.Group(),
    rig = new THREE.Group();
  g.add(rig);
  var skin = opt.skin || SKIN[0],
    pants = opt.pants || 0x3a4a6b,
    hair = opt.hair || 0x5a3a22;
  var staff = role === "staff" ? STAFF_STYLE[opt.themeId] || STAFF_STYLE.burger : null;
  /* 음식 모형 나열 페이지 직원 헤어: 도넛·스시·라멘·디저트는 헤어 색·스타일·장식을 페이지와 동일하게 */
  var STAFF_HAIR = { donut: 0x6b4226, sushi: 0x1e1e24, ramen: 0x2b2118, dessert: 0x5a3a22, icecream: 0x6b4226, bungeoppang: 0x2b2118 };
  var themedHair = !!(staff && STAFF_HAIR[opt.themeId]);
  if (themedHair) hair = STAFF_HAIR[opt.themeId];
  var sideHair = themedHair && (opt.themeId === "donut" || opt.themeId === "dessert" || opt.themeId === "icecream");
  var costume = role === "owner" ? costumeStyle(opt.costume) : null;
  if (costume) pants = costume.pants;
  var shirt = costume ? costume.main : role === "owner" || staff ? 0xffffff : opt.shirt || 0x4aa3df;
  var sleeveColor = costume ? costume.main : role === "owner" ? 0x24406e : staff ? staff.stripe : shirt;

  function limb(x, y, color, w, len) {
    var pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    rig.add(pivot);
    box(pivot, w, len, w + 0.02, 0, -len / 2 + 0.04, 0, color);
    return pivot;
  }
  /* 다리 (짧고 통통하게). 마스코트 옷은 나열과 같은 짧은 캡슐 다리 +
     앞이 긴 타원 신발 + 흰 밑창이다. */
  var legL, legR;
  if (costume) {
    legL = new THREE.Group(); legL.position.set(-0.15, 0.56, 0); rig.add(legL);
    legR = new THREE.Group(); legR.position.set(0.15, 0.56, 0); rig.add(legR);
    [legL, legR].forEach(function (leg) {
      cCapsule(leg, 0.088, 0.12, 0, -0.28, 0, pants, 0.5);
      cSph(leg, 0.115, 0, -0.485, 0.07, costume.shoe, 1, 0.55, 1.45, 0.35);
      cSph(leg, 0.115, 0, -0.525, 0.07, 0xffffff, 1.02, 0.3, 1.48, 0.42);
    });
  } else {
    legL = limb(-0.16, 0.56, pants, 0.22, 0.52);
    legR = limb(0.16, 0.56, pants, 0.22, 0.52);
    [legL, legR].forEach(function (leg) {
      box(leg, 0.23, 0.1, 0.34, 0, -0.5, 0.07, opt.shoes || 0x333333);
      sph(leg, 0.115, 0, -0.5, 0.22, opt.shoes || 0x333333, 1, 0.55, 1);
    });
  }
  /* 몸통: 통통한 배. 마스코트 옷은 나열과 같은 달걀형 한 덩어리
     (구 r=0.375, scale 1/1.06/0.88) + 아래 기본 몸통 구를 겹친다. */
  var torso, belly;
  if (costume) {
    torso = cSph(rig, 0.35, 0, 0.84, 0.02, shirt, 1, 1, 0.9, 0.5);
    belly = cSph(rig, 0.375, 0, 0.89, 0.02, shirt, 1, 1.06, 0.88, 0.5);
  } else {
    torso = cyl(rig, 0.33, 0.43, 0.64, 0, 0.89, 0, shirt, 24);
    torso.scale.z = 0.9;
    belly = sph(rig, 0.37, 0, 0.84, 0.02, shirt, 1.02, 0.92, 0.9);
  }
  if (staff) {
    var stripeMat = new THREE.MeshStandardMaterial({
      map: stripeTexture(staff.stripe),
      roughness: 0.75,
      metalness: 0,
    });
    torso.material = stripeMat;
    belly.material = stripeMat;
  }
  /* 팔: 짧게, 소매단 배색 */
  function arm(side) {
    var pivot = new THREE.Group();
    if (costume) {
      /* 나열과 같은 굵은 캡슐 팔(r=0.115) + 피부색 손 구 */
      pivot.position.set(side * 0.32, 1.06, 0.05);
      rig.add(pivot);
      var capsuleArm = cCapsule(pivot, 0.115, 0.15, side * 0.045, -0.15, 0, shirt, 0.5);
      capsuleArm.rotation.z = side * 0.32;
      cSph(pivot, 0.082, side * 0.1, -0.31, 0, skin, 1, 1, 1, 0.42);
      pivot.rotation.z = side * 0.16;
      return pivot;
    }
    pivot.position.set(side * 0.43, 1.13, 0);
    rig.add(pivot);
    var sleeve = cyl(pivot, 0.145, 0.155, 0.24, 0, -0.09, 0, shirt, 16);
    if (staff) sleeve.material = torso.material;
    cyl(pivot, 0.155, 0.155, 0.07, 0, -0.22, 0, sleeveColor, 16);
    box(pivot, 0.15, 0.34, 0.17, 0, -0.36, 0, skin);
    sph(pivot, 0.095, 0, -0.55, 0, skin);
    /* 쟁반을 들면 팔을 안쪽으로 모아 쟁반 아래를 받친다 */
    pivot.rotation.z = opt.holdTray ? -side * 0.1 : side * 0.16;
    return pivot;
  }
  var armL = arm(-1),
    armR = arm(1);

  /* 옷 디테일 */
  if (costume) {
    /* 마스코트 옷: 후드·가슴 장식은 머리 만든 뒤 addCostume에서 붙인다 */
  } else if (role === "owner") {
    /* 남색 목 배색 */
    var collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.19, 0.045, 10, 24),
      mat(0x24406e),
    );
    collar.position.set(0, 1.22, 0.02);
    collar.rotation.x = Math.PI / 2 - 0.18;
    collar.castShadow = true;
    rig.add(collar);
    /* 가슴·등판 로고 */
    texPlane(rig, 0.54, 0.3, 0, 1.04, 0.395, logoTexture());
    texPlane(rig, 0.54, 0.3, 0, 1.04, -0.395, logoTexture(), Math.PI);
    addWaistApron(rig, 0xe33e2b);
  } else if (staff) {
    /* 열린 카라 */
    [-1, 1].forEach(function (side) {
      var col = box(rig, 0.2, 0.26, 0.035, side * 0.13, 1.17, 0.31, 0xffffff);
      col.rotation.z = side * 0.55;
      col.rotation.x = -0.15;
    });
    /* 단추 */
    [1.08, 0.96].forEach(function (y) {
      sph(rig, 0.028, 0, y, 0.385, staff.stripe, 1, 1, 0.5);
    });
    /* 가슴 포켓 + 음식 아이콘 자수 */
    box(rig, 0.21, 0.19, 0.03, -0.19, 1.0, 0.36, 0xffffff);
    texPlane(rig, 0.15, 0.15, -0.19, 1.0, 0.385, iconTexture(staff.icon, staff.stripe));
    /* 등판 큰 아이콘 */
    texPlane(rig, 0.42, 0.42, 0, 1.02, -0.385, iconTexture(staff.icon, staff.stripe), Math.PI);
    addWaistApron(rig, staff.apron);
    /* 앞치마 배지 아이콘 */
    texPlane(rig, 0.2, 0.2, 0, 0.6, 0.435, iconTexture(staff.icon, 0xffffff));
  } else if (opt.apron !== undefined && opt.apron !== null) {
    box(rig, 0.48, 0.56, 0.07, 0, 0.84, 0.32, opt.apron);
    box(rig, 0.48, 0.09, 0.08, 0, 1.1, 0.32, opt.apron);
  }

  /* 머리: 크고 둥글게. 마스코트 옷 얼굴은 나열과 같은 구·재질이고
     귀는 후드 안에 숨긴다. */
  if (costume) cSph(rig, 0.36, 0, 1.54, 0, skin, 1, 0.96, 0.92, 0.38);
  else {
    sph(rig, 0.36, 0, 1.54, 0, skin, 1, 0.95, 0.96);
    sph(rig, 0.09, -0.35, 1.52, 0, skin, 0.55, 0.8, 0.8);
    sph(rig, 0.09, 0.35, 1.52, 0, skin, 0.55, 0.8, 0.8);
  }
  if (opt.sunglasses) {
    box(rig, 0.52, 0.07, 0.05, 0, 1.6, 0.33, 0x1c1c22);
    var lensL = box(rig, 0.19, 0.15, 0.04, -0.14, 1.56, 0.345, 0x1c1c22);
    var lensR = box(rig, 0.19, 0.15, 0.04, 0.14, 1.56, 0.345, 0x1c1c22);
    lensL.material = shinyMat(0x22222e, 0.15, 0.7);
    lensR.material = shinyMat(0x22222e, 0.15, 0.7);
    if (costume) {
      [-1, 1].forEach(function (side) {
        cSph(rig, 0.062, side * 0.215, 1.43, 0.275, 0xffa8b8, 1.35, 0.62, 0.42, 0.45);
      });
      cSph(rig, 0.028, 0, 1.49, 0.34, 0xf2a583, 1, 0.85, 0.65, 0.42);
      cSph(rig, 0.06, 0, 1.405, 0.325, 0x8a3b2e, 1, 0.75, 0.42, 0.45);
      cSph(rig, 0.04, 0, 1.382, 0.34, 0xff8fa3, 1.15, 0.55, 0.4, 0.45);
    } else {
      sph(rig, 0.075, -0.23, 1.44, 0.27, 0xffa8b8, 1, 0.65, 0.45);
      sph(rig, 0.075, 0.23, 1.44, 0.27, 0xffa8b8, 1, 0.65, 0.45);
      var mouth2 = new THREE.Mesh(
        new THREE.TorusGeometry(0.045, 0.014, 8, 16, Math.PI),
        mat(0xb5524a),
      );
      mouth2.position.set(0, 1.43, 0.34);
      mouth2.rotation.z = Math.PI;
      rig.add(mouth2);
    }
  } else if (costume) {
    /* 나열 얼굴 그대로: 점눈+하이라이트, 눈썹, 코, 벌린 입+혀, 볼터치 */
    [-1, 1].forEach(function (side) {
      cSph(rig, 0.034, side * 0.13, 1.55, 0.325, 0x2b2118, 1, 1.25, 0.55, 0.42);
      cSph(rig, 0.011, side * 0.13 + 0.012, 1.575, 0.345, 0xffffff, 1, 1, 0.5, 0.35);
      var brow = cCapsule(rig, 0.013, 0.055, side * 0.13, 1.645, 0.325, 0x5a3a22, 0.45);
      brow.rotation.z = Math.PI / 2 - side * 0.12;
      cSph(rig, 0.062, side * 0.215, 1.43, 0.275, 0xffa8b8, 1.35, 0.62, 0.42, 0.45);
    });
    cSph(rig, 0.028, 0, 1.49, 0.34, 0xf2a583, 1, 0.85, 0.65, 0.42);
    cSph(rig, 0.06, 0, 1.405, 0.325, 0x8a3b2e, 1, 0.75, 0.42, 0.45);
    cSph(rig, 0.04, 0, 1.382, 0.34, 0xff8fa3, 1.15, 0.55, 0.4, 0.45);
  } else {
    sph(rig, 0.042, -0.13, 1.57, 0.325, 0x2b2b2b, 1, 1.25, 0.6);
    sph(rig, 0.042, 0.13, 1.57, 0.325, 0x2b2b2b, 1, 1.25, 0.6);
    sph(rig, 0.016, -0.115, 1.595, 0.355, 0xffffff);
    sph(rig, 0.016, 0.145, 1.595, 0.355, 0xffffff);
    /* 볼터치 + 작은 입 */
    sph(rig, 0.075, -0.23, 1.44, 0.27, 0xffa8b8, 1, 0.65, 0.45);
    sph(rig, 0.075, 0.23, 1.44, 0.27, 0xffa8b8, 1, 0.65, 0.45);
    var mouth = new THREE.Mesh(
      new THREE.TorusGeometry(0.045, 0.014, 8, 16, Math.PI),
      mat(0xb5524a),
    );
    mouth.position.set(0, 1.43, 0.34);
    mouth.rotation.z = Math.PI;
    rig.add(mouth);
  }

  /* 머리카락·모자 (마스코트 옷을 입으면 헤어는 옷 안에 숨는다) */
  var costumeSparks = [];
  if (costume) {
    addCostume(rig, opt.costume);
    costumeSparks = addCostumeSparkles(rig);
  } else {
  var hairCap = sph(rig, 0.375, 0, 1.63, -0.06, hair, 1, 0.8, 1);
  if (role === "owner" && opt.gender === "female") {
    addBraids(rig, hair);
    sph(rig, 0.13, -0.2, 1.78, 0.16, hair, 1.2, 0.55, 0.9);
    sph(rig, 0.13, 0.2, 1.78, 0.16, hair, 1.2, 0.55, 0.9);
  } else if (opt.longHair && !themedHair) {
    box(rig, 0.54, 0.6, 0.17, 0, 1.28, -0.29, hair);
    if (opt.bun) sph(rig, 0.16, 0, 1.88, -0.22, hair);
  } else if (opt.bun && !themedHair) {
    sph(rig, 0.16, 0, 1.88, -0.22, hair);
  } else {
    /* 짧은 머리 앞머리 */
    sph(rig, 0.15, -0.17, 1.79, 0.17, hair, 1.25, 0.55, 0.9);
    sph(rig, 0.15, 0.17, 1.79, 0.17, hair, 1.25, 0.55, 0.9);
    sph(rig, 0.14, 0, 1.82, 0.18, hair, 1.3, 0.5, 0.9);
  }
  if (sideHair) {
    /* 옆머리: 귀 옆으로 길게 내려오는 머리 (도넛·디저트 직원) */
    sph(rig, 0.145, -0.335, 1.46, -0.03, hair, 0.6, 1.35, 0.85);
    sph(rig, 0.145, 0.335, 1.46, -0.03, hair, 0.6, 1.35, 0.85);
  }
  }
  if (opt.crown || opt.hat === "crown") {
    var crownBand = cyl(rig, 0.27, 0.3, 0.2, 0, 1.94, 0, 0xffd23e, 16);
    crownBand.material = shinyMat(0xffd23e, 0.25, 0.85);
    for (var ci = 0; ci < 5; ci++) {
      var ca = (ci / 5) * Math.PI * 2;
      var tip = sph(rig, 0.065, Math.cos(ca) * 0.26, 2.1, Math.sin(ca) * 0.26, 0xffd23e);
      tip.material = shinyMat(0xffd23e, 0.25, 0.85);
    }
    sph(rig, 0.075, 0, 1.94, 0.29, 0xe33e2b);
    sph(rig, 0.055, -0.2, 1.94, 0.21, 0x4aa3df);
    sph(rig, 0.055, 0.2, 1.94, 0.21, 0x58b368);
  } else if (opt.hat === "chef") {
    cyl(rig, 0.35, 0.35, 0.16, 0, 1.83, 0, 0xffffff);
    sph(rig, 0.35, 0, 2.02, 0, 0xffffff, 1, 0.75, 1);
    sph(rig, 0.2, -0.18, 1.97, 0.1, 0xffffff);
    sph(rig, 0.2, 0.18, 1.97, -0.08, 0xffffff);
  } else if (staff || opt.hat === "cap") {
    var hatColor = staff ? staff.hat : opt.hatColor || 0xe33e2b;
    if (opt.themeId === "donut" && staff) {
      /* 딸기 도넛 모자: 기울인 도넛 + 딸기 프로스팅 + 스프링클 + 딸기 한 알 */
      var doughnut = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.13, 12, 28),
        mat(0xf2b96e),
      );
      doughnut.position.set(0.05, 1.86, 0);
      doughnut.rotation.x = Math.PI / 2;
      doughnut.rotation.z = 0.14;
      doughnut.castShadow = true;
      rig.add(doughnut);
      var frost = new THREE.Mesh(
        new THREE.TorusGeometry(0.235, 0.105, 12, 28),
        mat(0xff7fae), /* 딸기 프로스팅 */
      );
      frost.position.set(0.05, 1.92, 0);
      frost.rotation.x = Math.PI / 2;
      frost.rotation.z = 0.14;
      frost.scale.z = 0.55;
      frost.castShadow = true;
      rig.add(frost);
      /* 프로스팅 흘러내림: 바깥 둘레에 방울처럼 늘어진다 */
      for (var di = 0; di < 7; di++) {
        var da = (di / 7) * Math.PI * 2 + 0.35;
        var drip = sph(rig, 0.038 + (di % 3) * 0.008,
          0.05 + Math.cos(da) * 0.325, 1.9 - (di % 2) * 0.025,
          Math.sin(da) * 0.325, 0xff7fae);
        drip.scale.y = 1.5;
      }
      /* 알록달록 스프링클 */
      var SPRINKLE = [0xffffff, 0xffd23e, 0x4ecdc4, 0xa855f7, 0xff4757, 0x58b368];
      for (var si = 0; si < 14; si++) {
        var sa = (si / 14) * Math.PI * 2 + 0.2;
        var sp = box(rig, 0.05, 0.016, 0.016,
          0.05 + Math.cos(sa) * 0.235, 2.0, Math.sin(sa) * 0.235,
          SPRINKLE[si % SPRINKLE.length]);
        sp.rotation.y = sa + si * 0.6;
      }
      /* 딸기 한 알: 오른쪽 앞쪽에 얹고 잎과 씨를 붙인다 */
      var berry = sph(rig, 0.085, 0.26, 2.03, 0.13, 0xe83a4e, 0.92, 1.18, 0.92);
      berry.rotation.z = -0.35;
      var berryTip = sph(rig, 0.045, 0.3, 1.94, 0.13, 0xe83a4e, 0.9, 1.1, 0.9);
      berryTip.rotation.z = -0.35;
      for (var li = 0; li < 3; li++) {
        var leaf = sph(rig, 0.04, 0.22 + li * 0.035, 2.13, 0.13,
          0x3fa34d, 1.3, 0.45, 0.8);
        leaf.rotation.z = -0.7 + li * 0.55;
      }
      var stem = cyl(rig, 0.011, 0.011, 0.09, 0.27, 2.16, 0.13, 0x2e7d32, 6);
      stem.rotation.z = -0.45;
      [[0.23, 2.05], [0.29, 2.02], [0.25, 1.98], [0.31, 1.97]].forEach(function (sd) {
        sph(rig, 0.011, sd[0], sd[1], 0.205, 0xfff3d6, 1, 1.4, 0.5);
      });
    } else if (staff && (opt.themeId === "sushi" || opt.themeId === "ramen")) {
      /* 머리띠(하치마키): 스시=흰색, 라멘=빨간색. 앞 emblem + 뒤 매듭·꼬리 */
      var bandColor = opt.themeId === "sushi" ? 0xffffff : 0xc22e1f;
      var band = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.068, 12, 36), mat(bandColor));
      band.rotation.x = Math.PI / 2;
      band.position.y = 1.74;
      band.scale.set(1, 1, 1);
      band.castShadow = true;
      rig.add(band);
      var emblem = cyl(rig, 0.055, 0.055, 0.03, 0, 1.74, 0.4, opt.themeId === "sushi" ? 0xe33e5a : 0xffffff, 18);
      emblem.rotation.x = Math.PI / 2;
      sph(rig, 0.06, 0.3, 1.76, -0.22, bandColor);
      var tail1 = box(rig, 0.07, 0.24, 0.025, 0.36, 1.6, -0.26, bandColor);
      tail1.rotation.z = -0.35;
      var tail2 = box(rig, 0.07, 0.2, 0.025, 0.28, 1.58, -0.3, bandColor);
      tail2.rotation.z = 0.2;
    } else if (staff && opt.themeId === "icecream") {
      /* 스쿱 모자 — 민트 스쿱 + 체리 */
      var scoopHat = sph(rig, 0.3, 0.04, 1.88, 0, 0x9fe8c9, 1, 0.78, 1);
      scoopHat.rotation.z = 0.1;
      for (var hd = 0; hd < 5; hd++) {
        var ha = (hd / 5) * Math.PI * 2;
        var hdrip = sph(rig, 0.055, 0.04 + Math.cos(ha) * 0.26, 1.76, Math.sin(ha) * 0.26, 0x9fe8c9);
        hdrip.scale.y = 1.5;
      }
      sph(rig, 0.075, 0.08, 2.12, 0.04, 0xe33e2b);
      var hstem = cyl(rig, 0.012, 0.012, 0.13, 0.12, 2.2, 0.04, 0x58b368, 6);
      hstem.rotation.z = -0.4;
    } else if (staff && opt.themeId === "bungeoppang") {
      /* 붕어빵 모자 — 크림 얹힌 붕어 */
      var fishHat = sph(rig, 0.24, 0.02, 1.9, 0, 0xe8a94e, 1.35, 0.8, 0.55);
      fishHat.rotation.z = -0.08;
      var fishTail = box(rig, 0.16, 0.24, 0.08, -0.34, 1.92, 0, 0xe8a94e);
      fishTail.rotation.z = 0.45;
      sph(rig, 0.2, 0.02, 1.98, 0.09, 0xff9eb5, 1.3, 0.6, 0.4);
      sph(rig, 0.2, 0.02, 1.98, -0.09, 0xff9eb5, 1.3, 0.6, 0.4);
      sph(rig, 0.032, 0.24, 1.9, 0.13, 0x3a2417, 1, 1, 0.5);
      var HSPR = [0xe33e2b, 0x58b368, 0x4aa3df, 0xffd23e, 0xffffff];
      for (var hs = 0; hs < 6; hs++) {
        var hsp = box(rig, 0.05, 0.015, 0.015, -0.14 + (hs % 3) * 0.14,
          2.06 - Math.floor(hs / 3) * 0.07, 0.16, HSPR[hs % HSPR.length]);
        hsp.rotation.z = hs * 0.7;
      }
    } else if (staff && opt.themeId === "dessert") {
      /* 로즈핑크 리본 머리 장식 (오른쪽 위) */
      var wingL = sph(rig, 0.1, 0.16, 1.9, 0.14, 0xe33e5a, 1.35, 0.75, 0.5);
      wingL.rotation.z = 0.45;
      var wingR = sph(rig, 0.1, 0.36, 1.9, 0.14, 0xe33e5a, 1.35, 0.75, 0.5);
      wingR.rotation.z = -0.45;
      sph(rig, 0.055, 0.26, 1.9, 0.17, 0xffffff);
    } else {
      cyl(rig, 0.36, 0.37, 0.17, 0, 1.83, 0, hatColor, 24);
      var brim = box(rig, 0.42, 0.045, 0.3, 0, 1.77, 0.4, hatColor);
      brim.rotation.x = 0.08;
      sph(rig, 0.055, 0, 1.93, 0, hatColor);
    }
  }
  g.traverse(function (o) {
    if (o.isMesh) o.castShadow = true;
  });
  return {
    group: g,
    rig: rig,
    armL: armL,
    armR: armR,
    legL: legL,
    legR: legR,
    phase: Math.random() * 6,
    moving: false,
    speedNow: 0,
    facing: 0,
    holdTray: !!opt.holdTray,
    costumeSparks: costumeSparks,
  };
}
function animateChar(c, dt) {
  if (c.moving) c.phase += dt * (4.5 + c.speedNow * 1.6);
  var s = c.moving ? Math.sin(c.phase) : 0;
  var amp = c.moving ? 0.75 : 0.05;
  if (c.holdTray) {
    /* 양팔을 앞으로 들어 쟁반을 받친 자세 유지, 걸을 때만 살짝 들썩인다 */
    var trayArm =
      -1.18 +
      (c.moving
        ? Math.sin(c.phase * 2) * 0.035
        : Math.sin(G.time * 1.8 + c.phase) * 0.02);
    c.armL.rotation.x = trayArm;
    c.armR.rotation.x = trayArm;
  } else {
    c.armL.rotation.x =
      s * amp + (c.moving ? 0 : Math.sin(G.time * 1.8 + c.phase) * 0.05);
    c.armR.rotation.x =
      -s * amp + (c.moving ? 0 : Math.cos(G.time * 1.8 + c.phase) * 0.05);
  }
  c.legL.rotation.x = -s * (c.moving ? 0.85 : 0);
  c.legR.rotation.x = s * (c.moving ? 0.85 : 0);
  c.rig.position.y = c.moving
    ? Math.abs(Math.cos(c.phase)) * 0.07
    : Math.sin(G.time * 2 + c.phase) * 0.012;
  c.group.rotation.y = c.facing;
  animateCostumeSparkles(c.costumeSparks, G.time);
}
function moveChar(c, tx, tz, speed, dt, arriveDist) {
  var p = c.group.position;
  var dx = tx - p.x,
    dz = tz - p.z,
    d = Math.sqrt(dx * dx + dz * dz);
  var arrive = arriveDist || 0.12;
  if (d <= arrive) {
    c.moving = false;
    c.speedNow = 0;
    c._avoidSign = 0;
    return true;
  }
  var step = Math.min(d, speed * dt);
  var ux = dx / d,
    uz = dz / d;
  /* 한 번에 크게 움직이면 모서리를 파고들 수 있어 잘게 나눠 충돌을 본다 */
  var subSteps = Math.max(1, Math.ceil(step / 0.12));
  var subStep = step / subSteps;
  for (var s = 0; s < subSteps; s++) {
    var beforeX = p.x,
      beforeZ = p.z;
    p.x += ux * subStep;
    p.z += uz * subStep;
    resolveCollisions(p, 0.34, beforeZ);
    var movedX = p.x - beforeX,
      movedZ = p.z - beforeZ;
    var moved = Math.sqrt(movedX * movedX + movedZ * movedZ);
    /* 장애물 정면에 막혀 거의 못 움직이면 옆으로 미끄러져 돌아간다.
       방향은 한 번 정하면 도착할 때까지 유지해 좌우로 흔들리지 않는다. */
    if (moved < subStep * 0.3 && d - step > arrive) {
      if (!c._avoidSign) c._avoidSign = ux + uz >= 0 ? 1 : -1;
      p.x += -uz * c._avoidSign * subStep * 0.9;
      p.z += ux * c._avoidSign * subStep * 0.9;
      resolveCollisions(p, 0.34, beforeZ);
    }
  }
  c.facing = lerpAngle(c.facing, Math.atan2(dx, dz), Math.min(1, dt * 12));
  c.moving = true;
  c.speedNow = speed;
  var remainX = tx - p.x,
    remainZ = tz - p.z;
  if (Math.sqrt(remainX * remainX + remainZ * remainZ) <= arrive) {
    c._avoidSign = 0;
    return true;
  }
  return d - step <= arrive;
}

/* 충돌: 벽·바닥 가장자리(BOUNDS), 주방 카운터+사이드 스테이션(사각형),
   테이블·화분·입구 기둥·배달원(원형 tableObstacles)을 통과하지 못하게
   위치를 밀어낸다. 사장(조이스틱·WASD·탭)과 직원·손님이 모두 여기를
   거친다. 배달원 본인은 문으로 들어오는 연출이라 직접 움직인다. */
var tableObstacles = [];
function clampToBounds(p, prevZ) {
  p.x = clamp(p.x, BOUNDS.xMin, BOUNDS.x);
  if (p.z > BOUNDS.zMax) {
    /* 남쪽은 입구 통로로만 나갈 수 있다. 통로 밖에서 남쪽 경계를
       넘으려 하면 경계에서 막고, 이미 통로로 나가 있는 캐릭터가
       옆으로 벗어나려 하면 통로 너비 안에서 막는다(순간이동 방지). */
    var wasOutside = typeof prevZ === "number" && prevZ > BOUNDS.zMax;
    /* 통로 폭은 입구 기둥(ENTRANCE.x±1.25, 충돌 반경 합 약 0.5) 사이로
       좁힌다. 통로가 기둥 간격보다 넓으면 대각선으로 들어오는 직원이
       통로 경계와 기둥 사이에 끼어 못 들어온다(확장 전 매장에서 발생). */
    if (wasOutside || Math.abs(p.x - ENTRANCE.x) <= 0.7) {
      p.x = clamp(p.x, ENTRANCE.x - 0.7, ENTRANCE.x + 0.7);
      p.z = Math.min(p.z, BOUNDS.zMax + 2.35);
    } else {
      p.z = BOUNDS.zMax;
    }
  }
  p.z = Math.max(p.z, BOUNDS.zMin);
}
function resolveCollisions(p, r, prevZ) {
  /* 원형 장애물이 벽 쪽으로 밀어낼 수 있어 두 번 반복하고
     마지막에 경계로 다시 고정한다. */
  for (var round = 0; round < 2; round++) {
    clampToBounds(p, prevZ);
    /* 주방 카운터+사이드 스테이션 뒤쪽 전체를 금지 구역으로 본다.
       서쪽·북쪽은 벽이라 남쪽(홀 쪽)이나 동쪽 끝으로만 밀어낸다.
       동쪽 끝으로 돌아 카운터 뒤로 들어가는 것도 여기서 막힌다. */
    var counterX2 = 1.98 + r,
      counterZ2 = -3.68 + r;
    if (p.x > -6.58 - r && p.x < counterX2 && p.z < counterZ2 && p.z > -6.07 - r) {
      var pushSouth = counterZ2 - p.z;
      var pushEast = counterX2 - p.x;
      if (pushEast < pushSouth) p.x = counterX2;
      else p.z = counterZ2;
    }
    for (var i = 0; i < tableObstacles.length; i++) {
      var o = tableObstacles[i];
      var dx = p.x - o.x,
        dz = p.z - o.z,
        d = Math.sqrt(dx * dx + dz * dz),
        min = o.r + r;
      if (d < min) {
        if (d > 0.0001) {
          p.x = o.x + (dx / d) * min;
          p.z = o.z + (dz / d) * min;
        } else {
          /* 정확히 중심에 겹친 경우 남쪽으로 빼낸다 */
          p.z = o.z + min;
        }
      }
    }
  }
  clampToBounds(p, prevZ);
}

/* ============================================================ 환경 */
function floorTexture() {
  var cv = document.createElement("canvas");
  cv.width = cv.height = 512;
  var ctx = cv.getContext("2d");
  var tones = G.theme.colors.floorTones;
  ctx.fillStyle = tones[0];
  ctx.fillRect(0, 0, 512, 512);
  for (var row = 0; row < 8; row++) {
    for (var col = -1; col < 5; col++) {
      ctx.fillStyle = tones[(((row + col) % 4) + 4) % 4];
      ctx.fillRect(col * 128 + (row % 2) * 64, row * 64, 128, 64);
    }
  }
  ctx.strokeStyle = G.theme.colors.floorLine;
  ctx.lineWidth = 3;
  for (var y = 0; y <= 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  var tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.2, 1.8);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function hexCss(n) {
  return "#" + ("000000" + n.toString(16)).slice(-6);
}
function signTexture() {
  var cv = document.createElement("canvas");
  cv.width = 1024;
  cv.height = 256;
  var ctx = cv.getContext("2d");
  /* 별 5개 완성 매장은 황금 간판 + 왕관 표시 */
  var golden = typeof shopStar === "function" && shopStar(G.theme) >= 5;
  if (golden) {
    var grad = ctx.createLinearGradient(0, 0, 1024, 256);
    grad.addColorStop(0, "#f7c948");
    grad.addColorStop(0.5, "#ffe9a8");
    grad.addColorStop(1, "#e8a91c");
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = hexCss(G.theme.colors.accent);
  }
  rr(ctx, 6, 6, 1012, 244, 44);
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = golden ? "#8a5a00" : "#fffbf0";
  rr(ctx, 22, 22, 980, 212, 34);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "118px Jua, 'Apple SD Gothic Neo', sans-serif";
  ctx.fillStyle = golden ? "#5a3a00" : "#fffbf0";
  ctx.fillText(G.theme.signTitle, 512, 104);
  ctx.font = "52px Jua, sans-serif";
  ctx.fillStyle = golden ? "#8a5a00" : "#ffd23e";
  ctx.fillText(golden ? "★ ★ ★ ★ ★ 매장 완성!" : G.theme.signSub, 512, 196);
  if (golden) {
    /* 왕관 장식 (간판 위쪽 가운데) */
    ctx.fillStyle = "#fff3c4";
    ctx.strokeStyle = "#8a5a00";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(452, 52);
    ctx.lineTo(452, 14);
    ctx.lineTo(482, 38);
    ctx.lineTo(512, 6);
    ctx.lineTo(542, 38);
    ctx.lineTo(572, 14);
    ctx.lineTo(572, 52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  var tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
/* 별 5개 달성 순간 간판을 황금 간판으로 갈아끼운다 */
function refreshSignTexture() {
  if (envRefs && envRefs.sign && envRefs.sign.material) {
    var old = envRefs.sign.material.map;
    envRefs.sign.material.map = signTexture();
    envRefs.sign.material.needsUpdate = true;
    if (old && old.dispose) old.dispose();
  }
}
function menuTexture() {
  var cv = document.createElement("canvas");
  cv.width = 384;
  cv.height = 320;
  var ctx = cv.getContext("2d");
  ctx.fillStyle = "#3a2417";
  rr(ctx, 4, 4, 376, 312, 26);
  ctx.fill();
  ctx.fillStyle = "#fffbf0";
  rr(ctx, 18, 18, 348, 284, 18);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = hexCss(G.theme.colors.accent);
  ctx.font = "54px Jua, sans-serif";
  ctx.fillText("메 뉴", 192, 66);
  var cur = menuTierInfo(G.theme, G.menuTier),
    next = menuTierInfo(G.theme, G.menuTier + 1);
  ctx.fillStyle = "#3a2417";
  ctx.textAlign = "left";
  ctx.font = (cur.name.length > 6 ? "34px" : "42px") + " Jua, sans-serif";
  ctx.fillText(cur.name, 44, 140);
  ctx.textAlign = "right";
  ctx.font = "42px Jua, sans-serif";
  ctx.fillText(fmtNum(G.price), 340, 140);
  ctx.textAlign = "left";
  ctx.fillStyle = "#c9b8a6";
  ctx.font = (next.name.length > 6 ? "32px" : "38px") + " Jua, sans-serif";
  ctx.fillText(next.name + " (준비중)", 44, 208);
  ctx.fillStyle = "#8a6a52";
  ctx.font = "34px Jua, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("오늘도 맛있게!", 192, 272);
  var tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function refreshMenuBoard() {
  if (!menuMesh) return;
  var old = menuMesh.material.map;
  menuMesh.material.map = menuTexture();
  menuMesh.material.needsUpdate = true;
  if (old) old.dispose();
}

function posterTexture(variant) {
  /* variant 없음: 뒤쪽 벽 기본 포스터 / 1: 음식 크게 / 2: 문구 중심 (왼쪽 벽 홍보 포스터) */
  var W = variant ? 512 : 384, H = variant ? 384 : 320;
  var cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  var ctx = cv.getContext("2d");
  var accent = hexCss(G.theme.colors.accent);
  var accent2 = hexCss(G.theme.colors.accent2);
  if (variant === 1) {
    var grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, accent);
    grad.addColorStop(1, accent2);
    ctx.fillStyle = grad;
    rr(ctx, 4, 4, W - 8, H - 8, 30);
    ctx.fill();
    /* 색종이 점 장식 */
    var confetti = ["#ffffff", "#ffd23e", "#ff9eb5", "#9fe8ff"];
    for (var ci = 0; ci < 34; ci++) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = confetti[ci % confetti.length];
      ctx.beginPath();
      ctx.arc(28 + ((ci * 83) % (W - 56)), 26 + ((ci * 57) % (H - 52)), 4 + (ci % 3) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    /* 음식 뒤 크림 원판 */
    ctx.fillStyle = "#fffbf0";
    ctx.beginPath(); ctx.arc(W / 2, 168, 126, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = "#3a2417"; ctx.stroke();
  } else if (variant === 2) {
    ctx.fillStyle = "#fffbf0";
    rr(ctx, 4, 4, W - 8, H - 8, 30);
    ctx.fill();
    /* 위·아래 대각선 띠 */
    ctx.save();
    rr(ctx, 4, 4, W - 8, H - 8, 30);
    ctx.clip();
    for (var si = -2; si < 12; si++) {
      ctx.fillStyle = si % 2 ? accent : accent2;
      ctx.save(); ctx.translate(si * 56, 0); ctx.rotate(0.5);
      ctx.fillRect(0, -40, 28, 92);
      ctx.fillRect(0, H - 52, 28, 92);
      ctx.restore();
    }
    ctx.restore();
  } else {
    ctx.fillStyle = "#ffd23e";
    rr(ctx, 4, 4, W - 8, H - 8, 26);
    ctx.fill();
  }
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#3a2417";
  rr(ctx, 10, 10, W - 20, H - 20, 24);
  ctx.stroke();
  /* 음식 일러스트는 아래 분기들이 (192,145) 중심으로 그린다.
     홍보 포스터에서는 위치·크기만 바꿔 재사용한다. */
  ctx.save();
  if (variant === 1) {
    ctx.translate(W / 2, 168); ctx.scale(1.12, 1.12); ctx.translate(-192, -145);
  } else if (variant === 2) {
    ctx.translate(W / 2, 122); ctx.scale(0.68, 0.68); ctx.translate(-192, -145);
  }
  if (G.theme.stackShape === "iceCreamCone") {
    /* 큰 아이스크림 콘 */
    ctx.fillStyle = "#d99a4e";
    ctx.beginPath(); ctx.moveTo(122, 158); ctx.lineTo(262, 158); ctx.lineTo(192, 252); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = "#3a2417"; ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = "#b5774a";
    [[140,190,244,190],[158,218,226,218]].forEach(function(l){
      ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(l[2], l[3]); ctx.stroke();
    });
    ctx.fillStyle = "#ff9eb5"; ctx.beginPath(); ctx.arc(192, 142, 66, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = "#3a2417"; ctx.stroke();
    ctx.fillStyle = "#9fe8c9"; ctx.beginPath(); ctx.arc(192, 96, 50, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    var sprI = ["#e33e2b","#4aa3df","#ffd23e","#a855f7","#ffffff"];
    [[160,84],[196,72],[226,96],[172,132],[216,140],[192,116]].forEach(function(p,i){
      ctx.fillStyle = sprI[i % sprI.length];
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(i * 0.85);
      ctx.beginPath(); ctx.ellipse(0, 0, 13, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    });
    ctx.fillStyle = "#e33e2b"; ctx.beginPath(); ctx.arc(192, 46, 17, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = "#3a2417"; ctx.stroke();
    ctx.strokeStyle = "#58b368"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(196, 34); ctx.quadraticCurveTo(214, 18, 228, 24); ctx.stroke();
  } else if (G.theme.stackShape === "bungeoppang") {
    /* 큰 붕어빵 — 크림 + 뿌링클 */
    ctx.fillStyle = "#e8a94e";
    ctx.beginPath(); ctx.ellipse(204, 150, 96, 62, -0.06, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = "#3a2417"; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(116, 150); ctx.lineTo(66, 104); ctx.lineTo(72, 198); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ff9eb5";
    ctx.beginPath(); ctx.ellipse(204, 122, 88, 40, -0.06, Math.PI, 0); ctx.fill();
    [[150,138],[204,148],[258,136]].forEach(function(p){
      ctx.beginPath(); ctx.ellipse(p[0], p[1], 13, 20, 0, 0, Math.PI * 2); ctx.fill();
    });
    var sprP = ["#e33e2b","#58b368","#4aa3df","#ffd23e","#a855f7","#ffffff"];
    [[150,104],[192,92],[238,104],[170,122],[222,124],[204,108]].forEach(function(p,i){
      ctx.fillStyle = sprP[i % sprP.length];
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(i * 0.85);
      ctx.beginPath(); ctx.ellipse(0, 0, 14, 5.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    });
    ctx.fillStyle = "#3a2417"; ctx.beginPath(); ctx.arc(262, 152, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(265, 149, 3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#c9823e"; ctx.lineWidth = 5;
    [168, 208].forEach(function(x){
      ctx.beginPath(); ctx.arc(x, 168, 26, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    });
  } else if (G.theme.stackShape === "cakePlate") {
    /* 원형 케이크 */
    ctx.fillStyle="#ffeef5"; ctx.beginPath(); ctx.arc(192,152,88,0,Math.PI*2); ctx.fill();
    ctx.lineWidth=7; ctx.strokeStyle="#3a2417"; ctx.stroke();
    ctx.fillStyle="#fff0f3"; ctx.beginPath(); ctx.arc(192,152,72,0,Math.PI*2); ctx.fill();
    /* 프로스팅 방울 */
    for(var fw=0;fw<10;fw++){
      var fa=fw/10*Math.PI*2;
      ctx.fillStyle="#ffffff";
      ctx.beginPath(); ctx.arc(192+Math.cos(fa)*72,152+Math.sin(fa)*72,9,0,Math.PI*2); ctx.fill();
    }
    /* 딸기 */
    ctx.fillStyle="#e33e5a"; ctx.beginPath(); ctx.ellipse(192,142,16,13,0,0,Math.PI*2); ctx.fill();
    ctx.lineWidth=3; ctx.strokeStyle="#3a2417"; ctx.stroke();
    ctx.fillStyle="#58b368"; ctx.beginPath(); ctx.ellipse(192,130,5,7,0,0,Math.PI*2); ctx.fill();
    /* 작은 꽃 장식 */
    [[225,135],[162,148],[215,168]].forEach(function(p){
      ctx.fillStyle="#ff9eb5"; ctx.beginPath(); ctx.arc(p[0],p[1],8,0,Math.PI*2); ctx.fill();
      ctx.fillStyle="#ffffff"; ctx.beginPath(); ctx.arc(p[0],p[1],3,0,Math.PI*2); ctx.fill();
    });
  } else if (G.theme.stackShape === "ramenBowl") {
    /* 라멘 그릇 일러스트 */
    ctx.fillStyle="#2e4a6b";
    ctx.beginPath(); ctx.ellipse(192,195,100,58,0,0,Math.PI); ctx.closePath(); ctx.fill();
    ctx.lineWidth=7; ctx.strokeStyle="#3a2417"; ctx.stroke();
    ctx.fillStyle="#ffffff";
    ctx.beginPath(); ctx.ellipse(192,137,104,22,0,Math.PI,0); ctx.fill();
    ctx.lineWidth=6; ctx.strokeStyle="#3a2417"; ctx.stroke();
    ctx.fillStyle="#8a5a2b";
    ctx.beginPath(); ctx.ellipse(192,137,96,18,0,Math.PI,0); ctx.fill();
    ctx.fillStyle="#f7d774";
    ctx.beginPath(); ctx.ellipse(178,134,42,13,0.4,Math.PI,0); ctx.fill();
    ctx.fillStyle="#b56a4a";
    ctx.beginPath(); ctx.ellipse(228,130,22,10,-0.2,0,Math.PI*2); ctx.fill();
    ctx.lineWidth=3; ctx.strokeStyle="#3a2417"; ctx.stroke();
    ctx.fillStyle="#1e2b26";
    ctx.save(); ctx.translate(152,120); ctx.rotate(-0.3); ctx.fillRect(-8,-16,16,32); ctx.restore();
    ctx.lineWidth=2; ctx.strokeStyle="#3a2417";
    ctx.save(); ctx.translate(152,120); ctx.rotate(-0.3); ctx.strokeRect(-8,-16,16,32); ctx.restore();
    ctx.fillStyle="#58b368";
    [[200,122],[212,118],[224,122]].forEach(function(p){
      ctx.beginPath(); ctx.ellipse(p[0],p[1],4,7,0,0,Math.PI*2); ctx.fill();
    });
  } else if (G.theme.stackShape === "sushiTray") {
    /* 스시 2개 — 흰 밥 + 연어·참치 네타 */
    [[160,148,0xff9e7a],[222,158,0xe33e5a]].forEach(function(s){
      ctx.fillStyle="#f8f8f8"; ctx.beginPath(); ctx.ellipse(s[0],s[1],52,30,-0.08,0,Math.PI*2); ctx.fill();
      ctx.lineWidth=6; ctx.strokeStyle="#3a2417"; ctx.stroke();
      ctx.fillStyle=s[2]; ctx.beginPath(); ctx.ellipse(s[0],s[1]-18,47,19,-0.08,0,Math.PI*2); ctx.fill();
      ctx.lineWidth=4; ctx.strokeStyle="#3a2417"; ctx.stroke();
    });
    ctx.fillStyle="#7ac74f"; ctx.beginPath(); ctx.arc(145,196,16,0,Math.PI*2); ctx.fill(); /* 와사비 */
    ctx.fillStyle="#ffc9d6"; ctx.beginPath(); ctx.ellipse(166,200,16,8,0.4,0,Math.PI*2); ctx.fill(); /* 생강 */
  } else if (G.theme.stackShape === "pizzaBox") {
    /* 큰 피자 */
    ctx.fillStyle = "#e8a94e";
    ctx.beginPath();
    ctx.arc(192, 142, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#3a2417";
    ctx.stroke();
    ctx.fillStyle = "#ffd23e";
    ctx.beginPath();
    ctx.arc(192, 142, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c22e1f";
    [
      [160, 108],
      [224, 118],
      [186, 164],
      [140, 156],
      [232, 172],
    ].forEach(function (p) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#8a1f14";
      ctx.stroke();
    });
    ctx.fillStyle = "#3e9e5f";
    [
      [196, 96],
      [152, 196],
      [238, 142],
    ].forEach(function (p) {
      ctx.beginPath();
      ctx.ellipse(p[0], p[1], 14, 8, 0.6, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (G.theme.stackShape === "donut") {
    /* 큰 도넛 */
    ctx.fillStyle = "#f5c27a"; /* 반죽 */
    ctx.beginPath(); ctx.arc(192, 138, 90, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = "#3a2417"; ctx.stroke();
    ctx.fillStyle = hexCss(G.theme.colors.accent); /* 프로스팅 */
    ctx.beginPath(); ctx.arc(192, 138, 70, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffd23e"; /* 도넛 구멍 */
    ctx.beginPath(); ctx.arc(192, 138, 36, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = "#3a2417"; ctx.stroke();
    var sprC = ["#e33e2b","#4aa3df","#58b368","#fda4cf","#fff8d8"];
    [[148,106],[234,114],[170,170],[218,164],[192,96],[158,152],[226,140]].forEach(function(p,i){
      ctx.fillStyle = sprC[i % sprC.length];
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(i * 0.85);
      ctx.beginPath(); ctx.ellipse(0, 0, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  } else {
    /* 큰 버거 */
    ctx.fillStyle = "#f0a94e";
    ctx.beginPath();
    ctx.arc(192, 150, 88, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#3a2417";
    ctx.stroke();
    ctx.fillStyle = "#fff3d6";
    [
      [150, 105],
      [192, 88],
      [234, 105],
      [170, 122],
      [214, 122],
    ].forEach(function (p) {
      ctx.beginPath();
      ctx.ellipse(p[0], p[1], 11, 6, 0.5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = "#58b368";
    rr(ctx, 98, 152, 188, 20, 10);
    ctx.fill();
    ctx.fillStyle = "#7a4322";
    rr(ctx, 104, 174, 176, 24, 12);
    ctx.fill();
    ctx.fillStyle = "#f0a94e";
    rr(ctx, 104, 200, 176, 26, 13);
    ctx.fill();
  }
  ctx.restore();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (variant === 1) {
    /* 하단 알약 배지 + 짧은 감탄 문구 */
    ctx.fillStyle = "#3a2417";
    rr(ctx, W / 2 - 128, H - 72, 256, 54, 27);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "42px Jua, 'Apple SD Gothic Neo', sans-serif";
    ctx.fillText(G.theme.posterText, W / 2, H - 44);
  } else if (variant === 2) {
    ctx.fillStyle = accent;
    ctx.font = "64px Jua, 'Apple SD Gothic Neo', sans-serif";
    ctx.fillText(G.theme.posterSlogan || G.theme.posterText, W / 2, 232);
    ctx.fillStyle = "#6b4a33";
    ctx.font = "34px Jua, 'Apple SD Gothic Neo', sans-serif";
    ctx.fillText(G.theme.posterSub || "", W / 2, 282);
    ctx.fillStyle = accent;
    rr(ctx, W / 2 - 104, H - 58, 208, 40, 20);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "27px Jua, 'Apple SD Gothic Neo', sans-serif";
    ctx.fillText(G.theme.signTitle, W / 2, H - 37);
  } else {
    ctx.fillStyle = accent;
    ctx.font = "58px Jua, 'Apple SD Gothic Neo', sans-serif";
    ctx.fillText(G.theme.posterText, 192, 282);
  }
  var tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
var menuMesh = null;
var envRefs = null;
/* ============================================================ 크리스마스 장식 세트 */
/* 음식 모형 나열 페이지 장식 탭 디자인을 게임 매장에 그대로 붙인다.
   매장 구조는 그대로 두고 아이템만 얹는다:
   빈 공간(북동쪽 모서리) 반짝이는 트리, 테이블 위 가랜드·오너먼트·촛불
   (기존 화병과 교체), 빈 벽 리스, 벽/지붕 처마 전구 줄.
   전구·오너먼트는 반짝이는 빛(글로우 스프라이트 + emissive 점멸),
   촛불은 불꽃이 흔들리는 애니메이션이 있다.
   구매/적용 상태는 profile.ownedDecorations/equippedDecoration에 저장. */
var decorAnim = null; /* { bulbs:[], glows:[], flames:[] } 현재 장식 애니메이션 */
var decorGroup = null; /* 현재 매장에 붙은 장식 테마 그룹 */
var decorWallGroup = null; /* 벽 전구 줄 그룹 (확장하면 벽 길이에 맞춰 다시 짓는다) */
var decorWallBuiltExp = null; /* 벽 전구 줄을 마지막으로 지은 확장 단계 */
var decorLightMix = 0; /* 0=평소 조명, 1=장식 저녁 조명 (부드럽게 전환) */
function newDecorAnim() { return { bulbs: [], glows: [], flames: [] }; }
function decorOn() {
  return !!equippedDecorationTheme();
}
/* 장식 전용 매끈한 재질 (flatShading 없음, 나열 페이지 질감) */
var _decorMatCache = {};
function decorMat(color, rough) {
  var k = color + "_" + (rough || 0.5);
  if (!_decorMatCache[k])
    _decorMatCache[k] = new THREE.MeshStandardMaterial({
      color: color, roughness: rough || 0.5, metalness: 0.02,
    });
  return _decorMatCache[k];
}
function dMesh(parent, geo, x, y, z, color, rough) {
  var m = new THREE.Mesh(geo, decorMat(color, rough));
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
function dSph(parent, r, x, y, z, color, sx, sy, sz, rough) {
  var m = dMesh(parent, new THREE.SphereGeometry(r, 18, 14), x, y, z, color, rough);
  m.scale.set(sx || 1, sy || 1, sz || 1);
  return m;
}
/* 둥근 빛 번짐 텍스처: 중심이 밝고 가장자리로 은은하게 사라지는 원.
   촛불·전구의 둥근 후광에 쓴다 (별 스파클과 겹쳐 반짝이게). */
var _softGlowTex = null;
function softGlowTexture() {
  if (_softGlowTex) return _softGlowTex;
  var cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  var ctx = cv.getContext("2d");
  var grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  _softGlowTex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) _softGlowTex.colorSpace = THREE.SRGBColorSpace;
  return _softGlowTex;
}
/* 빛 번짐: soft=true면 둥근 후광, 아니면 별 스파클 (가산 합성).
   owner는 벽 전구 줄처럼 나중에 걷어낼 묶음을 구분하는 이름표다. */
function addDecorGlow(parent, x, y, z, color, scale, anim, phase, soft, owner) {
  var sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: soft ? softGlowTexture() : sparkTexture(), color: color,
    transparent: true, opacity: soft ? 0.5 : 0.75,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  sp.position.set(x, y, z);
  sp.scale.set(scale, scale, 1);
  parent.add(sp);
  if (anim) anim.glows.push({
    sp: sp, base: scale, phase: phase || 0,
    baseOpacity: soft ? 0.5 : 0.75, owner: owner || "",
  });
  return sp;
}
var BULB_COLORS = [0xff4d4d, 0xffd23e, 0x58d68a, 0x5ab0ff, 0xff8ac2];
/* 전구 하나: emissive 구 + 둥근 후광 + 별 반짝이.
   점멸은 animateDecoration이 맡는다. */
function addBulb(parent, x, y, z, color, r, anim, phase, owner) {
  var m = new THREE.Mesh(
    new THREE.SphereGeometry(r, 14, 12),
    new THREE.MeshStandardMaterial({
      color: color, roughness: 0.3, metalness: 0,
      emissive: color, emissiveIntensity: 1.25,
    }),
  );
  m.position.set(x, y, z);
  m.scale.y = 1.25; /* 전구처럼 살짝 길쭉하게 */
  parent.add(m);
  addDecorGlow(parent, x, y, z, color, r * 7.5, anim, phase, true, owner);
  addDecorGlow(parent, x, y, z, color, r * 4.2, anim, phase + 1.7, false, owner);
  if (anim) anim.bulbs.push({ mat: m.material, phase: phase || 0, owner: owner || "" });
  return m;
}
/* 늘어지는 전구 줄: 두 끝점 사이를 처지게(sag) 잇고 전구를 단다 */
function addBulbString(parent, ax, ay, az, bx, by, bz, count, sag, anim, seed, owner, bulbR) {
  var prev = null;
  for (var i = 0; i <= count; i++) {
    var t = i / count;
    var x = ax + (bx - ax) * t;
    var y = ay + (by - ay) * t - Math.sin(t * Math.PI) * sag;
    var z = az + (bz - az) * t;
    if (prev) tubeBetween(parent, prev.x, prev.y, prev.z, x, y, z, 0.014, 0x2e4a34);
    prev = { x: x, y: y, z: z };
  }
  /* 전구는 구간 사이사이 가운데에 달아 양 끝까지 고르게 찬다 */
  for (var j = 0; j < count; j++) {
    var bt = (j + 0.5) / count;
    var bx2 = ax + (bx - ax) * bt;
    var by2 = ay + (by - ay) * bt - Math.sin(bt * Math.PI) * sag;
    var bz2 = az + (bz - az) * bt;
    dMesh(parent, new THREE.CylinderGeometry(0.04, 0.046, 0.08, 10),
      bx2, by2 - 0.04, bz2, 0x2e4a34, 0.6);
    addBulb(parent, bx2, by2 - 0.16, bz2,
      BULB_COLORS[(j + (seed || 0)) % BULB_COLORS.length], bulbR || 0.075, anim,
      j * 0.9 + (seed || 0), owner);
  }
}
/* 반짝이는 크리스마스 트리 (화분 + 층층이 가지 + 오너먼트·전구·별 + 선물) */
function makeChristmasTree(parent, x, z, scale, anim) {
  var g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale || 1);
  parent.add(g);
  /* 화분 + 줄기 */
  dMesh(g, new THREE.CylinderGeometry(0.34, 0.26, 0.42, 20), 0, 0.21, 0, 0xb03a2e, 0.55);
  dMesh(g, new THREE.TorusGeometry(0.34, 0.045, 10, 24), 0, 0.42, 0, 0xffd23e, 0.4)
    .rotation.x = Math.PI / 2;
  dMesh(g, new THREE.CylinderGeometry(0.09, 0.12, 0.4, 12), 0, 0.55, 0, 0x7a4a2a, 0.7);
  /* 가지 층 4단 (아래가 넓고 위로 좁아지는 원뿔 + 둥근 가장자리 구) */
  var layers = [
    { r: 0.92, y: 1.02, h: 0.95 }, { r: 0.74, y: 1.5, h: 0.9 },
    { r: 0.55, y: 1.95, h: 0.85 }, { r: 0.36, y: 2.36, h: 0.8 },
  ];
  layers.forEach(function (L, li) {
    dMesh(g, new THREE.ConeGeometry(L.r, L.h, 24), 0, L.y, 0,
      li % 2 ? 0x2e7d4f : 0x35965e, 0.65);
    for (var i = 0; i < 10; i++) {
      var a = (i / 10) * Math.PI * 2 + li * 0.5;
      dSph(g, 0.13, Math.cos(a) * L.r * 0.92, L.y - L.h * 0.42,
        Math.sin(a) * L.r * 0.92, li % 2 ? 0x35965e : 0x2e7d4f, 1, 0.75, 1, 0.65);
    }
  });
  /* 나선 전구 줄 */
  for (var i = 0; i < 26; i++) {
    var t = i / 25;
    var a2 = t * Math.PI * 6 + 0.6;
    var r2 = 0.95 - t * 0.68;
    addBulb(g, Math.cos(a2) * r2, 0.72 + t * 1.95, Math.sin(a2) * r2,
      BULB_COLORS[i % BULB_COLORS.length], 0.062, anim, i * 0.7);
  }
  /* 오너먼트 볼 (빨강·금색) */
  for (var j = 0; j < 18; j++) {
    var t2 = (j % 6) / 6 + Math.floor(j / 6) * 0.3;
    var a3 = j * 2.4;
    var r3 = 0.92 - t2 * 0.6;
    dSph(g, 0.075, Math.cos(a3) * r3, 0.78 + t2 * 1.8, Math.sin(a3) * r3,
      j % 2 ? 0xffd23e : 0xe33e2b, 1, 1, 1, 0.25);
  }
  /* 꼭대기 별 + 큰 빛 번짐 */
  var star = dMesh(g, new THREE.OctahedronGeometry(0.17), 0, 2.92, 0, 0xffd23e, 0.25);
  star.material = new THREE.MeshStandardMaterial({
    color: 0xffd23e, roughness: 0.25, metalness: 0.1,
    emissive: 0xffb81e, emissiveIntensity: 0.85,
  });
  star.scale.y = 1.5;
  if (anim) anim.bulbs.push({ mat: star.material, phase: 0.4 });
  addDecorGlow(g, 0, 2.92, 0, 0xffd23e, 1.35, anim, 0.4, true);
  addDecorGlow(g, 0, 2.92, 0, 0xffd23e, 0.95, anim, 2.1);
  /* 바닥 선물 상자 */
  [[-0.72, 0.42, 0xe33e2b], [0.68, 0.5, 0x2e7d4f], [0.15, 0.82, 0xffd23e]]
    .forEach(function (p, i) {
      var s = 0.34 - i * 0.05;
      var gift = dMesh(g, new THREE.BoxGeometry(s, s * 0.75, s), p[0], s * 0.375, p[1], p[2], 0.5);
      gift.rotation.y = i * 0.5;
      var rib = dMesh(g, new THREE.BoxGeometry(s * 1.02, s * 0.78, s * 0.24),
        p[0], s * 0.375, p[1], 0xffffff, 0.45);
      rib.rotation.y = i * 0.5;
    });
  return g;
}
/* 리스: 초록 링 + 잎·빨간 열매·금볼 + 리본 + 반짝이 */
function makeWreath(parent, x, y, z, rotY, scale, anim) {
  var g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY || 0;
  g.scale.setScalar(scale || 1);
  parent.add(g);
  dMesh(g, new THREE.TorusGeometry(0.42, 0.13, 14, 32), 0, 0, 0, 0x2e7d4f, 0.65);
  for (var i = 0; i < 16; i++) {
    var a = (i / 16) * Math.PI * 2;
    dSph(g, 0.11, Math.cos(a) * 0.44, Math.sin(a) * 0.44, 0.05,
      i % 2 ? 0x35965e : 0x2e7d4f, 1, 1, 0.7, 0.65);
    if (i % 2 === 0)
      dSph(g, 0.055, Math.cos(a + 0.2) * 0.42, Math.sin(a + 0.2) * 0.42, 0.15,
        i % 4 === 0 ? 0xe33e2b : 0xffd23e, 1, 1, 1, 0.25);
  }
  /* 아래 리본 */
  dSph(g, 0.09, 0, -0.48, 0.12, 0xe33e2b, 1, 0.8, 0.6, 0.45);
  [-1, 1].forEach(function (side) {
    var loop = dMesh(g, new THREE.ConeGeometry(0.11, 0.3, 12),
      side * 0.16, -0.5, 0.1, 0xe33e2b, 0.45);
    loop.rotation.z = side * 1.15;
    var tail = dMesh(g, new THREE.BoxGeometry(0.09, 0.3, 0.03),
      side * 0.1, -0.68, 0.08, 0xc22e1f, 0.5);
    tail.rotation.z = side * 0.25;
  });
  addDecorGlow(g, 0.3, 0.34, 0.18, 0xffd23e, 0.42, anim, 1.3);
  addDecorGlow(g, -0.34, -0.2, 0.18, 0xff8ac2, 0.36, anim, 2.6);
  return g;
}
/* 테이블 위 장식: 초록 가랜드 링 + 빨간 오너먼트·솔방울 + 흔들리는 촛불 */
function makeTableCenterpiece(parent, anim) {
  var g = new THREE.Group();
  parent.add(g);
  var ring = dMesh(g, new THREE.TorusGeometry(0.34, 0.085, 12, 30), 0, 0.05, 0, 0x2e7d4f, 0.65);
  ring.rotation.x = Math.PI / 2;
  for (var i = 0; i < 12; i++) {
    var a = (i / 12) * Math.PI * 2;
    dSph(g, 0.085, Math.cos(a) * 0.35, 0.08, Math.sin(a) * 0.35,
      i % 2 ? 0x35965e : 0x2e7d4f, 1, 0.8, 1, 0.65);
    if (i % 3 === 0)
      dSph(g, 0.06, Math.cos(a + 0.25) * 0.34, 0.14, Math.sin(a + 0.25) * 0.34,
        0xe33e2b, 1, 1, 1, 0.25);
    if (i % 4 === 2) {
      var pine = dMesh(g, new THREE.ConeGeometry(0.055, 0.13, 10),
        Math.cos(a) * 0.3, 0.12, Math.sin(a) * 0.3, 0x8a5a3b, 0.7);
      pine.rotation.x = Math.PI;
    }
  }
  /* 촛불: 받침 + 양초 + 흔들리는 불꽃 */
  dMesh(g, new THREE.CylinderGeometry(0.13, 0.16, 0.05, 18), 0, 0.03, 0, 0xffd23e, 0.35);
  dMesh(g, new THREE.CylinderGeometry(0.075, 0.085, 0.3, 16), 0, 0.2, 0, 0xfff6e8, 0.45);
  dMesh(g, new THREE.TorusGeometry(0.08, 0.02, 8, 18), 0, 0.35, 0, 0xe33e2b, 0.45)
    .rotation.x = Math.PI / 2;
  var flame = new THREE.Group();
  flame.position.set(0, 0.42, 0);
  g.add(flame);
  var outer = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 14, 12),
    new THREE.MeshStandardMaterial({
      color: 0xff9a3e, roughness: 0.4, emissive: 0xff7a1e, emissiveIntensity: 1.4,
      transparent: true, opacity: 0.92,
    }),
  );
  outer.scale.set(0.75, 1.7, 0.75);
  outer.position.y = 0.07;
  flame.add(outer);
  var inner = new THREE.Mesh(
    new THREE.SphereGeometry(0.03, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8 }),
  );
  inner.scale.set(0.7, 1.6, 0.7);
  inner.position.y = 0.05;
  flame.add(inner);
  /* 둥근 빛이 은은하게 번지는 후광 + 주변 반짝이 */
  var glow = addDecorGlow(flame, 0, 0.08, 0, 0xffb45e, 1.15, null, 0, true);
  glow.material.opacity = 0.55;
  for (var si = 0; si < 5; si++) {
    var sa = (si / 5) * Math.PI * 2 + 0.5;
    addDecorGlow(g, Math.cos(sa) * 0.3, 0.42 + (si % 2) * 0.14,
      Math.sin(sa) * 0.3, si % 2 ? 0xffd23e : 0xffb45e, 0.22, anim, si * 1.3);
  }
  if (anim) anim.flames.push({
    group: flame, outer: outer, glow: glow,
    phase: Math.random() * Math.PI * 2,
  });
  return g;
}
/* 벽 전구 줄을 현재 벽 길이 끝까지 맞춰 다시 짓는다.
   확장하면 동쪽·남쪽으로 벽이 길어지므로, 확장 단계가 바뀔 때마다
   (애니메이션 중에는 0.08단계마다) 줄을 걷어내고 끝까지 다시 단다.
   뒤쪽 벽은 주방 알코브 구간(한 줄 뒤로 물린 벽)과 그 동쪽 구간으로
   나눠 각 벽면을 따라 달고, 서쪽 벽은 알코브 북쪽 끝부터 남쪽
   끝까지 단다. 구간 길이는 약 3.2로 나눠 늘어지는 모양을 유지한다. */
function layoutChristmasBulbStrings(exp, force) {
  if (!decorWallGroup || !decorAnim) return;
  if (!force && decorWallBuiltExp !== null &&
      Math.abs(exp - decorWallBuiltExp) < 0.08) return;
  decorWallBuiltExp = exp;
  /* 옛 줄 걷어내기 (캐시 재질은 공유라 지우지 않고 지오메트리만 정리) */
  while (decorWallGroup.children.length) {
    var child = decorWallGroup.children[0];
    decorWallGroup.remove(child);
    if (child.geometry) child.geometry.dispose();
    if (child.isSprite && child.material) child.material.dispose();
  }
  decorAnim.bulbs = decorAnim.bulbs.filter(function (b) { return b.owner !== "wall"; });
  decorAnim.glows = decorAnim.glows.filter(function (gl) { return gl.owner !== "wall"; });
  var size = typeof storeSizeAt === "function"
    ? storeSizeAt(exp) : { w: 13.4, d: 10.6 };
  var nwX = typeof STORE_NW !== "undefined" ? STORE_NW.x : -6.7;
  var nwZ = typeof STORE_NW !== "undefined" ? STORE_NW.z : -5.3;
  var alcoveDepth = typeof KITCHEN_ALCOVE_DEPTH !== "undefined"
    ? KITCHEN_ALCOVE_DEPTH : 0.75;
  var alcoveEastX = typeof KITCHEN_ALCOVE_EAST_X !== "undefined"
    ? KITCHEN_ALCOVE_EAST_X : 2.35;
  var kitchenWallZ = typeof KITCHEN_WALL_Z !== "undefined"
    ? KITCHEN_WALL_Z : nwZ - alcoveDepth - 0.02;
  var y = 2.56;
  /* 뒤쪽 벽 처마 아래: 주방 알코브 구간은 뒤로 물린 벽면(z=-5.83)을,
     동쪽 구간은 원래 벽면(z=-5.08)을 따라 각 끝까지 */
  var backRuns = [
    { x0: nwX + 0.08, x1: alcoveEastX - 0.08, z: kitchenWallZ + 0.24 },
    { x0: alcoveEastX + 0.08, x1: nwX + size.w - 0.08, z: nwZ + 0.22 },
  ];
  backRuns.forEach(function (run, runIdx) {
    var runLen = run.x1 - run.x0;
    var segs = Math.max(1, Math.round(runLen / 3.2));
    for (var i = 0; i < segs; i++) {
      var x0 = run.x0 + (runLen / segs) * i;
      var x1 = run.x0 + (runLen / segs) * (i + 1);
      addBulbString(decorWallGroup, x0, y, run.z, x1, y, run.z,
        Math.max(5, Math.round((x1 - x0) / 0.45)), 0.34, decorAnim,
        runIdx * 3 + i, "wall");
    }
  });
  /* 서쪽 벽 처마 아래: 알코브 북쪽 끝부터 남쪽 끝까지 */
  var westStartZ = nwZ - alcoveDepth + 0.08;
  var westLen = size.d + alcoveDepth - 0.16;
  var westSegs = Math.max(1, Math.round(westLen / 3.2));
  for (var j = 0; j < westSegs; j++) {
    var z0 = westStartZ + (westLen / westSegs) * j;
    var z1 = westStartZ + (westLen / westSegs) * (j + 1);
    addBulbString(decorWallGroup, -6.48, y, z0, -6.48, y, z1,
      Math.max(5, Math.round((z1 - z0) / 0.45)), 0.34, decorAnim, j + 2, "wall");
  }
}
/* 크리스마스 매장 세트 배치: 트리(빈 모서리) + 리스(빈 벽) + 전구 줄(벽/지붕 처마).
   parent 아래에 그룹을 만들어 반환한다 (장식 테마 buildStore 규약). */
function buildChristmasStoreDecor(parent, anim) {
  var g = new THREE.Group();
  parent.add(g);
  /* 트리: 북동쪽 빈 모서리 (주방·테이블 동선 밖) */
  makeChristmasTree(g, 5.95, -4.3, 0.92, anim);
  /* 리스: 주방 알코브 뒤쪽 벽의 간판 옆 빈 공간, 서쪽 벽 포스터 사이, 서쪽 남쪽 빈 벽 */
  makeWreath(g, 1.72, 1.98, -5.85, 0, 0.85, anim);
  makeWreath(g, -6.5, 1.98, -0.6, Math.PI / 2, 0.92, anim);
  makeWreath(g, -6.5, 1.98, 3.55, Math.PI / 2, 0.92, anim);
  /* 전구 줄: 현재 벽 길이 끝까지 (확장하면 layoutChristmasBulbStrings가 다시 단다) */
  decorWallGroup = new THREE.Group();
  g.add(decorWallGroup);
  decorWallBuiltExp = null;
  layoutChristmasBulbStrings(
    typeof G !== "undefined" && G ? G.expansion || 0 : 0, true);
  return g;
}
/* 장식 켜고 끄기: 매장 세트 + 테이블 장식(화병과 교체)을 함께 토글 */
function applyDecorationVisibility() {
  var on = decorOn();
  if (decorGroup) decorGroup.visible = on;
  G.tables.forEach(function (t) {
    if (t.decorCenterpiece) t.decorCenterpiece.visible = on && t.unlocked;
    if (t.vaseParts) t.vaseParts.forEach(function (m) { m.visible = !on; });
  });
}
/* 테이블 장식을 현재 테마 것으로 다시 만든다 (테마 교체·구매 시).
   촛불 등 테이블 애니메이션 등록은 decorAnim.flames를 비우고 다시 채운다. */
function refreshTableDecor() {
  var theme = equippedDecorationTheme();
  if (decorAnim) decorAnim.flames = [];
  G.tables.forEach(function (t) {
    if (t.decorCenterpiece) {
      t.group.remove(t.decorCenterpiece);
      t.decorCenterpiece = null;
    }
    if (theme && theme.buildTable) {
      var cp = theme.buildTable(t.group, decorAnim);
      cp.position.set(0, 0.97, 0); /* 테이블 중앙 */
      t.decorCenterpiece = cp;
    }
  });
  applyDecorationVisibility();
}
/* 현재 적용 중인 장식 테마로 매장 세트를 (다시) 짓는다.
   월드 재구축(가게 전환)과 장식 구매·적용·해제 때 호출한다. */
function buildStoreDecoration() {
  if (decorGroup && decorGroup.parent) decorGroup.parent.remove(decorGroup);
  decorGroup = null;
  decorWallGroup = null;
  decorWallBuiltExp = null;
  decorAnim = newDecorAnim();
  var theme = equippedDecorationTheme();
  if (theme && theme.buildStore)
    decorGroup = theme.buildStore(worldGroup, decorAnim);
  refreshTableDecor();
}
/* 전구 점멸 + 빛 번짐 맥동 + 촛불 흔들림 */
function animateDecoration(anim, t) {
  if (!anim) return;
  anim.bulbs.forEach(function (b) {
    b.mat.emissiveIntensity = 0.95 + 0.85 * (0.5 + 0.5 * Math.sin(t * 3.2 + b.phase));
  });
  anim.glows.forEach(function (gl) {
    var p = 0.5 + 0.5 * Math.sin(t * 3.2 + gl.phase);
    gl.sp.material.opacity = (gl.baseOpacity || 0.75) * (0.55 + 0.65 * p);
    var s = gl.base * (0.82 + 0.36 * p);
    gl.sp.scale.set(s, s, 1);
  });
  anim.flames.forEach(function (f) {
    var flick = Math.sin(t * 11 + f.phase) * 0.5 + Math.sin(t * 17.3 + f.phase * 2) * 0.5;
    f.group.rotation.z = Math.sin(t * 6.5 + f.phase) * 0.09;
    f.group.rotation.x = Math.cos(t * 5.3 + f.phase) * 0.06;
    f.outer.scale.set(0.75 + flick * 0.08, 1.7 + flick * 0.22, 0.75 + flick * 0.08);
    f.glow.material.opacity = 0.5 + flick * 0.14;
    var gs = 1.15 * (1 + flick * 0.1);
    f.glow.scale.set(gs, gs, 1);
  });
}


/* 장식 저녁 조명: evening 테마 적용 중에는 전체 조명을 낮춰
   전구·촛불 빛이 은은하게 빛나는 나열 페이지 분위기로 바꾸고,
   해제하면 평소 조명으로 부드럽게 돌아온다. 매 프레임 호출. */
var _decorSkyDay = new THREE.Color(0x9fd8ef);
var _decorSkyEvening = new THREE.Color(0x1e3d33);
function updateDecorationLighting(dt) {
  var theme = equippedDecorationTheme();
  var target = theme && theme.evening ? 1 : 0;
  if (decorLightMix !== target) {
    var step = (dt || 0.016) * 1.8;
    decorLightMix += Math.sign(target - decorLightMix) *
      Math.min(step, Math.abs(target - decorLightMix));
  }
  var m = decorLightMix;
  if (typeof hemiLight !== "undefined" && hemiLight)
    hemiLight.intensity = 0.95 + (0.4 - 0.95) * m;
  if (typeof sun !== "undefined" && sun)
    sun.intensity = 1.9 + (0.55 - 1.9) * m;
  if (typeof warm !== "undefined" && warm)
    warm.intensity = 12 + (24 - 12) * m;
  if (typeof renderer !== "undefined" && renderer)
    renderer.toneMappingExposure = 1.12 + (0.92 - 1.12) * m;
  if (typeof scene !== "undefined" && scene && G && G.theme) {
    _decorSkyDay.set(G.theme.colors.sky);
    scene.background.copy(_decorSkyDay).lerp(_decorSkyEvening, m);
    scene.fog.color.copy(scene.background);
  }
}

/* ============================================================ 장식 테마 데이터 */
/* 장식 테마 하나 = 데이터 객체 하나. 상점 장식 탭·마이페이지 장식 탭·
   구매/적용/저장 로직은 전부 이 표를 보고 동작하므로, 새 이벤트 장식은
   여기에 객체 하나를 추가하면 된다.

   새 장식 테마 추가 방법:
   1. 아래 DECORATION_THEMES에 객체를 추가한다.
      id: 저장에 쓰이는 고유 id (영문 소문자, 한 번 정하면 바꾸지 말 것)
      name: 상점·마이페이지에 보이는 이름
      desc: 상점 행 아래 한 줄 설명
      price: 가격 (숫자는 js/data/balance.js BALANCE.decorations에 두고 참조)
      bg: 상점 미리보기 배경 그라디언트 [위 색, 아래 색]
      evening: true면 적용 중 전체 조명을 낮춘 저녁 분위기 (선택)
      musicTheme: 적용 중 바꿀 배경음악 테마 id (선택, THEME_MUSIC 키).
        해제하면 원래 지점 음악으로 돌아간다.
      buildStore(parent, anim): 매장에 붙일 세트를 parent 아래 짓고 그룹 반환.
        매장 구조는 건드리지 말고 빈 공간·벽·처마에만 아이템을 얹는다.
        반짝이는 전구는 addBulb/addBulbString, 빛 번짐은 addDecorGlow로
        anim에 등록하면 animateDecoration이 점멸·맥동을 맡는다.
      buildTable(parent, anim): 테이블 위 장식(기존 화병과 교체)을 짓고
        그룹 반환. 촛불처럼 흔들리는 요소는 anim.flames에
        { group, outer, glow, phase }로 등록한다. 없으면 null.
      buildPreview(parent, anim): 상점 미리보기 장면(작은 무대)을 짓고 그룹 반환.
   2. js/data/balance.js BALANCE.decorations에 가격 상수를 추가한다.
   3. docs/supabase-setup.md의 owned_decorations/equipped_decoration
      체크 제약 id 목록에 새 id를 추가한다.
   구매 목록(profile.ownedDecorations)과 적용 상태(profile.equippedDecoration)는
   id만 저장하므로, 테마가 늘어도 저장 구조는 그대로다. */
var DECORATION_THEMES = {
  christmas: {
    id: "christmas",
    name: "크리스마스 장식 세트",
    desc: "반짝이는 트리 · 테이블 촛불 가랜드 · 벽 리스 · 전구 줄 · 캐롤 음악",
    price: BALANCE.decorations.christmasPrice,
    bg: ["#1d3a2a", "#3a5f46"],
    evening: true, /* 적용 시 전체 조명을 낮춰 전구·촛불이 빛나는 저녁 분위기 */
    musicTheme: "christmas", /* 적용 중에는 캐롤 배경음악으로 전환 */
    buildStore: buildChristmasStoreDecor,
    buildTable: makeTableCenterpiece,
    buildPreview: buildChristmasPreview,
  },
};
var DECORATION_IDS = Object.keys(DECORATION_THEMES);
function decorationTheme(id) {
  return DECORATION_THEMES[id] || null;
}
function equippedDecorationTheme() {
  return typeof profile !== "undefined"
    ? decorationTheme(profile.equippedDecoration)
    : null;
}
/* 상점 미리보기 무대: 작은 트리 + 테이블 장식 + 리스 + 전구 줄 한 세트 */
function buildChristmasPreview(parent, anim) {
  var g = new THREE.Group();
  parent.add(g);
  makeChristmasTree(g, -1.05, -0.25, 0.78, anim);
  makeWreath(g, 1.15, 1.85, -0.55, 0, 0.85, anim);
  var tableTop = cyl(g, 0.78, 0.78, 0.09, 1.05, 0.82, 0.35, 0xffffff, 26);
  tableTop.receiveShadow = true;
  cyl(g, 0.08, 0.08, 0.8, 1.05, 0.4, 0.35, 0x8a8f98, 12);
  var cp = makeTableCenterpiece(g, anim);
  cp.position.set(1.05, 0.87, 0.35);
  addBulbString(g, -1.9, 2.75, -0.6, 0, 2.75, -0.6, 6, 0.3, anim, 1);
  addBulbString(g, 0, 2.75, -0.6, 1.9, 2.75, -0.6, 6, 0.3, anim, 3);
  return g;
}

function buildEnvironment() {
  var C = G.theme.colors;
  envRefs = { eastDecor: [] };
  /* 잔디 + 길 */
  var grass = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), mat(0x7ec850, 1));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.06;
  grass.receiveShadow = true;
  worldGroup.add(grass);
  var walk = new THREE.Mesh(new THREE.PlaneGeometry(15, 3.4), mat(0xf2d492, 1));
  walk.rotation.x = -Math.PI / 2;
  walk.position.set(0, -0.03, 7.0);
  walk.receiveShadow = true;
  worldGroup.add(walk);
  envRefs.walk = walk;
  var road = new THREE.Mesh(new THREE.PlaneGeometry(60, 4.6), mat(0x5a5f6b, 1));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, -0.04, 11.2);
  road.receiveShadow = true;
  worldGroup.add(road);
  envRefs.road = road;
  envRefs.roadDashes = [];
  for (var i = -8; i <= 16; i++)
    envRefs.roadDashes.push(
      box(worldGroup, 1.4, 0.02, 0.18, i * 3.2, 0.0, 11.2, 0xfff3d6),
    );

  /* 가게 바닥 */
  envRefs.floorTex = floorTexture();
  var floor = new THREE.Mesh(
    new THREE.BoxGeometry(13.4, 0.18, 10.6),
    new THREE.MeshStandardMaterial({ map: envRefs.floorTex, roughness: 0.9 }),
  );
  floor.position.y = -0.09;
  floor.receiveShadow = true;
  worldGroup.add(floor);
  envRefs.floor = floor;
  envRefs.floorBase = box(
    worldGroup,
    13.7,
    0.14,
    10.9,
    0,
    -0.16,
    0,
    C.floorBase,
  );

  /* 주방 뒤쪽 한 줄 확장(알코브) 바닥: 주방·사이드 스테이션 뒤에만
     바닥 한 줄을 덧대 요리사가 설 공간을 확보한다. 주방 위치는
     확장해도 고정이라 이 바닥도 고정이고, 홀 바닥은 그대로다.
     바닥 무늬는 본 바닥과 같은 판자 크기·시작점으로 맞춰 이어 보이게 한다. */
  var alcoveW = KITCHEN_ALCOVE_EAST_X - STORE_NW.x;
  var alcoveCx = STORE_NW.x + alcoveW / 2;
  var alcoveTex = envRefs.floorTex.clone();
  alcoveTex.needsUpdate = true;
  alcoveTex.repeat.set(
    (2.2 * alcoveW) / 13.4,
    (1.8 * KITCHEN_ALCOVE_DEPTH) / 10.6,
  );
  var alcoveFloor = new THREE.Mesh(
    new THREE.BoxGeometry(alcoveW, 0.18, KITCHEN_ALCOVE_DEPTH),
    new THREE.MeshStandardMaterial({ map: alcoveTex, roughness: 0.9 }),
  );
  alcoveFloor.position.set(
    alcoveCx,
    -0.09,
    STORE_NW.z - KITCHEN_ALCOVE_DEPTH / 2,
  );
  alcoveFloor.receiveShadow = true;
  worldGroup.add(alcoveFloor);
  box(
    worldGroup,
    alcoveW + 0.3,
    0.14,
    KITCHEN_ALCOVE_DEPTH + 0.15,
    alcoveCx,
    -0.16,
    STORE_NW.z - KITCHEN_ALCOVE_DEPTH / 2 - 0.075,
    C.floorBase,
  );

  /* 벽 (뒤/왼쪽): 뒤쪽 벽은 주방 알코브 구간만 한 줄 뒤로 물리고,
     동쪽 구간은 원래 자리에 둔다. 두 구간 사이는 꺾인 벽으로 잇는다.
     동쪽 구간만 매장 확장에 맞춰 동쪽으로 길어진다(setStoreSize). */
  var eastWallW = BASE_W - alcoveW;
  var eastWallCx = KITCHEN_ALCOVE_EAST_X + eastWallW / 2;
  box(worldGroup, alcoveW, 3.1, 0.28, alcoveCx, 1.55, KITCHEN_WALL_Z, C.wall);
  envRefs.wallBack = box(
    worldGroup,
    eastWallW,
    3.1,
    0.28,
    eastWallCx,
    1.55,
    -5.32,
    C.wall,
  );
  box(
    worldGroup,
    0.28,
    3.1,
    KITCHEN_ALCOVE_DEPTH,
    KITCHEN_ALCOVE_EAST_X,
    1.55,
    (KITCHEN_WALL_Z + (STORE_NW.z - 0.02)) / 2,
    C.wall,
  );
  /* 지붕 띠는 벽보다 양쪽으로 0.04씩 길게 빼서 끝면이 벽 끝면과
     같은 평면에 겹치지 않게 한다(겹치면 끝자락이 지지직거린다). */
  box(
    worldGroup,
    alcoveW + 0.08,
    0.55,
    0.32,
    alcoveCx,
    2.85,
    KITCHEN_WALL_Z,
    C.wallTrim,
  );
  envRefs.wallTrim = box(
    worldGroup,
    eastWallW + 0.08,
    0.55,
    0.32,
    eastWallCx,
    2.85,
    -5.32,
    C.wallTrim,
  );
  /* 꺾인 벽 지붕 띠는 높이를 살짝 높여 양쪽 띠와 윗면이 겹치지 않게 한다 */
  box(
    worldGroup,
    0.32,
    0.58,
    KITCHEN_ALCOVE_DEPTH + 0.08,
    KITCHEN_ALCOVE_EAST_X,
    2.865,
    (KITCHEN_WALL_Z + (STORE_NW.z - 0.02)) / 2,
    C.wallTrim,
  );
  envRefs.wallWest = box(
    worldGroup,
    0.28,
    3.1,
    10.6,
    -6.72,
    1.55,
    -KITCHEN_ALCOVE_DEPTH / 2,
    C.wallWest,
  );
  envRefs.wallWest.scale.z = (BASE_D + KITCHEN_ALCOVE_DEPTH) / 10.6;
  /* 서쪽 지붕 띠도 양쪽으로 0.04씩 길게 빼고, 높이를 0.03 높여
     북서쪽 모서리에서 뒤쪽 띠와 윗면이 같은 평면에 겹치지 않게 한다. */
  envRefs.wallWestTrim = box(
    worldGroup,
    0.32,
    0.58,
    10.68,
    -6.72,
    2.865,
    -KITCHEN_ALCOVE_DEPTH / 2,
    C.wallTrim,
  );
  envRefs.wallWestTrim.scale.z =
    (BASE_D + KITCHEN_ALCOVE_DEPTH + 0.08) / 10.68;
  /* 벽 평면 데칼 공통 옵션 — polygonOffset으로 벽과 같은 z에서도 항상 앞에 렌더 */
  function wallDecal(geo, map) {
    return new THREE.MeshBasicMaterial({
      map: map, polygonOffset: true,
      polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
  }
  /* 간판 */
  var sign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.0, 1.25), wallDecal(null, signTexture())
  );
  sign.position.set(-1.3, 2.42, KITCHEN_WALL_Z + 0.18); /* 알코브 지붕 띠 앞면(-5.91)보다 0.02 앞 */
  worldGroup.add(sign);
  envRefs.sign = sign;
  /* 메뉴판 */
  menuMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.58), wallDecal(null, menuTexture())
  );
  menuMesh.position.set(3.4, 1.85, -5.14);
  worldGroup.add(menuMesh);
  var menu2 = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.58), wallDecal(null, posterTexture())
  );
  menu2.position.set(5.6, 1.85, -5.14);
  worldGroup.add(menu2);
  /* 왼쪽 벽 홍보 포스터 2장 (테마별 음식·문구, 서로 다른 디자인) */
  for (var wI = 0; wI < 2; wI++) {
    var posterZ = -2.4 + wI * 3.6;
    /* 그림자판 + 프레임: 벽 안쪽면(x=-6.58)에서 띄워 지지직거림 방지 */
    box(worldGroup, 0.035, 1.48, 2.04, -6.562, 1.78, posterZ + 0.035, 0x3a2417, 0.9);
    box(worldGroup, 0.045, 1.44, 2.0, -6.55, 1.82, posterZ, 0xffffff, 0.7);
    var promo = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.35),
      wallDecal(null, posterTexture(wI + 1))
    );
    promo.rotation.y = Math.PI / 2;
    promo.position.set(-6.522, 1.82, posterZ);
    worldGroup.add(promo);
    /* 포스터를 붙인 테이프 */
    box(worldGroup, 0.02, 0.16, 0.42, -6.515, 2.52, posterZ, C.accent2, 0.8);
  }
  /* 배달 출입구 (서쪽 벽 남쪽, 패드 왼쪽 빈 공간 쪽): 배달원이 스쿠터 타고
     들어오는 문. 확장 전에는 이 자리(z=7.85)에 벽·바닥이 없으므로,
     1차 확장으로 남서쪽 빈 공간이 생길 때 setStoreSize가 문을 띄운다.
     벽에 어두운 문짝 면을 얹고 프레임과 "배달" 간판을 붙여 문으로 읽히게 한다.
     그룹 원점은 문 중심 바닥이라 확장 애니메이션 때 제자리에서 커지며 나타난다. */
  var doorGroup = new THREE.Group();
  doorGroup.position.set(-6.55, 0, DELIVERY_STOP.z);
  doorGroup.visible = false; /* setStoreSize(확장 단계)가 켜고 끈다 */
  worldGroup.add(doorGroup);
  envRefs.deliveryDoorGroup = doorGroup;
  var doorDark = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 2.05),
    new THREE.MeshBasicMaterial({ color: 0x2b3a42, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  );
  doorDark.rotation.y = Math.PI / 2;
  doorDark.position.set(0, 1.03, 0);
  doorGroup.add(doorDark);
  /* 문 안쪽 밝은 빛줄기 (밖에서 들어오는 느낌) */
  var doorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 1.8),
    new THREE.MeshBasicMaterial({ color: 0x9fd8ef, transparent: true, opacity: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  doorGlow.rotation.y = Math.PI / 2;
  doorGlow.position.set(0.01, 0.95, 0);
  doorGroup.add(doorGlow);
  box(doorGroup, 0.07, 2.2, 0.14, 0.03, 1.1, -0.74, 0x2ec4b6);
  box(doorGroup, 0.07, 2.2, 0.14, 0.03, 1.1, 0.74, 0x2ec4b6);
  box(doorGroup, 0.07, 0.16, 1.62, 0.03, 2.24, 0, 0x2ec4b6);
  var doorSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.42),
    wallDecal(null, deliveryDoorTexture()),
  );
  doorSign.rotation.y = Math.PI / 2;
  doorSign.position.set(0.05, 2.52, 0);
  doorGroup.add(doorSign);
  /* 문 앞 매트 */
  var doorMat = box(doorGroup, 1.15, 0.04, 1.5, 0.6, 0.02, 0, 0x2ec4b6);
  doorMat.castShadow = false;
  /* 입구 매트 + 문 기둥 (남쪽 확장 때 입구째로 함께 내려간다) */
  var entranceGroup = new THREE.Group();
  worldGroup.add(entranceGroup);
  envRefs.entranceGroup = entranceGroup;
  box(entranceGroup, 2.2, 0.05, 1.1, ENTRANCE.x, 0.03, 4.85, C.accent);
  box(entranceGroup, 2.0, 0.06, 0.9, ENTRANCE.x, 0.045, 4.85, 0xffd23e);
  cyl(entranceGroup, 0.14, 0.14, 2.2, ENTRANCE.x - 1.25, 1.1, 5.15, C.accent);
  cyl(entranceGroup, 0.14, 0.14, 2.2, ENTRANCE.x + 1.25, 1.1, 5.15, C.accent);
  sph(entranceGroup, 0.22, ENTRANCE.x - 1.25, 2.32, 5.15, 0xffd23e);
  sph(entranceGroup, 0.22, ENTRANCE.x + 1.25, 2.32, 5.15, 0xffd23e);
  /* 입구 기둥 충돌 원: 확장 때 setStoreSize가 z를 함께 옮긴다 */
  envRefs.entrancePillars = [
    { x: ENTRANCE.x - 1.25, z: 5.15, r: 0.16 },
    { x: ENTRANCE.x + 1.25, z: 5.15, r: 0.16 },
  ];
  envRefs.entrancePillars.forEach(function (o) {
    tableObstacles.push(o);
  });

  /* 나무/덤불/가로등 */
  var treePos = [
    [-9, -3],
    [-8.6, 3.5],
    [9, -4],
    [9.4, 2],
    [-4, -8.5],
    [4.5, -8.8],
    [10.5, 6.5],
    [-10, 10.2], /* 배달원 진입·퇴장 경로(z=7.85)에 잎이 걸리지 않게 남쪽으로 */
  ];
  treePos.forEach(function (p, i) {
    var t = new THREE.Group();
    t.position.set(p[0], 0, p[1]);
    worldGroup.add(t);
    if (p[0] > 7) envRefs.eastDecor.push({ obj: t, baseX: p[0] });
    cyl(t, 0.16, 0.22, 1.1, 0, 0.55, 0, 0x7a4a2a);
    sph(t, 0.95, 0, 1.75, 0, i % 2 ? 0x4da653 : 0x5cb85e);
    sph(t, 0.65, 0.55, 1.35, 0.25, 0x6cc46a);
    sph(t, 0.6, -0.55, 1.4, -0.2, 0x57b25c);
  });
  [
    [-7.6, -5.6],
    [7.6, -5.6],
    [-7.6, 5.4],
    [7.4, 5.6],
  ].forEach(function (p) {
    var bush = new THREE.Group();
    bush.position.set(p[0], 0, p[1]);
    worldGroup.add(bush);
    sph(bush, 0.55, 0, 0.35, 0, 0x58b368, 1, 0.75, 1);
    sph(bush, 0.4, 0.45, 0.28, 0.2, 0x6cc46a, 1, 0.75, 1);
    if (p[0] > 7) envRefs.eastDecor.push({ obj: bush, baseX: p[0] });
  });
  /* 화분 (남서쪽 모서리는 패드 묶음 자리라 서쪽 벽 북쪽으로 옮겼다) */
  [
    [-6.08, -3.15],
    [6.1, -4.5],
  ].forEach(function (p) {
    cyl(worldGroup, 0.34, 0.26, 0.5, p[0], 0.25, p[1], 0xc96f3f);
    sph(worldGroup, 0.42, p[0], 0.78, p[1], 0x58b368, 1, 0.85, 1);
    tableObstacles.push({ x: p[0], z: p[1], r: 0.36 }); /* 화분 충돌 */
  });
  /* 장식 테마 세트 (구매·적용 시에만 보임, 매장은 그대로) */
  buildStoreDecoration();
}

/* 매장 확장: 기본 공간(주방·패드 묶음)은 그대로 두고, 확장하면 바닥 전체가
   정사각형이 되어 가로·세로가 함께 커진다. 북서쪽 모서리를 고정해
   동쪽과 남쪽으로 균형 있게 넓어지므로 한쪽으로 길어지지 않는다. */
function storeSizeAt(exp) {
  /* exp는 확장 애니메이션용 소수 단계도 받는다 */
  if (exp <= 0) return { w: BASE_W, d: BASE_D };
  if (exp < 1)
    /* 1차 확장: 기본 직사각형이 정사각형으로 맞춰지며 커진다 */
    return {
      w: BASE_W + SQUARE_STEP * exp,
      d: BASE_D + (BASE_W + SQUARE_STEP - BASE_D) * exp,
    };
  var side = BASE_W + SQUARE_STEP * exp;
  return { w: side, d: side };
}
function storeSize() {
  return storeSizeAt(G.expansion);
}
function storeEast() {
  return STORE_NW.x + storeSize().w;
}
function storeSouth() {
  return STORE_NW.z + storeSize().d;
}
function storeCenter() {
  var size = storeSize();
  return { x: STORE_NW.x + size.w / 2, z: STORE_NW.z + size.d / 2 };
}
function setStoreSize(exp) {
  if (!envRefs || !envRefs.floor) return;
  var size = storeSizeAt(exp),
    W = size.w,
    D = size.d;
  var cx = STORE_NW.x + W / 2,
    cz = STORE_NW.z + D / 2;
  var east = STORE_NW.x + W,
    south = STORE_NW.z + D;
  envRefs.floor.scale.set(W / 13.4, 1, D / 10.6);
  envRefs.floor.position.set(cx, -0.09, cz);
  envRefs.floorTex.repeat.set((2.2 * W) / 13.4, (1.8 * D) / 10.6);
  envRefs.floorBase.scale.set((W + 0.3) / 13.7, 1, (D + 0.3) / 10.9);
  envRefs.floorBase.position.set(cx, -0.16, cz);
  /* 뒤쪽 벽 동쪽 구간만 확장으로 길어진다 (주방 알코브 구간은 고정) */
  var eastWallBaseW = BASE_W - (KITCHEN_ALCOVE_EAST_X - STORE_NW.x);
  var eastWallW = east - KITCHEN_ALCOVE_EAST_X;
  envRefs.wallBack.scale.x = eastWallW / eastWallBaseW;
  envRefs.wallBack.position.x = KITCHEN_ALCOVE_EAST_X + eastWallW / 2;
  envRefs.wallTrim.scale.x = (eastWallW + 0.08) / (eastWallBaseW + 0.08);
  envRefs.wallTrim.position.x = KITCHEN_ALCOVE_EAST_X + eastWallW / 2;
  /* 서쪽 벽은 알코브 북쪽 끝부터 남쪽 가장자리까지 한 줄 더 길다 */
  envRefs.wallWest.scale.z = (D + KITCHEN_ALCOVE_DEPTH) / 10.6;
  envRefs.wallWest.position.z = cz - KITCHEN_ALCOVE_DEPTH / 2;
  envRefs.wallWestTrim.scale.z =
    (D + KITCHEN_ALCOVE_DEPTH + 0.08) / 10.68;
  envRefs.wallWestTrim.position.z = cz - KITCHEN_ALCOVE_DEPTH / 2;
  envRefs.walk.scale.x = (W + 1.6) / 15;
  envRefs.walk.position.set(cx, -0.03, south + 1.7);
  envRefs.road.scale.x = (60 + (W - BASE_W)) / 60;
  envRefs.road.position.set(cx, -0.04, south + 5.9);
  envRefs.roadDashes.forEach(function (d) {
    d.position.z = south + 5.9;
  });
  envRefs.eastDecor.forEach(function (d) {
    d.obj.position.x = d.baseX + (W - BASE_W);
  });
  /* 입구만 남쪽 가장자리를 따라 내려간다.
     패드 묶음은 원래 남서쪽 모서리 자리에 고정이라 확장해도 서로 멀어지지 않는다. */
  envRefs.entranceGroup.position.z = south - 5.3;
  if (envRefs.entrancePillars)
    envRefs.entrancePillars.forEach(function (o) {
      o.z = south - 0.15; /* 기둥 로컬 z 5.15 + 그룹 오프셋 */
    });
  /* 배달 출입구는 확장으로 생기는 남서쪽 빈 공간의 서쪽 벽에 고정.
     확장 전에는 그 자리에 벽이 없어 숨기고, 1차 확장 애니메이션 막바지
     (벽이 문 자리까지 늘어난 뒤)에 제자리에서 커지며 나타난다.
     이후 확장이 늘어도 패드 묶음과 같은 기준이라 위치는 그대로다. */
  if (envRefs.deliveryDoorGroup) {
    var doorT = clamp((exp - 0.82) / 0.18, 0, 1);
    envRefs.deliveryDoorGroup.visible = doorT > 0;
    var doorScale = 0.55 + 0.45 * doorT;
    envRefs.deliveryDoorGroup.scale.set(doorScale, doorScale, doorScale);
  }
  ENTRANCE.z = south + 0.6;
  BOUNDS.x = east - 0.65;
  BOUNDS.zMax = south - 0.65;
  /* 벽 길이가 바뀌면 전구 줄을 끝까지 다시 단다 (장식 적용 중일 때만) */
  if (typeof layoutChristmasBulbStrings === "function" && decorWallGroup)
    layoutChristmasBulbStrings(exp);
}
function updateShadowFog() {
  var extent = storeSize().w + 6;
  sun.shadow.camera.left = -extent;
  sun.shadow.camera.right = extent;
  sun.shadow.camera.top = extent;
  sun.shadow.camera.bottom = -extent;
  sun.shadow.camera.updateProjectionMatrix();
  scene.fog.far = 60 + G.expansion * 8;
}

/* 주방 */
var cook = null,
  grillItems = [],
  kitchenFood = [];
function buildKitchen() {
  var C = G.theme.colors;
  var k = new THREE.Group();
  worldGroup.add(k);
  box(k, 5.6, 1.0, 1.15, -3.1, 0.5, -4.35, C.counter);
  box(k, 5.8, 0.14, 1.35, -3.1, 1.06, -4.35, 0xfffbf0);
  box(k, 5.6, 0.3, 0.06, -3.1, 0.72, -3.76, C.accent2);
  if (G.theme.stackShape === "iceCreamCone") {
    /* 아이스크림 — 냉동 진열 케이스 + 미니 콘 */
    box(k, 1.9, 0.8, 0.95, -4.6, 1.5, -4.45, 0xd8f7ee, 0.12);
    box(k, 2.1, 0.07, 1.05, -4.6, 1.935, -4.45, 0x1fa89a);
    box(k, 2.1, 0.07, 1.05, -4.6, 1.065, -4.45, 0x1fa89a);
    box(k, 0.07, 0.8, 1.0, -5.6, 1.5, -4.45, 0x1fa89a);
    var scoopK = [0xfff3d6, 0xff9eb5, 0x9fe8c9];
    for (var i = 0; i < 3; i++) {
      var ig = new THREE.Group();
      cyl(ig, 0.09, 0.02, 0.18, 0, 0, 0, 0xd99a4e, 12);
      sph(ig, 0.1, 0, 0.14, 0, scoopK[i]);
      sph(ig, 0.035, 0, 0.25, 0, 0xe33e2b);
      ig.position.set(-5.3 + i * 0.55, 1.42, -3.98);
      k.add(ig); grillItems.push(ig);
    }
  } else if (G.theme.stackShape === "bungeoppang") {
    /* 붕어빵 — 붕어 틀 그릴 + 미니 붕어빵 */
    box(k, 1.9, 0.32, 0.95, -4.6, 1.3, -4.45, 0x3a3a3a, 0.4);
    box(k, 2.0, 0.08, 1.0, -4.6, 1.5, -4.45, 0x14555a);
    sph(k, 0.07, -5.3, 1.16, -4.1, 0xff8c42); sph(k, 0.055, -3.9, 1.16, -4.1, 0xffd23e);
    var creamK = [0x7a2e3a, 0xfff3d6, 0xff9eb5];
    for (var i = 0; i < 3; i++) {
      var bg2 = new THREE.Group();
      sph(bg2, 0.16, 0, 0, 0, 0xe8a94e, 1.35, 0.55, 0.9);
      sph(bg2, 0.14, 0, 0.06, 0, creamK[i], 1.3, 0.45, 0.85);
      box(bg2, 0.12, 0.05, 0.16, -0.26, 0, 0, 0xe8a94e);
      bg2.position.set(-5.3 + i * 0.55, 1.6, -4.45);
      k.add(bg2); grillItems.push(bg2);
    }
    /* 반죽 주전자 */
    cyl(k, 0.16, 0.2, 0.4, -3.85, 1.72, -4.7, 0xf2c14e, 14);
    cyl(k, 0.05, 0.05, 0.24, -3.68, 1.85, -4.7, 0x8a8f98, 8);
  } else if (G.theme.stackShape === "cakePlate") {
    /* 디저트 — 케이크 진열 케이스 */
    box(k, 1.9, 0.8, 0.95, -4.6, 1.5, -4.45, 0xfff0f5, 0.12); /* 유리 케이스 */
    box(k, 2.1, 0.07, 1.05, -4.6, 1.935, -4.45, 0xe85d75); /* 상단 핑크 테두리 */
    box(k, 2.1, 0.07, 1.05, -4.6, 1.065, -4.45, 0xe85d75); /* 하단 핑크 테두리 */
    box(k, 0.07, 0.8, 1.0,  -5.6, 1.5, -4.45, 0xe85d75); /* 왼쪽 판 */
    /* 미니 케이크 조각 3개 */
    var cakeColors = [0xfff0f3, 0x8b4513, 0xa8d5a2];
    for (var i = 0; i < 3; i++) {
      var cg = new THREE.Group();
      cyl(cg, 0.1, 0.12, 0.028, 0, 0, 0, 0xffffff, 18); /* 접시 */
      cyl(cg, 0.08, 0.08, 0.1, 0, 0.064, 0, cakeColors[i], 14); /* 케이크 */
      sph(cg, 0.04, 0.05, 0.14, 0, [0xe33e5a,0x3b2412,0x58b368][i]); /* 토핑 */
      cg.position.set(-5.3 + i * 0.55, 1.46, -3.98);
      k.add(cg); grillItems.push(cg);
    }
  } else if (G.theme.stackShape === "ramenBowl") {
    /* 라멘 — 대형 육수 솥 + 화구 */
    cyl(k, 0.42, 0.38, 0.55, -4.9, 1.38, -4.45, 0x3a3a3a, 20); /* 육수 솥 */
    cyl(k, 0.44, 0.44, 0.06, -4.9, 1.69, -4.45, 0x222222, 20); /* 솥 뚜껑 */
    cyl(k, 0.3, 0.3, 0.04, -4.9, 1.74, -4.45, 0x8a5a2b, 18);  /* 국물 표면 */
    box(k, 1.2, 0.08, 0.95, -4.9, 1.14, -4.35, 0x1e1e1e);     /* 화구 판 */
    /* 불꽃 — 주황 구 2개 */
    sph(k, 0.08, -4.9, 1.14, -4.35, 0xff8c42); sph(k, 0.06, -4.72, 1.12, -4.2, 0xffd23e);
    /* 집게 + 국자 */
    box(k, 0.06, 0.55, 0.06, -4.2, 1.42, -4.72, 0x888888);
    box(k, 0.06, 0.55, 0.06, -4.08, 1.38, -4.72, 0x888888);
    /* 선반 위 간장병 */
    box(k, 2.5, 0.09, 0.5, -5.05, 1.95, -5.72, 0x5a4a3a);
    cyl(k, 0.1, 0.1, 0.38, -5.7, 2.17, -5.72, 0x2e2e2e, 10);
    cyl(k, 0.11, 0.11, 0.06, -5.7, 2.38, -5.72, 0xe33e2b, 10); /* 빨간 뚜껑 */
    for (var i = 0; i < 2; i++) {
      var rg = new THREE.Group();
      cyl(rg, 0.09, 0.09, 0.26, 0, 0, 0, 0xc9a06a, 10);
      cyl(rg, 0.095, 0.095, 0.03, 0, 0.145, 0, 0x8a5a3b, 10);
      rg.position.set(-5.3 + i * 0.5, 2.1, -5.72);
      k.add(rg); grillItems.push(rg);
    }
  } else if (G.theme.stackShape === "sushiTray") {
    /* 스시 — 얼음 쇼케이스 */
    box(k, 1.9, 0.6, 0.95, -4.6, 1.42, -4.45, 0xd6ecff, 0.15); /* 유리 케이스 */
    box(k, 2.1, 0.07, 1.05, -4.6, 1.755, -4.45, 0x2e4a6b); /* 상단 테두리 */
    box(k, 2.1, 0.07, 1.05, -4.6, 1.085, -4.45, 0x2e4a6b); /* 하단 테두리 */
    box(k, 0.07, 0.6, 1.0,  -5.6, 1.42, -4.45, 0x2e4a6b); /* 왼쪽 판 */
    /* 케이스 안 미니 스시 */
    var fishC = [0xff9e7a, 0xe33e5a, 0xffb3a0];
    for (var i = 0; i < 3; i++) {
      var sg = new THREE.Group();
      cyl(sg, 0.075, 0.09, 0.03, 0, 0, 0, 0xffffff, 16); /* 밥 */
      cyl(sg, 0.078, 0.078, 0.02, 0, 0.025, 0, fishC[i], 14); /* 네타 */
      sg.position.set(-5.3 + i * 0.55, 1.46, -3.98);
      k.add(sg); grillItems.push(sg);
    }
  } else if (G.theme.stackShape === "donut") {
    /* 도넛 유리 진열대 */
    box(k, 1.9, 0.9, 0.95, -4.6, 1.6, -4.45, 0xf5e6ff, 0.2);
    box(k, 2.1, 0.07, 1.05, -4.6, 2.085, -4.45, 0xa855f7);
    box(k, 2.1, 0.07, 1.05, -4.6, 1.115, -4.45, 0xa855f7);
    box(k, 0.07, 0.9, 1.0, -5.6, 1.6, -4.45, 0xa855f7);
    var dColors = [0xffd23e, 0xff9eb5, 0xc77dff];
    for (var i = 0; i < 3; i++) {
      var dg = new THREE.Group();
      var torus = new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.055, 8, 22),
        mat(dColors[i], 0.5)
      );
      torus.rotation.x = Math.PI / 2;
      dg.add(torus);
      dg.position.set(-5.3 + i * 0.55, 1.5, -3.98);
      k.add(dg);
      grillItems.push(dg);
    }
  } else if (G.theme.stackShape === "pizzaBox") {
    /* 화덕: 벽돌 오븐 + 안에서 구워지는 피자 */
    box(k, 1.9, 1.15, 0.95, -4.6, 1.7, -4.45, 0xb5543a);
    box(k, 2.05, 0.16, 1.05, -4.6, 2.35, -4.45, 0x8a3b26);
    box(k, 1.25, 0.68, 0.08, -4.6, 1.62, -3.96, 0x3a2417); /* 화덕 입구 */
    box(k, 1.05, 0.5, 0.05, -4.6, 1.58, -3.94, 0xff8c42); /* 불빛 */
    cyl(k, 0.14, 0.17, 0.7, -5.3, 2.75, -4.6, 0x8a8f98, 12); /* 굴뚝 */
    for (var i = 0; i < 3; i++) {
      var pz = new THREE.Group();
      cyl(pz, 0.21, 0.21, 0.045, 0, 0, 0, 0xe8a94e, 18);
      cyl(pz, 0.17, 0.17, 0.05, 0, 0.005, 0, 0xffd23e, 18);
      cyl(pz, 0.04, 0.04, 0.06, -0.06, 0.01, 0.04, 0xc22e1f, 10);
      cyl(pz, 0.04, 0.04, 0.06, 0.07, 0.01, -0.05, 0xc22e1f, 10);
      pz.position.set(-5.15 + i * 0.55, 1.16, -3.95);
      k.add(pz);
      grillItems.push(pz);
    }
  } else {
    /* 그릴 */
    box(k, 1.9, 0.1, 0.95, -4.6, 1.18, -4.35, 0x333a42, 0.4);
    for (var i2 = 0; i2 < 6; i2++) {
      var pat = cyl(
        k,
        0.19,
        0.19,
        0.09,
        -5.25 + (i2 % 3) * 0.62,
        1.28,
        -4.58 + Math.floor(i2 / 3) * 0.46,
        0x6e3b1e,
        14,
      );
      grillItems.push(pat);
    }
  }
  /* 완성 음식 진열 */
  for (var b = 0; b < 3; b++) {
    var bg = makeFood(G.theme, G.menuTier);
    bg.position.set(-2.6 + b * 0.62, 1.13, -4.55);
    k.add(bg);
    kitchenFood.push({ group: bg, parent: k, x: -2.6 + b * 0.62 });
  }
  /* 히트램프 */
  cyl(k, 0.05, 0.05, 1.1, -2.0, 1.7, -4.7, 0x8a8f98);
  var lamp = cyl(k, 0.34, 0.5, 0.34, -2.0, 2.3, -4.55, C.accent);
  sph(k, 0.16, -2.0, 2.14, -4.55, 0xffd98a);
  /* 선반 + 재료 (알코브 뒤쪽 벽에 붙인다) */
  box(k, 2.5, 0.09, 0.5, -5.05, 1.92, -5.72, 0xb5774a);
  var jarColors = [0xe33e2b, 0xffd23e, 0x58b368, 0xf0a94e];
  for (var j = 0; j < 4; j++) {
    cyl(k, 0.16, 0.16, 0.42, -5.95 + j * 0.62, 2.18, -5.72, jarColors[j], 12);
    cyl(k, 0.17, 0.17, 0.07, -5.95 + j * 0.62, 2.42, -5.72, 0x8a5a3b, 12);
  }
  /* 요리사 */
  cook = makeCharacter({
    role: "cook",
    shirt: 0xffffff,
    apron: C.cookApron,
    hat: "chef",
    hair: 0x333333,
    skin: 0xf2c094,
    pants: 0x333a42,
  });
  /* 카운터 뒤쪽(-4.93)과 알코브 벽 안쪽(-5.93) 사이 가운데에 선다 */
  cook.group.position.set(-3.55, 0, -5.43);
  cook.facing = 0.15;
  worldGroup.add(cook.group);
  /* 픽업 존 링 */
  var ring = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.02, 36),
    new THREE.MeshBasicMaterial({
      color: 0x58b368,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(-3.1, 0.03, -2.85);
  ring.renderOrder = 2;
  worldGroup.add(ring);
  G._pickupRing = ring;
  var lab = makeLabel(1.55, 0.89);
  lab.draw(G.theme.foodName + " 받기", "주방에서 받아요");
  lab.sprite.position.set(-3.1, 1.15, -2.85);
  worldGroup.add(lab.sprite);
}

function refreshKitchenFood() {
  kitchenFood.forEach(function (kb) {
    kb.parent.remove(kb.group);
    kb.group.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
    });
    kb.group = makeFood(G.theme, G.menuTier);
    kb.group.position.set(kb.x, 1.13, -4.55);
    kb.parent.add(kb.group);
  });
}

/* 사이드 스테이션 (메뉴 티어 1 해금 전 고스트): 버거=감자튀김, 피자=콜라 */
var sideStation = null;
function ghostify(group) {
  var saved = [];
  group.traverse(function (o) {
    if (o.isMesh) {
      saved.push([o, o.material]);
      o.material = new THREE.MeshStandardMaterial({
        color: 0x8fc3e0,
        transparent: true,
        opacity: 0.42,
        roughness: 0.6,
        depthWrite: false,
      });
      o.castShadow = false;
    }
  });
  return saved;
}
function unghost(saved) {
  saved.forEach(function (pair) {
    pair[0].material = pair[1];
    pair[0].castShadow = true;
  });
}
function buildSideStation() {
  var C = G.theme.colors;
  var g = new THREE.Group();
  worldGroup.add(g);
  box(g, 1.9, 1.0, 1.15, 0.95, 0.5, -4.35, C.sideStation);
  box(g, 2.05, 0.14, 1.35, 0.95, 1.06, -4.35, 0xfffbf0);
  if (G.theme.stackShape === "sushiTray") {
    box(g, 0.88, 0.7, 0.8, 0.95, 1.46, -4.5, 0xe8e8e8);  /* 에스프레소 머신 */
    box(g, 0.65, 0.18, 0.06, 0.95, 1.65, -4.08, 0xffffff); /* 패널 */
    cyl(g, 0.08, 0.1, 0.22, 0.75, 1.14, -4.08, 0xffffff, 12); /* 커피컵 */
    cyl(g, 0.085, 0.085, 0.015, 0.75, 1.255, -4.08, 0x8a5a3b, 12); /* 커피 표면 */
    cyl(g, 0.04, 0.04, 0.3, 0.95, 1.52, -4.08, 0x888888, 8); /* 스팀 완드 */
  } else if (G.theme.stackShape === "ramenBowl") {
    box(g, 0.85, 0.65, 0.8, 0.95, 1.43, -4.5, 0x2e2e2e); /* 물 디스펜서 */
    box(g, 0.65, 0.18, 0.06, 0.95, 1.6, -4.08, 0xd6ecff); /* 패널 */
    cyl(g, 0.08, 0.08, 0.26, 0.95, 1.14, -4.08, 0xd6ecff, 10); /* 물컵 */
    cyl(g, 0.085, 0.085, 0.02, 0.95, 1.265, -4.08, 0x9fd4ff, 10); /* 물 표면 */
  } else if (G.theme.stackShape === "sushiTray") {
    box(g, 0.8, 0.55, 0.8, 0.95, 1.38, -4.5, 0x1e2b1e); /* 녹차 서버 */
    box(g, 0.65, 0.18, 0.06, 0.95, 1.5, -4.08, 0xf5f0e0); /* 패널 */
    cyl(g, 0.085, 0.1, 0.24, 0.95, 1.14, -4.08, 0x2e4a3f, 12); /* 주전자 */
    cyl(g, 0.09, 0.09, 0.02, 0.95, 1.265, -4.08, 0x9fd66e, 12); /* 차 표면 */
  } else if (G.theme.stackShape === "donut") {
    box(g, 0.9, 0.7, 0.8, 0.95, 1.5, -4.5, 0x4a2912); /* 커피 머신 */
    box(g, 0.7, 0.2, 0.06, 0.95, 1.6, -4.08, 0xd4a8e8); /* 커피 패널 */
    cyl(g, 0.08, 0.1, 0.3, 0.95, 1.21, -4.08, 0x8a5a3b, 10); /* 드립 헤드 */
    cyl(g, 0.1, 0.1, 0.02, 0.95, 1.07, -4.08, 0x3a2417, 10); /* 커피 플레이트 */
  } else if (G.theme.stackShape === "iceCreamCone") {
    box(g, 0.85, 0.75, 0.8, 0.95, 1.48, -4.5, 0x1fa89a); /* 셰이크 블렌더 */
    box(g, 0.65, 0.2, 0.06, 0.95, 1.68, -4.08, 0xffffff);
    cyl(g, 0.16, 0.12, 0.34, 0.95, 1.3, -4.08, 0xffc9d6, 14);
    sph(g, 0.12, 0.95, 1.52, -4.08, 0xffffff, 1, 0.65, 1);
  } else if (G.theme.stackShape === "bungeoppang") {
    box(g, 0.85, 0.65, 0.8, 0.95, 1.43, -4.5, 0x14555a); /* 유자차 주전자 스테이션 */
    box(g, 0.65, 0.18, 0.06, 0.95, 1.6, -4.08, 0xfff3c4);
    cyl(g, 0.18, 0.22, 0.36, 0.95, 1.32, -4.08, 0xf2c14e, 14);
    cyl(g, 0.08, 0.08, 0.02, 0.95, 1.51, -4.08, 0xffd23e, 12);
  } else if (G.theme.stackShape === "pizzaBox") {
    box(g, 1.1, 0.85, 0.8, 0.95, 1.55, -4.5, 0xc22e1f); /* 음료 디스펜서 */
    box(g, 0.9, 0.3, 0.06, 0.95, 1.78, -4.08, 0xfffbf0);
    cyl(g, 0.06, 0.06, 0.22, 0.7, 1.32, -4.08, 0x333a42, 10);
    cyl(g, 0.06, 0.06, 0.22, 1.2, 1.32, -4.08, 0x333a42, 10);
  } else {
    box(g, 1.1, 0.5, 0.8, 0.95, 1.38, -4.45, 0x8a8f98, 0.35); /* 튀김기 */
    box(g, 0.95, 0.12, 0.65, 0.95, 1.66, -4.45, 0xffd98a); /* 기름 */
  }
  for (var i = 0; i < 3; i++) {
    var f = makeSideItem(G.theme);
    f.position.set(0.45 + i * 0.5, 1.13, -4.0);
    f.scale.setScalar(0.9);
    g.add(f);
  }
  sideStation = { group: g, saved: ghostify(g), popT: 0 };
}

/* ============================================================ 테이블 */
function buildTable(id, x, z, unlocked) {
  var g = new THREE.Group();
  g.position.set(x, 0, z);
  worldGroup.add(g);
  cyl(g, 0.78, 0.78, 0.1, 0, 0.92, 0, 0xffffff, 26);
  cyl(g, 0.82, 0.82, 0.07, 0, 0.86, 0, G.theme.colors.tableEdge, 26);
  cyl(g, 0.09, 0.09, 0.85, 0, 0.45, 0, 0x8a8f98, 12);
  cyl(g, 0.42, 0.48, 0.08, 0, 0.04, 0, 0x5a5f6b, 20);
  /* 의자 (북쪽 손님 자리) */
  box(g, 0.55, 0.09, 0.55, 0, 0.5, -1.05, G.theme.colors.chair);
  box(g, 0.55, 0.6, 0.09, 0, 0.85, -1.32, G.theme.colors.chair);
  cyl(g, 0.05, 0.05, 0.5, -0.22, 0.25, -1.25, 0x8a5a3b, 8);
  cyl(g, 0.05, 0.05, 0.5, 0.22, 0.25, -1.25, 0x8a5a3b, 8);
  cyl(g, 0.05, 0.05, 0.5, -0.22, 0.25, -0.85, 0x8a5a3b, 8);
  cyl(g, 0.05, 0.05, 0.5, 0.22, 0.25, -0.85, 0x8a5a3b, 8);
  /* 파라솔 없는 대신 작은 화병 (장식 테마 적용 시 테이블 장식으로 교체) */
  var vaseParts = [
    cyl(g, 0.09, 0.12, 0.22, 0.3, 1.08, 0.25, 0x4aa3df, 10),
    sph(g, 0.13, 0.3, 1.3, 0.25, 0xff7fa5),
  ];
  /* 서빙 링 */
  var ring = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.62, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffd23e,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.03, 1.15);
  ring.visible = false;
  ring.renderOrder = 2;
  g.add(ring);
  /* 돈 더미 */
  var moneyGroup = new THREE.Group();
  moneyGroup.position.set(-1.15, 0, 0.15);
  g.add(moneyGroup);
  var bundles = [];
  for (var i = 0; i < 12; i++) {
    var b = makeMoneyBundle();
    b.position.set(
      (i % 2) * 0.46 - 0.23,
      Math.floor(i / 4) * 0.14,
      (Math.floor(i / 2) % 2) * 0.3 - 0.15,
    );
    b.rotation.y = ((i % 3) - 1) * 0.15;
    b.visible = false;
    moneyGroup.add(b);
    bundles.push(b);
  }
  var table = {
    id: id,
    group: g,
    x: x,
    z: z,
    unlocked: unlocked,
    customer: null,
    seat: { x: x, z: z - 1.05 },
    serve: { x: x, z: z + 1.15 },
    moneyPos: { x: x - 1.15, z: z + 0.15 },
    moneyValues: [],
    bundles: bundles,
    vaseParts: vaseParts,
    decorCenterpiece: null,
    ring: ring,
    popT: 0,
    saved: null,
    spawnDelay: Math.random() * 1.5,
  };
  /* 장식 테마가 적용 중이면 화병 자리에 테이블 장식을 얹는다.
     고스트 테이블은 ghostify가 장식까지 반투명하게 만든다. */
  var decorTheme = equippedDecorationTheme();
  if (decorTheme && decorTheme.buildTable) {
    if (!decorAnim) decorAnim = newDecorAnim();
    var cp = decorTheme.buildTable(g, decorAnim);
    cp.position.set(0, 0.97, 0); /* 테이블 중앙 */
    table.decorCenterpiece = cp;
    vaseParts.forEach(function (m) { m.visible = false; });
  }
  if (!unlocked) table.saved = ghostify(g);
  else tableObstacles.push({ x: x, z: z, r: 0.72 });
  G.tables.push(table);
  return table;
}
function unlockTable(table) {
  table.unlocked = true;
  if (table.saved) {
    unghost(table.saved);
    table.saved = null;
  }
  tableObstacles.push({ x: table.x, z: table.z, r: 0.72 });
  applyDecorationVisibility(); /* 잠겼던 테이블 장식도 함께 켠다 */
  table.popT = 1;
  table.spawnDelay = 0.4;
}
function refreshTableMoney(table) {
  var n = Math.min(table.moneyValues.length, 12);
  for (var i = 0; i < table.bundles.length; i++)
    table.bundles[i].visible = i < n;
}

/* ============================================================ 해금 패드 */
function buildPad(def) {
  var g = new THREE.Group();
  g.position.set(def.x, 0, def.z);
  worldGroup.add(g);
  var base = box(g, 1.64, 0.09, 1.64, 0, 0.045, 0, 0xffffff);
  base.castShadow = false;
  var inner = box(
    g,
    1.48,
    0.11,
    1.48,
    0,
    0.055,
    0,
    def.color || G.theme.colors.pad,
  );
  inner.castShadow = false;
  var fill = box(g, 1.48, 0.13, 1.48, 0, 0.065, 0, 0x58b368);
  fill.castShadow = false;
  fill.scale.x = 0.001;
  fill.position.x = -0.74;
  if (def.icon) g.add(makePadIconMesh(def.icon));
  var label = makeLabel(1.87, 1.07);
  /* 라벨을 벽 바깥쪽으로 살짝 펼쳐 이웃 말풍선과 겹치지 않게 한다 */
  label.sprite.position.set(def.labelX || 0, 1.22, def.labelZ || 0);
  g.add(label.sprite);
  var pad = {
    id: def.id,
    title: def.title,
    titleFn: def.titleFn || null,
    desc: def.desc || null,
    descFn: def.descFn || null,
    x: def.x,
    z: def.z,
    costs: def.costs || null,
    costFn: def.costFn || null,
    cappedFn: def.cappedFn || null,
    cappedTitle: def.cappedTitle || null,
    cappedSub: def.cappedSub || null,
    level: 0,
    paid: 0,
    group: g,
    fill: fill,
    label: label,
    inner: inner,
    drainAcc: 0,
    warnAt: 0,
    apply: def.apply,
    doneText: def.doneText || "완료!",
  };
  refreshPadLabel(pad);
  G.pads.push(pad);
  return pad;
}
function padDisplayTitle(pad) {
  return pad.titleFn ? pad.titleFn() : pad.title;
}
function padDisplayDesc(pad) {
  return pad.descFn ? pad.descFn() : pad.desc;
}
function padIsCapped(pad) {
  return !!(pad.cappedFn && pad.cappedFn());
}
function padCost(pad) {
  if (padIsCapped(pad)) return null;
  if (pad.costFn) return pad.costFn(pad.level);
  return pad.level < pad.costs.length ? pad.costs[pad.level] : null;
}
function refreshPadLabel(pad) {
  if (padIsCapped(pad)) {
    pad.label.draw(
      pad.cappedTitle || "만석!",
      pad.cappedSub || null,
      null,
      true,
    );
    return;
  }
  var cost = padCost(pad);
  if (cost === null)
    pad.label.draw(pad.doneText, padDisplayDesc(pad), null, true);
  else
    pad.label.draw(
      padDisplayTitle(pad),
      padDisplayDesc(pad),
      fmtNum(cost - pad.paid),
      false,
    );
}
function updatePadFill(pad) {
  var cost = padCost(pad);
  var ratio = cost === null ? 1 : pad.paid / cost;
  pad.fill.scale.x = Math.max(0.001, ratio);
  pad.fill.position.x = -0.74 + 0.74 * ratio;
  pad.fill.visible = ratio > 0.003;
}
function refreshAllPads() {
  G.pads.forEach(function (pad) {
    refreshPadLabel(pad);
    updatePadFill(pad);
  });
}

/* ============================================================ 플레이어 */
/* 사장(일할 때): 남색 배색 흰 티셔츠 + 로고 + 빨간 허리 앞치마.
   여자 = 양갈래 땋은 머리, 남자 = 짧은 머리. 발밑 링 + 금별로 구분한다. */
/* plain=true면 마스코트 옷 없이 기본 모습 (시작 화면 성별 선택 카드용).
   평소에는 착용 중인 마스코트 옷(profile.equippedCostume)이 반영된다.
   profile은 이 함수보다 아래에서 선언되므로 typeof로 확인한다. */
function ownerLook(gender, plain) {
  return {
    role: "owner",
    gender: gender === "male" ? "male" : "female",
    hair: gender === "male" ? 0x3a2417 : 0x4a2c18,
    skin: 0xffd9b3,
    pants: 0x3a4a6b,
    shoes: 0xffffff,
    costume:
      !plain && typeof profile !== "undefined" ? profile.equippedCostume || "" : "",
  };
}
var playerChar = makeCharacter(ownerLook("female"));
/* 성별 선택 시 사장 외형만 갈아끼운다 (스택·돈·링은 그대로 유지) */
function refreshPlayerAppearance(gender) {
  var fresh = makeCharacter(ownerLook(gender));
  playerChar.group.remove(playerChar.rig);
  playerChar.rig = fresh.rig;
  playerChar.armL = fresh.armL;
  playerChar.armR = fresh.armR;
  playerChar.legL = fresh.legL;
  playerChar.legR = fresh.legR;
  playerChar.costumeSparks = fresh.costumeSparks;
  playerChar.group.add(fresh.rig);
}
/* 사장 표시: 발밑 빨간 링 + 머리 옆에서 통통 튀는 금별 */
var bossRing = new THREE.Mesh(
  new THREE.RingGeometry(0.52, 0.66, 36),
  new THREE.MeshBasicMaterial({
    color: 0xe33e2b,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
);
bossRing.rotation.x = -Math.PI / 2;
bossRing.position.y = 0.04;
bossRing.renderOrder = 2;
playerChar.group.add(bossRing);
var bossStar = (function () {
  var cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  var ctx = cv.getContext("2d");
  ctx.beginPath();
  for (var i = 0; i < 10; i++) {
    var r = i % 2 ? 26 : 56,
      a = -Math.PI / 2 + (i * Math.PI) / 5;
    var x = 64 + Math.cos(a) * r,
      y = 64 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = "#ffd23e";
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#3a2417";
  ctx.stroke();
  var tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  var sp = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    }),
  );
  sp.scale.set(0.52, 0.52, 1);
  sp.position.set(0.62, 2.15, 0);
  sp.renderOrder = 7;
  playerChar.group.add(sp);
  return sp;
})();
playerChar.group.position.set(-0.9, 0, 0.3);
playerChar.facing = Math.PI; /* 주방 쪽 */
scene.add(playerChar.group);
var player = {
  char: playerChar,
  stack: makeStack(playerChar.group, 12, { char: playerChar }),
  moneyStack: makeMoneyStack(playerChar.group, function () {
    return Math.round(G.money / 10);
  }),
  vx: 0,
  vz: 0,
  pickupT: 0,
  serveT: 0,
  collectT: 0,
  tapTarget: null,
  tapStuckT: 0, /* 탭 이동이 장애물에 막힌 시간 */
  companionCup: null,
};
function playerPos() {
  return playerChar.group.position;
}
function playerSpeed() {
  return 4.3 + 3.2 * (1 - Math.exp(-G.speedLv * 0.35));
}

/* ============================================================ 손님 */
var CUSTOMER_LOOKS = [
  { shirt: 0xff7fa5, hair: 0x3a2417, longHair: true, skin: 0xffd9b3 },
  { shirt: 0xffd23e, hair: 0x222222, skin: 0xf2c094 },
  { shirt: 0x7c5cbf, hair: 0x8a5a3b, bun: true, skin: 0xc98a5e },
  { shirt: 0x2ec4b6, hair: 0xe8e0d0, skin: 0xf2c094 },
  { shirt: 0xff8c42, hair: 0x5a3a22, skin: 0x8a5a3b },
  {
    shirt: 0x4aa3df,
    hair: 0x222222,
    hat: "cap",
    hatColor: 0x2ec4b6,
    skin: 0xffd9b3,
  },
  { shirt: 0xe33e2b, hair: 0xf2c14e, longHair: true, skin: 0xffd9b3 },
  { shirt: 0x58b368, hair: 0x3a2417, skin: 0xc98a5e },
];
var lookIdx = 0;
function spawnCustomer(table) {
  var look = CUSTOMER_LOOKS[lookIdx++ % CUSTOMER_LOOKS.length];
  var c = makeCharacter({
    shirt: look.shirt,
    hair: look.hair,
    longHair: look.longHair,
    bun: look.bun,
    hat: look.hat,
    hatColor: look.hatColor,
    skin: look.skin,
    pants: [0x3a4a6b, 0x6b4a33, 0x444444, 0x7c5cbf][lookIdx % 4],
  });
  c.group.position.set(ENTRANCE.x, 0, ENTRANCE.z + 0.6);
  worldGroup.add(c.group);
  var bubble = makeBubble();
  bubble.sprite.position.set(0, 2.35, 0);
  bubble.sprite.visible = false;
  c.group.add(bubble.sprite);
  var maxOrder = Math.min(
    6,
    3 + Math.floor(G.expansion / 2) + Math.floor((G.level - 1) / 8),
  );
  var order = 1 + Math.floor(Math.pow(Math.random(), 1.3) * maxOrder);
  if (order > maxOrder) order = maxOrder;
  /* 입구 통로(x=3.9, 테이블 열 사이)를 따라 자리 행까지 올라간 뒤 옆으로 이동 */
  var cust = {
    char: c,
    table: table,
    state: "enter",
    order: order,
    remaining: order,
    pending: 0,
    bubble: bubble,
    waitT: 0,
    sinceServeT: 0, /* 앉은 뒤/마지막 서빙 뒤 경과 시간 (기다림 말풍선용) */
    bubbleMode: "order",
    waitPhrase: null,
    pathIdx: 0,
    path: [
      { x: ENTRANCE.x, z: table.seat.z },
      { x: table.seat.x, z: table.seat.z },
    ],
  };
  table.customer = cust;
  G.customers.push(cust);
  return cust;
}
function updateCustomer(cust, dt) {
  var c = cust.char;
  if (cust.state === "enter") {
    var wp = cust.path[cust.pathIdx];
    if (
      moveChar(c, wp.x, wp.z, 2.7 + Math.min(1.6, G.expansion * 0.22), dt, 0.14)
    ) {
      cust.pathIdx++;
      if (cust.pathIdx >= cust.path.length) {
        cust.state = "wait";
        cust.waitT = 0;
        cust.sinceServeT = 0;
        cust.bubbleMode = "order";
        cust.waitPhrase = null;
        c.facing = 0; /* 테이블(남쪽) 바라보기 */
        cust.bubble.draw(cust.remaining, false);
        cust.bubble.sprite.visible = true;
        cust.table.ring.visible = true;
      }
    }
  } else if (cust.state === "wait") {
    cust.waitT += dt;
    cust.sinceServeT += dt;
    /* 앉은 뒤 8초 이상 서빙을 못 받으면 기다림 말풍선과 주문 말풍선이 번갈아 뜬다.
       기다림 2.5초 → 주문 3초 반복. 순수 연출이라 손님이 나가거나 화내지 않는다. */
    if (cust.remaining > 0) {
      var wantMode = "order";
      if (cust.sinceServeT >= 8) {
        var cycle = (cust.sinceServeT - 8) % 5.5;
        wantMode = cycle < 2.5 ? "wait" : "order";
      }
      if (wantMode !== cust.bubbleMode) {
        cust.bubbleMode = wantMode;
        if (wantMode === "wait") {
          cust.waitPhrase = pickWaitPhrase(cust.waitPhrase);
          cust.bubble.drawWait(cust.waitPhrase);
        } else {
          cust.bubble.draw(cust.remaining, false);
        }
      }
    }
    c.moving = false;
    c.facing = lerpAngle(c.facing, 0, dt * 6);
    cust.bubble.sprite.position.y =
      2.35 + Math.sin(G.time * 3 + c.phase) * 0.05;
    var s = 1 + Math.sin(G.time * 4 + c.phase) * 0.04;
    cust.bubble.sprite.scale.set(1.25 * s, 0.86 * s, 1);
  } else if (cust.state === "happy") {
    cust.waitT += dt;
    c.moving = false;
    c.rig.position.y = Math.abs(Math.sin(cust.waitT * 9)) * 0.16;
    c.armL.rotation.x = -2.6 + Math.sin(cust.waitT * 9) * 0.4;
    c.armR.rotation.x = -2.6 - Math.sin(cust.waitT * 9) * 0.4;
    if (cust.waitT > 0.85) {
      cust.state = "leave";
      cust.pathIdx = 0;
      cust.bubble.sprite.visible = false;
      cust.table.ring.visible = false;
      cust.table.customer = null;
      cust.table.spawnDelay = 1.2 + Math.random() * 1.6;
      cust.path = [
        { x: ENTRANCE.x, z: cust.table.seat.z },
        { x: ENTRANCE.x, z: ENTRANCE.z + 0.9 },
      ];
    }
  } else if (cust.state === "leave") {
    var wp2 = cust.path[cust.pathIdx];
    if (
      moveChar(
        c,
        wp2.x,
        wp2.z,
        3.0 + Math.min(1.6, G.expansion * 0.22),
        dt,
        0.16,
      )
    ) {
      cust.pathIdx++;
      if (cust.pathIdx >= cust.path.length) cust.state = "gone";
    }
  }
  if (cust.state !== "happy") animateChar(c, dt);
  else c.group.rotation.y = c.facing;
}
function completeOrder(cust) {
  recordWait(cust.waitT);
  cust.state = "happy";
  cust.waitT = 0;
  cust.bubble.draw(0, true);
  cust.table.ring.visible = false;
  heartBurst(cust.char.group.position);
  playSound("happy");
}


/* ============================================================ 배달 주문
   매장 확장 1차 이상인 지점에 자주 배달원이 스쿠터를 타고 서쪽 벽 남쪽
   배달 출입구로 들어와 패드 왼쪽(남쪽 패드 아래) 빈 공간에 멈춘다.
   사장님만 음식을 건넬 수 있고
   (알바생은 관여하지 않음), 제한 시간 안에 다 건네면 단가 1.1배 보상이
   돈 더미로 떨어진다. 시간 안에 못 채우면 그냥 떠나고 페널티는 없다.
   숫자(간격·제한 시간·보상 배율)는 balance.js의 BALANCE.delivery에서 관리.
   디자인은 음식 모형 나열 페이지에서 승인받은 최종본과 동일:
   여자=핑크 헬멧+포니테일+스카프, 남자=민트 헬멧+동그란 안경,
   둘 다 민트 스쿠터+배달 박스 양쪽 왕관 HY TYCOON 로고,
   헬멧은 귀 아래까지 덮는 귀 덮개+머리·얼굴 경계선까지 내려앉은 캡 챙,
   하얀 줄·라운드선 없음, 얼굴은 진행 방향을 보며 정면 쪽으로 살짝 틈. */
/* 정차 지점: 확장하면 생기는 패드 왼쪽 빈 공간(남쪽 패드 행 아래).
   남쪽 패드(적재량·속도·테이블)는 확장 후 z=6.28, 아래 가장자리 z=7.10이라
   스쿠터 폭(±0.57)이 z=7.28~8.42에 들어와 패드와 겹치지 않는다.
   뒤 배달 박스 끝 x=-6.35로 서쪽 벽(-6.58)과도 떨어져 있고, 확장 단계가
   늘어도 패드 묶음이 고정이라 이 빈 공간은 그대로 유지된다. */
var DELIVERY_STOP = { x: -4.95, z: 7.85 };
var deliveryState = {
  rider: null, /* 현재 배달원 (한 번에 한 명만) */
  timer: deliveryDelaySec(true), /* 다음 등장까지 남은 시간(초) */
  pile: null, /* 보상 돈 더미 {values, group, bundles, x, z} */
  collectT: 0,
};
/* 배달원 방향 안내: 세로 화면에서는 정차 위치가 화면 아래쪽 밖에
   있을 수 있다. 주문을 기다리는 배달원이 화면에 보이지 않을 때만
   왼쪽 중앙 높이쯤에 작은 배지를 붙이고, 배달원이 있는 화면 높이에
   맞춰 위아래로 움직이며 화살표가 실제 위치를 가리킨다.
   화면 안에 들어오거나 팝업이 열리면 숨겨 시야를 가리지 않는다. */
var deliveryDirectionEl = document.getElementById("deliveryDirection");
var deliveryDirectionArrowEl = deliveryDirectionEl
  ? deliveryDirectionEl.querySelector(".delivery-direction-arrow")
  : null;
var deliveryProjV = new THREE.Vector3();
function updateDeliveryDirection() {
  if (!deliveryDirectionEl || !deliveryDirectionArrowEl) return;
  var rider = deliveryState.rider;
  if (
    !G.started ||
    !rider ||
    rider.state !== "wait" ||
    rider.remaining <= 0 ||
    anyPopupOpen()
  ) {
    deliveryDirectionEl.classList.remove("show");
    return;
  }

  var width = window.innerWidth;
  var height = window.innerHeight;
  deliveryProjV
    .set(rider.group.position.x, 1.45, rider.group.position.z)
    .project(camera);
  var targetX = (deliveryProjV.x * 0.5 + 0.5) * width;
  var targetY = (-deliveryProjV.y * 0.5 + 0.5) * height;

  /* 배달원 중심이 안전 여백 안에 들어오면 실제 모습이 보이므로 숨긴다. */
  var visible =
    targetX >= 44 &&
    targetX <= width - 44 &&
    targetY >= 76 &&
    targetY <= height - 64;
  if (visible) {
    deliveryDirectionEl.classList.remove("show");
    return;
  }

  /* 왼쪽 가장자리에 고정하되, 배달원의 화면 높이를 따라가면서도
     중앙 높이 부근(화면 높이의 38~62%)을 벗어나지 않게 한다. */
  var badgeX = 52;
  var badgeY = clamp(targetY, height * 0.38, height * 0.62);
  var angle = Math.atan2(targetY - badgeY, targetX - badgeX);
  var bounce = (Math.sin(G.time * 6.2) * 0.5 + 0.5) * 6;
  deliveryDirectionEl.style.left =
    badgeX + Math.cos(angle) * bounce + "px";
  deliveryDirectionEl.style.top =
    badgeY + Math.sin(angle) * bounce + "px";
  deliveryDirectionArrowEl.style.transform =
    "rotate(" + angle + "rad)";
  deliveryDirectionEl.classList.add("show");
}
var _doorTex = null;
function deliveryDoorTexture() {
  if (_doorTex) return _doorTex;
  var cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 96;
  var ctx = cv.getContext("2d");
  rr(ctx, 6, 6, 244, 84, 24);
  ctx.fillStyle = "#fffbf0";
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#2ec4b6";
  ctx.stroke();
  ctx.fillStyle = "#241207";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "800 52px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText("배달", 128, 52);
  _doorTex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) _doorTex.colorSpace = THREE.SRGBColorSpace;
  _doorTex.anisotropy = 4;
  return _doorTex;
}
/* 배달원+스쿠터 모델. 로컬 좌표 앞쪽이 +z (그룹을 돌려 진행 방향을 맞춘다) */
function buildDeliveryRider(gender) {
  var female = gender === "female";
  var g = new THREE.Group();
  var mint = 0x63d6c5,
    mintDark = 0x2ec4b6,
    cream = 0xfff6e8,
    helmet = female ? 0xff8fab : 0x2ec4b6,
    helmetDark = female ? 0xf06a8a : 0x1fa89a,
    skin = female ? 0xffd9b3 : 0xf2c094,
    hair = female ? 0x5a3a22 : 0x2b2118,
    shirt = female ? 0xff8c69 : 0x2e6f8e,
    pants = female ? 0x4a6fa5 : 0x3a4a6b;
  /* 바퀴 (그룹을 돌려 굴린다) + 민트 펜더 */
  var wheels = [];
  [0.8, -0.74].forEach(function (wz) {
    var wg = new THREE.Group();
    wg.position.set(0, 0.34, wz);
    g.add(wg);
    var tire = cyl(wg, 0.34, 0.34, 0.17, 0, 0, 0, 0x333a42, 24);
    tire.rotation.z = Math.PI / 2;
    var hub = cyl(wg, 0.16, 0.16, 0.19, 0, 0, 0, cream, 18);
    hub.rotation.z = Math.PI / 2;
    for (var si = 0; si < 3; si++) {
      var spoke = box(wg, 0.2, 0.07, 0.56, 0, 0, 0, mintDark);
      spoke.rotation.x = (si / 3) * Math.PI;
    }
    wheels.push(wg);
    var fender = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.075, 10, 22, Math.PI),
      mat(mint),
    );
    fender.rotation.y = Math.PI / 2;
    fender.position.set(0, 0.36, wz);
    fender.castShadow = true;
    g.add(fender);
  });
  /* 차체: 발판 + 앞 다리 가리개 + 뒤 카울 + 시트 */
  box(g, 0.54, 0.09, 1.0, 0, 0.42, 0.02, mintDark);
  var shield = sph(g, 0.44, 0, 0.84, 0.5, mint, 0.92, 1.28, 0.55);
  shield.rotation.x = -0.14;
  sph(g, 0.4, 0, 0.86, 0.44, cream, 0.8, 1.15, 0.5).rotation.x = -0.14;
  sph(g, 0.5, 0, 0.7, -0.58, mint, 0.86, 0.82, 1.3);
  box(g, 0.58, 0.17, 0.88, 0, 1.04, -0.3, 0x6b4a33);
  sph(g, 0.3, 0, 1.1, -0.3, 0x7a5538, 0.95, 0.42, 1.45);
  /* 헤드라이트 + 핸들 */
  var lamp = cyl(g, 0.14, 0.16, 0.12, 0, 1.22, 0.68, 0xfff3c4, 18);
  lamp.rotation.x = Math.PI / 2 - 0.14;
  lamp.material = shinyMat(0xfff3c4, 0.2, 0.4);
  var lampRim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.028, 10, 22), mat(0x8a8f98));
  lampRim.position.set(0, 1.23, 0.73);
  lampRim.rotation.x = -0.14;
  lampRim.castShadow = true;
  g.add(lampRim);
  tubeBetween(g, 0, 0.95, 0.52, 0, 1.34, 0.37, 0.045, 0x8a8f98);
  tubeBetween(g, -0.44, 1.38, 0.35, 0.44, 1.38, 0.35, 0.04, 0x5a5f6b);
  [-1, 1].forEach(function (side) {
    var grip = cyl(g, 0.055, 0.055, 0.2, side * 0.42, 1.38, 0.35, 0x333a42, 12);
    grip.rotation.z = Math.PI / 2;
    /* 거울 */
    tubeBetween(g, side * 0.3, 1.4, 0.35, side * 0.46, 1.62, 0.3, 0.02, 0x8a8f98);
    sph(g, 0.09, side * 0.48, 1.65, 0.29, cream, 1, 1.15, 0.45);
  });
  /* 배달 박스: 크림 몸통 + 민트 뚜껑/띠 + 양쪽 왕관 HY TYCOON 로고 */
  box(g, 0.98, 0.88, 0.72, 0, 1.44, -1.04, cream);
  box(g, 1.05, 0.15, 0.79, 0, 1.93, -1.04, mintDark);
  box(g, 1.0, 0.13, 0.74, 0, 1.13, -1.04, mint);
  texPlane(g, 0.68, 0.38, 0.5, 1.47, -1.04, logoTexture(), Math.PI / 2);
  texPlane(g, 0.68, 0.38, -0.5, 1.47, -1.04, logoTexture(), -Math.PI / 2);
  tubeBetween(g, -0.3, 0.95, -0.85, -0.3, 1.05, -1.04, 0.035, 0x5a5f6b);
  tubeBetween(g, 0.3, 0.95, -0.85, 0.3, 1.05, -1.04, 0.035, 0x5a5f6b);

  /* 라이더 (앉은 자세) */
  var torso = cyl(g, 0.32, 0.43, 0.64, 0, 1.44, -0.24, shirt, 24);
  torso.scale.z = 0.9;
  torso.rotation.x = 0.1;
  sph(g, 0.37, 0, 1.38, -0.2, shirt, 1.02, 0.92, 0.9);
  [-1, 1].forEach(function (side) {
    /* 팔: 어깨→팔꿈치→핸들 그립 */
    tubeBetween(g, side * 0.4, 1.64, -0.2, side * 0.47, 1.44, 0.04, 0.115, shirt);
    tubeBetween(g, side * 0.47, 1.44, 0.04, side * 0.42, 1.39, 0.33, 0.085, skin);
    sph(g, 0.09, side * 0.42, 1.38, 0.36, skin);
    /* 다리: 허벅지 앞으로, 종아리 아래로, 신발은 발판 위 */
    tubeBetween(g, side * 0.2, 1.1, -0.14, side * 0.31, 0.84, 0.3, 0.135, pants);
    tubeBetween(g, side * 0.31, 0.84, 0.3, side * 0.31, 0.52, 0.16, 0.11, pants);
    box(g, 0.17, 0.1, 0.34, side * 0.31, 0.5, 0.26, 0xffffff);
    sph(g, 0.085, side * 0.31, 0.5, 0.42, 0xffffff, 1, 0.6, 1);
  });
  /* 스카프 (여자): 목 토러스 + 뒤로 날리는 꼬리 */
  var scarfTail = null;
  if (female) {
    var scarf = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.1, 12, 26), mat(0xffd23e));
    scarf.position.set(0, 1.74, -0.2);
    scarf.rotation.x = Math.PI / 2 - 0.18;
    scarf.castShadow = true;
    g.add(scarf);
    scarfTail = new THREE.Group();
    scarfTail.position.set(0.12, 1.72, -0.42);
    g.add(scarfTail);
    box(scarfTail, 0.18, 0.52, 0.045, 0, -0.24, -0.05, 0xffd23e);
    box(scarfTail, 0.18, 0.1, 0.05, 0, -0.5, -0.05, 0xff8fab);
  }
  /* 머리 그룹: 진행 방향을 보며 정면 쪽으로 살짝 튼다 (yaw는 업데이트에서) */
  var head = new THREE.Group();
  head.position.set(0, 2.0, -0.16);
  g.add(head);
  sph(head, 0.36, 0, 0, 0, skin, 1, 0.95, 0.96);
  sph(head, 0.042, -0.13, 0.03, 0.325, 0x2b2b2b, 1, 1.25, 0.6);
  sph(head, 0.042, 0.13, 0.03, 0.325, 0x2b2b2b, 1, 1.25, 0.6);
  sph(head, 0.016, -0.115, 0.055, 0.355, 0xffffff);
  sph(head, 0.016, 0.145, 0.055, 0.355, 0xffffff);
  sph(head, 0.075, -0.23, -0.1, 0.27, 0xffa8b8, 1, 0.65, 0.45);
  sph(head, 0.075, 0.23, -0.1, 0.27, 0xffa8b8, 1, 0.65, 0.45);
  var mouth = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 16, Math.PI), mat(0xb5524a));
  mouth.position.set(0, -0.11, 0.34);
  mouth.rotation.z = Math.PI;
  head.add(mouth);
  if (!female) {
    /* 동그란 안경 */
    [-1, 1].forEach(function (side) {
      var lens = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.018, 8, 24), mat(0x333a42));
      lens.position.set(side * 0.135, 0.04, 0.34);
      lens.castShadow = true;
      head.add(lens);
      tubeBetween(head, side * 0.24, 0.06, 0.32, side * 0.36, 0.04, 0.02, 0.014, 0x333a42);
    });
    box(head, 0.07, 0.025, 0.025, 0, 0.07, 0.345, 0x333a42);
  }
  /* 헬멧: 돔 + 귀 아래까지 덮는 귀 덮개 + 뒤 덮개 + 캡 챙 (하얀 줄 없음) */
  var dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.43, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
    mat(helmet),
  );
  dome.position.y = 0.1;
  dome.scale.set(1, 0.92, 1.02);
  dome.castShadow = true;
  head.add(dome);
  [-1, 1].forEach(function (side) {
    sph(head, 0.18, side * 0.37, -0.12, -0.01, helmet, 0.48, 1.2, 0.98);
  });
  sph(head, 0.24, 0, -0.1, -0.31, helmet, 1.55, 1.05, 0.55);
  /* 캡 챙: 머리·얼굴 경계선(눈썹 위)까지 내려앉게 */
  var brim = sph(head, 0.3, 0, 0.16, 0.38, helmetDark, 1.08, 0.17, 0.78);
  brim.rotation.x = 0.22;
  /* 턱끈 */
  tubeBetween(head, -0.36, -0.2, 0.05, -0.1, -0.36, 0.18, 0.022, helmetDark);
  tubeBetween(head, 0.36, -0.2, 0.05, 0.1, -0.36, 0.18, 0.022, helmetDark);
  if (female) {
    /* 포니테일: 헬멧 뒤에서 아래로 */
    sph(head, 0.09, 0, 0.02, -0.42, 0xff6b9d);
    [[0, -0.12, -0.46, 0.14], [0.02, -0.34, -0.5, 0.125], [-0.02, -0.56, -0.52, 0.11], [0, -0.76, -0.5, 0.09]].forEach(function (p) {
      sph(head, p[3], p[0], p[1], p[2], hair, 0.95, 1.25, 0.95);
    });
    /* 귀 덮개 앞쪽 옆머리 */
    sph(head, 0.11, -0.31, -0.3, 0.14, hair, 0.55, 1.3, 0.8);
    sph(head, 0.11, 0.31, -0.3, 0.14, hair, 0.55, 1.3, 0.8);
  }
  g.traverse(function (o) {
    if (o.isMesh) o.castShadow = true;
  });
  return { group: g, wheels: wheels, head: head, scarfTail: scarfTail };
}
function spawnDelivery() {
  var gender = Math.random() < 0.5 ? "female" : "male";
  var model = buildDeliveryRider(gender);
  model.group.position.set(-11, 0, DELIVERY_STOP.z);
  model.group.rotation.y = Math.PI / 2; /* 동쪽(매장 안쪽)으로 진행 */
  worldGroup.add(model.group);
  var bubble = makeBubble();
  bubble.sprite.position.set(0, 3.05, 0);
  bubble.sprite.scale.set(1.4, 0.96, 1);
  bubble.sprite.visible = false;
  model.group.add(bubble.sprite);
  deliveryState.rider = {
    group: model.group,
    wheels: model.wheels,
    head: model.head,
    scarfTail: model.scarfTail,
    gender: gender,
    bubble: bubble,
    state: "enter",
    t: 0,
    order: deliveryOrderCount(G.carryCap),
    remaining: 0,
    pending: 0,
    timeLeft: BALANCE.delivery.timeLimitSec,
    sinceServeT: 0,
    bubbleMode: "order",
    waitPhrase: null,
    gaugeShown: -1,
    handT: 0,
    bounceT: 0,
    exitSpeed: 0,
    obstacle: null,
  };
  deliveryState.rider.remaining = deliveryState.rider.order;
}
function deliveryBubbleDraw(rider) {
  rider.bubble.draw(rider.remaining, false, {
    deliveryRatio: rider.timeLeft / BALANCE.delivery.timeLimitSec,
  });
  rider.gaugeShown = rider.timeLeft / BALANCE.delivery.timeLimitSec;
}
function dropDeliveryPile(total) {
  var pile = deliveryState.pile;
  if (!pile) {
    var group = new THREE.Group();
    /* 돈 더미는 스쿠터 앞쪽 동쪽 빈 바닥에 (남쪽 가장자리·패드와 떨어지게) */
    var px = DELIVERY_STOP.x + 1.55,
      pz = DELIVERY_STOP.z + 0.45;
    group.position.set(px, 0, pz);
    worldGroup.add(group);
    var bundles = [];
    for (var i = 0; i < 12; i++) {
      var b = makeMoneyBundle();
      b.position.set(
        (i % 2) * 0.46 - 0.23,
        Math.floor(i / 4) * 0.14,
        (Math.floor(i / 2) % 2) * 0.3 - 0.15,
      );
      b.rotation.y = ((i % 3) - 1) * 0.15;
      b.visible = false;
      group.add(b);
      bundles.push(b);
    }
    pile = deliveryState.pile = { values: [], group: group, bundles: bundles, x: px, z: pz };
  }
  /* 보상을 돈 묶음 몇 개로 나눠 떨어뜨린다 (테이블 돈과 같은 수집 방식) */
  var n = clamp(Math.round(total / Math.max(1, G.price)), 3, 8);
  var each = Math.floor(total / n);
  for (var j = 0; j < n; j++)
    pile.values.push(j === n - 1 ? total - each * (n - 1) : each);
  refreshDeliveryPile();
}
function refreshDeliveryPile() {
  var pile = deliveryState.pile;
  if (!pile) return;
  var n = Math.min(pile.values.length, 12);
  for (var i = 0; i < pile.bundles.length; i++)
    pile.bundles[i].visible = i < n;
}
function collectDeliveryOne() {
  var pile = deliveryState.pile;
  if (!pile || pile.values.length === 0) return false;
  var value = pile.values.shift();
  refreshDeliveryPile();
  var p = playerPos();
  G.pendingMoney += value;
  flyItem(
    "money",
    new THREE.Vector3(pile.x, 0.55, pile.z),
    new THREE.Vector3(p.x, 1.5, p.z),
    function () {
      G.pendingMoney -= value;
      recordCollect(value);
      G.money += value;
      updateHUD(true);
      spawnPopup(p, "+" + fmtNum(value));
      playSound("coin");
    },
    0.34,
  );
  return true;
}
function completeDelivery(rider) {
  var total = deliveryReward(G.price, rider.order);
  profile.totalSales += total;
  profile.totalServed += rider.order;
  saveProfile();
  dropDeliveryPile(total);
  rider.state = "happy";
  rider.t = 0;
  rider.bubbleMode = "order";
  rider.bubble.draw(0, true);
  heartBurst(rider.group.position);
  confettiBurst(new THREE.Vector3(DELIVERY_STOP.x, 1.2, DELIVERY_STOP.z), 45);
  playSound("happy");
  vibrate([25, 40, 25]);
  toast(
    "배달 완료!",
    "+" + fmtNum(total) + " 받았어요 · 단가 " + BALANCE.delivery.rewardMultiplier + "배 보상",
  );
}
function startDeliveryLeave(rider) {
  if (rider.obstacle) {
    var idx = tableObstacles.indexOf(rider.obstacle);
    if (idx >= 0) tableObstacles.splice(idx, 1);
    rider.obstacle = null;
  }
  rider.bubble.sprite.visible = false;
  rider.state = "turn";
  rider.t = 0;
}
function updateDelivery(dt) {
  /* 보상 돈 더미 수집 (배달원이 떠난 뒤에도 가능) */
  deliveryState.collectT -= dt;
  var pile = deliveryState.pile;
  if (pile && pile.values.length > 0 && deliveryState.collectT <= 0) {
    var pp = playerPos();
    if (dist2d(pp.x, pp.z, pile.x, pile.z) < 1.15) {
      deliveryState.collectT = 0.13;
      collectDeliveryOne();
    }
  }
  var rider = deliveryState.rider;
  if (!rider) {
    /* 확장 1차 이상인 지점에서만, 팝업이 열려 있으면 등장 타이머 정지 */
    if (
      G.started &&
      G.expansion >= BALANCE.delivery.requiredExpansion &&
      !anyPopupOpen()
    ) {
      deliveryState.timer -= dt;
      if (deliveryState.timer <= 0) spawnDelivery();
    }
    return;
  }
  var g = rider.group;
  var p = playerPos();
  function spinWheels(dx) {
    rider.wheels.forEach(function (w) {
      w.rotation.x += dx / 0.34;
    });
  }
  function flutter(speed) {
    if (rider.scarfTail)
      rider.scarfTail.rotation.x =
        -0.25 - speed * 0.09 + Math.sin(G.time * 9) * 0.12;
  }
  if (rider.state === "enter") {
    rider.t += dt / 2.3;
    var e = 1 - Math.pow(1 - Math.min(1, rider.t), 3); /* ease-out 진입 */
    var prevX = g.position.x;
    g.position.x = -11 + (DELIVERY_STOP.x + 11) * e;
    g.position.y = Math.abs(Math.sin(G.time * 14)) * 0.02;
    spinWheels(g.position.x - prevX);
    flutter(4 * (1 - e) + 1);
    rider.head.rotation.y = -0.35; /* 앞을 보며 정면 쪽으로 살짝 */
    if (rider.t >= 1) {
      rider.state = "wait";
      rider.t = 0;
      rider.bounceT = 0.4;
      rider.timeLeft = BALANCE.delivery.timeLimitSec;
      rider.sinceServeT = 0;
      rider.bubbleMode = "order";
      rider.waitPhrase = null;
      deliveryBubbleDraw(rider);
      rider.bubble.sprite.visible = true;
      rider.obstacle = { x: DELIVERY_STOP.x, z: DELIVERY_STOP.z, r: 0.78 };
      tableObstacles.push(rider.obstacle);
      playSound("bell");
      vibrate([20, 40, 20]);
      toast(
        "배달원 도착했어요!",
        G.theme.foodName + " " + rider.order + "개를 " +
          BALANCE.delivery.timeLimitSec + "초 안에 배달원에게 전해요",
      );
    }
  } else if (rider.state === "wait") {
    /* 멈출 때 살짝 바운스 후 잔잔한 아이들 */
    if (rider.bounceT > 0) {
      rider.bounceT = Math.max(0, rider.bounceT - dt);
      g.position.y = Math.abs(Math.sin(rider.bounceT * 14)) * 0.06 * (rider.bounceT / 0.4);
    } else g.position.y = Math.sin(G.time * 2.2) * 0.012;
    flutter(0.4);
    /* 사장님 쪽을 보게 얼굴을 조금 더 튼다 */
    var lookYaw = clamp(
      Math.atan2(p.z - g.position.z, p.x - g.position.x) * -0.55,
      -0.95,
      -0.2,
    );
    rider.head.rotation.y += (lookYaw - rider.head.rotation.y) * Math.min(1, dt * 5);
    rider.bubble.sprite.position.y = 3.05 + Math.sin(G.time * 3) * 0.05;
    var bs = 1 + Math.sin(G.time * 4) * 0.04;
    rider.bubble.sprite.scale.set(1.4 * bs, 0.96 * bs, 1);
    if (!anyPopupOpen()) {
      rider.timeLeft -= dt;
      rider.sinceServeT += dt;
      /* 음식 건네주기: 사장님이 가까이 가면 들고 있는 만큼 부분 전달 가능 */
      rider.handT -= dt;
      if (
        rider.remaining > 0 &&
        player.stack.count > 0 &&
        rider.handT <= 0 &&
        dist2d(p.x, p.z, g.position.x, g.position.z) < 1.95
      ) {
        rider.handT = 0.22;
        var idx = player.stack.count - 1;
        var isSide = G.menuTier >= 1 && idx % 2 === 1;
        player.stack.setCount(idx);
        rider.remaining--;
        rider.pending++;
        rider.sinceServeT = 0;
        rider.bubbleMode = "order";
        deliveryBubbleDraw(rider);
        updateHUD(false);
        flyItem(
          isSide ? "side" : "food",
          player.stack.anchorWorld(idx),
          new THREE.Vector3(g.position.x - 1.04, 2.05, g.position.z),
          function () {
            rider.pending--;
            playSound("serve", 0.8);
            vibrate(15, 150);
          },
          0.36,
        );
      }
      /* 기다림 말풍선: 손님과 동일하게 8초 뒤부터 표정↔주문 번갈아 */
      if (rider.remaining > 0) {
        var wantMode = "order";
        if (rider.sinceServeT >= 8) {
          var cycle = (rider.sinceServeT - 8) % 5.5;
          wantMode = cycle < 2.5 ? "wait" : "order";
        }
        if (wantMode !== rider.bubbleMode) {
          rider.bubbleMode = wantMode;
          if (wantMode === "wait") {
            rider.waitPhrase = pickWaitPhrase(rider.waitPhrase);
            rider.bubble.drawWait(rider.waitPhrase);
          } else deliveryBubbleDraw(rider);
        } else if (
          wantMode === "order" &&
          Math.abs(
            rider.timeLeft / BALANCE.delivery.timeLimitSec - rider.gaugeShown,
          ) >= 0.02
        ) {
          deliveryBubbleDraw(rider); /* 남은 시간 게이지 갱신 */
        }
      }
      if (rider.remaining <= 0 && rider.pending <= 0) completeDelivery(rider);
      else if (rider.timeLeft <= 0) {
        /* 시간 초과: 페널티 없이 그냥 떠난다 (이미 건넨 음식은 보상 없음) */
        rider.bubble.drawWait(pickWaitPhrase(rider.waitPhrase));
        rider.state = "leaveWait";
        rider.t = 0;
        playSound("deny", 0.6);
      }
    }
  } else if (rider.state === "happy" || rider.state === "leaveWait") {
    rider.t += dt;
    g.position.y =
      rider.state === "happy"
        ? Math.abs(Math.sin(rider.t * 9)) * 0.07
        : Math.sin(G.time * 2.2) * 0.012;
    if (rider.state === "leaveWait")
      rider.head.rotation.y = Math.sin(rider.t * 10) * 0.3 - 0.4; /* 고개 젓기 */
    flutter(0.4);
    if (rider.t > (rider.state === "happy" ? 0.95 : 0.8))
      startDeliveryLeave(rider);
  } else if (rider.state === "turn") {
    /* 남쪽(카메라 쪽)으로 작은 반원을 그리며 방향 전환.
       정차 지점이 남쪽 패드 아래라, 반경을 0.45로 줄여 1차 확장
       남쪽 가장자리(z=9.45) 밖으로 스쿠터 앞이 나가지 않게 한다. */
    rider.t += dt / 0.7;
    var prog = Math.min(1, rider.t);
    g.rotation.y = (Math.PI / 2) * (1 - prog * 2);
    g.position.z = DELIVERY_STOP.z + Math.sin(prog * Math.PI) * 0.45;
    g.position.y = Math.abs(Math.sin(G.time * 12)) * 0.015;
    spinWheels(dt * 1.6);
    flutter(1.2);
    rider.head.rotation.y = -0.35;
    if (prog >= 1) {
      rider.state = "exit";
      rider.exitSpeed = 1.6;
      g.position.z = DELIVERY_STOP.z;
    }
  } else if (rider.state === "exit") {
    rider.exitSpeed = Math.min(7.5, rider.exitSpeed + dt * 6);
    var dx = rider.exitSpeed * dt;
    g.position.x -= dx;
    g.position.y = Math.abs(Math.sin(G.time * 14)) * 0.02;
    spinWheels(-dx);
    flutter(rider.exitSpeed);
    if (g.position.x < -11.5) {
      worldGroup.remove(g);
      deliveryState.rider = null;
      deliveryState.timer = deliveryDelaySec(false);
    }
  }
}

/* ============================================================ 직원 */
/* 직원 유니폼은 테마별로 통일 (머리/피부만 다르게): 버거=청록/남색, 피자=초록/크림/빨강 */
var EMPLOYEE_LOOKS = [
  { hair: 0x3a2417, skin: 0xf2c094 },
  { hair: 0x222222, bun: true, skin: 0xffd9b3 },
  { hair: 0x8a5a3b, skin: 0xc98a5e },
  { hair: 0xf2c14e, longHair: true, skin: 0xffd9b3 },
];
function hireEmployee(restored) {
  var idx = G.employees.length;
  var look = EMPLOYEE_LOOKS[idx % EMPLOYEE_LOOKS.length];
  var c = makeCharacter({
    role: "staff",
    themeId: G.themeId,
    hat: "cap",
    holdTray: true, /* 직원은 쟁반을 들고 서빙한다 */
    hair: look.hair,
    bun: look.bun,
    longHair: look.longHair,
    skin: look.skin,
    pants: 0x3a4a6b,
    shoes: 0xffffff,
  });
  var pickupPoint = {
    x: -4.7 + (idx % 5) * 1.15,
    z: -2.85 + Math.floor(idx / 5) * 0.95,
  };
  if (restored) {
    /* 저장 불러오기: 주방 대기 자리에서 바로 시작 */
    c.group.position.set(pickupPoint.x, 0, pickupPoint.z);
    c.facing = Math.PI;
  } else {
    c.group.position.set(ENTRANCE.x, 0, ENTRANCE.z + 0.6);
  }
  worldGroup.add(c.group);
  var emp = {
    char: c,
    stack: makeStack(c.group, Math.max(8, employeeCap()), {
      tray: true,
      char: c,
    }),
    state: restored ? "kitchen" : "enter",
    idx: idx,
    pickupT: 0,
    serveT: 0,
    collectT: 0,
    collectWaitT: 0,
    targetTable: null,
    moneyCount: 0,
    moneyValue: 0,
    moneyIncoming: 0,
    moneyIncomingValue: 0,
    moneyStack: null,
    pickupPoint: pickupPoint,
  };
  /* 수금한 돈은 등 뒤에 쌓아서 주방으로 가져온다 */
  emp.moneyStack = makeMoneyStack(c.group, function () {
    return emp.moneyCount;
  });
  /* 테마별 컴패니언 음료: 직원은 쟁반 뒤쪽 모서리에 올려둔다
     (스택 그룹에 붙여 쟁반 흔들림을 함께 따라간다) */
  if (G.theme.sideItem) {
    emp.companionCup = makeCompanionDrink(G.theme.sideItem);
    emp.companionCup.position.set(0.37, 0, -0.17);
    emp.companionCup.scale.set(0.9, 0.9, 0.9);
    emp.stack.group.add(emp.companionCup);
  }
  G.employees.push(emp);
  return emp;
}
function waitingTable() {
  var best = null;
  G.tables.forEach(function (t) {
    if (
      t.unlocked &&
      t.customer &&
      t.customer.state === "wait" &&
      t.customer.remaining > 0
    ) {
      if (!best || t.customer.waitT > best.customer.waitT) best = t;
    }
  });
  return best;
}
function moneyTable() {
  var best = null,
    bestN = 0;
  G.tables.forEach(function (t) {
    if (t.moneyValues.length > bestN) {
      bestN = t.moneyValues.length;
      best = t;
    }
  });
  return best;
}
function totalMoneyBundles() {
  var n = 0;
  G.tables.forEach(function (t) {
    n += t.moneyValues.length;
  });
  return n;
}
function hasIncomingCustomer() {
  for (var i = 0; i < G.customers.length; i++) {
    var st = G.customers[i].state;
    if (st === "enter" || st === "wait") return true;
  }
  return false;
}
/* 다른 직원이 이미 맡은 테이블은 피한다 (주문이 그 직원 적재량보다 많으면 같이 돕는다) */
function waitingTableFor(emp) {
  var p = emp.char.group.position,
    best = null,
    bestScore = -1e9;
  G.tables.forEach(function (t) {
    if (
      !t.unlocked ||
      !t.customer ||
      t.customer.state !== "wait" ||
      t.customer.remaining <= 0
    )
      return;
    for (var i = 0; i < G.employees.length; i++) {
      var o = G.employees[i];
      if (
        o !== emp &&
        o.state === "serve" &&
        o.targetTable === t &&
        o.stack.count >= t.customer.remaining
      )
        return;
    }
    var score =
      t.customer.waitT - dist2d(p.x, p.z, t.serve.x, t.serve.z) * 0.35;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  });
  return best;
}
function moneyTableFor(emp) {
  var p = emp.char.group.position,
    best = null,
    bestScore = -1e9;
  G.tables.forEach(function (t) {
    if (t.moneyValues.length === 0) return;
    for (var i = 0; i < G.employees.length; i++) {
      var o = G.employees[i];
      if (o !== emp && o.state === "collect" && o.targetTable === t) return;
    }
    var score =
      t.moneyValues.length * 1.2 -
      dist2d(p.x, p.z, t.moneyPos.x, t.moneyPos.z) * 0.3;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  });
  return best;
}
/* 돈이 몇 개 쌓였거나 손님이 없을 때 한 번에 쓸어 담으러 간다 */
function shouldCollectMoney() {
  var n = totalMoneyBundles();
  return n >= 3 || (n > 0 && !hasIncomingCustomer());
}
function employeeMoneyCap() {
  return clamp(employeeCap() + 4, 8, 14);
}
function employeeCarriedMoney(emp) {
  return emp.moneyCount + emp.moneyIncoming;
}
function employeeDeposit(emp) {
  if (emp.moneyValue <= 0) {
    emp.moneyCount = 0;
    return;
  }
  var value = emp.moneyValue;
  emp.moneyValue = 0;
  emp.moneyCount = 0;
  G.money += value;
  updateHUD(true);
  spawnPopup(emp.char.group.position, "+" + fmtNum(value));
  playSound("coin");
}
function employeeCollectOne(emp, table) {
  if (table.moneyValues.length === 0) return false;
  var value = table.moneyValues.shift();
  refreshTableMoney(table);
  emp.moneyIncoming++;
  emp.moneyIncomingValue += value;
  var from = new THREE.Vector3(table.moneyPos.x, 0.55, table.moneyPos.z);
  var pp = emp.char.group.position;
  var to = new THREE.Vector3(pp.x, 1.5, pp.z);
  flyItem(
    "money",
    from,
    to,
    function () {
      emp.moneyIncoming--;
      emp.moneyIncomingValue -= value;
      emp.moneyCount++;
      emp.moneyValue += value;
      playSound("coin", 0.45);
    },
    0.34,
  );
  return true;
}
/* 다음 할 일 결정: 서빙 → 수금 → 입금/재적재 → 주방 대기 */
function decideEmployee(emp, forceCollect) {
  if (employeeCarriedMoney(emp) >= employeeMoneyCap()) {
    emp.targetTable = null;
    emp.state = "return";
    return;
  }
  var wait = waitingTableFor(emp);
  if (wait && emp.stack.count > 0) {
    emp.targetTable = wait;
    emp.state = "serve";
    return;
  }
  var mt = moneyTableFor(emp);
  if (mt && (forceCollect || shouldCollectMoney())) {
    emp.targetTable = mt;
    emp.state = "collect";
    emp.collectWaitT = 0.9;
    return;
  }
  if (emp.moneyCount > 0 || emp.moneyIncoming > 0) {
    emp.targetTable = null;
    emp.state = "return";
    return;
  }
  if (emp.stack.count < employeeCap()) {
    emp.targetTable = null;
    emp.state = "kitchen";
    return;
  }
  emp.targetTable = null;
  emp.state = "idle";
}
function employeeSlotOffset(emp, table, state) {
  var slot = 0,
    others = 0;
  G.employees.forEach(function (o) {
    if (o !== emp && o.targetTable === table && o.state === state) {
      others++;
      if (o.idx < emp.idx) slot++;
    }
  });
  return others ? (slot - others / 2) * 0.55 : 0;
}
function updateEmployee(emp, dt) {
  var c = emp.char,
    p = c.group.position;
  var speed =
    3.5 + Math.min(1.2, G.expansion * 0.18) + Math.min(0.8, G.speedLv * 0.08);
  if (emp.state === "enter") {
    /* 입구 밖에서는 먼저 통로 가운데를 따라 매장 안으로 들어온 뒤
       주방으로 간다. 바로 주방으로 대각선 이동하면 확장 전 매장에서
       입구 기둥과 통로 경계 사이에 끼어 못 들어오는 경우가 있었다. */
    var entering = p.z > BOUNDS.zMax - 0.35;
    var enterX = entering ? ENTRANCE.x : emp.pickupPoint.x;
    var enterZ = entering ? BOUNDS.zMax - 0.55 : emp.pickupPoint.z;
    if (moveChar(c, enterX, enterZ, speed, dt, 0.2) && !entering)
      emp.state = "kitchen";
  } else if (emp.state === "kitchen") {
    /* 주방에서 적재 한도까지 쟁반 위에 쌓은 뒤 출발한다 */
    var arrived = moveChar(
      c,
      emp.pickupPoint.x,
      emp.pickupPoint.z,
      speed,
      dt,
      0.18,
    );
    if (arrived) {
      c.facing = lerpAngle(c.facing, Math.PI, dt * 8);
      if (emp.moneyValue > 0 && emp.moneyIncoming === 0) employeeDeposit(emp);
      if (emp.stack.count < employeeCap()) {
        emp.pickupT -= dt;
        if (emp.pickupT <= 0) {
          emp.pickupT = Math.max(
            0.08,
            0.2 - G.capLv * 0.012 - G.expansion * 0.005,
          );
          gainFood(emp.stack, p, 0.35);
        }
      } else {
        decideEmployee(emp, false);
      }
    }
  } else if (emp.state === "idle") {
    /* 할 일이 없으면 주방 근처 자기 자리에서 가득 쌓은 채 대기 */
    var atIdle = moveChar(
      c,
      emp.pickupPoint.x,
      emp.pickupPoint.z,
      speed,
      dt,
      0.18,
    );
    if (atIdle) {
      c.moving = false;
      c.facing = lerpAngle(c.facing, 0, dt * 6); /* 홀 쪽을 바라본다 */
      if (emp.moneyValue > 0 && emp.moneyIncoming === 0) employeeDeposit(emp);
      decideEmployee(emp, false);
    }
  } else if (emp.state === "serve") {
    var t = emp.targetTable;
    if (
      !t ||
      !t.customer ||
      t.customer.state !== "wait" ||
      t.customer.remaining <= 0
    ) {
      /* 한 손님을 끝내면 남은 스택으로 다음 손님에게 바로, 없으면 돈부터 쓸어 담는다 */
      decideEmployee(emp, true);
    } else if (emp.stack.count <= 0) {
      decideEmployee(emp, true);
    } else {
      var sx = t.serve.x + employeeSlotOffset(emp, t, "serve");
      var at = moveChar(c, sx, t.serve.z, speed, dt, 0.22);
      if (at) {
        c.facing = lerpAngle(c.facing, Math.PI, dt * 8);
        emp.serveT -= dt;
        if (emp.serveT <= 0) {
          emp.serveT = 0.27;
          if (!serveOne(emp.stack, t, p)) decideEmployee(emp, true);
        }
      }
    }
  } else if (emp.state === "collect") {
    var t2 = emp.targetTable;
    var pendingMoney = t2 && t2.customer && t2.customer.pending > 0;
    if (
      (!t2 || t2.moneyValues.length === 0) &&
      !(pendingMoney && emp.collectWaitT > 0)
    ) {
      var nextMoney = moneyTableFor(emp);
      if (nextMoney && employeeCarriedMoney(emp) < employeeMoneyCap()) {
        emp.targetTable = nextMoney;
        emp.collectWaitT = 0.9;
      } else {
        decideEmployee(emp, false);
      }
    } else {
      var mx = t2.moneyPos.x + employeeSlotOffset(emp, t2, "collect");
      var at2 = moveChar(c, mx, t2.moneyPos.z, speed, dt, 0.3);
      if (at2) {
        c.facing = lerpAngle(c.facing, Math.PI, dt * 8);
        if (t2.moneyValues.length > 0) {
          emp.collectT -= dt;
          if (emp.collectT <= 0) {
            emp.collectT = 0.12;
            employeeCollectOne(emp, t2);
          }
        } else {
          emp.collectWaitT -=
            dt; /* 서빙한 돈이 날아오는 중이면 잠깐 기다린다 */
        }
      }
    }
  } else if (emp.state === "return") {
    /* 쌓은 돈을 주방으로 가져와 입금하고 다시 채운다 */
    var wait2 = waitingTableFor(emp);
    if (
      wait2 &&
      emp.stack.count > 0 &&
      employeeCarriedMoney(emp) < employeeMoneyCap()
    ) {
      emp.targetTable = wait2;
      emp.state = "serve";
    } else {
      var atHome = moveChar(
        c,
        emp.pickupPoint.x,
        emp.pickupPoint.z,
        speed,
        dt,
        0.2,
      );
      if (atHome) {
        c.facing = lerpAngle(c.facing, Math.PI, dt * 8);
        if (emp.moneyIncoming === 0) {
          employeeDeposit(emp);
          if (emp.stack.count < employeeCap()) emp.state = "kitchen";
          else decideEmployee(emp, false);
        }
      }
    }
  }
  animateChar(c, dt);
  emp.stack.update(dt, c.phase, c.moving);
  emp.moneyStack.update();
}
/* ============================================================ 날아다니는 아이템/파티클 */
var flyPool = [];
function initFlyPool() {
  for (var i = 0; i < 28; i++) {
    var holder = new THREE.Group();
    var food = makeFood(G.theme, G.menuTier);
    holder.add(food);
    var side = makeSideItem(G.theme);
    side.visible = false;
    holder.add(side);
    var money = makeMoneyBundle();
    money.visible = false;
    holder.add(money);
    holder.visible = false;
    worldGroup.add(holder);
    flyPool.push({
      holder: holder,
      food: food,
      side: side,
      money: money,
      active: false,
      t: 0,
      dur: 0.38,
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      onDone: null,
      spin: 0,
    });
  }
}
function refreshFlyFood() {
  flyPool.forEach(function (f) {
    var wasVisible = f.food.visible;
    f.holder.remove(f.food);
    f.food.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
    });
    f.food = makeFood(G.theme, G.menuTier);
    f.food.visible = wasVisible;
    f.holder.add(f.food);
  });
}
function flyItem(type, from, to, onDone, dur) {
  for (var i = 0; i < flyPool.length; i++) {
    var f = flyPool[i];
    if (!f.active) {
      f.active = true;
      f.t = 0;
      f.dur = dur || 0.38;
      f.from.copy(from);
      f.to.copy(to);
      f.onDone = onDone || null;
      f.food.visible = type === "food";
      f.side.visible = type === "side";
      f.money.visible = type === "money";
      f.holder.visible = true;
      f.holder.position.copy(from);
      f.spin = (Math.random() - 0.5) * 7;
      return;
    }
  }
  if (onDone) onDone();
}
function updateFly(dt) {
  flyPool.forEach(function (f) {
    if (!f.active) return;
    f.t += dt / f.dur;
    var t = Math.min(1, f.t);
    var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    f.holder.position.lerpVectors(f.from, f.to, e);
    f.holder.position.y += Math.sin(t * Math.PI) * 0.85;
    f.holder.rotation.y += f.spin * dt;
    var s = 0.75 + Math.sin(t * Math.PI) * 0.35;
    f.holder.scale.set(s, s, s);
    if (f.t >= 1) {
      f.active = false;
      f.holder.visible = false;
      f.holder.rotation.y = 0;
      if (f.onDone) f.onDone();
    }
  });
}

/* 컨페티 */
var confetti = null;
function initConfetti() {
  var N = 260;
  var pos = new Float32Array(N * 3),
    col = new Float32Array(N * 3);
  var geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  var cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  var ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff";
  rr(ctx, 10, 10, 44, 44, 10);
  ctx.fill();
  var tex = new THREE.CanvasTexture(cv);
  var points = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size: 0.17,
      map: tex,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  points.frustumCulled = false;
  points.renderOrder = 8;
  scene.add(points);
  confetti = {
    points: points,
    pos: pos,
    col: col,
    vel: new Float32Array(N * 3),
    life: new Float32Array(N),
    N: N,
    cursor: 0,
  };
  for (var i = 0; i < N; i++) pos[i * 3 + 1] = -50;
}
var CONFETTI_COLORS = [
  [0.89, 0.24, 0.17],
  [1, 0.82, 0.24],
  [0.35, 0.7, 0.4],
  [0.29, 0.64, 0.87],
  [1, 0.5, 0.65],
];
function confettiBurst(p, n) {
  if (!confetti) return;
  n = n || 60;
  for (var k = 0; k < n; k++) {
    var i = confetti.cursor;
    confetti.cursor = (confetti.cursor + 1) % confetti.N;
    confetti.pos[i * 3] = p.x;
    confetti.pos[i * 3 + 1] = p.y + 1.4;
    confetti.pos[i * 3 + 2] = p.z;
    var a = Math.random() * Math.PI * 2,
      sp = 1.2 + Math.random() * 2.6;
    confetti.vel[i * 3] = Math.cos(a) * sp;
    confetti.vel[i * 3 + 1] = 3.4 + Math.random() * 2.8;
    confetti.vel[i * 3 + 2] = Math.sin(a) * sp;
    var c = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
    confetti.col[i * 3] = c[0];
    confetti.col[i * 3 + 1] = c[1];
    confetti.col[i * 3 + 2] = c[2];
    confetti.life[i] = 1.1 + Math.random() * 0.7;
  }
  confetti.points.geometry.attributes.color.needsUpdate = true;
}
function updateConfetti(dt) {
  if (!confetti) return;
  for (var i = 0; i < confetti.N; i++) {
    if (confetti.life[i] <= 0) continue;
    confetti.life[i] -= dt;
    confetti.vel[i * 3 + 1] -= 7.5 * dt;
    confetti.pos[i * 3] += confetti.vel[i * 3] * dt;
    confetti.pos[i * 3 + 1] += confetti.vel[i * 3 + 1] * dt;
    confetti.pos[i * 3 + 2] += confetti.vel[i * 3 + 2] * dt;
    if (confetti.life[i] <= 0) confetti.pos[i * 3 + 1] = -50;
  }
  confetti.points.geometry.attributes.position.needsUpdate = true;
}

/* 하트 */
var hearts = [];
function initHearts() {
  var cv = document.createElement("canvas");
  cv.width = cv.height = 96;
  var ctx = cv.getContext("2d");
  ctx.fillStyle = "#ff5b7f";
  ctx.beginPath();
  ctx.moveTo(48, 84);
  ctx.bezierCurveTo(6, 52, 16, 14, 34, 22);
  ctx.bezierCurveTo(43, 26, 48, 34, 48, 40);
  ctx.bezierCurveTo(48, 34, 53, 26, 62, 22);
  ctx.bezierCurveTo(80, 14, 90, 52, 48, 84);
  ctx.fill();
  var tex = new THREE.CanvasTexture(cv);
  for (var i = 0; i < 16; i++) {
    var sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      }),
    );
    sp.scale.set(0.42, 0.42, 1);
    sp.visible = false;
    sp.renderOrder = 7;
    scene.add(sp);
    hearts.push({ sp: sp, life: 0, vx: 0, vz: 0 });
  }
}
function heartBurst(p) {
  var n = 0;
  hearts.forEach(function (h) {
    if (h.life <= 0 && n < 5) {
      n++;
      h.life = 1.1 + Math.random() * 0.4;
      h.sp.visible = true;
      h.sp.position.set(
        p.x + (Math.random() - 0.5) * 0.7,
        2.0 + Math.random() * 0.3,
        p.z + (Math.random() - 0.5) * 0.5,
      );
      h.vx = (Math.random() - 0.5) * 0.5;
      h.vz = (Math.random() - 0.5) * 0.4;
      h.sp.material.opacity = 1;
    }
  });
}
function updateHearts(dt) {
  hearts.forEach(function (h) {
    if (h.life <= 0) return;
    h.life -= dt;
    h.sp.position.y += dt * 1.05;
    h.sp.position.x += h.vx * dt;
    h.sp.position.z += h.vz * dt;
    h.sp.material.opacity = clamp(h.life, 0, 1);
    if (h.life <= 0) h.sp.visible = false;
  });
}

/* DOM 팝업 (+10 등) */
var popupsEl = document.getElementById("popups");
var activePopups = [];
function spawnPopup(worldPos, text, color) {
  var el = document.createElement("div");
  el.className = "popup";
  el.textContent = text;
  if (color) el.style.color = color;
  popupsEl.appendChild(el);
  activePopups.push({
    el: el,
    pos: new THREE.Vector3(worldPos.x, worldPos.y + 2.1, worldPos.z),
    life: 0.95,
  });
}
var projV = new THREE.Vector3();
function updatePopups(dt) {
  for (var i = activePopups.length - 1; i >= 0; i--) {
    var p = activePopups[i];
    p.life -= dt;
    p.pos.y += dt * 1.15;
    projV.copy(p.pos).project(camera);
    var sx = (projV.x * 0.5 + 0.5) * window.innerWidth;
    var sy = (-projV.y * 0.5 + 0.5) * window.innerHeight;
    p.el.style.left = sx + "px";
    p.el.style.top = sy + "px";
    p.el.style.opacity = clamp(p.life * 1.6, 0, 1);
    var s = 1 + Math.max(0, p.life - 0.8) * 1.4;
    p.el.style.transform = "translate(-50%,-50%) scale(" + s + ")";
    if (p.life <= 0) {
      p.el.remove();
      activePopups.splice(i, 1);
    }
  }
}

/* ============================================================ 사운드 */
var audioCtx = null,
  masterGain = null;
function ensureAudio() {
  if (audioCtx) {
    if (audioCtx.state === "suspended") audioCtx.resume();
    return;
  }
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.5;
    masterGain.connect(audioCtx.destination);
  } catch (e) {
    audioCtx = null;
  }
}
function tone(freq, dur, type, vol, delay, slideTo) {
  if (!audioCtx || !profile.sfxOn) return;
  var t = audioCtx.currentTime + (delay || 0);
  var o = audioCtx.createOscillator(),
    g = audioCtx.createGain();
  o.type = type || "sine";
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol || 0.16, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g);
  g.connect(masterGain);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function playSound(name, volScale) {
  if (!audioCtx || !profile.sfxOn) return;
  var v = volScale || 1;
  if (name === "pop")
    tone(520 + Math.random() * 140, 0.09, "sine", 0.13 * v, 0, 880);
  else if (name === "serve") {
    tone(660, 0.1, "triangle", 0.15 * v);
    tone(990, 0.14, "triangle", 0.13 * v, 0.06);
  } else if (name === "coin") {
    tone(1320, 0.07, "square", 0.05 * v);
    tone(1760, 0.12, "square", 0.05 * v, 0.05);
  } else if (name === "happy") {
    tone(784, 0.12, "triangle", 0.14 * v);
    tone(1047, 0.18, "triangle", 0.14 * v, 0.09);
  } else if (name === "spend")
    tone(880 + Math.random() * 220, 0.05, "sine", 0.05 * v);
  else if (name === "unlock") {
    [523, 659, 784, 1047].forEach(function (f, i) {
      tone(f, 0.22, "triangle", 0.16, i * 0.09);
    });
    tone(1568, 0.35, "sine", 0.12, 0.38);
  } else if (name === "deny") tone(220, 0.16, "sawtooth", 0.06, 0, 180);
  else if (name === "bell") {
    /* 배달원 도착 벨 */
    tone(1568, 0.14, "sine", 0.14 * v);
    tone(2093, 0.2, "sine", 0.12 * v, 0.11);
  }
}

/* ============================================================ 배경음악 */
/* 파일 없이 WebAudio로 생성한다. 미리듣기에서 고른 A 상큼 카페와
   B 통통 팝을 기본 곡으로 쓰고, 지점마다 템포·조·음색·타악기 세기를
   바꿔 테마별 변주로 재생한다. 크리스마스 장식을 적용하면 미리듣기
   B 버전 "포근한 크리스마스" 캐롤로 바뀌고, 해제하면
   원래 지점 곡으로 돌아간다. 곡이 바뀌면 이전 곡과 새 곡이
   약 1.2초 동안 크로스페이드된다.
   오래 들어도 귀 아프지 않게 낮은 볼륨, 로우패스, 컴프레서를 거치며,
   효과음(masterGain)과 별도 채널이라 음소거도 따로 조작한다. */
var musicGain = null, /* 배경음악 전용 마스터 볼륨 (페이드 인/아웃) */
  musicFilter = null,
  musicNoiseBuf = null,
  musicCurrent = null, /* 현재 재생 중인 곡 상태 */
  musicPlaying = false,
  musicThemeId = "burger";
var MUSIC_VOLUME = 0.5;
var MUSIC_BARS = 8;
var MUSIC_STEPS_PER_BAR = 16;

/* 기본 곡 데이터: 코드 진행 8마디, 16분음표 스텝 단위.
   멜로디 이벤트: [마디, 스텝, 미디노트, 길이(스텝)] */
var MUSIC_BASE_SONGS = {
  a: {
    /* A 상큼 카페: Cmaj7 - Am7 - Fmaj7 - G, 우쿨렐레 아르페지오 + 셰이커 */
    bpm: 104,
    swing: 0.12,
    chords: [
      { root: 48, tones: [60, 64, 67, 71] },
      { root: 45, tones: [57, 60, 64, 67] },
      { root: 41, tones: [57, 60, 65, 69] },
      { root: 43, tones: [59, 62, 67, 71] },
    ],
    melody: [
      [0,0,76,2],[0,3,74,1],[0,4,72,3],[0,8,74,2],[0,11,76,1],[0,12,72,4],
      [1,0,69,3],[1,4,72,2],[1,6,76,2],[1,8,74,3],[1,12,72,2],[1,14,69,2],
      [2,0,74,2],[2,2,72,2],[2,4,69,2],[2,6,72,2],[2,8,74,4],[2,12,72,2],[2,14,74,2],
      [3,0,74,3],[3,4,71,2],[3,6,74,2],[3,8,76,3],[3,12,74,2],[3,14,71,2],
      [4,0,76,2],[4,3,76,1],[4,4,74,2],[4,6,72,2],[4,8,74,3],[4,12,76,4],
      [5,0,76,2],[5,2,74,2],[5,4,72,2],[5,6,69,2],[5,8,72,3],[5,12,74,4],
      [6,0,74,2],[6,4,77,2],[6,6,76,2],[6,8,74,2],[6,10,72,2],[6,12,69,4],
      [7,0,71,2],[7,4,74,2],[7,8,76,3],[7,12,74,2],[7,14,72,2],
    ],
  },
  b: {
    /* B 통통 팝: D - A - Bm - G, 피아노 코드 스탭 + 킥/스냅 */
    bpm: 112,
    swing: 0.04,
    chords: [
      { root: 50, tones: [62, 66, 69, 74] },
      { root: 45, tones: [61, 64, 69, 73] },
      { root: 47, tones: [62, 66, 71, 74] },
      { root: 43, tones: [59, 62, 67, 71] },
    ],
    melody: [
      [0,0,78,1],[0,2,78,1],[0,4,76,2],[0,8,74,1],[0,10,76,1],[0,12,78,3],
      [1,0,76,2],[1,4,73,1],[1,6,76,2],[1,8,78,2],[1,12,76,2],[1,14,73,2],
      [2,0,74,1],[2,3,74,1],[2,4,71,2],[2,8,74,2],[2,12,78,2],[2,14,76,2],
      [3,0,76,3],[3,4,74,2],[3,6,71,2],[3,8,74,4],[3,12,71,2],[3,14,74,2],
      [4,0,78,1],[4,2,76,1],[4,4,74,2],[4,6,76,2],[4,8,78,3],[4,12,81,2],[4,14,78,2],
      [5,0,76,2],[5,4,78,2],[5,8,76,2],[5,10,73,2],[5,12,76,4],
      [6,0,74,1],[6,2,74,1],[6,4,78,2],[6,8,76,2],[6,12,74,2],[6,14,71,2],
      [7,0,71,2],[7,4,74,2],[7,8,76,3],[7,12,74,2],[7,14,78,2],
    ],
  },
  carol: {
    /* 크리스마스 캐롤 B 버전 "포근한 크리스마스":
       미리듣기에서 고른 오리지널 캐롤풍 곡을 파일 없이 합성한다.
       F - Dm - Bb - C 코드 진행 8마디, 피아노 코드 스탭 + 부드러운
       킥/스냅 + 은은한 썰매 방울 + 글로켄슈필 반짝임. */
    bpm: 108,
    swing: 0.1,
    chords: [
      { root: 41, tones: [57, 60, 65, 69] }, /* F */
      { root: 50, tones: [57, 62, 65, 69] }, /* Dm */
      { root: 46, tones: [58, 62, 65, 70] }, /* Bb */
      { root: 48, tones: [60, 64, 67, 72] }, /* C */
      { root: 41, tones: [57, 60, 65, 69] }, /* F */
      { root: 50, tones: [57, 62, 65, 69] }, /* Dm */
      { root: 46, tones: [58, 62, 65, 70] }, /* Bb */
      { root: 48, tones: [60, 64, 67, 72] }, /* C */
    ],
    melody: [
      [0,0,69,4],[0,4,72,2],[0,6,74,2],[0,8,77,4],[0,12,76,4],
      [1,0,74,8],[1,8,72,2],[1,10,69,2],[1,12,72,4],
      [2,0,70,4],[2,4,74,4],[2,8,77,6],[2,14,74,2],
      [3,0,76,4],[3,4,79,4],[3,8,76,4],[3,12,74,4],
      [4,0,69,2],[4,2,72,2],[4,4,77,4],[4,8,81,4],[4,12,79,4],
      [5,0,77,8],[5,8,74,4],[5,12,77,4],
      [6,0,70,2],[6,2,74,2],[6,4,77,4],[6,8,72,2],[6,10,74,2],[6,12,70,4],
      [7,0,76,6],[7,6,74,2],[7,8,72,4],[7,12,67,4],
    ],
  },
};

/* 테마별 변주: 기본 곡 + 템포/조(transpose)/음색(bright)/타악기 세기 조정 */
var THEME_MUSIC = {
  burger:  { base: "a", bpm: 104, transpose: 0,  swing: 0.12, bright: 2600, perc: 1,    melodyGain: 0.115 },
  pizza:   { base: "b", bpm: 112, transpose: 0,  swing: 0.04, bright: 3000, perc: 1,    melodyGain: 0.12 },
  donut:   { base: "a", bpm: 100, transpose: 2,  swing: 0.16, bright: 3000, perc: 0.9,  melodyGain: 0.12 },
  sushi:   { base: "a", bpm: 88,  transpose: -2, swing: 0.05, bright: 2000, perc: 0.45, melodyGain: 0.095 },
  ramen:   { base: "b", bpm: 120, transpose: 2,  swing: 0.03, bright: 3200, perc: 1.05, melodyGain: 0.12 },
  dessert: { base: "a", bpm: 108, transpose: 3,  swing: 0.1,  bright: 3600, perc: 0.85, melodyGain: 0.115, sparkle: true },
  icecream: { base: "a", bpm: 112, transpose: 5,  swing: 0.12, bright: 3800, perc: 0.9,  melodyGain: 0.115, sparkle: true },
  bungeoppang: { base: "a", bpm: 96, transpose: -1, swing: 0.14, bright: 2400, perc: 0.8,  melodyGain: 0.11 },
  /* 크리스마스 장식 적용 중 전용: B 버전 "포근한 크리스마스" 캐롤 */
  christmas: { base: "carol", bpm: 108, transpose: 0, swing: 0.1, bright: 2900, perc: 1, melodyGain: 0.11, bells: true, bars: 8 },
};

function midiFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function ensureMusicChain() {
  if (musicGain || !audioCtx) return;
  /* 마스터: 볼륨 -> 로우패스(고음 자극 억제) -> 컴프레서 -> 출력 */
  musicFilter = audioCtx.createBiquadFilter();
  musicFilter.type = "lowpass";
  musicFilter.frequency.value = 6800;
  musicFilter.Q.value = 0.4;
  var comp = audioCtx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 18;
  comp.ratio.value = 3;
  comp.attack.value = 0.004;
  comp.release.value = 0.18;
  musicFilter.connect(comp);
  comp.connect(audioCtx.destination);
  musicGain = audioCtx.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(musicFilter);
  /* 셰이커/스냅용 노이즈 버퍼 */
  var len = Math.floor(audioCtx.sampleRate * 1);
  musicNoiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  var data = musicNoiseBuf.getChannelData(0);
  for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
}

/* 곡별 버스: 드라이 + 짧은 리버브. 크로스페이드는 이 버스 게인으로 한다. */
function makeMusicBus() {
  var bus = audioCtx.createGain();
  bus.gain.value = 0;
  bus.connect(musicGain);

  var verb = audioCtx.createConvolver();
  var dur = 1.6;
  var ir = audioCtx.createBuffer(
    2,
    Math.floor(audioCtx.sampleRate * dur),
    audioCtx.sampleRate,
  );
  for (var ch = 0; ch < 2; ch++) {
    var d = ir.getChannelData(ch);
    for (var i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.6);
    }
  }
  verb.buffer = ir;
  var verbGain = audioCtx.createGain();
  verbGain.gain.value = 0.14;
  var verbFilter = audioCtx.createBiquadFilter();
  verbFilter.type = "lowpass";
  verbFilter.frequency.value = 3200;
  bus.connect(verbFilter);
  verbFilter.connect(verb);
  verb.connect(verbGain);
  verbGain.connect(musicGain);
  return bus;
}

/* --- 악기들 (미리듣기 A/B와 같은 음색) --- */
function musicPluck(bus, time, midi, gain, decay, bright) {
  /* 우쿨렐레/피아노 느낌: 삼각파 + 사인 배음, 빠른 어택 후 감쇠 */
  var f = midiFreq(midi);
  var g = audioCtx.createGain();
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(gain, time + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0008, time + decay);
  var lp = audioCtx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = bright;
  lp.Q.value = 0.5;
  var o1 = audioCtx.createOscillator();
  o1.type = "triangle";
  o1.frequency.value = f;
  var o2 = audioCtx.createOscillator();
  o2.type = "sine";
  o2.frequency.value = f * 2;
  var g2 = audioCtx.createGain();
  g2.gain.value = 0.28;
  o1.connect(lp);
  o2.connect(g2);
  g2.connect(lp);
  lp.connect(g);
  g.connect(bus);
  o1.start(time);
  o2.start(time);
  o1.stop(time + decay + 0.05);
  o2.stop(time + decay + 0.05);
}

function musicMelodyNote(bus, time, midi, dur, gain) {
  /* 마림바처럼 둥근 멜로디: 사인 + 약한 배음, 살짝 비브라토 */
  var f = midiFreq(midi);
  var g = audioCtx.createGain();
  var hold = Math.max(dur * 0.85, 0.16);
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(gain, time + 0.012);
  g.gain.setTargetAtTime(gain * 0.55, time + 0.012, 0.09);
  g.gain.setTargetAtTime(0.0008, time + hold, 0.07);
  var lp = audioCtx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 3000;
  var o1 = audioCtx.createOscillator();
  o1.type = "sine";
  o1.frequency.value = f;
  var o2 = audioCtx.createOscillator();
  o2.type = "triangle";
  o2.frequency.value = f;
  var g2 = audioCtx.createGain();
  g2.gain.value = 0.35;
  var o3 = audioCtx.createOscillator();
  o3.type = "sine";
  o3.frequency.value = f * 3;
  var g3 = audioCtx.createGain();
  g3.gain.setValueAtTime(0.1, time);
  g3.gain.exponentialRampToValueAtTime(0.0008, time + 0.12);
  var vib = audioCtx.createOscillator();
  vib.frequency.value = 5.2;
  var vibGain = audioCtx.createGain();
  vibGain.gain.setValueAtTime(0, time);
  vibGain.gain.linearRampToValueAtTime(f * 0.004, time + 0.18);
  vib.connect(vibGain);
  vibGain.connect(o1.frequency);
  vibGain.connect(o2.frequency);
  o1.connect(lp);
  o2.connect(g2);
  g2.connect(lp);
  o3.connect(g3);
  g3.connect(lp);
  lp.connect(g);
  g.connect(bus);
  var end = time + hold + 0.4;
  o1.start(time);
  o2.start(time);
  o3.start(time);
  vib.start(time);
  o1.stop(end);
  o2.stop(end);
  o3.stop(time + 0.2);
  vib.stop(end);
}

function musicBassNote(bus, time, midi, gain) {
  /* 통통 베이스: 짧고 둥글게 */
  var f = midiFreq(midi);
  var g = audioCtx.createGain();
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(gain, time + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0008, time + 0.26);
  var lp = audioCtx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(750, time);
  lp.frequency.exponentialRampToValueAtTime(320, time + 0.18);
  var o1 = audioCtx.createOscillator();
  o1.type = "sine";
  o1.frequency.value = f;
  var o2 = audioCtx.createOscillator();
  o2.type = "triangle";
  o2.frequency.value = f;
  var g2 = audioCtx.createGain();
  g2.gain.value = 0.45;
  o1.connect(lp);
  o2.connect(g2);
  g2.connect(lp);
  lp.connect(g);
  g.connect(bus);
  o1.start(time);
  o2.start(time);
  o1.stop(time + 0.32);
  o2.stop(time + 0.32);
}

function musicShaker(bus, time, gain, bright) {
  var src = audioCtx.createBufferSource();
  src.buffer = musicNoiseBuf;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  var bp = audioCtx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = bright || 6800;
  bp.Q.value = 0.7;
  var g = audioCtx.createGain();
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(gain, time + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0008, time + 0.07);
  src.connect(bp);
  bp.connect(g);
  g.connect(bus);
  src.start(time, Math.random() * 0.5);
  src.stop(time + 0.1);
}

function musicSoftKick(bus, time, gain) {
  var o = audioCtx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(118, time);
  o.frequency.exponentialRampToValueAtTime(54, time + 0.11);
  var g = audioCtx.createGain();
  g.gain.setValueAtTime(gain, time);
  g.gain.exponentialRampToValueAtTime(0.0008, time + 0.16);
  o.connect(g);
  g.connect(bus);
  o.start(time);
  o.stop(time + 0.2);
}

function musicSnap(bus, time, gain) {
  /* 손가락 스냅/림 클릭 느낌의 부드러운 박수 */
  for (var i = 0; i < 2; i++) {
    var t = time + i * 0.018;
    var src = audioCtx.createBufferSource();
    src.buffer = musicNoiseBuf;
    var bp = audioCtx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1900;
    bp.Q.value = 1.1;
    var g = audioCtx.createGain();
    g.gain.setValueAtTime(gain * (i === 0 ? 1 : 0.6), t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.07);
    src.connect(bp);
    bp.connect(g);
    g.connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.1);
  }
}

function musicGlock(bus, time, midi, gain) {
  /* 글로켄슈필 반짝임: 멜로디 한 옥타브 위에서 짧게 빛난다 (캐롤 B) */
  var f = midiFreq(midi + 12);
  [[1, 1], [2.76, 0.32], [5.4, 0.1]].forEach(function (part) {
    var o = audioCtx.createOscillator();
    o.type = "sine";
    o.frequency.value = f * part[0];
    var g = audioCtx.createGain();
    g.gain.setValueAtTime(gain * part[1], time);
    g.gain.exponentialRampToValueAtTime(0.0006, time + 0.85);
    o.connect(g);
    g.connect(bus);
    o.start(time);
    o.stop(time + 0.9);
  });
}

function musicSleighBell(bus, time, gain) {
  /* 썰매 방울: 높은 금속 배음 다발 + 짧은 노이즈 딸랑 (캐롤 B) */
  var base = 4300 * (0.94 + Math.random() * 0.12);
  [[1, 0.5], [1.34, 0.36], [1.71, 0.24], [2.13, 0.13]].forEach(function (part) {
    var o = audioCtx.createOscillator();
    o.type = "sine";
    o.frequency.value = base * part[0];
    var g = audioCtx.createGain();
    g.gain.setValueAtTime(gain * part[1], time);
    g.gain.exponentialRampToValueAtTime(0.0006, time + 0.16);
    o.connect(g);
    g.connect(bus);
    o.start(time);
    o.stop(time + 0.2);
  });
  var src = audioCtx.createBufferSource();
  src.buffer = musicNoiseBuf;
  var hp = audioCtx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 6800;
  var ng = audioCtx.createGain();
  ng.gain.setValueAtTime(gain * 0.35, time);
  ng.gain.exponentialRampToValueAtTime(0.0006, time + 0.05);
  src.connect(hp);
  hp.connect(ng);
  ng.connect(bus);
  src.start(time, Math.random() * 0.5);
  src.stop(time + 0.08);
}

/* --- 스텝 스케줄링 --- */
function scheduleMusicStep(state, bar, step, time) {
  var cfg = state.config;
  var song = MUSIC_BASE_SONGS[cfg.base];
  var chord = song.chords[bar % song.chords.length];
  var tr = cfg.transpose;
  var tones = chord.tones;
  var root = chord.root + tr;
  var fifth = root + 7;
  var octave = root + 12;
  var bus = state.bus;
  var bright = cfg.bright;
  var perc = cfg.perc;

  if (cfg.base === "carol") {
    /* 포근한 크리스마스 (B): 피아노 코드 스탭을 조금 부드럽게 */
    if (step === 2 || step === 6 || step === 10 || step === 14) {
      for (var ci = 0; ci < 3; ci++) {
        musicPluck(bus, time + ci * 0.008, tones[ci] + tr, 0.05, 0.36, bright);
      }
    }
    if (step === 0 || step === 8)
      musicPluck(bus, time, tones[3] + tr, 0.046, 0.52, bright);
    if (step === 4 || step === 12)
      musicPluck(bus, time, tones[2] + tr, 0.04, 0.46, bright);
    /* 포근한 베이스 */
    if (step === 0) musicBassNote(bus, time, root, 0.2);
    if (step === 6) musicBassNote(bus, time, fifth, 0.12);
    if (step === 8) musicBassNote(bus, time, root, 0.17);
    if (step === 14) musicBassNote(bus, time, fifth, 0.12);
    /* 부드러운 킥 + 스냅 + 은은한 방울 */
    if (step === 0 || step === 8) musicSoftKick(bus, time, 0.24 * perc);
    if (step === 4 || step === 12) musicSnap(bus, time, 0.06 * perc);
    if (step % 2 === 0)
      musicShaker(bus, time, (step % 4 === 2 ? 0.03 : 0.02) * perc, 7000);
    if (step === 0 || step === 8) musicSleighBell(bus, time, 0.034 * perc);
    if (step === 14 && bar % 2 === 1) musicSleighBell(bus, time, 0.022 * perc);
  } else if (cfg.base === "a") {
    /* 우쿨렐레 아르페지오: 8분음표로 코드톤 순환 + 고스트 16분음표 */
    var arpPattern = [0, 1, 2, 3, 2, 1, 2, 3];
    if (step % 2 === 0) {
      var idx = arpPattern[step / 2];
      var accent = step === 0 || step === 8 ? 0.085 : 0.062;
      musicPluck(bus, time, tones[idx] + tr, accent, 0.42, bright);
      if (step === 0)
        musicPluck(bus, time + 0.012, tones[1] + tr, 0.045, 0.4, bright - 200);
    } else if (step === 7 || step === 15) {
      musicPluck(bus, time, tones[3] + tr, 0.026, 0.3, bright - 200);
    }
    /* 통통 베이스 */
    if (step === 0) musicBassNote(bus, time, root, 0.2);
    if (step === 6) musicBassNote(bus, time, fifth, 0.13);
    if (step === 8) musicBassNote(bus, time, octave, 0.16);
    if (step === 14) musicBassNote(bus, time, fifth, 0.12);
    /* 셰이커: 8분음표, 오프비트 강조 + 약한 16분 고스트 */
    if (step % 2 === 0) {
      var off = step % 4 === 2;
      musicShaker(bus, time, (off ? 0.045 : 0.028) * perc, 6600);
    } else if (step % 4 === 3) {
      musicShaker(bus, time, 0.013 * perc, 7200);
    }
  } else {
    /* 피아노 코드 스탭: 오프비트 콕콕 + 다운비트 아르페지오 한 음 */
    if (step === 2 || step === 6 || step === 10 || step === 14) {
      for (var i = 0; i < 3; i++) {
        musicPluck(bus, time + i * 0.008, tones[i] + tr, 0.055, 0.34, bright);
      }
    }
    if (step === 0 || step === 8)
      musicPluck(bus, time, tones[3] + tr, 0.05, 0.5, bright);
    if (step === 4 || step === 12)
      musicPluck(bus, time, tones[2] + tr, 0.042, 0.45, bright);
    /* 신나는 베이스 */
    if (step === 0) musicBassNote(bus, time, root, 0.21);
    if (step === 3) musicBassNote(bus, time, root, 0.13);
    if (step === 6) musicBassNote(bus, time, octave, 0.15);
    if (step === 8) musicBassNote(bus, time, root, 0.19);
    if (step === 11) musicBassNote(bus, time, fifth, 0.13);
    if (step === 14) musicBassNote(bus, time, octave, 0.14);
    /* 킥 + 스냅 + 셰이커 */
    if (step === 0 || step === 8) musicSoftKick(bus, time, 0.3 * perc);
    if (step === 10) musicSoftKick(bus, time, 0.16 * perc);
    if (step === 4 || step === 12) musicSnap(bus, time, 0.075 * perc);
    if (step % 2 === 0)
      musicShaker(bus, time, (step % 4 === 2 ? 0.04 : 0.026) * perc, 7000);
    else musicShaker(bus, time, 0.011 * perc, 7600);
  }

  /* 멜로디 */
  for (var m = 0; m < song.melody.length; m++) {
    var ev = song.melody[m];
    if (ev[0] === bar && ev[1] === step) {
      musicMelodyNote(
        bus,
        time,
        ev[2] + tr,
        ev[3] * state.stepDur,
        cfg.melodyGain,
      );
      /* 크리스마스: 멜로디에 글로켄슈필 반짝임을 한 옥타브 위로 겹친다 */
      if (cfg.bells)
        musicGlock(bus, time, ev[2] + tr, 0.03);
      /* 디저트 카페: 가끔 한 옥타브 위 반짝이는 음을 얹는다 */
      if (cfg.sparkle && step % 8 === 0)
        musicPluck(bus, time + 0.02, ev[2] + tr + 12, 0.016, 0.5, 4200);
    }
  }
}

function fadeOutMusicBus(state, fadeSec) {
  if (!state) return;
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  var now = audioCtx.currentTime;
  state.bus.gain.cancelScheduledValues(now);
  state.bus.gain.setValueAtTime(state.bus.gain.value, now);
  state.bus.gain.linearRampToValueAtTime(0, now + fadeSec);
  var bus = state.bus;
  setTimeout(
    function () {
      try {
        bus.disconnect();
      } catch (e) {
        /* 이미 해제됨 */
      }
    },
    Math.max(600, fadeSec * 1000 + 600),
  );
}

/* 지정 테마 곡을 시작한다. 기존 곡이 있으면 크로스페이드한다. */
function startMusicTheme(themeId, fadeSec) {
  var cfg = THEME_MUSIC[themeId] || THEME_MUSIC.burger;
  var old = musicCurrent;
  var bus = makeMusicBus();
  var stepDur = 60 / cfg.bpm / 4;
  var startTime = audioCtx.currentTime + 0.08;
  bus.gain.setValueAtTime(0, audioCtx.currentTime);
  bus.gain.linearRampToValueAtTime(1, startTime + fadeSec);

  var state = {
    themeId: themeId,
    config: cfg,
    bus: bus,
    nextStep: 0,
    nextTime: startTime,
    stepDur: stepDur,
    timer: null,
  };
  musicCurrent = state;
  /* musicThemeId는 원래 지점 곡 id로 유지한다 (장식 해제 시 복귀용) */

  function tick() {
    if (musicCurrent !== state) return;
    while (state.nextTime < audioCtx.currentTime + 0.14) {
      var total = state.nextStep;
      var bar = Math.floor(total / MUSIC_STEPS_PER_BAR) % (cfg.bars || MUSIC_BARS);
      var step = total % MUSIC_STEPS_PER_BAR;
      var t = state.nextTime;
      if (step % 2 === 1) t += stepDur * cfg.swing; /* 스윙 */
      scheduleMusicStep(state, bar, step, t);
      state.nextStep++;
      state.nextTime += stepDur;
    }
  }
  tick();
  state.timer = setInterval(tick, 27);

  if (old && old !== state) fadeOutMusicBus(old, fadeSec);
}

/* 실제 재생할 곡 id: 장식 테마에 musicTheme이 있으면 그 곡을 우선한다.
   예) 크리스마스 장식 적용 중에는 지점과 상관없이 캐롤이 나온다. */
function effectiveMusicThemeId(shopThemeId) {
  var decor = typeof equippedDecorationTheme === "function"
    ? equippedDecorationTheme() : null;
  if (decor && decor.musicTheme && THEME_MUSIC[decor.musicTheme])
    return decor.musicTheme;
  return shopThemeId || musicThemeId || "burger";
}
/* 지점 전환·장식 적용/해제 시 호출: 재생 중이면 알맞은 곡으로
   크로스페이드하고, 꺼져 있으면 다음에 켤 때 쓸 지점만 기억한다.
   음악 토글(profile.musicOn)이 꺼져 있으면 절대 새로 시작하지 않는다. */
function setMusicTheme(themeId) {
  musicThemeId = themeId; /* 원래 지점 곡 (장식 해제 시 복귀용) */
  if (!musicPlaying || !audioCtx || !musicGain) return;
  var effectiveId = effectiveMusicThemeId(themeId);
  if (musicCurrent && musicCurrent.themeId === effectiveId) return;
  if (typeof profile !== "undefined" && !profile.musicOn) return;
  if (document.visibilityState === "hidden") return;
  startMusicTheme(effectiveId, 1.2);
}

function startMusic() {
  if (!profile.musicOn || document.visibilityState === "hidden") return;
  ensureAudio();
  if (!audioCtx) return;
  ensureMusicChain();
  var now = audioCtx.currentTime;
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setTargetAtTime(MUSIC_VOLUME, now, 0.9); /* 부드럽게 페이드 인 */
  var shopThemeId = (typeof G !== "undefined" && G.themeId) || musicThemeId;
  musicThemeId = shopThemeId;
  var themeId = effectiveMusicThemeId(shopThemeId);
  if (musicPlaying && musicCurrent && musicCurrent.themeId === themeId) return;
  var wasPlaying = musicPlaying;
  musicPlaying = true;
  startMusicTheme(themeId, wasPlaying ? 1.2 : 0.35);
}

function stopMusic() {
  musicPlaying = false;
  if (!audioCtx || !musicGain) {
    musicCurrent = null;
    return;
  }
  var now = audioCtx.currentTime;
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setTargetAtTime(0, now, 0.3); /* 부드럽게 페이드 아웃 */
  if (musicCurrent) {
    fadeOutMusicBus(musicCurrent, 0.25);
    musicCurrent = null;
  }
}

/* ============================================================ HUD */
var moneyNum = document.getElementById("moneyNum");
var moneyPill = document.getElementById("moneyPill");
var carryNum = document.getElementById("carryNum");
var levelBadge = document.getElementById("levelBadge");
var menuLabel = document.getElementById("menuLabel");
var objectiveEl = document.getElementById("objective");
var toastEl = document.getElementById("toast");
var toastTimer = null;
function updateHUD(pop) {
  moneyNum.textContent = fmtNum(G.money);
  carryNum.textContent = player.stack.count + " / " + G.carryCap;
  levelBadge.textContent = "Lv." + G.level;
  menuLabel.textContent =
    menuTierInfo(G.theme, G.menuTier).short + " · 단가 " + fmtNum(G.price);
  if (pop) {
    moneyPill.classList.remove("pop");
    void moneyPill.offsetWidth;
    moneyPill.classList.add("pop");
    setTimeout(function () {
      moneyPill.classList.remove("pop");
    }, 160);
  }
}
function toast(title, sub) {
  toastEl.innerHTML = title + (sub ? "<small>" + sub + "</small>" : "");
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    toastEl.classList.remove("show");
  }, 2400);
}
/* 짧은 진동 피드백. 설정에서 끄거나 미지원 기기(iOS Safari 등)면 조용히 넘어간다.
   서빙처럼 자주 일어나는 곳은 간격을 둬서 계속 울리지 않게 한다. */
var lastVibrateAt = -1e9; /* 첫 진동이 간격 제한에 걸리지 않게 */
function vibrate(pattern, minGapMs) {
  if (typeof profile === "undefined" || !profile.vibrateOn) return;
  if (!navigator.vibrate) return;
  var now = performance.now();
  if (minGapMs && now - lastVibrateAt < minGapMs) return;
  lastVibrateAt = now;
  try {
    navigator.vibrate(pattern);
  } catch (e) {
    /* 진동이 막힌 환경에서는 무시 */
  }
}
function setObjective(html) {
  if (G.objective !== html) {
    G.objective = html;
    objectiveEl.innerHTML = html;
  }
}

/* ============================================================ 게임 액션 */
function serveOne(stack, table, fromPos) {
  var cust = table.customer;
  if (!cust || cust.state !== "wait" || cust.remaining <= 0 || stack.count <= 0)
    return false;
  var idx = stack.count - 1;
  var isSide = G.menuTier >= 1 && idx % 2 === 1;
  stack.setCount(idx);
  cust.remaining--;
  cust.pending++;
  cust.sinceServeT = 0;
  cust.bubbleMode = "order";
  cust.bubble.draw(Math.max(cust.remaining, 0), cust.remaining <= 0);
  /* 사장은 머리 위, 직원은 쟁반 위에서 음식이 날아간다 */
  var from = stack.anchorWorld(idx);
  var to = new THREE.Vector3(table.x, 1.15, table.z - 0.55);
  var value = G.price;
  flyItem(
    isSide ? "side" : "food",
    from,
    to,
    function () {
      cust.pending--;
      recordServe(stack);
      profile.totalSales += value;
      profile.totalServed++;
      table.moneyValues.push(value);
      refreshTableMoney(table);
      playSound("serve", 0.8);
      if (stack === player.stack) vibrate(15, 150);
      if (cust.remaining <= 0 && cust.pending <= 0 && cust.state === "wait")
        completeOrder(cust);
    },
    0.36,
  );
  updateHUD(false);
  return true;
}
function collectOne(table, toPos) {
  if (table.moneyValues.length === 0) return false;
  var value = table.moneyValues.shift();
  refreshTableMoney(table);
  var from = new THREE.Vector3(table.moneyPos.x, 0.55, table.moneyPos.z);
  var to = new THREE.Vector3(toPos.x, 1.5, toPos.z);
  G.pendingMoney += value;
  flyItem(
    "money",
    from,
    to,
    function () {
      G.pendingMoney -= value;
      recordCollect(value);
      G.money += value;
      updateHUD(true);
      spawnPopup(toPos, "+" + fmtNum(value));
      playSound("coin");
    },
    0.34,
  );
  return true;
}
function gainFood(stack, fromPos, volScale) {
  var cap = stack === player.stack ? G.carryCap : employeeCap();
  if (stack.count >= cap) return false;
  var idx = stack.count;
  var isSide = G.menuTier >= 1 && idx % 2 === 1;
  var from = new THREE.Vector3(-3.1 + (Math.random() - 0.5) * 1.4, 1.5, -4.3);
  /* 사장은 머리 위, 직원은 쟁반 위에 음식이 쌓인다 */
  var to = stack.anchorWorld(idx);
  stack.setCount(idx + 1, idx);
  flyItem(isSide ? "side" : "food", from, to, null, 0.34);
  playSound("pop", volScale || 1);
  updateHUD(false);
  return true;
}

/* 해금 적용: 레벨은 상한 없이 오르고, 매번 단가가 함께 오른다 */
function onUnlock(pad) {
  var unlockedBefore = {};
  THEMES.forEach(function (t) {
    if (!DEV_UNLOCK_ALL && (UNLOCKED_SHOPS[t.id] || !unlockRequirement(t)))
      unlockedBefore[t.id] = true;
  });
  var starBefore = shopStar(G.theme);
  G.level++;
  profile.bestLevel = Math.max(profile.bestLevel, G.level);
  playSound("unlock");
  vibrate([30, 40, 30]);
  confettiBurst(new THREE.Vector3(pad.x, 0.6, pad.z), 70);
  confettiBurst(playerPos(), 40);
  var info = pad.apply(pad) || {};
  recalcPrice();
  /* 방금 조건을 채워 새로 열린 지점이 있으면 크게 알린다 */
  var newlyOpened = THEMES.filter(function (t) {
    return !unlockedBefore[t.id] && isThemeUnlocked(t);
  });
  if (newlyOpened.length && !DEV_UNLOCK_ALL) {
    updateShopBadge();
    info = {
      title: newlyOpened[0].name + " 오픈!",
      sub: "상단 가게 버튼에서 새 가게로 이동할 수 있어요",
    };
  }
  /* 별 단계 상승·5성 완성 축하 */
  var starAfter = shopStar(G.theme);
  if (starAfter > starBefore) {
    if (starAfter >= 5) {
      refreshSignTexture();
      confettiBurst(playerPos(), 140);
      info = {
        title: "★5 매장 완성!",
        sub: "황금 간판이 걸렸어요 · 자동 수익 보너스 +50%",
      };
    } else if (!newlyOpened.length) {
      info = {
        title: starText(starAfter) + " 별 " + starAfter + "개 달성!",
        sub:
          "자동 수익 보너스 +" +
          Math.round(starAutoBonus(starAfter) * 100) +
          "%",
      };
    }
  }
  recordPurchase(pad.id);
  refreshMenuBoard();
  refreshAllPads();
  updateHUD(true);
  toast(
    info.title || "레벨 업!",
    (info.sub ? info.sub + " · " : "") +
      "Lv." +
      G.level +
      " 단가 " +
      fmtNum(G.price),
  );
  saveGame();
}
/* 테이블 자리: 정사각형 바닥 안에서 균형 있게 채워지는 격자.
   기본 2x2에서 시작해 남쪽 행을 두 줄, 그다음 동쪽 열과 남쪽 행을
   번갈아 늘려서 테이블 블록도 한쪽으로 길어지지 않는다.
   자리는 고스트로만 나타나고, 실제 테이블은 테이블 추가 패드에서 산다. */
function tableSlot(index) {
  var cells = [
    { c: 0, r: 0 },
    { c: 1, r: 0 },
    { c: 0, r: 1 },
    { c: 1, r: 1 },
  ];
  var w = 2,
    h = 2;
  function addRow() {
    for (var c = 0; c < w; c++) cells.push({ c: c, r: h });
    h++;
  }
  function addCol() {
    for (var r = h - 1; r >= 0; r--) cells.push({ c: w, r: r });
    w++;
  }
  addRow();
  addRow();
  while (cells.length <= index) {
    addCol();
    if (cells.length > index) break;
    addRow();
  }
  var cell = cells[index];
  return { id: "t" + index, x: 2.3 + cell.c * 3.1, z: -2.7 + cell.r * 3.2 };
}
function expandStore() {
  G.expansion++;
  G.expandAnim = {
    t: 0,
    fromExp: G.expansion - 1,
    toExp: G.expansion,
    fromZoom: G.expansion - 1,
    toZoom: G.expansion,
  };
  G.pendingExpand = { level: G.expansion };
  updateShadowFog();
  return {
    title: "매장 확장 완료!",
    sub:
      "테이블 최대 " + maxTables() + "개 · 직원 최대 " + maxEmployees() + "명",
  };
}
/* 확장 애니메이션이 끝나면 새 테이블 자리(고스트) 2곳을 놓는다.
   테이블 아래 사각 매트는 깔지 않고 매장 바닥 위에 바로 놓는다.
   고스트 테이블은 반투명 표시만으로 자리를 은은하게 알린다.
   silent 복원 때는 저장된 개수만큼 앞자리부터 실물 테이블로 되살린다. */
var restoreUnlockedCount = 2;
function finishExpansion(level, silent) {
  var east = storeEast(),
    south = storeSouth();
  for (var i = 0; i < 2; i++) {
    var idx = 4 + (level - 1) * 2 + i,
      slot = tableSlot(idx);
    var t = buildTable(
      slot.id,
      slot.x,
      slot.z,
      !!(silent && idx < restoreUnlockedCount),
    );
    t.popT = silent ? 0 : 1;
    t.spawnDelay = silent ? 0.5 + i * 0.7 : 0.7 + i * 0.9;
    if (!silent) confettiBurst(new THREE.Vector3(slot.x, 0.6, slot.z), 35);
  }
  /* 넓어진 벽에 포스터를 하나씩 더 붙인다 */
  if (level >= 4 && level % 2 === 0) {
    var poster = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.58),
      new THREE.MeshBasicMaterial({ map: posterTexture(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    );
    poster.position.set(east - 1.15, 1.85, -5.14);
    worldGroup.add(poster);
  }
  if (level >= 3 && level % 2 === 1) {
    var posterW = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.58),
      new THREE.MeshBasicMaterial({ map: posterTexture(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    );
    posterW.rotation.y = Math.PI / 2;
    posterW.position.set(-6.54, 1.85, south - 1.15); /* 서쪽 지붕 띠 안쪽면(-6.56)과 겹치지 않게 0.02 앞 */
    worldGroup.add(posterW);
  }
  if (!silent) {
    playSound("happy");
    refreshAllPads(); /* 테이블 자리가 열렸으니 테이블 패드 표시 갱신 */
  }
}

/* 패드 배치: 업그레이드 패드 6개를 서쪽 벽 3개(모서리 포함) +
   남쪽 3개의 L자로, 남서쪽 모서리에 바짝 붙여 한 묶음으로 놓는다.
   좌표는 원래 매장의 모서리 기준으로 고정이라, 확장으로 바닥이
   동쪽·남쪽으로 넓어져도 패드끼리 공간만큼 멀리 떨어지지 않고
   모서리에 함께 머문다. 중심 간격 1.80에 패드 본체(1.64)를 키워
   거의 이어 붙어 보이게 했고, 라벨은 벽 바깥쪽으로 조금씩 펼쳐
   말풍선이 서로 겹치지 않게 했다. 버거·피자 공통 배치다.
   남쪽 3개(적재량·속도·테이블)는 확장 후 한 칸 뒤(남쪽 벽 쪽)로
   물러나, 모서리의 매장 확장 패드로 가는 동서 통로를 비워둔다.
   확장 전에는 남쪽 가장자리에 이미 붙어 있어 더 뒤로 갈 수 없으므로
   그 자리에 두고, 1차 확장 애니메이션과 함께 한 칸 미끄러져 내려간다. */
var PAD_SOUTH_Z = 4.48; /* 남쪽 가장자리에 붙은 패드 중심 */
var PAD_STEP = 1.8; /* 이어 붙인 패드 중심 간격 (한 칸) */
function southRowPadZ(exp) {
  /* exp는 확장 애니메이션용 소수 단계도 받는다 */
  return PAD_SOUTH_Z + PAD_STEP * clamp(exp, 0, 1);
}
function layoutSouthPads(exp) {
  var z = southRowPadZ(exp);
  G.pads.forEach(function (pad) {
    if (pad.id === "cap" || pad.id === "speed" || pad.id === "table") {
      pad.z = z;
      pad.group.position.z = z;
    }
  });
}
function buildPads() {
  var padWestX = -5.76; /* 서쪽 벽에 붙은 패드 중심 */
  var padSouthZ = PAD_SOUTH_Z;
  var padSouthRowZ = southRowPadZ(G.expansion); /* 확장된 매장에선 한 칸 뒤 */
  var padStep = PAD_STEP;
  var padPos = {
    employee: {
      x: padWestX,
      z: padSouthZ - padStep * 2,
      labelX: -0.36,
      labelZ: 0,
    },
    menu: { x: padWestX, z: padSouthZ - padStep, labelX: -0.18, labelZ: 0 },
    expand: {
      x: padWestX,
      z: padSouthZ,
      labelX: -0.09,
      labelZ: 0,
    } /* 모서리 */,
    cap: { x: padWestX + padStep, z: padSouthRowZ, labelX: 0, labelZ: 0.09 },
    speed: {
      x: padWestX + padStep * 2,
      z: padSouthRowZ,
      labelX: 0,
      labelZ: 0.27,
    },
    table: {
      x: padWestX + padStep * 3,
      z: padSouthRowZ,
      labelX: 0,
      labelZ: 0.45,
    },
  };
  buildPad({
    id: "employee",
    title: "직원 고용",
    desc: "직원이 대신 서빙해요",
    icon: "person",
    x: padPos.employee.x,
    z: padPos.employee.z,
    labelX: padPos.employee.labelX,
    labelZ: padPos.employee.labelZ,
    costFn: padCostFn("employee"),
    cappedFn: function () {
      return G.employees.length >= maxEmployees();
    },
    cappedTitle: "직원 만석",
    cappedSub: "매장 확장이 필요해요",
    apply: function () {
      hireEmployee();
      return {
        title: "직원이 합류했어요!",
        sub:
          "직원 " +
          G.employees.length +
          " / " +
          maxEmployees() +
          "명 · 한 번에 " +
          employeeCap() +
          "개씩 쌓아 날라요",
      };
    },
  });
  buildPad({
    id: "menu",
    title: "메뉴 업그레이드",
    desc: "새 메뉴로 단가 UP",
    icon: G.theme.menuPadIcon,
    x: padPos.menu.x,
    z: padPos.menu.z,
    labelX: padPos.menu.labelX,
    labelZ: padPos.menu.labelZ,
    titleFn: function () {
      return menuTierInfo(G.theme, G.menuTier + 1).short;
    },
    costFn: menuCostFn(G.themeId, G.theme.menuTiers.length),
    apply: function () {
      G.menuTier++;
      if (G.menuTier === 1 && sideStation) {
        unghost(sideStation.saved);
        sideStation.popT = 1;
      }
      player.stack.setTier(G.menuTier);
      G.employees.forEach(function (emp) {
        emp.stack.setTier(G.menuTier);
      });
      refreshFlyFood();
      refreshKitchenFood();
      return {
        title: menuTierInfo(G.theme, G.menuTier).name + " 출시!",
        sub: "새 메뉴 등장",
      };
    },
  });
  buildPad({
    id: "expand",
    title: "매장 확장",
    icon: "house",
    x: padPos.expand.x,
    z: padPos.expand.z,
    labelX: padPos.expand.labelX,
    labelZ: padPos.expand.labelZ,
    color: G.theme.colors.padExpand,
    descFn: function () {
      var base = G.expansion + 1 + "차 · 가게를 넓혀요";
      /* 다음 지점 해금 진행도를 패드에도 알려준다 */
      for (var i = 0; i < THEMES.length; i++) {
        var u = unlockRequirement(THEMES[i]);
        if (u && (u.from || u.shop) === G.themeId && !isThemeUnlocked(THEMES[i])) {
          if (G.expansion + 1 >= u.expansion && G.menuTier >= u.menuTier)
            return base + " · " + THEMES[i].name + " 오픈!";
          return (
            base +
            " · " +
            THEMES[i].name +
            "까지 확장 " +
            Math.min(G.expansion, u.expansion) +
            "/" +
            u.expansion +
            " · 메뉴 " +
            Math.min(G.menuTier, u.menuTier) +
            "/" +
            u.menuTier
          );
        }
      }
      return base;
    },
    costFn: expandCostFn(G.themeId), /* 지점별 확장 비용 배율 적용 */
    apply: function () {
      return expandStore();
    },
  });
  buildPad({
    id: "cap",
    title: "적재량 UP",
    desc: "한 번에 더 많이 쌓아요",
    icon: "box",
    x: padPos.cap.x,
    z: padPos.cap.z,
    labelX: padPos.cap.labelX,
    labelZ: padPos.cap.labelZ,
    costFn: padCostFn("cap"),
    apply: function () {
      G.capLv++;
      G.carryCap += 3;
      player.stack.ensure(G.carryCap);
      G.employees.forEach(function (emp) {
        emp.stack.ensure(employeeCap());
      });
      return {
        title: "더 많이 쌓을 수 있어요!",
        sub: "적재 한도 " + G.carryCap + "개 · 직원 " + employeeCap() + "개",
      };
    },
  });
  buildPad({
    id: "speed",
    title: "속도 UP",
    desc: "더 빨리 움직여요",
    icon: "bolt",
    x: padPos.speed.x,
    z: padPos.speed.z,
    labelX: padPos.speed.labelX,
    labelZ: padPos.speed.labelZ,
    costFn: padCostFn("speed"),
    cappedFn: function () {
      return G.speedLv >= BALANCE.upgradeCaps.speedMax;
    },
    cappedTitle: "속도 MAX",
    cappedSub: "더 이상 빨라질 수 없어요",
    apply: function () {
      if (G.speedLv >= BALANCE.upgradeCaps.speedMax)
        return { title: "속도 MAX", sub: "이미 최고 속도예요" };
      G.speedLv++;
      return {
        title: "발이 빨라졌어요!",
        sub: "이동 속도 Lv." + (G.speedLv + 1),
      };
    },
  });
  buildPad({
    id: "table",
    title: "테이블 추가",
    desc: "손님 자리 늘리기",
    icon: "table",
    x: padPos.table.x,
    z: padPos.table.z,
    labelX: padPos.table.labelX,
    labelZ: padPos.table.labelZ,
    color: G.theme.colors.padTable,
    costFn: padCostFn("table"),
    cappedFn: function () {
      return tableCount() >= maxTables() || !nextGhostTable();
    },
    cappedTitle: "공간 부족!",
    cappedSub: "매장 확장이 필요해요",
    apply: function () {
      var t = nextGhostTable();
      if (t) {
        unlockTable(t);
        confettiBurst(new THREE.Vector3(t.x, 0.5, t.z), 50);
      }
      return {
        title: "새 테이블이 생겼어요!",
        sub: "테이블 " + tableCount() + " / " + maxTables() + "개",
      };
    },
  });
}

/* 패드 위에서 돈 쓰기 */
function updatePads(dt) {
  var p = playerPos();
  G.pads.forEach(function (pad) {
    var cost = padCost(pad);
    if (cost === null) return;
    var d = dist2d(p.x, p.z, pad.x, pad.z);
    if (d < 0.88) {
      if (G.money > 0) {
        pad.drainAcc += dt * Math.max(22, cost * 0.3);
        var spend = Math.min(
          Math.floor(pad.drainAcc),
          G.money,
          cost - pad.paid,
        );
        if (spend > 0) {
          pad.drainAcc -= spend;
          G.money -= spend;
          pad.paid += spend;
          refreshPadLabel(pad);
          updatePadFill(pad);
          updateHUD(false);
          playSound("spend");
          if (Math.random() < 0.35) {
            flyItem(
              "money",
              new THREE.Vector3(p.x, 1.4, p.z),
              new THREE.Vector3(pad.x, 0.5, pad.z),
              null,
              0.3,
            );
          }
          if (pad.paid >= cost) {
            pad.level++;
            pad.paid = 0;
            pad.drainAcc = 0;
            onUnlock(pad);
          }
        }
      } else if (G.time - pad.warnAt > 2.2) {
        pad.warnAt = G.time;
        toast("돈이 부족해요", "손님에게 서빙해서 돈을 모아보세요");
        playSound("deny");
      }
    } else {
      pad.drainAcc = 0;
    }
  });
}

/* ============================================================ 가이드 화살표 */
var guideArrow = null,
  guideRing = null;
function buildGuide() {
  guideArrow = new THREE.Group();
  var cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 0.62, 18),
    mat(0xffd23e, 0.5),
  );
  cone.rotation.x = Math.PI;
  cone.castShadow = true;
  guideArrow.add(cone);
  var ball = sph(guideArrow, 0.17, 0, 0.48, 0, 0xe33e2b);
  guideArrow.position.set(-3.1, 3.1, -2.85);
  guideArrow.visible = false;
  worldGroup.add(guideArrow);
  guideRing = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.7, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffd23e,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  guideRing.rotation.x = -Math.PI / 2;
  guideRing.position.set(-3.1, 0.04, -2.85);
  guideRing.renderOrder = 2;
  guideRing.visible = false;
  worldGroup.add(guideRing);
}
var guideTarget = { x: -3.1, z: -2.85 };
function updateGuide(dt) {
  var p = playerPos();
  var wait = waitingTable();
  var mt = moneyTable();
  var moneyTotal = 0;
  G.tables.forEach(function (t) {
    moneyTotal += t.moneyValues.length;
  });
  var cheapestPad = null;
  G.pads.forEach(function (pad) {
    var c = padCost(pad);
    if (c !== null && G.money >= c - pad.paid) {
      if (
        !cheapestPad ||
        c - pad.paid < padCost(cheapestPad) - cheapestPad.paid
      )
        cheapestPad = pad;
    }
  });
  var deliveryRider =
    deliveryState.rider && deliveryState.rider.state === "wait"
      ? deliveryState.rider
      : null;
  if (deliveryRider && deliveryRider.remaining > 0) {
    /* 배달 주문은 제한 시간이 있어 가이드가 먼저 안내한다 */
    if (player.stack.count > 0) {
      guideTarget = { x: DELIVERY_STOP.x, z: DELIVERY_STOP.z };
      setObjective(
        "배달원에게 <b>" + deliveryRider.remaining + "개</b> 전해요 · " +
          Math.max(0, Math.ceil(deliveryRider.timeLeft)) + "초 남음",
      );
    } else {
      guideTarget = { x: -3.1, z: -2.85 };
      setObjective(
        "주방에서 <b>" + G.theme.foodName + "</b>를 받아 배달원에게 가요 · " +
          Math.max(0, Math.ceil(deliveryRider.timeLeft)) + "초 남음",
      );
    }
  } else if (player.stack.count > 0 && wait) {
    guideTarget = { x: wait.serve.x, z: wait.serve.z };
    setObjective("손님 테이블에서 <b>서빙</b>해요");
  } else if (moneyTotal >= 2 && player.stack.count === 0) {
    guideTarget = { x: mt.moneyPos.x, z: mt.moneyPos.z };
    setObjective("쌓인 <b>돈</b>을 수집해요");
  } else if (cheapestPad && player.stack.count === 0 && !wait) {
    guideTarget = { x: cheapestPad.x, z: cheapestPad.z };
    setObjective(
      "패드 위에 서서 <b>" + padDisplayTitle(cheapestPad) + "</b> 해금!",
    );
  } else if (player.stack.count < G.carryCap) {
    guideTarget = { x: -3.1, z: -2.85 };
    setObjective(
      player.stack.count === 0
        ? "주방에서 <b>" + G.theme.foodName + "</b>를 받아요"
        : G.theme.foodName + "를 더 쌓거나 <b>손님</b>에게 가요",
    );
  } else {
    guideTarget = wait
      ? { x: wait.serve.x, z: wait.serve.z }
      : { x: -3.1, z: -2.85 };
    setObjective("가득 쌓았어요! <b>손님</b>에게 서빙해요");
  }
  var bob = Math.sin(G.time * 4.2) * 0.16;
  guideArrow.position.x +=
    (guideTarget.x - guideArrow.position.x) * Math.min(1, dt * 5);
  guideArrow.position.z +=
    (guideTarget.z - guideArrow.position.z) * Math.min(1, dt * 5);
  guideArrow.position.y = 2.95 + bob;
  guideArrow.rotation.y += dt * 2.2;
  guideRing.position.x = guideArrow.position.x;
  guideRing.position.z = guideArrow.position.z;
  var rs = 1 + Math.sin(G.time * 4.2) * 0.14;
  guideRing.scale.set(rs, rs, 1);
  var near = dist2d(p.x, p.z, guideTarget.x, guideTarget.z) < 1.0;
  guideArrow.visible = !near && G.started;
  guideRing.visible = !near && G.started;
}

/* ============================================================ 입력 */
var joy = {
  active: false,
  id: null,
  baseX: 0,
  baseY: 0,
  dx: 0,
  dy: 0,
  startT: 0,
  moved: 0,
};
var keys = {};
var joyBase = document.getElementById("joyBase");
var joyKnob = document.getElementById("joyKnob");
var joyHint = document.getElementById("joyHint");
var hasMoved = false;

/* 카메라 줌 입력: 두 손가락 핀치 / 마우스 휠 / 더블 탭 복귀.
   한 손가락은 조이스틱, 두 손가락일 때만 줌으로 처리한다. */
var activePointers = {}; /* pointerId -> {x, y} */
var pinch = { active: false, startDist: 0, startZoom: 1 };
var lastTap = { t: 0, x: 0, y: 0 };
function pointerCount() {
  return Object.keys(activePointers).length;
}
function currentPinchDist() {
  var pts = [];
  for (var id in activePointers) pts.push(activePointers[id]);
  if (pts.length < 2) return 0;
  var dx = pts[0].x - pts[1].x,
    dy = pts[0].y - pts[1].y;
  return Math.sqrt(dx * dx + dy * dy);
}
function anyPopupOpen() {
  var ids = [
    "introOverlay",
    "startOverlay",
    "resetOverlay",
    "rankOverlay",
    "myPageOverlay",
    "profileOverlay",
    "shopOverlay",
    "assetShopOverlay",
    "settingsOverlay",
    "tutorialOverlay",
    "emailLinkOverlay",
    "googleLinkOverlay",
  ];
  for (var i = 0; i < ids.length; i++) {
    var el = document.getElementById(ids[i]);
    if (el && !el.classList.contains("hidden")) return true;
  }
  return false;
}
function cancelJoy() {
  joy.active = false;
  joy.dx = 0;
  joy.dy = 0;
  joyBase.style.display = "none";
  joyKnob.style.display = "none";
}

stage.addEventListener("pointerdown", function (e) {
  ensureAudio();
  activePointers[e.pointerId] = { x: e.clientX, y: e.clientY };
  if (!G.started) return;
  if (pointerCount() >= 2) {
    /* 두 번째 손가락이 닿으면 핀치 줌으로 전환하고 조이스틱은 취소 */
    if (!anyPopupOpen()) {
      pinch.active = true;
      pinch.startDist = currentPinchDist();
      pinch.startZoom = userZoomTarget;
    }
    cancelJoy();
    return;
  }
  if (joy.active || pinch.active) return;
  joy.active = true;
  joy.id = e.pointerId;
  joy.baseX = e.clientX;
  joy.baseY = e.clientY;
  joy.dx = 0;
  joy.dy = 0;
  joy.startT = performance.now();
  joy.moved = 0;
  joyBase.style.display = "block";
  joyKnob.style.display = "block";
  joyBase.style.left = joy.baseX + "px";
  joyBase.style.top = joy.baseY + "px";
  joyKnob.style.left = joy.baseX + "px";
  joyKnob.style.top = joy.baseY + "px";
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener("pointermove", function (e) {
  if (activePointers[e.pointerId]) {
    activePointers[e.pointerId].x = e.clientX;
    activePointers[e.pointerId].y = e.clientY;
  }
  if (pinch.active) {
    /* 줌 중에는 조이스틱 입력을 무시한다 */
    if (pointerCount() >= 2 && pinch.startDist > 0) {
      userZoomTarget = clamp(
        (pinch.startZoom * currentPinchDist()) / pinch.startDist,
        ZOOM_MIN,
        ZOOM_MAX,
      );
    }
    return;
  }
  if (!joy.active || e.pointerId !== joy.id) return;
  var dx = e.clientX - joy.baseX,
    dy = e.clientY - joy.baseY;
  var d = Math.sqrt(dx * dx + dy * dy),
    max = 52;
  joy.moved = Math.max(joy.moved, d);
  if (d > max) {
    dx = (dx / d) * max;
    dy = (dy / d) * max;
  }
  joy.dx = dx / max;
  joy.dy = dy / max;
  joyKnob.style.left = joy.baseX + dx + "px";
  joyKnob.style.top = joy.baseY + dy + "px";
  if (d > 14) {
    player.tapTarget = null;
    markMoved();
  }
});
function endJoy(e) {
  var wasPinching = pinch.active;
  delete activePointers[e.pointerId];
  if (pinch.active && pointerCount() < 2) pinch.active = false;
  if (wasPinching) {
    /* 핀치가 끝난 손가락으로는 탭 이동을 하지 않는다.
       남은 한 손가락도 조이스틱으로 이어지지 않는다(새로 눌러야 함). */
    cancelJoy();
    return;
  }
  if (!joy.active || e.pointerId !== joy.id) return;
  var now = performance.now();
  var wasTap = now - joy.startT < 260 && joy.moved < 12;
  joy.active = false;
  joy.dx = 0;
  joy.dy = 0;
  joyBase.style.display = "none";
  joyKnob.style.display = "none";
  if (wasTap && G.started) {
    /* 더블 탭/더블 클릭: 기본 줌으로 부드럽게 복귀 */
    var tapDist = Math.sqrt(
      Math.pow(e.clientX - lastTap.x, 2) + Math.pow(e.clientY - lastTap.y, 2),
    );
    if (now - lastTap.t < 350 && tapDist < 48 && !anyPopupOpen()) {
      userZoomTarget = 1;
      player.tapTarget = null;
      lastTap.t = 0;
      return;
    }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
    /* 탭한 곳으로 이동 */
    var nx = (e.clientX / window.innerWidth) * 2 - 1;
    var ny = -(e.clientY / window.innerHeight) * 2 + 1;
    var v = new THREE.Vector3(nx, ny, 0).unproject(camera);
    var dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    if (Math.abs(dir.y) > 0.001) {
      var t = -v.y / dir.y;
      var hit = v.add(dir.multiplyScalar(t));
      /* 벽·카운터·테이블 안쪽을 탭하면 닿을 수 있는 가장자리로 당긴다 */
      player.tapTarget = {
        x: clamp(hit.x, BOUNDS.xMin, BOUNDS.x),
        z: clamp(hit.z, BOUNDS.zMin, BOUNDS.zMax),
      };
      resolveCollisions(player.tapTarget, 0.36);
      player.tapStuckT = 0;
      markMoved();
    }
  }
}
stage.addEventListener("pointerup", endJoy);
stage.addEventListener("pointercancel", endJoy);
/* PC 마우스 휠 줌 (트랙패드 핀치는 ctrl+휠로 들어온다) */
stage.addEventListener(
  "wheel",
  function (e) {
    if (!G.started || anyPopupOpen()) return;
    e.preventDefault();
    var delta = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
    var factor = Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0015));
    userZoomTarget = clamp(userZoomTarget * factor, ZOOM_MIN, ZOOM_MAX);
  },
  { passive: false },
);
/* iOS 사파리에서 핀치할 때 페이지 자체가 확대되지 않게 */
document.addEventListener("gesturestart", function (e) {
  e.preventDefault();
});
function markMoved() {
  if (!hasMoved) {
    hasMoved = true;
    joyHint.style.display = "none";
  }
}
window.addEventListener("keydown", function (e) {
  if (
    e.target &&
    (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
  )
    return;
  keys[e.key.toLowerCase()] = true;
  if (
    ["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(
      e.key.toLowerCase(),
    ) >= 0
  )
    e.preventDefault();
  if (G.started) markMoved();
});
window.addEventListener("keyup", function (e) {
  if (
    e.target &&
    (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
  )
    return;
  keys[e.key.toLowerCase()] = false;
});

function inputVector() {
  if (anyPopupOpen()) return null; /* 팝업이 열려 있으면 이동 입력 무시 */
  var jx = joy.dx,
    jy = joy.dy;
  if (keys["a"] || keys["arrowleft"]) jx -= 1;
  if (keys["d"] || keys["arrowright"]) jx += 1;
  if (keys["w"] || keys["arrowup"]) jy -= 1;
  if (keys["s"] || keys["arrowdown"]) jy += 1;
  var len = Math.sqrt(jx * jx + jy * jy);
  if (len > 1) {
    jx /= len;
    jy /= len;
  }
  if (len < 0.12) return null;
  /* 화면 방향 → 아이소메트릭 월드 방향 */
  return { x: jx + jy, z: -jx + jy, mag: Math.min(1, len) };
}

/* ============================================================ 플레이어 업데이트 */
function updatePlayer(dt) {
  var c = playerChar,
    p = c.group.position;
  var input = inputVector();
  var tx = 0,
    tz = 0;
  if (input) {
    var il = Math.sqrt(input.x * input.x + input.z * input.z);
    tx = (input.x / il) * playerSpeed() * input.mag;
    tz = (input.z / il) * playerSpeed() * input.mag;
    player.tapTarget = null;
  } else if (player.tapTarget && !anyPopupOpen()) {
    var dx = player.tapTarget.x - p.x,
      dz = player.tapTarget.z - p.z;
    var d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.18) player.tapTarget = null;
    else {
      tx = (dx / d) * playerSpeed();
      tz = (dz / d) * playerSpeed();
    }
  }
  var blend = Math.min(1, dt * 10);
  player.vx += (tx - player.vx) * blend;
  player.vz += (tz - player.vz) * blend;
  /* 조이스틱·WASD·탭 모두 잘게 나눠 움직이며 충돌을 본다.
     벽에 닿으면 그 방향 속도만 지워 벽을 따라 미끄러지고,
     제자리에서 걷는 애니메이션도 남지 않는다. */
  var prevX = p.x,
    prevZ = p.z;
  var moveX = player.vx * dt,
    moveZ = player.vz * dt;
  var moveLen = Math.sqrt(moveX * moveX + moveZ * moveZ);
  var subSteps = Math.max(1, Math.ceil(moveLen / 0.12));
  for (var s = 0; s < subSteps; s++) {
    var beforeZ = p.z;
    p.x += moveX / subSteps;
    p.z += moveZ / subSteps;
    resolveCollisions(p, 0.36, beforeZ);
  }
  if (p.x <= BOUNDS.xMin + 0.001 && player.vx < 0) player.vx = 0;
  if (p.x >= BOUNDS.x - 0.001 && player.vx > 0) player.vx = 0;
  if (p.z <= BOUNDS.zMin + 0.001 && player.vz < 0) player.vz = 0;
  if (
    p.z >= BOUNDS.zMax - 0.001 &&
    player.vz > 0 &&
    Math.abs(p.x - ENTRANCE.x) > 0.7
  )
    player.vz = 0;
  /* 탭 이동이 장애물에 막혀 제자리면 목표를 놓아 계속 밀지 않는다 */
  if (player.tapTarget && (tx !== 0 || tz !== 0)) {
    var actualX = p.x - prevX,
      actualZ = p.z - prevZ;
    if (Math.sqrt(actualX * actualX + actualZ * actualZ) < dt * 0.5) {
      player.tapStuckT = (player.tapStuckT || 0) + dt;
      if (player.tapStuckT > 0.4) {
        player.tapTarget = null;
        player.tapStuckT = 0;
      }
    } else player.tapStuckT = 0;
  }
  var spd = Math.sqrt(player.vx * player.vx + player.vz * player.vz);
  c.moving = spd > 0.35;
  c.speedNow = spd;
  if (c.moving)
    c.facing = lerpAngle(
      c.facing,
      Math.atan2(player.vx, player.vz),
      Math.min(1, dt * 13),
    );
  animateChar(c, dt);
  player.stack.update(dt, c.phase, c.moving);
  player.moneyStack.update();
  /* 사장 표시 애니메이션 */
  var ringPulse = 1 + Math.sin(G.time * 4.5) * 0.09;
  bossRing.scale.set(ringPulse, ringPulse, 1);
  bossStar.position.y = 2.15 + Math.abs(Math.sin(G.time * 3.6)) * 0.22;
  bossStar.material.rotation = Math.sin(G.time * 3.6) * 0.28;

  if (!G.started) return;

  /* 주방 픽업 */
  var inKitchen =
    p.x > KITCHEN_ZONE.x1 &&
    p.x < KITCHEN_ZONE.x2 &&
    p.z > KITCHEN_ZONE.z1 &&
    p.z < KITCHEN_ZONE.z2;
  if (inKitchen && player.stack.count < G.carryCap) {
    player.pickupT -= dt;
    if (player.pickupT <= 0) {
      player.pickupT = Math.max(0.12, 0.3 - G.capLv * 0.02);
      gainFood(player.stack, p);
    }
  } else player.pickupT = Math.min(player.pickupT, 0.05);

  /* 서빙 + 돈 수집 */
  player.serveT -= dt;
  player.collectT -= dt;
  G.tables.forEach(function (t) {
    if (!t.unlocked) return;
    var dTable = dist2d(p.x, p.z, t.x, t.z);
    if (
      dTable < 1.55 &&
      player.stack.count > 0 &&
      t.customer &&
      t.customer.state === "wait" &&
      t.customer.remaining > 0 &&
      player.serveT <= 0
    ) {
      player.serveT = Math.max(0.16, 0.3 - G.menuTier * 0.015);
      serveOne(player.stack, t, p);
    }
    if (
      dist2d(p.x, p.z, t.moneyPos.x, t.moneyPos.z) < 1.05 &&
      t.moneyValues.length > 0 &&
      player.collectT <= 0
    ) {
      player.collectT = 0.13;
      collectOne(t, p);
    }
  });
}

/* ============================================================ 손님 스폰 */
function updateSpawning(dt) {
  G.tables.forEach(function (t) {
    if (t.unlocked && !t.customer) {
      t.spawnDelay -= dt;
      if (t.spawnDelay <= 0) {
        spawnCustomer(t);
        t.spawnDelay = 2;
      }
    }
  });
  for (var i = G.customers.length - 1; i >= 0; i--) {
    if (G.customers[i].state === "gone") {
      worldGroup.remove(G.customers[i].char.group);
      G.customers.splice(i, 1);
    }
  }
}

/* ============================================================ 프로필/랭킹 기록 */
/* 닉네임과 누적 기록은 게임 진행 저장과 따로 보관한다.
   가게를 초기화해도 랭킹 기록은 남는다.
   읽고 쓰는 일은 데이터 계층(js/data/store.js)이 맡는다.
   지금은 이 기기 안(localStorage)에만 저장되고, 서버를 붙이면
   store.js 안쪽만 교체하면 된다. */
var profile = {
  nickname: "",
  bestLevel: 1,
  totalSales: 0,
  totalServed: 0,
  ownerGender: "female", /* 여자/남자 사장 선택 (기존 세이브는 여자 기본) */
  assetTier: -1, /* 보유 자산 단계 -1=없음, 0=자전거 … 6=건물주 */
  ownedCostumes: [], /* 구매한 마스코트 옷 id 목록 (예: ["burger", "donut"]) */
  equippedCostume: "", /* 착용 중인 마스코트 옷 id, ""=안 입음(기본 모습) */
  ownedDecorations: [], /* 구매한 장식 테마 id 목록 (예: ["christmas"]) */
  equippedDecoration: "", /* 적용 중인 장식 테마 id, ""=장식 없음 */
  musicOn: true, /* 배경음악 켜짐/꺼짐 (효과음과 별개로 저장) */
  sfxOn: true, /* 효과음 켜짐/꺼짐 (배경음악과 별개로 저장) */
  vibrateOn: true, /* 진동 켜짐/꺼짐 (설정 팝업, 지원 기기에서만 동작) */
  shadowOn: false, /* 그림자 켜짐/꺼짐 (설정 팝업, 발열·성능 때문에 기본 꺼짐. 저장값이 있으면 그 값을 따름) */
  tutorialSeen: false, /* 게임 설명을 본 적 있는지 (처음 시작할 때 한 번만 표시) */
  nicknameChangedAt: 0, /* 마지막 닉네임 변경 시각(ms). 변경은 주 1회만 가능 */
};
function saveProfile() {
  profile.bestLevel = Math.max(profile.bestLevel, G.level);
  DataStore.saveProfileData(profile);
}
function loadProfile() {
  var data = DataStore.loadProfileData();
  if (!data) return;
  if (typeof data.nickname === "string")
    profile.nickname = data.nickname.replace(/[<>&"']/g, "").slice(0, 12);
  ["bestLevel", "totalSales", "totalServed"].forEach(function (k) {
    if (typeof data[k] === "number" && isFinite(data[k]) && data[k] >= 0)
      profile[k] = Math.floor(data[k]);
  });
  if (profile.bestLevel < 1) profile.bestLevel = 1;
  if (data.ownerGender === "male" || data.ownerGender === "female")
    profile.ownerGender = data.ownerGender;
  if (
    typeof data.assetTier === "number" &&
    isFinite(data.assetTier) &&
    data.assetTier >= -1 &&
    data.assetTier <= 6
  )
    profile.assetTier = Math.floor(data.assetTier);
  if (Array.isArray(data.ownedCostumes)) {
    profile.ownedCostumes = data.ownedCostumes.filter(function (id, i, arr) {
      return costumeStyle(id) && arr.indexOf(id) === i;
    });
  }
  if (costumeStyle(data.equippedCostume) &&
      profile.ownedCostumes.indexOf(data.equippedCostume) >= 0)
    profile.equippedCostume = data.equippedCostume;
  if (Array.isArray(data.ownedDecorations)) {
    profile.ownedDecorations = data.ownedDecorations.filter(function (id, i, arr) {
      return decorationTheme(id) && arr.indexOf(id) === i;
    });
  }
  if (decorationTheme(data.equippedDecoration) &&
      profile.ownedDecorations.indexOf(data.equippedDecoration) >= 0)
    profile.equippedDecoration = data.equippedDecoration;
  if (typeof data.musicOn === "boolean") profile.musicOn = data.musicOn;
  if (typeof data.sfxOn === "boolean") profile.sfxOn = data.sfxOn;
  if (typeof data.vibrateOn === "boolean") profile.vibrateOn = data.vibrateOn;
  if (typeof data.shadowOn === "boolean") profile.shadowOn = data.shadowOn;
  if (typeof data.tutorialSeen === "boolean")
    profile.tutorialSeen = data.tutorialSeen;
  if (
    typeof data.nicknameChangedAt === "number" &&
    isFinite(data.nicknameChangedAt) &&
    data.nicknameChangedAt >= 0
  )
    profile.nicknameChangedAt = Math.floor(data.nicknameChangedAt);
}
function displayNickname() {
  return profile.nickname || "버거사장";
}
/* 사장님 직함(레벨 칭호)과 프랜차이즈 직함을 구분해 함께 보여준다.
   예전에는 프랜차이즈 대표가 레벨 35·50·80 칭호를 가렸다. */
function levelTitleFor(level) {
  var food = G.theme.foodName;
  if (level >= 80) return "전설의 " + food + " 사장";
  if (level >= 50) return food + " 제국의 주인";
  if (level >= 35) return "지역 명물 맛집";
  if (level >= 20) return food + " 장인";
  if (level >= 10) return "줄 서는 가게";
  if (level >= 5) return "동네 맛집 사장";
  return "새내기 사장";
}
function franchiseTitleFor() {
  var shopCount = openedShopCount();
  if (shopCount >= 8) return "전국 프랜차이즈 대표";
  if (shopCount >= 5) return "프랜차이즈 대표";
  if (shopCount >= 2) return "다점포 사장";
  return "";
}
function rankTitleFor(level) {
  var levelTitle = levelTitleFor(level);
  var franchise = franchiseTitleFor();
  return franchise ? levelTitle + " · " + franchise : levelTitle;
}

/* ============================================================ 사장님 자산 자랑 */
/* 번 돈으로 사는 자기만족 자산. 랭킹 프로필 배경 장면으로 보여준다.
   저장되는 건 자산 단계 번호(profile.assetTier)뿐이라 서버에 붙여도 가볍다.
   다른 사람 프로필도 단계·성별만 받아 이 장면을 로컬에서 다시 그린다. */
/* 자산 이름·가격은 balance.js의 BALANCE.assets에서 중앙 관리한다.
   여기에는 장면 배경색 같은 시각 정보만 둔다 (순서는 BALANCE.assets와 동일). */
var ASSET_VISUALS = [
  { bg: ["#8fd4ff", "#ffe9c9"], ground: 0x9fd66e },
  { bg: ["#ffc98a", "#fff0d6"], ground: 0xe6d3ae },
  { bg: ["#a8b8ff", "#ffe3ec"], ground: 0xc3c9e6 },
  { bg: ["#ff9e7a", "#ffe0c2"], ground: 0xe0b3a4 },
  { bg: ["#7ec8f7", "#ffe9c9"], ground: 0x3f9fd8 },
  { bg: ["#8fd8ff", "#fff3d6"], ground: 0xd3dee6 },
  { bg: ["#ffb86e", "#fff0c2"], ground: 0xe6d3ae },
];
var ASSETS = BALANCE.assets.map(function (asset, i) {
  return {
    name: asset.name,
    price: asset.price,
    requiredShops: asset.requiredShops || 0,
    bg: ASSET_VISUALS[i].bg,
    ground: ASSET_VISUALS[i].ground,
  };
});
/* [자산 상점] 테마별(가게별) 돈 합산과 차감.
   전체 금액 = 지금 플레이 중인 가게 돈(G.money)
             + 다른 열린 가게 돈 + 그 가게에 쌓인 자동 수익(pendingPassive 내림).
   테이블에 쌓인 돈·직원이 나르는 돈·날아오는 돈은 아직 가게 돈이 아니라서
   합산에서 뺀다 (수금되면 그때 G.money에 들어간다).
   차감 순서: 지금 가게 돈부터, 부족하면 다른 가게를 테마 순서대로
   (가게 돈 → 쌓인 자동 수익 순). */
function shopMoneyBreakdown() {
  var rows = [];
  THEMES.forEach(function (theme) {
    if (theme.id === G.themeId) {
      rows.push({ theme: theme, amount: Math.floor(G.money), current: true });
    } else if (SHOPS[theme.id]) {
      var st = SHOPS[theme.id];
      rows.push({
        theme: theme,
        amount:
          Math.floor(st.money || 0) + Math.floor(st.pendingPassive || 0),
        current: false,
      });
    }
  });
  return rows;
}
function totalMoney() {
  return shopMoneyBreakdown().reduce(function (sum, r) {
    return sum + r.amount;
  }, 0);
}
/* 전체 금액에서 price만큼 차감한다. 부족하면 아무것도 빼지 않고 false */
function deductTotalMoney(price) {
  if (totalMoney() < price) return false;
  var remain = price;
  var take = Math.min(remain, Math.floor(G.money));
  G.money -= take;
  remain -= take;
  for (var i = 0; i < THEMES.length && remain > 0; i++) {
    var theme = THEMES[i];
    if (theme.id === G.themeId || !SHOPS[theme.id]) continue;
    var st = SHOPS[theme.id];
    take = Math.min(remain, Math.floor(st.money || 0));
    st.money -= take;
    remain -= take;
    if (remain > 0) {
      take = Math.min(remain, Math.floor(st.pendingPassive || 0));
      st.pendingPassive -= take;
      remain -= take;
    }
  }
  return remain === 0;
}
function tubeBetween(parent, ax, ay, az, bx, by, bz, r, color) {
  var a = new THREE.Vector3(ax, ay, az),
    b = new THREE.Vector3(bx, by, bz);
  var dir = b.clone().sub(a);
  var len = dir.length();
  var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat(color));
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  );
  m.castShadow = true;
  parent.add(m);
  return m;
}
function wheel(parent, x, y, z, r, hubColor) {
  /* 금색 스포크 휠 (나열 페이지 디자인): 타이어 + 금색 림 + 스포크 5개 */
  var w = cyl(parent, r, r, 0.22, x, y, z, 0x22222a, 28);
  w.rotation.x = Math.PI / 2;
  var gold = shinyMat(hubColor || 0xffd23e, 0.22, 0.85);
  [-0.12, 0.12].forEach(function (dz) {
    var rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, r * 0.1, 10, 28), gold);
    rim.position.set(x, y, z + dz);
    rim.castShadow = true;
    parent.add(rim);
    for (var s = 0; s < 5; s++) {
      var a = (s / 5) * Math.PI * 2;
      var spoke = box(parent, r * 0.62, r * 0.16, 0.05,
        x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3, z + dz, 0xffd23e);
      spoke.rotation.z = a;
      spoke.material = gold;
    }
    var hub = cyl(parent, r * 0.2, r * 0.2, 0.06, x, y, z + dz, 0xffd23e, 16);
    hub.rotation.x = Math.PI / 2;
    hub.material = gold;
  });
  return w;
}
function buildCar(color, sport) {
  /* 나열 페이지 디자인: 곡면 차체 + 유리 캐빈 + 금색 스포크 휠.
     상자 차체가 아니라 눌린 구를 겹쳐 매끈한 실루엣을 만든다. */
  var g = new THREE.Group();
  var paint = shinyMat(color, 0.16, 0.75);
  var glassM = shinyMat(0x2c4a72, 0.12, 0.7);
  var chrome = shinyMat(0xf4f7fb, 0.2, 0.6);
  var gold = shinyMat(0xffd23e, 0.22, 0.85);
  var bodyY = sport ? 0.55 : 0.66;
  /* 메인 차체 곡면 */
  sph(g, 1, 0, bodyY, 0, color, 1.95, sport ? 0.34 : 0.42, 0.82).material = paint;
  sph(g, 1, -1.15, bodyY + 0.06, 0, color, 0.95, sport ? 0.3 : 0.38, 0.78).material = paint;
  sph(g, 1, 1.25, bodyY + 0.08, 0, color, 0.85, sport ? 0.32 : 0.4, 0.78).material = paint;
  /* 아래 스커트 + 금색 라인 */
  sph(g, 1, 0, bodyY - 0.24, 0, color, 1.9, 0.2, 0.8).material = paint;
  box(g, 3.7, 0.06, 1.62, 0, bodyY - 0.18, 0, 0xffd23e).material = gold;
  /* 유리 캐빈 곡면 + 지붕 */
  var cabX = sport ? 0.3 : -0.05, cabY = sport ? 0.98 : 1.22;
  sph(g, 1, cabX, cabY, 0, 0x2c4a72, sport ? 0.95 : 1.02, sport ? 0.34 : 0.42, 0.72).material = glassM;
  sph(g, 1, cabX + 0.05, cabY + (sport ? 0.24 : 0.3), 0, color, sport ? 0.78 : 0.85, 0.16, 0.62).material = paint;
  /* 창틀 크롬 라인 */
  [-0.74, 0.74].forEach(function (z) {
    box(g, sport ? 1.7 : 1.9, 0.05, 0.03, cabX, cabY - 0.18, z, 0xf4f7fb).material = chrome;
    /* 옆면 하이라이트 + 도어 손잡이 */
    box(g, 2.9, 0.07, 0.03, 0, bodyY + 0.14, z * 1.08, 0xffffff).material = chrome;
    box(g, 0.34, 0.05, 0.04, 0.45, bodyY + 0.02, z * 1.1, 0xffd23e).material = gold;
    /* 사이드미러 */
    sph(g, 0.13, cabX - 0.95, cabY + 0.02, z * 1.18, color, 1, 0.7, 0.55).material = paint;
  });
  /* 그릴 + 헤드라이트 + 테일라이트 */
  box(g, 0.1, 0.3, 1.0, -1.98, bodyY - 0.02, 0, 0x2c3444).material = glassM;
  [-0.52, 0.52].forEach(function (z) {
    sph(g, 0.15, -1.95, bodyY + 0.1, z, 0xfff3b8, 0.45, 0.75, 1.1).material =
      shinyMat(0xfff3b8, 0.2, 0.4);
    sph(g, 0.11, 1.98, bodyY + 0.1, z, 0xe33e2b, 0.45, 0.7, 1.1).material =
      shinyMat(0xe33e2b, 0.2, 0.5);
  });
  if (sport) {
    /* 레이싱 스트라이프 + 스포일러 */
    box(g, 3.5, 0.04, 0.34, 0, bodyY + 0.36, 0, 0xffffff).material = chrome;
    box(g, 0.55, 0.07, 1.65, 1.9, 1.12, 0, 0x22222a);
    box(g, 0.08, 0.34, 0.08, 1.78, 0.92, -0.62, 0x22222a);
    box(g, 0.08, 0.34, 0.08, 1.78, 0.92, 0.62, 0x22222a);
  }
  wheel(g, -1.28, 0.4, 0.8, 0.4);
  wheel(g, 1.28, 0.4, 0.8, 0.4);
  wheel(g, -1.28, 0.4, -0.8, 0.4);
  wheel(g, 1.28, 0.4, -0.8, 0.4);
  return g;
}
function buildAsset(tier) {
  var g = new THREE.Group();
  if (tier === 0) {
    /* 자전거 */
    [-1.05, 1.05].forEach(function (x) {
      var tire = new THREE.Mesh(
        new THREE.TorusGeometry(0.58, 0.07, 12, 32),
        mat(0x2b2b33),
      );
      tire.position.set(x, 0.6, 0);
      tire.castShadow = true;
      g.add(tire);
      sph(g, 0.1, x, 0.6, 0, 0xffd23e).material = shinyMat(0xffd23e, 0.3, 0.8);
      for (var s = 0; s < 6; s++) {
        var a = (s / 6) * Math.PI * 2;
        tubeBetween(g, x, 0.6, 0, x + Math.cos(a) * 0.52, 0.6 + Math.sin(a) * 0.52, 0, 0.018, 0xd9dee6);
      }
    });
    tubeBetween(g, -1.05, 0.6, 0, -0.25, 1.25, 0, 0.05, 0xe33e2b);
    tubeBetween(g, -0.25, 1.25, 0, 0.75, 1.3, 0, 0.05, 0xe33e2b);
    tubeBetween(g, 0.75, 1.3, 0, 1.05, 0.6, 0, 0.05, 0xe33e2b);
    tubeBetween(g, -0.25, 1.25, 0, 0.1, 0.62, 0, 0.05, 0xe33e2b);
    tubeBetween(g, 0.1, 0.62, 0, -1.05, 0.6, 0, 0.045, 0xc22e1f);
    tubeBetween(g, 0.1, 0.62, 0, 0.75, 1.3, 0, 0.045, 0xc22e1f);
    box(g, 0.5, 0.09, 0.3, -0.32, 1.36, 0, 0x6b4226); /* 안장 */
    tubeBetween(g, 0.75, 1.3, -0.34, 0.82, 1.48, 0.34, 0.035, 0x8a8f98); /* 핸들 */
    /* 앞 바구니 */
    box(g, 0.42, 0.34, 0.5, 1.05, 1.08, 0, 0xc9a06a);
    sph(g, 0.13, 1.05, 1.32, -0.12, 0xff9eb5);
    sph(g, 0.13, 1.05, 1.32, 0.14, 0xffd23e);
  } else if (tier === 1) {
    var compact = buildCar(0xffc93e, false);
    compact.scale.set(0.82, 0.95, 0.92);
    g.add(compact);
  } else if (tier === 2) {
    g.add(buildCar(0x42557d, false));
  } else if (tier === 3) {
    g.add(buildCar(0xe83232, true));
  } else if (tier === 4) {
    /* 럭셔리 요트: 날렵한 흰 선체 + 금색 라인 + 유리 띠 */
    var hull = box(g, 4.7, 0.72, 1.6, 0, 0.55, 0, 0xffffff);
    hull.material = shinyMat(0xffffff, 0.16, 0.6);
    var bow = sph(g, 0.82, -2.35, 0.55, 0, 0xffffff, 1.15, 0.5, 0.98);
    bow.material = shinyMat(0xffffff, 0.16, 0.6);
    sph(g, 0.8, 2.35, 0.55, 0, 0xffffff, 0.5, 0.5, 1).material =
      shinyMat(0xffffff, 0.16, 0.6);
    /* 금색 워터라인 (선체 표면에서 띄워 지지직거림 방지) */
    box(g, 4.74, 0.09, 1.64, 0, 0.34, 0, 0xffd23e).material =
      shinyMat(0xffd23e, 0.25, 0.85);
    /* 현창 */
    for (var wi = 0; wi < 5; wi++) {
      var port = cyl(g, 0.11, 0.11, 0.05, -1.6 + wi * 0.8, 0.62, 0.82, 0x22304a, 16);
      port.rotation.x = Math.PI / 2;
      port.material = shinyMat(0x22304a, 0.12, 0.8);
      var rim2 = new THREE.Mesh(
        new THREE.TorusGeometry(0.12, 0.022, 8, 20),
        shinyMat(0xffd23e, 0.25, 0.85),
      );
      rim2.position.set(-1.6 + wi * 0.8, 0.62, 0.85);
      g.add(rim2);
    }
    /* 상부 구조물 (곡선) */
    sph(g, 1.5, 0.35, 1.05, 0, 0xffffff, 1.25, 0.42, 0.52).material =
      shinyMat(0xffffff, 0.16, 0.6);
    var glass = box(g, 2.5, 0.34, 1.34, 0.2, 1.22, 0, 0x1c2c48);
    glass.material = shinyMat(0x1c2c48, 0.1, 0.85);
    sph(g, 1.15, 0.75, 1.5, 0, 0xffffff, 1.2, 0.36, 0.5).material =
      shinyMat(0xffffff, 0.16, 0.6);
    box(g, 1.7, 0.26, 1.1, 0.7, 1.62, 0, 0x1c2c48).material =
      shinyMat(0x1c2c48, 0.1, 0.85);
    /* 레이더 아치 + 선베드 */
    var arch = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.06, 10, 28, Math.PI),
      shinyMat(0xffffff, 0.2, 0.6),
    );
    arch.position.set(1.55, 1.35, 0);
    arch.rotation.y = Math.PI / 2;
    arch.castShadow = true;
    g.add(arch);
    sph(g, 0.16, 1.55, 2.28, 0, 0xffffff);
    box(g, 1.1, 0.12, 0.9, -1.55, 1.0, 0, 0xffe3ec);
    box(g, 0.95, 0.1, 0.75, -1.55, 1.1, 0, 0xffffff); /* 선베드 쿠션 */
    sph(g, 0.2, -1.95, 1.18, 0, 0xff9eb5, 1, 0.55, 1.6); /* 베개 */
    /* 난간 기둥 (금색) */
    for (var rp = 0; rp < 6; rp++) {
      tubeBetween(g, -2.4 + rp * 0.92, 0.92, 0.72, -2.4 + rp * 0.92, 1.12, 0.72, 0.02, 0xffd23e);
      tubeBetween(g, -2.4 + rp * 0.92, 0.92, -0.72, -2.4 + rp * 0.92, 1.12, -0.72, 0.02, 0xffd23e);
    }
    /* 선체 남색 줄무늬 (표면에서 띄움) */
    box(g, 4.74, 0.07, 1.64, 0, 0.78, 0, 0x2c4a72).material =
      shinyMat(0x2c4a72, 0.2, 0.6);
    /* 난간 금색 라인 */
    tubeBetween(g, -2.5, 1.12, 0.72, 2.2, 1.12, 0.72, 0.025, 0xffd23e);
    tubeBetween(g, -2.5, 1.12, -0.72, 2.2, 1.12, -0.72, 0.025, 0xffd23e);
  } else if (tier === 5) {
    /* 경비행기 */
    var fus = cyl(g, 0.46, 0.4, 3.9, 0, 1.15, 0, 0xffffff, 24);
    fus.rotation.z = Math.PI / 2;
    fus.material = shinyMat(0xffffff, 0.16, 0.6);
    sph(g, 0.46, -1.95, 1.15, 0, 0xffffff, 0.8, 1, 1).material =
      shinyMat(0xffffff, 0.16, 0.6);
    sph(g, 0.4, 1.95, 1.22, 0, 0xffffff, 1.1, 0.8, 0.9).material =
      shinyMat(0xffffff, 0.16, 0.6);
    /* 금색 줄무늬 + 창문 */
    var stripe = cyl(g, 0.475, 0.475, 3.2, 0.1, 1.02, 0, 0xffd23e, 24);
    stripe.rotation.z = Math.PI / 2;
    stripe.scale.y = 1;
    stripe.material = shinyMat(0xffd23e, 0.25, 0.85);
    for (var pi = 0; pi < 4; pi++) {
      sph(g, 0.11, -0.9 + pi * 0.55, 1.32, 0.42, 0x22304a, 1, 1, 0.45).material =
        shinyMat(0x22304a, 0.12, 0.8);
    }
    /* 조종석 유리 */
    sph(g, 0.4, -1.25, 1.42, 0, 0x22304a, 1.15, 0.72, 0.92).material =
      shinyMat(0x22304a, 0.1, 0.85);
    /* 날개 + 꼬리 */
    var wing = box(g, 1.05, 0.09, 4.4, -0.25, 1.62, 0, 0xffffff);
    wing.material = shinyMat(0xffffff, 0.18, 0.6);
    box(g, 1.06, 0.1, 0.5, -0.25, 1.62, 2.0, 0xffd23e).material =
      shinyMat(0xffd23e, 0.25, 0.85);
    box(g, 1.06, 0.1, 0.5, -0.25, 1.62, -2.0, 0xffd23e).material =
      shinyMat(0xffd23e, 0.25, 0.85);
    tubeBetween(g, -0.25, 1.58, 1.2, -0.5, 0.95, 0.35, 0.035, 0x8a8f98);
    tubeBetween(g, -0.25, 1.58, -1.2, -0.5, 0.95, -0.35, 0.035, 0x8a8f98);
    var fin = box(g, 0.75, 0.95, 0.09, 1.95, 1.85, 0, 0xe33e2b);
    fin.material = shinyMat(0xe33e2b, 0.2, 0.6);
    box(g, 0.65, 0.08, 1.7, 2.0, 1.42, 0, 0xffffff).material =
      shinyMat(0xffffff, 0.18, 0.6);
    /* 프로펠러 */
    sph(g, 0.16, -2.42, 1.15, 0, 0xffd23e).material =
      shinyMat(0xffd23e, 0.25, 0.85);
    var blade1 = box(g, 0.06, 1.7, 0.2, -2.48, 1.15, 0, 0x3a3a44);
    blade1.rotation.x = 0.5;
    var blade2 = box(g, 0.06, 0.2, 1.7, -2.48, 1.15, 0, 0x3a3a44);
    blade2.rotation.x = 0.5;
    /* 바퀴 */
    wheel(g, -0.7, 0.3, 0.55, 0.3, 0xffffff);
    wheel(g, -0.7, 0.3, -0.55, 0.3, 0xffffff);
    wheel(g, 1.55, 0.22, 0, 0.22, 0xffffff);
    tubeBetween(g, -0.7, 0.85, 0.3, -0.7, 0.32, 0.55, 0.04, 0x8a8f98);
    tubeBetween(g, -0.7, 0.85, -0.3, -0.7, 0.32, -0.55, 0.04, 0x8a8f98);
  } else if (tier >= 6) {
    /* 건물주: 유리 커튼월 건물 + 금색 간판 */
    var tower = box(g, 2.7, 4.8, 2.1, 0, 2.4, 0, 0x9fd0e8);
    tower.material = shinyMat(0x9fd0e8, 0.12, 0.75);
    var side = box(g, 1.5, 3.2, 1.7, 2.05, 1.6, -0.2, 0xbfe0f2);
    side.material = shinyMat(0xbfe0f2, 0.14, 0.7);
    /* 켜진 창문 격자 */
    for (var fy = 0; fy < 7; fy++) {
      for (var fx = 0; fx < 4; fx++) {
        var lit = (fx * 7 + fy * 3) % 4 !== 0;
        var win = box(
          g, 0.42, 0.42, 0.04,
          -0.95 + fx * 0.63, 0.75 + fy * 0.62, 1.07,
          lit ? 0xfff3b8 : 0x5a7a96,
        );
        if (lit) win.material = shinyMat(0xfff3b8, 0.3, 0.4);
      }
    }
    /* 옆면 창문 (유리 커튼월 느낌) */
    for (var sy = 0; sy < 5; sy++) {
      for (var sz = 0; sz < 2; sz++) {
        var swin = box(g, 0.04, 0.4, 0.42, 1.37, 0.9 + sy * 0.85, -0.45 + sz * 0.9,
          (sy + sz) % 3 ? 0xfff3b8 : 0x5a7a96);
        if ((sy + sz) % 3) swin.material = shinyMat(0xfff3b8, 0.3, 0.4);
      }
    }
    /* 금색 간판 + 왕관 장식 */
    box(g, 2.9, 0.55, 2.3, 0, 5.05, 0, 0xffd23e).material =
      shinyMat(0xffd23e, 0.25, 0.85);
    for (var ci2 = 0; ci2 < 5; ci2++) {
      sph(g, 0.17, -1.05 + ci2 * 0.52, 5.5, 0.9, 0xffd23e).material =
        shinyMat(0xffd23e, 0.25, 0.85);
    }
    /* 입구 */
    box(g, 1.1, 1.15, 0.08, 0, 0.58, 1.08, 0x3a2c1c);
    box(g, 1.5, 0.14, 0.7, 0, 1.28, 1.25, 0xe33e2b);
    /* 가로수 */
    [-2.1, 2.9].forEach(function (x) {
      cyl(g, 0.07, 0.09, 0.7, x, 0.35, 1.15, 0x6b4226, 10);
      sph(g, 0.42, x, 1.05, 1.15, 0x58b368);
      sph(g, 0.3, x + 0.25, 0.85, 1.15, 0x3e9e5f);
    });
  }
  return g;
}
var _sparkTex = null;
function sparkTexture() {
  if (_sparkTex) return _sparkTex;
  var cv = document.createElement("canvas");
  cv.width = cv.height = 96;
  var ctx = cv.getContext("2d");
  ctx.translate(48, 48);
  ctx.fillStyle = "#ffe066";
  ctx.strokeStyle = "#e8a81c";
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (var i = 0; i < 8; i++) {
    var r = i % 2 ? 13 : 42,
      a = -Math.PI / 2 + (i * Math.PI) / 4;
    var x = Math.cos(a) * r,
      y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  _sparkTex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) _sparkTex.colorSpace = THREE.SRGBColorSpace;
  return _sparkTex;
}
function gradientTexture(top, bottom) {
  var cv = document.createElement("canvas");
  cv.width = 16;
  cv.height = 256;
  var ctx = cv.getContext("2d");
  var grad = ctx.createLinearGradient(0, 0, 0, 256);
  /* 해 질 녘 그라디언트 (나열 페이지와 동일): 위 색 → 따뜻한 중간 → 아래 색 */
  grad.addColorStop(0, top);
  grad.addColorStop(0.55, "#ffd9a8");
  grad.addColorStop(1, bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 256);
  var tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
var _glowTex = null;
/* glowTexture() → 빛 번짐용 방사형 그라디언트 텍스처 (나열 페이지와 동일) */
function glowTexture() {
  if (_glowTex) return _glowTex;
  var cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  var ctx = cv.getContext("2d");
  var grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
  grad.addColorStop(0, "rgba(255,236,180,0.95)");
  grad.addColorStop(0.4, "rgba(255,210,110,0.45)");
  grad.addColorStop(1, "rgba(255,210,110,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  _glowTex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) _glowTex.colorSpace = THREE.SRGBColorSpace;
  return _glowTex;
}
/* addAssetGlow(부모, 단계) → 자산 뒤 빛 번짐 + 해 + 금가루를 무대에 얹는다 */
function addAssetGlow(parent, tier) {
  var glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), transparent: true, depthWrite: false, opacity: 0.85,
  }));
  var gs = tier >= 6 ? 11 : 8.5;
  glow.scale.set(gs, gs * 0.72, 1);
  glow.position.set(0.4, tier >= 6 ? 2.6 : 1.7, -2.6);
  parent.add(glow);
  /* 금가루: 단계가 오를수록 많아지는 작은 점 반짝이 */
  var dust = [];
  var dn = 10 + Math.max(0, tier) * 9;
  for (var i = 0; i < dn; i++) {
    var d = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), transparent: true, depthWrite: false,
      opacity: 0.5 + Math.random() * 0.5,
    }));
    var ds = 0.07 + Math.random() * 0.13;
    d.scale.set(ds, ds, 1);
    d.position.set(-3.8 + Math.random() * 7.8,
      0.3 + Math.random() * (tier >= 6 ? 5.4 : 3.0),
      -1.6 + Math.random() * 2.8);
    d.userData.baseY = d.position.y;
    d.userData.ph = Math.random() * 6.28;
    parent.add(d);
    dust.push(d);
  }
  return dust;
}
/* 자산 장면 무대 하나를 만든다: 배경 그라디언트 + 바닥 + 자산 모형 +
   반짝이. 랭킹 프로필 장면(makeAssetScene)은 자산 앞에 서 있는 사장님까지
   포함하고, 자산 상점 미리보기는 includeOwner=false로 캐릭터 없이 자산만
   보여준다. */
function buildAssetStage(tier, gender, includeOwner, costumeId) {
  var stageGroup = new THREE.Group();
  var sparks = [];
  var costumeSparks = [];
  var info = ASSETS[Math.max(0, tier)];
  var background = gradientTexture(info.bg[0], info.bg[1]);
  /* 무대 바닥 */
  var ground = cyl(stageGroup, 4.6, 4.8, 0.22, 0, -0.11, 0, info.ground, 40);
  ground.receiveShadow = true;
  var trim = new THREE.Mesh(
    new THREE.TorusGeometry(4.62, 0.05, 8, 48),
    shinyMat(0xffd23e, 0.3, 0.8),
  );
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.01;
  stageGroup.add(trim);
  /* 빛 번짐 + 금가루 (나열 페이지와 동일) */
  sparks = sparks.concat(addAssetGlow(stageGroup, tier));
  if (tier === 4) {
    /* 요트 물결 */
    for (var wv = 0; wv < 7; wv++) {
      sph(
        stageGroup, 0.34,
        -3.4 + wv * 1.1, 0.02, 1.7 + (wv % 2) * 0.7,
        0xd6f0ff, 1.5, 0.32, 0.8,
      );
    }
  }
  if (tier >= 0) {
    var asset = buildAsset(tier);
    /* 상점 미리보기(캐릭터 없음)는 자산을 가운데에, 랭킹 장면은
       사장님이 설 자리를 비워 오른쪽에 둔다. */
    asset.position.set(
      includeOwner === false ? 0 : tier >= 6 ? 0.7 : 0.55,
      0,
      -0.55,
    );
    if (tier === 0) asset.position.y = 0.02;
    stageGroup.add(asset);
  }
  if (includeOwner !== false) {
    /* 자산 앞에 서 있는 사장님 (마이페이지·다른 사람 프로필 장면, 마스코트 옷 착용 반영) */
    var owner = makeCharacter({
      role: "owner",
      gender: gender === "male" ? "male" : "female",
      hair: gender === "male" ? 0x3a2417 : 0x4a2c18,
      skin: 0xffd9b3,
      pants: 0x3a4a6b,
      shoes: 0xffffff,
      costume: costumeId || "",
      sunglasses: tier >= 3,
      crown: tier >= 6,
    });
    /* 자산 쪽으로 조금 옮겨 한 컷처럼 보이게 하고, 카메라 정면에서
       살짝 오른쪽으로 틀어 자연스러운 3/4 느낌을 준다
       (자산 없음 단계는 사장님만 가운데). */
    owner.group.position.set(tier < 0 ? -1.7 : -1.85, 0, 1.45);
    owner.group.rotation.y = tier < 0 ? 0.42 : 0.8;
    costumeSparks = owner.costumeSparks || [];
    owner.armL.rotation.z = 0.55; /* 팔짱 느낌으로 살짝 벌림 */
    owner.armR.rotation.z = -0.55;
    stageGroup.add(owner.group);
  }
  /* 반짝이: 단계가 오를수록 많아진다 */
  var n = 6 + Math.max(0, tier) * 5;
  for (var i = 0; i < n; i++) {
    var sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sparkTexture(),
        transparent: true,
        depthWrite: false,
      }),
    );
    var sc = 0.16 + Math.random() * 0.24;
    sp.scale.set(sc, sc, 1);
    sp.position.set(
      -3.6 + Math.random() * 7.4,
      0.5 + Math.random() * (tier >= 6 ? 5.2 : 2.8),
      -1.4 + Math.random() * 2.6,
    );
    sp.userData.baseY = sp.position.y;
    sp.userData.ph = Math.random() * 6.28;
    stageGroup.add(sp);
    sparks.push(sp);
  }
  /* 단계별 프레이밍: 모바일에서도 사장님 얼굴·옷과 자산 형태가 또렷하게
     읽히도록 카메라를 가깝게 잡는다. 무대 바닥 원판은 화면 밖으로
     살짝 나가도 되지만, 자산 양쪽 끝과 사장님 머리·발은 잘리지 않는
     선에서 맞췄다. 상점 미리보기(캐릭터 없음)는 자산만 가운데라
     한 단계 더 가깝게 잡는다. 건물주(6)는 왕관 장식까지 들어오게
     lookY를 높였다. */
  var framing = includeOwner === false
    ? [
        { dist: 5.0, camY: 1.9, lookY: 0.85, targetX: 0 },    /* 자전거 */
        { dist: 5.6, camY: 2.0, lookY: 0.9, targetX: 0 },     /* 경차 */
        { dist: 6.3, camY: 2.0, lookY: 0.9, targetX: 0 },     /* 외제차 */
        { dist: 6.3, camY: 2.0, lookY: 0.9, targetX: 0 },     /* 스포츠카 */
        { dist: 7.9, camY: 2.2, lookY: 1.05, targetX: 0 },    /* 요트 */
        { dist: 7.7, camY: 2.3, lookY: 1.1, targetX: 0 },     /* 경비행기 (회전 시 날개) */
        { dist: 10.8, camY: 4.2, lookY: 2.8, targetX: 0.2 },  /* 건물주 */
      ]
    : [
        { dist: 6.4, camY: 2.0, lookY: 0.95, targetX: -0.25 }, /* 자전거 */
        { dist: 6.3, camY: 2.0, lookY: 0.95, targetX: -0.25 }, /* 경차 */
        { dist: 6.5, camY: 2.0, lookY: 0.95, targetX: -0.1 },  /* 외제차 */
        { dist: 6.5, camY: 2.0, lookY: 0.95, targetX: -0.1 },  /* 스포츠카 */
        { dist: 7.7, camY: 2.3, lookY: 1.1, targetX: 0.25 },   /* 요트 */
        { dist: 7.5, camY: 2.4, lookY: 1.15, targetX: 0.2 },   /* 경비행기 */
        { dist: 10.1, camY: 4.1, lookY: 2.7, targetX: 0.25 },  /* 건물주 */
      ];
  var fr = tier < 0
    ? { dist: 5.2, camY: 1.9, lookY: 0.95, targetX: -1.7 } /* 자산 없음: 사장님만 */
    : framing[Math.min(tier, framing.length - 1)];
  return {
    group: stageGroup,
    sparks: sparks,
    costumeSparks: costumeSparks,
    background: background,
    camDist: fr.dist,
    camY: fr.camY,
    lookY: fr.lookY,
    targetX: fr.targetX,
  };
}
function animateAssetSparks(sparks, t) {
  sparks.forEach(function (sp) {
    sp.position.y = sp.userData.baseY + Math.sin(t * 2.2 + sp.userData.ph) * 0.12;
    var tw = 0.65 + Math.abs(Math.sin(t * 2.6 + sp.userData.ph)) * 0.55;
    sp.material.opacity = tw;
    sp.material.rotation = Math.sin(t * 1.8 + sp.userData.ph) * 0.5;
  });
}
/* 자산 장면 하나: 캔버스 + 전용 씬. set(단계, 성별)으로 다시 그린다. */
function makeAssetScene(canvas) {
  /* 사진 저장을 위해 렌더링한 프레임을 캔버스에서 읽을 수 있게 버퍼를 보존한다. */
  var renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  if ("outputColorSpace" in renderer && THREE.SRGBColorSpace)
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  var scene2 = new THREE.Scene();
  var cam = new THREE.PerspectiveCamera(38, 1.6, 0.1, 60);
  scene2.add(new THREE.HemisphereLight(0xfff6e0, 0x8ab8d9, 1.45));
  var sun2 = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun2.position.set(5, 9, 7);
  sun2.castShadow = true;
  sun2.shadow.mapSize.set(1024, 1024);
  sun2.shadow.camera.left = -7;
  sun2.shadow.camera.right = 7;
  sun2.shadow.camera.top = 8;
  sun2.shadow.camera.bottom = -3;
  scene2.add(sun2);
  var fill2 = new THREE.DirectionalLight(0xdceeff, 1.0);
  fill2.position.set(-6, 4, -5);
  scene2.add(fill2);
  scene2.add(new THREE.AmbientLight(0xffffff, 0.35));
  var stage = null;
  var curTier = -99,
    curGender = "",
    curCostume = null;
  function set(tier, gender, costumeId) {
    costumeId = costumeId || "";
    if (tier === curTier && gender === curGender && costumeId === curCostume && stage) return;
    curTier = tier;
    curGender = gender;
    curCostume = costumeId;
    if (stage) {
      scene2.remove(stage.group);
      stage.group.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
      });
    }
    stage = buildAssetStage(tier, gender, true, costumeId);
    scene2.add(stage.group);
    scene2.background = stage.background;
    cam.position.set(stage.targetX + stage.camDist * 0.3, stage.camY, stage.camDist * 0.95);
    cam.lookAt(stage.targetX, stage.lookY, 0);
  }
  function render(t) {
    var w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    var pixelRatio = renderer.getPixelRatio();
    if (
      canvas.width !== Math.round(w * pixelRatio) ||
      canvas.height !== Math.round(h * pixelRatio)
    ) {
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    if (stage) {
      /* 모바일처럼 가로 비율이 좁아지면 카메라를 조금 뒤로 빼
         사장님과 자산 양쪽이 장면 밖으로 잘리지 않게 한다. */
      var aspect = w / h;
      /* 기본 프레이밍(가로세로 8:5=1.6)에서는 확대한 그대로 두고,
         그보다 좁아질 때만 조금 뒤로 빼 양쪽 끝이 잘리지 않게 한다. */
      var fitScale = aspect >= 1.55 ? 1 : Math.min(1.18, 1.55 / Math.max(aspect, 0.8));
      cam.position.set(stage.targetX + stage.camDist * fitScale * 0.3, stage.camY, stage.camDist * fitScale * 0.95);
      cam.lookAt(stage.targetX, stage.lookY, 0);
      animateAssetSparks(stage.sparks, t);
      animateCostumeSparkles(stage.costumeSparks, t);
      stage.group.rotation.y = Math.sin(t * 0.35) * 0.07;
    }
    renderer.render(scene2, cam);
  }
  return { set: set, render: render };
}

/* ============================================================ 자동저장 */
/* v4: 가게별 진행 상태를 테마 id로 구분해 JSON 한 덩어리로 저장한다.
   테마가 늘어도 저장 구조는 그대로다.
   v1~v3 저장분은 버거 가게 진행 상황으로 이어받는다. */
var SAVE_VERSION = 4; /* 저장 키와 읽고 쓰기는 데이터 계층(store.js)이 맡는다 */
var saveResetting = false;
var restoredFromSave = false;
/* 현재 가게의 라이브 상태(G)를 저장용 객체로 스냅샷한다.
   테이블에 쌓인 돈·직원이 나르는 돈·날아오는 돈까지 합쳐 유실을 막는다. */
function snapshotCurrentShop() {
  var money = G.money + G.pendingMoney;
  G.tables.forEach(function (t) {
    t.moneyValues.forEach(function (v) {
      money += v;
    });
  });
  G.employees.forEach(function (emp) {
    money += emp.moneyValue + emp.moneyIncomingValue;
  });
  /* 배달 보상 돈 더미도 테이블 돈처럼 합산해 유실을 막는다 */
  if (deliveryState.pile)
    deliveryState.pile.values.forEach(function (v) {
      money += v;
    });
  var padPaid = {};
  G.pads.forEach(function (pad) {
    padPaid[pad.id] = pad.paid;
  });
  var prev = SHOPS[G.themeId];
  return {
    money: Math.floor(money),
    level: G.level,
    menuTier: G.menuTier,
    expansion: G.expansion,
    capLv: G.capLv,
    speedLv: G.speedLv,
    employees: G.employees.length,
    unlockedCount: tableCount(),
    padPaid: padPaid,
    pendingPassive: prev ? prev.pendingPassive : 0,
  };
}
function collectSaveData() {
  SHOPS[G.themeId] = snapshotCurrentShop();
  return {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    currentShop: G.themeId,
    shops: SHOPS,
    unlockedShops: UNLOCKED_SHOPS, /* 한 번 연 지점은 다시 잠기지 않음 */
    /* 누적 기록도 함께 저장해 다른 기기에서 이어받을 때 쓴다.
       옛 저장분에는 없어도 loadSave가 무시하므로 호환된다. */
    profileStats: {
      totalSales: profile.totalSales,
      totalServed: profile.totalServed,
      bestLevel: profile.bestLevel,
    },
  };
}
function saveGame() {
  if (saveResetting || !G.started) return;
  saveProfile();
  DataStore.setRankingMeta({ shopsOpened: openedShopCount() });
  DataStore.saveSaveData(collectSaveData());
}
function clearSave() {
  saveResetting = true; /* 초기화 후 새로고침 때 옛 상태가 다시 저장되지 않게 */
  return DataStore.clearSaveData(); /* 서버 saves 삭제까지 기다릴 수 있게 */
}
function validSaveInt(v, min, max) {
  return typeof v === "number" && isFinite(v)
    ? clamp(Math.floor(v), min, max)
    : null;
}
/* 가게 상태 하나를 검증·정규화한다. 깨졌으면 null */
function normalizeShopState(data) {
  if (!data || typeof data !== "object") return null;
  var norm = {
    money: validSaveInt(data.money, 0, 9000000000000000),
    level: validSaveInt(data.level, 1, 9999),
    menuTier: validSaveInt(data.menuTier, 0, 120),
    expansion: validSaveInt(data.expansion, 0, 40),
    capLv: validSaveInt(data.capLv, 0, 300),
    speedLv: validSaveInt(data.speedLv, 0, BALANCE.upgradeCaps.speedMax),
    employees: validSaveInt(data.employees, 0, 100),
  };
  for (var k in norm) {
    if (norm[k] === null) return null;
  }
  /* 테이블 개수: v4는 unlockedCount, 옛 저장분은 테이블 id 목록에서 센다 */
  var unlockedCount = validSaveInt(data.unlockedCount, 2, 200);
  if (unlockedCount === null) {
    unlockedCount = 2;
    if (Array.isArray(data.tablesUnlocked)) {
      var seen = {},
        cnt = 0;
      data.tablesUnlocked.forEach(function (id) {
        if (typeof id === "string" && !seen[id]) {
          seen[id] = true;
          cnt++;
        }
      });
      if (cnt > 2) unlockedCount = cnt;
    }
  }
  norm.unlockedCount = clamp(
    unlockedCount,
    2,
    BALANCE.upgradeCaps.tableBase +
      norm.expansion * BALANCE.upgradeCaps.tablePerExpansion,
  );
  norm.employees = Math.min(
    norm.employees,
    BALANCE.upgradeCaps.employeeBase +
      norm.expansion * BALANCE.upgradeCaps.employeePerExpansion,
  );
  norm.padPaid = {};
  if (data.padPaid && typeof data.padPaid === "object") {
    ["employee", "menu", "expand", "cap", "speed", "table"].forEach(
      function (id) {
        var v = validSaveInt(data.padPaid[id], 0, 9000000000000000);
        norm.padPaid[id] = v === null ? 0 : v;
      },
    );
  }
  norm.pendingPassive =
    typeof data.pendingPassive === "number" &&
    isFinite(data.pendingPassive) &&
    data.pendingPassive > 0
      ? Math.min(data.pendingPassive, 9000000000000000)
      : 0;
  return norm;
}
/* 옛 버전(v1~v3) 저장분을 버거 가게 상태로 변환한다 */
function legacyToBurgerState(data) {
  var norm = normalizeShopState(data);
  if (!norm) return null;
  if (data.version === 1) {
    var unlockedCount = 2 + 2 * norm.expansion;
    if (Array.isArray(data.tables)) {
      if (data.tables[2]) unlockedCount++;
      if (data.tables[3]) unlockedCount++;
    }
    norm.unlockedCount = clamp(
    unlockedCount,
    2,
    BALANCE.upgradeCaps.tableBase +
      norm.expansion * BALANCE.upgradeCaps.tablePerExpansion,
  );
  } else if (data.version === 2 && typeof data.history === "string") {
    norm.expansion = data.history.replace(/[^ES]/g, "").slice(0, 40).length;
    norm.unlockedCount = clamp(norm.unlockedCount, 2, 4 + norm.expansion * 2);
    norm.employees = Math.min(
    norm.employees,
    BALANCE.upgradeCaps.employeeBase +
      norm.expansion * BALANCE.upgradeCaps.employeePerExpansion,
  );
  }
  return norm;
}
/* 옛 저장분 마이그레이션: 예전 해금 규칙(앞 지점 확장 4차)으로
   정상 해금했던 지점은 새 조건과 무관하게 열린 상태로 기록한다.
   DEV 임시 해제로만 들어간 지점(예전 규칙도 못 채운 진행분)은
   기록하지 않아 잠긴 채 데이터만 보존된다. */
function migrateUnlockedShops(shops, savedUnlocked) {
  var unlocked = { burger: true };
  if (savedUnlocked && typeof savedUnlocked === "object") {
    THEMES.forEach(function (theme) {
      if (savedUnlocked[theme.id]) unlocked[theme.id] = true;
    });
    return unlocked;
  }
  for (var i = 1; i < THEMES.length; i++) {
    var prev = THEMES[i - 1];
    var prevState = shops[prev.id];
    if (
      unlocked[prev.id] &&
      prevState &&
      prevState.expansion >= 4 &&
      shops[THEMES[i].id]
    )
      unlocked[THEMES[i].id] = true;
    else if (unlocked[prev.id] && prevState && prevState.expansion >= 4)
      unlocked[THEMES[i].id] = true; /* 열렸지만 아직 안 들어간 지점 */
  }
  return unlocked;
}
function loadSave() {
  var raw = DataStore.loadSaveRaw();
  if (!raw) return null;
  var data = null;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    data = null;
  }
  if (!data || typeof data !== "object") {
    DataStore.removeSaveData(); /* 깨진 저장분 정리 */
    return null;
  }
  if (data.version === 1 || data.version === 2 || data.version === 3) {
    var burger = legacyToBurgerState(data);
    if (!burger) {
      DataStore.removeSaveData(); /* 깨진 저장분 정리 */
      return null;
    }
    return { currentShop: "burger", shops: { burger: burger }, unlockedShops: { burger: true } };
  }
  if (
    data.version === SAVE_VERSION &&
    data.shops &&
    typeof data.shops === "object"
  ) {
    var shops = {};
    THEMES.forEach(function (theme) {
      var st = normalizeShopState(data.shops[theme.id]);
      if (st) shops[theme.id] = st;
    });
    if (!Object.keys(shops).length) {
      DataStore.removeSaveData(); /* 깨진 저장분 정리 */
      return null;
    }
    var current =
      typeof data.currentShop === "string" && shops[data.currentShop]
        ? data.currentShop
        : Object.keys(shops)[0];
    return {
      currentShop: current,
      shops: shops,
      unlockedShops: migrateUnlockedShops(shops, data.unlockedShops),
    };
  }
  DataStore.removeSaveData(); /* 깨진 저장분 정리 */
  return null;
}

/* 테마에 맞춰 HUD·시작 화면·하늘색을 바꾼다 */
function applyThemeUI() {
  var theme = G.theme;
  scene.background.set(theme.colors.sky);
  scene.fog.color.set(theme.colors.sky);
  document.body.style.background = hexCss(theme.colors.sky);
  document.getElementById("carryBurgerIco").style.display =
    theme.stackShape === "burger" ? "" : "none";
  document.getElementById("carryPizzaIco").style.display =
    theme.stackShape === "pizzaBox" ? "" : "none";
  document.getElementById("carryDonutIco").style.display =
    theme.stackShape === "donut" ? "" : "none";
  document.getElementById("carrySushiIco").style.display =
    theme.stackShape === "sushiTray" ? "" : "none";
  document.getElementById("carryRamenIco").style.display =
    theme.stackShape === "ramenBowl" ? "" : "none";
  document.getElementById("carryCakeIco").style.display =
    theme.stackShape === "cakePlate" ? "" : "none";
  document.getElementById("carryIcecreamIco").style.display =
    theme.stackShape === "iceCreamCone" ? "" : "none";
  document.getElementById("carryBungeoppangIco").style.display =
    theme.stackShape === "bungeoppang" ? "" : "none";
  G.objective = ""; /* 가이드 문구를 새 테마로 다시 쓰게 한다 */
}
/* 가게 상태 하나를 월드로 펼친다 (첫 로드와 가게 전환 공용) */
function applyShopState(theme, state) {
  G.applied = true;
  G.theme = theme;
  G.themeId = theme.id;
  G.money = state.money;
  G.level = state.level;
  profile.bestLevel = Math.max(profile.bestLevel, state.level);
  G.menuTier = state.menuTier;
  G.expansion = state.expansion;
  G.zoomExp = state.expansion;
  G.capLv = state.capLv;
  G.carryCap = 5 + state.capLv * 3;
  G.speedLv = state.speedLv;
  recalcPrice();
  resetWorld();
  applyThemeUI();
  /* 사장 스택도 새 테마 음식으로 다시 쌓는다 */
  playerChar.group.remove(player.stack.group);
  player.stack = makeStack(playerChar.group, Math.max(12, G.carryCap), {
    char: playerChar,
  });
  player.stack.ensure(G.carryCap);
  /* 테마별 컴패니언 음료 (탑 옆 고정 컵) */
  if (player.companionCup) { playerChar.group.remove(player.companionCup); player.companionCup = null; }
  if (theme.sideItem) {
    player.companionCup = makeCompanionDrink(theme.sideItem);
    player.companionCup.position.set(0.52, 1.88, 0.1);
    playerChar.group.add(player.companionCup);
  }
  player.vx = 0;
  player.vz = 0;
  player.tapTarget = null;
  playerChar.group.position.set(-0.9, 0, 0.3);
  playerChar.facing = Math.PI;
  /* 월드 구성 */
  buildEnvironment();
  buildKitchen();
  buildSideStation();
  for (var ti = 0; ti < 4; ti++) {
    var tslot = tableSlot(ti);
    buildTable(tslot.id, tslot.x, tslot.z, ti < 2);
  }
  buildPads();
  buildGuide();
  initFlyPool();
  /* 매장 확장 단계 복원 (애니메이션 없이 정사각형 바닥으로) */
  setStoreSize(G.expansion);
  updateShadowFog();
  restoreUnlockedCount = state.unlockedCount;
  for (var lv = 1; lv <= G.expansion; lv++) finishExpansion(lv, true);
  restoreUnlockedCount = 2;
  G.tables.slice(0, 4).forEach(function (t, idx) {
    if (idx < state.unlockedCount && !t.unlocked) {
      unlockTable(t);
      t.popT = 0;
    }
  });
  if (G.menuTier >= 1 && sideStation) unghost(sideStation.saved);
  refreshMenuBoard();
  for (var ei = 0; ei < state.employees; ei++) hireEmployee(true);
  /* 패드 단계·부분 결제 복원 */
  var padLevels = {
    employee: state.employees,
    menu: G.menuTier,
    expand: G.expansion,
    cap: G.capLv,
    speed: G.speedLv,
    table: Math.max(0, tableCount() - 2),
  };
  G.pads.forEach(function (pad) {
    pad.level = padLevels[pad.id] || 0;
    var cost = padCost(pad);
    var paid = (state.padPaid && state.padPaid[pad.id]) || 0;
    /* 가격표가 바뀌어 이미 낸 돈이 새 가격을 넘으면 차액을 돌려준다 */
    if (cost === null) {
      G.money += paid;
      pad.paid = 0;
    } else if (paid >= cost) {
      G.money += paid - (cost - 1);
      pad.paid = cost - 1;
    } else pad.paid = paid;
  });
  refreshAllPads();
  G.pads.forEach(updatePadFill);
  refreshSignTexture(); /* 직원·테이블 복원 후 별 단계로 황금 간판 판정 */
  updateHUD(false);
  updateShopBadge();
  resize();
  var center = storeCenter();
  camTarget.set(center.x, 0, center.z);
  placeCamera();
}
/* 다른 가게로 이동한다. 쌓인 자동 수익은 도착한 가게 돈에 합쳐진다 */
function switchShop(themeId) {
  if (themeId === G.themeId) return;
  var theme = themeById(themeId);
  if (!isThemeUnlocked(theme)) return;
  SHOPS[G.themeId] = snapshotCurrentShop();
  var firstOpen = !SHOPS[themeId];
  if (firstOpen) SHOPS[themeId] = freshShopState(theme);
  var state = SHOPS[themeId];
  var claimed = Math.floor(state.pendingPassive || 0);
  if (claimed > 0) {
    state.money += claimed;
    state.pendingPassive = 0;
  }
  applyShopState(theme, state);
  setMusicTheme(theme.id); /* 테마별 배경음악으로 크로스페이드 */
  /* 시작 전 연출용 손님 */
  if (G.tables[0]) spawnCustomer(G.tables[0]);
  if (G.tables[1]) G.tables[1].spawnDelay = 2.5;
  ensureAudio();
  if (firstOpen) {
    playSound("unlock");
    confettiBurst(playerPos(), 90);
    toast(
      theme.name + " 오픈!",
      "주방에서 " + theme.foodName + "를 받아보세요",
    );
  } else if (claimed > 0) {
    playSound("coin");
    confettiBurst(playerPos(), 50);
    toast(
      theme.name + "에 왔어요",
      "자동 수익 +" + fmtNum(claimed) + " 받았어요",
    );
  } else {
    playSound("pop");
    toast(
      theme.name + "에 왔어요",
      "Lv." + G.level + " · 보유 " + fmtNum(G.money),
    );
  }
  saveGame();
}
/* 다른 가게에서 플레이하는 동안 열어둔 가게가 자동으로 돈을 번다.
   물리 dt(0.033초 제한)와 분리된 실제 경과 시간으로 적립해
   저사양 기기에서도 수익이 줄지 않는다. 백그라운드 시간은 제외한다. */
function tickPassiveIncome(realDt) {
  if (document.visibilityState === "hidden") return;
  if (!(realDt > 0)) return;
  /* 탭 전환 등으로 길게 벌어진 간격은 백그라운드로 보고 버린다 */
  var dt = Math.min(realDt, 5);
  THEMES.forEach(function (theme) {
    if (theme.id === G.themeId) return; /* 직접 플레이 매장 중복 지급 금지 */
    var state = SHOPS[theme.id];
    if (!state) return;
    if (!isThemeUnlocked(theme)) return; /* 잠긴 가게는 자동 수익 없음 */
    state.pendingPassive =
      (state.pendingPassive || 0) + (passiveRatePerMin(theme, state) / 60) * dt;
  });
}
function updateShopBadge() {
  var dot = document.getElementById("shopNewDot");
  if (!dot) return;
  var hasNew = THEMES.some(function (theme) {
    return theme.id !== G.themeId && !SHOPS[theme.id] && isThemeUnlocked(theme);
  });
  dot.classList.toggle("hidden", !hasNew);
}

/* ============================================================ 월드 구성 */
initConfetti();
initHearts();
loadProfile();
applyShadowSetting(); /* 저장된 그림자 설정 반영 (월드 구성 전이라 이후 재질도 이 값을 따른다) */
var savedData = loadSave();
if (savedData) {
  restoredFromSave = true;
  SHOPS = savedData.shops;
  UNLOCKED_SHOPS = savedData.unlockedShops || { burger: true };
  /* 저장된 현재 가게가 해금 조건 미달성이면(테스트 진행분 등) 버거 가게에서 시작한다.
     잠긴 가게 진행 데이터는 SHOPS에 그대로 보존되어 조건 달성 시 이어진다. */
  var startShopId = isThemeUnlocked(themeById(savedData.currentShop))
    ? savedData.currentShop
    : "burger";
  if (!SHOPS[startShopId]) SHOPS[startShopId] = freshShopState(themeById(startShopId));
  /* 랭킹 기록이 없던 기존 저장분은 현재 레벨/보유 돈부터 기록을 시작한다 */
  var curState = SHOPS[startShopId];
  if (profile.totalSales === 0) profile.totalSales = curState.money;
  applyShopState(themeById(startShopId), curState);
  document.getElementById("startBtn").textContent = "이어서 하기";
  document.getElementById("startSub").textContent =
    G.theme.name + " Lv." + G.level + " · 저장된 가게에서 이어서 플레이해요!";
} else {
  SHOPS = { burger: freshShopState(THEMES[0]) };
  applyShopState(THEMES[0], SHOPS.burger);
}

/* 시작 전에도 손님 한 명 입장 연출 */
spawnCustomer(G.tables[0]);
G.tables[1].spawnDelay = 2.5;

/* ============================================================ UI 버튼 */
/* 배경음악(음표)과 효과음(스피커) 버튼을 따로 둔다. 상태는 profile에 저장 */
var musicBtn = document.getElementById("musicBtn");
var soundBtn = document.getElementById("soundBtn");
function musicIcon() {
  musicBtn.innerHTML = profile.musicOn
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/><path d="m3 3 18 18"/></svg>';
  musicBtn.classList.toggle("off", !profile.musicOn);
  musicBtn.setAttribute("aria-pressed", profile.musicOn ? "true" : "false");
  syncToggle("setMusicToggle", profile.musicOn);
}
function soundIcon() {
  soundBtn.innerHTML = !profile.sfxOn
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none"/><path d="m16 9 5 6M21 9l-5 6"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.4 5.6a9 9 0 0 1 0 12.8"/></svg>';
  soundBtn.classList.toggle("off", !profile.sfxOn);
  soundBtn.setAttribute("aria-pressed", profile.sfxOn ? "true" : "false");
  syncToggle("setSfxToggle", profile.sfxOn);
}
/* 설정 팝업 토글 스위치 상태 동기화 (HUD 버튼과 같은 profile 값을 본다) */
function syncToggle(id, on) {
  var el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle("on", !!on);
  el.setAttribute("aria-checked", on ? "true" : "false");
}
/* 그림자 켜기·끄기: 끄면 그림자 맵 렌더링 자체를 꺼서 저사양 기기 부담을 줄인다.
   런타임에 shadowMap.enabled를 바꾸면 이미 컴파일된 재질이 옛 설정을 쓰므로
   장면 안 모든 재질에 needsUpdate를 줘서 다시 컴파일하게 한다. */
function applyShadowSetting() {
  var on = profile.shadowOn === true;
  renderer.shadowMap.enabled = on;
  sun.castShadow = on;
  scene.traverse(function (o) {
    if (!o.material) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(
      function (m) {
        m.needsUpdate = true;
      },
    );
  });
  syncToggle("setShadowToggle", on);
}
function setShadowOn(on) {
  profile.shadowOn = !!on;
  applyShadowSetting();
  saveProfile();
}
/* 배경음악/효과음 켜기·끄기 공통 로직: HUD 버튼과 설정 토글이 함께 쓴다 */
function setMusicOn(on) {
  profile.musicOn = !!on;
  musicIcon();
  saveProfile();
  if (profile.musicOn) {
    if (G.started) startMusic();
  } else {
    stopMusic();
  }
}
function setSfxOn(on) {
  profile.sfxOn = !!on;
  soundIcon();
  saveProfile();
  if (profile.sfxOn) {
    ensureAudio();
    playSound("pop");
  }
}
musicIcon();
soundIcon();
musicBtn.addEventListener("click", function () {
  setMusicOn(!profile.musicOn);
});
soundBtn.addEventListener("click", function () {
  setSfxOn(!profile.sfxOn);
});
var resetOverlay = document.getElementById("resetOverlay");
document.getElementById("resetBtn").addEventListener("click", function () {
  resetOverlay.classList.remove("hidden");
});
document.getElementById("resetCancel").addEventListener("click", function () {
  resetOverlay.classList.add("hidden");
});
document.getElementById("resetConfirm").addEventListener("click", function () {
  /* 연동 상태면 서버 저장분 삭제가 끝난 뒤 새로고침해야
     옛 기록이 다시 살아나지 않는다 */
  clearSave().then(function () {
    window.location.reload();
  });
});
/* 설정 팝업 (오른쪽 아래 톱니 버튼). 소리 토글은 HUD 버튼과 같은
   profile.musicOn/sfxOn을 쓰고, 진동은 profile.vibrateOn,
   그림자는 profile.shadowOn에 저장한다. */
var settingsOverlay = document.getElementById("settingsOverlay");
var setNickInput = document.getElementById("setNickInput");
function syncSettings() {
  syncToggle("setMusicToggle", profile.musicOn);
  syncToggle("setSfxToggle", profile.sfxOn);
  syncToggle("setVibrateToggle", profile.vibrateOn);
  syncToggle("setShadowToggle", profile.shadowOn);
  setNickInput.value = profile.nickname;
  syncNicknameHint();
  hideSettingsNickNotice();
  syncAccountRow();
}
/* 닉네임 다음 변경 가능 시점 표시 (주 1회 제한) */
function syncNicknameHint() {
  var hint = document.getElementById("setNickHint");
  if (!hint) return;
  var nextAt = nicknameNextChangeAt();
  if (nextAt > Date.now()) {
    var d = new Date(nextAt);
    hint.textContent =
      "다음 변경 가능: " +
      d.getFullYear() +
      "년 " +
      (d.getMonth() + 1) +
      "월 " +
      d.getDate() +
      "일 (" +
      nicknameCooldownDaysLeft() +
      "일 뒤) · 주 1회 변경";
  } else {
    hint.textContent = "랭킹에 보이는 사장님 이름 · 주 1회 변경 가능";
  }
}
function showSettingsNickNotice(message) {
  var el = document.getElementById("setNickNotice");
  el.textContent = message;
  el.classList.remove("hidden");
}
function hideSettingsNickNotice() {
  var el = document.getElementById("setNickNotice");
  if (!el) return;
  el.textContent = "";
  el.classList.add("hidden");
}
/* 계정 표시: 게스트면 구글 메인·이메일 보조 연동 버튼,
   연동되면 이메일 표시 + 로그아웃 버튼. 값은 데이터 계층이 준다. */
function accountProviderLabel(provider) {
  if (provider === "google") return "구글 연동 완료";
  if (provider === "email") return "이메일 연동 완료";
  return "계정 연동 완료";
}
function syncAccountRow() {
  var account = DataStore.getAccountState();
  var statusEl = document.getElementById("setAccountStatus");
  var googleBtn = document.getElementById("setGoogleLinkBtn");
  var emailBtn = document.getElementById("setEmailLinkBtn");
  var startNoticeEl = document.getElementById("startGuestNotice");
  var startGoogleBtn = document.getElementById("startGoogleLinkBtn");
  var startEmailBtn = document.getElementById("startEmailLinkBtn");
  if (account.mode === "linked") {
    statusEl.textContent =
      (account.email ? account.email + "\n" : "") +
      accountProviderLabel(account.provider);
    googleBtn.textContent = "로그아웃";
    googleBtn.disabled = false;
    if (emailBtn) emailBtn.classList.add("hidden");
    startNoticeEl.textContent = account.email
      ? account.email + " 계정으로 연동됐어요."
      : "계정으로 연동됐어요.";
    if (startGoogleBtn) {
      var startGoogleLabel = startGoogleBtn.querySelector("span:last-child");
      if (startGoogleLabel) startGoogleLabel.textContent = "연동 완료";
      startGoogleBtn.disabled = true;
    }
    if (startEmailBtn) startEmailBtn.classList.add("hidden");
  } else if (account.mode === "anon") {
    statusEl.textContent =
      "랭킹에 올라가 있어요\n브라우저 초기화 시 기록이 사라질 수 있어요. 계정 연동을 추천해요.";
    googleBtn.textContent = "구글로 연동하기";
    googleBtn.disabled = false;
    if (emailBtn) {
      emailBtn.textContent = "이메일로 연동하기";
      emailBtn.classList.remove("hidden");
    }
    startNoticeEl.textContent =
      "랭킹에 올라가 있어요. 계정 연동 없이는 브라우저 데이터를 초기화하면 기록이 사라질 수 있어요.";
    if (startGoogleBtn) {
      var anonGoogleLabel = startGoogleBtn.querySelector("span:last-child");
      if (anonGoogleLabel) anonGoogleLabel.textContent = "구글로 연동하기";
      startGoogleBtn.disabled = false;
    }
    if (startEmailBtn) startEmailBtn.classList.remove("hidden");
  } else {
    statusEl.textContent =
      "지금은 게스트예요\n연동하지 않으면 이 브라우저에만 저장돼요";
    googleBtn.textContent = "구글로 연동하기";
    googleBtn.disabled = false;
    if (emailBtn) {
      emailBtn.textContent = "이메일로 연동하기";
      emailBtn.classList.remove("hidden");
    }
    startNoticeEl.textContent =
      "지금은 게스트예요. 랭킹 등록과 다른 기기 이어하기는 연동이 " +
      "필요하고, 연동하지 않으면 이 브라우저에만 저장돼요.";
    if (startGoogleBtn) {
      var guestGoogleLabel = startGoogleBtn.querySelector("span:last-child");
      if (guestGoogleLabel) guestGoogleLabel.textContent = "구글로 연동하기";
      startGoogleBtn.disabled = false;
    }
    if (startEmailBtn) startEmailBtn.classList.remove("hidden");
  }
  /* 랭킹 팝업 게스트 안내도 같은 기준으로 켜고 끈다 */
  if (typeof syncGuestRankNotice === "function") syncGuestRankNotice();
}
/* 로그인 화면으로 이동하거나 인증 메일을 보내기 직전에 현재
   게스트 기록을 이 브라우저에 확정 저장한다. 자동저장 간격 안에
   있던 최신 진행분도 연동 병합 대상에 들어가게 하기 위함이다.
   아직 게임을 시작하지 않았다면 기존 저장분은 건드리지 않고
   프로필만 저장한다. */
function preserveLocalRecordBeforeLink() {
  if (G.started) {
    saveGame();
  } else {
    saveProfile();
    DataStore.setRankingMeta({ shopsOpened: openedShopCount() });
  }
}
syncAccountRow();

/* ── Supabase 로그인 병합 ──────────────────────────────────
   로컬 ownerUserId 소유 표시를 먼저 본다.
   - 게스트/표시 없는 기존 기록: 처음 연동할 때만 서버 기록과
     병합한다. 서버에 저장이 없거나 비어 있으면 게스트 진행분을
     그대로 올린다.
   - 같은 계정 재로그인: 기존 진행도 병합을 유지한다. 양쪽 다
     있으면 진행도가 확실히 앞선 쪽을 쓰고, 비슷하면 savedAt이
     더 최신인 쪽을 쓴다(DataStore.planAccountMerge).
   - 다른 계정 소유 기록: 로컬을 병합·업로드하지 않고 현재
     계정의 서버 기록만 불러온다. 서버가 비어 있으면 새 게임이다.
   게스트/같은 계정 병합에서는 마스코트 옷·장식 구매 목록을
   합치고(union), 자산 단계와 누적 기록은 큰 값을 남긴다.
   병합이 끝나기 전에는 DataStore가 서버 업로드를 막아 두므로
   로컬 기록이 서버를 먼저 덮어쓰는 일이 없다. 서버 조회 자체가
   실패하면 병합을 마친 것으로 치지 않고 업로드를 계속 막은 채
   잠시 뒤 다시 시도한다(빈 로컬 기록이 서버를 덮는 것 방지). */
var mergeDoneForUser = null;
var mergeInFlight = false;
var mergeRetryTimer = null;
var pendingMergeAccount = null;
var mergeFailureNotifiedForUser = null;
function unionIds(a, b) {
  var out = [];
  (a || []).concat(b || []).forEach(function (id) {
    if (id && out.indexOf(id) < 0) out.push(id);
  });
  return out;
}
function parseLocalSave() {
  var raw = DataStore.loadSaveRaw();
  if (!raw) return null;
  try {
    var data = JSON.parse(raw);
    return data && typeof data === "object" ? data : null;
  } catch (e) {
    return null;
  }
}
/* 계정 소유 프로필만 기본값으로 되돌린다. 음악·효과음·진동·
   그림자·튜토리얼 같은 기기 설정은 계정 기록이 아니므로 유지한다. */
function resetAccountProfileState() {
  profile.nickname = "";
  profile.bestLevel = 1;
  profile.totalSales = 0;
  profile.totalServed = 0;
  profile.ownerGender = "female";
  profile.assetTier = -1;
  profile.ownedCostumes = [];
  profile.equippedCostume = "";
  profile.ownedDecorations = [];
  profile.equippedDecoration = "";
  profile.nicknameChangedAt = 0;
  if (typeof nickInput !== "undefined" && nickInput) nickInput.value = "";
  if (typeof setNickInput !== "undefined" && setNickInput)
    setNickInput.value = "";
}
function refreshAccountPresentation() {
  if (profile.nickname) nickInput.value = profile.nickname;
  syncGenderButtons();
  refreshPlayerAppearance(profile.ownerGender);
  buildStoreDecoration();
  setMusicTheme(G.themeId);
}
function applyFreshShopState() {
  SHOPS = { burger: freshShopState(THEMES[0]) };
  UNLOCKED_SHOPS = { burger: true };
  restoredFromSave = false;
  applyShopState(THEMES[0], SHOPS.burger);
  if (!G.started) {
    document.getElementById("startBtn").textContent = "가게 열기";
    document.getElementById("startSub").textContent =
      "쌓고, 서빙하고, 매장을 끝없이 키워요! 진행 상황은 자동 저장돼요.";
  }
  if (G.tables[0]) spawnCustomer(G.tables[0]);
  if (G.tables[1]) G.tables[1].spawnDelay = 2.5;
}
function applyServerShopState(serverSave) {
  DataStore.saveSaveData(serverSave);
  var parsed = loadSave();
  if (!parsed) return false;
  restoredFromSave = true;
  SHOPS = parsed.shops;
  UNLOCKED_SHOPS = parsed.unlockedShops || { burger: true };
  var startShopId = isThemeUnlocked(themeById(parsed.currentShop))
    ? parsed.currentShop
    : "burger";
  if (!SHOPS[startShopId])
    SHOPS[startShopId] = freshShopState(themeById(startShopId));
  applyShopState(themeById(startShopId), SHOPS[startShopId]);
  if (!G.started) {
    document.getElementById("startBtn").textContent = "이어서 하기";
    document.getElementById("startSub").textContent =
      G.theme.name + " Lv." + G.level + " · 저장된 가게에서 이어서 플레이해요!";
    spawnCustomer(G.tables[0]);
    if (G.tables[1]) G.tables[1].spawnDelay = 2.5;
  }
  return true;
}
/* 다른 계정 소유 로컬 기록은 절대 병합하지 않는다. 활성 로컬을
   비우고 현재 계정의 서버 프로필·저장만 적용하며, 서버 기록이
   없거나 깨졌으면 새 게임으로 시작한다. */
function applyOtherAccountServerData(res, accountId) {
  if (!DataStore.replaceLocalForAccount(accountId)) return false;
  resetAccountProfileState();
  var row = res.profileRow;
  var rank = res.rankingRow;
  var serverSave = res.saveData;
  var serverStats = (serverSave && serverSave.profileStats) || {};
  profile.totalSales =
    typeof serverStats.totalSales === "number"
      ? Math.max(0, Math.floor(serverStats.totalSales))
      : rank
        ? Math.max(0, Math.floor(rank.total_sales || 0))
        : 0;
  profile.bestLevel =
    typeof serverStats.bestLevel === "number"
      ? Math.max(1, Math.floor(serverStats.bestLevel))
      : rank
        ? Math.max(1, Math.floor(rank.best_level || 1))
        : 1;
  profile.totalServed =
    typeof serverStats.totalServed === "number"
      ? Math.max(0, Math.floor(serverStats.totalServed))
      : 0;
  if (row) {
    profile.nickname = row.nickname || "";
    profile.ownerGender = row.owner_gender === "male" ? "male" : "female";
    profile.assetTier =
      typeof row.asset_tier === "number" ? row.asset_tier : -1;
    profile.ownedCostumes = (row.owned_costumes || []).filter(function (id) {
      return costumeStyle(id);
    });
    profile.ownedDecorations = (row.owned_decorations || []).filter(
      function (id) { return decorationTheme(id); },
    );
    profile.equippedCostume =
      row.equipped_costume &&
      profile.ownedCostumes.indexOf(row.equipped_costume) >= 0
        ? row.equipped_costume
        : "";
    profile.equippedDecoration =
      row.equipped_decoration &&
      profile.ownedDecorations.indexOf(row.equipped_decoration) >= 0
        ? row.equipped_decoration
        : "";
    if (row.nickname_changed_at) {
      var changedAt = Date.parse(row.nickname_changed_at);
      if (isFinite(changedAt)) profile.nicknameChangedAt = changedAt;
    }
  }
  var appliedServer =
    serverSave &&
    DataStore.saveProgressScore(serverSave) !== null &&
    applyServerShopState(serverSave);
  if (!appliedServer) applyFreshShopState();
  refreshAccountPresentation();
  saveProfile();
  DataStore.setRankingMeta({ shopsOpened: openedShopCount() });
  DataStore.saveSaveData(collectSaveData());
  return true;
}
/* 명시적 로그아웃 뒤에는 이전 계정 화면 상태를 남기지 않고
   새 게스트로 시작한다. 계정 기록은 서버에 남아 있다. */
function resetToFreshGuestState() {
  resetAccountProfileState();
  applyFreshShopState();
  refreshAccountPresentation();
  saveProfile();
  if (G.started) saveGame();
  syncAccountRow();
}
async function mergeServerData(acct) {
  var accountId = acct && acct.userId;
  if (!accountId) return false;
  var res = await DataStore.fetchServerData();
  if (!res.ok) {
    /* 일시적 연결 문제일 수 있어 한 번만 다시 시도한다 */
    await new Promise(function (r) { setTimeout(r, 2000); });
    if (DataStore.getAccountState().userId !== accountId) return false;
    res = await DataStore.fetchServerData();
    if (!res.ok) return false; /* 조회 실패: 병합 미완료로 알린다 */
  }
  if (
    DataStore.getAccountState().userId !== accountId ||
    (res.userId && res.userId !== accountId)
  )
    return false;
  var row = res.profileRow;
  var rank = res.rankingRow;
  var serverSave = res.saveData;
  var localSave = parseLocalSave();
  var plan = DataStore.planAccountMerge(localSave, serverSave, accountId);
  if (plan.mode === "other-account")
    return applyOtherAccountServerData(res, accountId);
  /* 게스트 첫 연동 또는 같은 계정 재로그인만 로컬을 이 계정
     소유로 확정하고 기존 진행도 병합을 진행한다. */
  if (!DataStore.claimLocalForAccount(accountId)) return false;
  var useServer = plan.useServer;

  /* 누적 기록: 서버 저장분의 profileStats, 없으면 랭킹 행에서 */
  var serverStats = (serverSave && serverSave.profileStats) || {};
  var serverSales =
    typeof serverStats.totalSales === "number"
      ? serverStats.totalSales
      : rank
        ? rank.total_sales
        : 0;
  var serverBest =
    typeof serverStats.bestLevel === "number"
      ? serverStats.bestLevel
      : rank
        ? rank.best_level
        : 1;
  var serverServed =
    typeof serverStats.totalServed === "number" ? serverStats.totalServed : 0;
  profile.totalSales = Math.max(profile.totalSales, serverSales || 0);
  profile.bestLevel = Math.max(profile.bestLevel, serverBest || 1);
  profile.totalServed = Math.max(profile.totalServed, serverServed || 0);

  if (row) {
    profile.ownedCostumes = unionIds(
      profile.ownedCostumes,
      row.owned_costumes,
    ).filter(function (id) { return costumeStyle(id); });
    profile.ownedDecorations = unionIds(
      profile.ownedDecorations,
      row.owned_decorations,
    ).filter(function (id) { return decorationTheme(id); });
    if (typeof row.asset_tier === "number")
      profile.assetTier = Math.max(profile.assetTier, row.asset_tier);
    var serverNickname = row.nickname || "";
    var serverGender = row.owner_gender === "male" ? "male" : "female";
    if (useServer || !localSave) {
      /* 서버 기록이 기준: 닉네임·성별·착용 상태는 서버 쪽을 따른다 */
      if (serverNickname) profile.nickname = serverNickname;
      profile.ownerGender = serverGender;
      profile.equippedCostume =
        row.equipped_costume &&
        profile.ownedCostumes.indexOf(row.equipped_costume) >= 0
          ? row.equipped_costume
          : "";
      profile.equippedDecoration =
        row.equipped_decoration &&
        profile.ownedDecorations.indexOf(row.equipped_decoration) >= 0
          ? row.equipped_decoration
          : "";
      if (row.nickname_changed_at) {
        var changedAt = Date.parse(row.nickname_changed_at);
        if (isFinite(changedAt)) profile.nicknameChangedAt = changedAt;
      }
    } else if (!profile.nickname && serverNickname) {
      profile.nickname = serverNickname;
    }
  }

  if (useServer && !applyServerShopState(serverSave)) {
    /* 서버 기록이 검증에서 탈락하면 로컬 게스트/같은 계정 기록을
       되살린다. 위에서 로컬 저장칸을 서버 기록으로 덮어썼기 때문이다. */
    useServer = false;
    if (localSave) DataStore.saveSaveData(localSave);
  }

  /* 병합 결과를 로컬에 저장하고 화면에 반영한 뒤 서버로 올린다 */
  refreshAccountPresentation();
  saveProfile();
  DataStore.setRankingMeta({ shopsOpened: openedShopCount() });
  if (!useServer) DataStore.saveSaveData(collectSaveData());
  return true;
}
function handleAccountChange(event, acct) {
  syncAccountRow();
  if (
    acct.mode === "linked" &&
    typeof emailLinkOverlay !== "undefined" &&
    emailLinkOverlay &&
    !emailLinkOverlay.classList.contains("hidden")
  ) {
    /* 매직 링크로 로그인돼 돌아오면 열려 있던 팝업을 정리한다 */
    closeEmailLink();
  }
  if (
    acct.mode === "linked" &&
    typeof googleLinkOverlay !== "undefined" &&
    googleLinkOverlay &&
    !googleLinkOverlay.classList.contains("hidden")
  ) {
    closeGoogleLink();
  }
  if (acct.mode !== "linked" && acct.mode !== "anon") {
    mergeDoneForUser = null;
    mergeFailureNotifiedForUser = null;
    if (mergeRetryTimer) {
      clearTimeout(mergeRetryTimer);
      mergeRetryTimer = null;
    }
    /* 명시적 로그아웃은 DataStore가 활성 로컬을 비우고 소유자를
       게스트로 바꾼 뒤 알린다. 그 경우에만 화면도 새 게스트로
       되돌린다. 세션 만료처럼 소유자 표시가 남은 경우에는
       이전 계정 로컬을 덮지 않는다. */
    if (event === "SIGNED_OUT" && !DataStore.getLocalOwnerUserId())
      resetToFreshGuestState();
    return;
  }
  if (mergeInFlight) {
    pendingMergeAccount = acct;
    return;
  }
  if (mergeDoneForUser === acct.userId) {
    /* 익명 → 연동 계정 업그레이드: 같은 userId지만 mode가 바뀐 경우
       UI를 갱신하고 연동 완료 토스트를 띄운다. */
    syncAccountRow();
    if (event === "SIGNED_IN" && acct.mode === "linked")
      toast(
        accountProviderLabel(acct.provider) + "!",
        "계정 연동 완료! 이제 다른 기기에서도 이어할 수 있어요",
      );
    return;
  }
  mergeInFlight = true;
  mergeServerData(acct)
    .catch(function () { return false; })
    .then(function (merged) {
      mergeInFlight = false;
      var current = DataStore.getAccountState();
      var pending = pendingMergeAccount;
      pendingMergeAccount = null;
      if (pending && pending.userId !== acct.userId) {
        handleAccountChange(event, pending);
        return;
      }
      if (!merged) {
        /* 서버 기록을 못 읽은 상태에서는 업로드를 열지 않는다.
           빈 로컬 기록이 서버 진행분을 덮는 사고를 막기 위함이며,
           로컬 플레이는 그대로 이어지고 잠시 뒤 병합을 재시도한다. */
        if ((current.mode === "linked" || current.mode === "anon") && !mergeRetryTimer) {
          mergeRetryTimer = setTimeout(function () {
            mergeRetryTimer = null;
            handleAccountChange(event, DataStore.getAccountState());
          }, 15000);
        }
        if (
          (current.mode === "linked" || current.mode === "anon") &&
          current.userId === acct.userId &&
          mergeFailureNotifiedForUser !== acct.userId
        ) {
          mergeFailureNotifiedForUser = acct.userId;
          toast(
            "연동 기록을 확인 중이에요",
            "서버 기록을 확인하기 전에는 업로드하지 않아요. 지금 기록은 이 브라우저에 그대로 남아 있어요",
          );
        }
        syncAccountRow();
        return;
      }
      if ((current.mode !== "linked" && current.mode !== "anon") || current.userId !== acct.userId) {
        handleAccountChange(event, current);
        return;
      }
      mergeDoneForUser = acct.userId;
      mergeFailureNotifiedForUser = null;
      DataStore.enableServerSync();
      DataStore.flushServerSync().then(function () {
        var rankOverlayEl = document.getElementById("rankOverlay");
        if (
          rankOverlayEl &&
          !rankOverlayEl.classList.contains("hidden") &&
          typeof renderGlobalRank === "function"
        )
          renderGlobalRank();
      });
      syncAccountRow();
      if (event === "SIGNED_IN" && current.mode === "linked")
        toast(
          accountProviderLabel(acct.provider) + "!",
          "더 진행된 기록을 계정에 올렸어요. 랭킹과 다른 기기 이어하기에 반영돼요",
        );
    });
}
/* 세션 확인이 끝나면 resolve되는 약속. 접속 인트로가 로딩 완료를
   기다릴 때 쓴다. 연결이 안 되면 게스트 상태로 resolve된다. */
var accountInitPromise = DataStore.init(handleAccountChange, function (kind) {
  if (kind === "nickname-duplicate")
    toast(
      "닉네임이 겹쳐요",
      "다른 사장님이 쓰는 이름이라 랭킹에 올리지 못했어요. 설정에서 바꿔주세요",
    );
});
/* 방침·약관 전문 보기: 같은 설정 팝업 안에서 목록 ↔ 문서만 바꾼다.
   팝업 자체는 계속 열려 있으므로 줌/조이스틱 무시(anyPopupOpen)도 그대로다.
   실제 방침 페이지 URL이 생기면 버튼 동작을 그 주소 열기로 교체하면 된다. */
var settingsDocOpen = false;
function showSettingsList() {
  settingsDocOpen = false;
  document.getElementById("settingsBadge").textContent = "설정";
  document.getElementById("settingsTitle").innerHTML =
    '게임 <span class="red">설정</span>';
  document.getElementById("settingsList").classList.remove("hidden");
  document.getElementById("settingsDoc").classList.add("hidden");
  document.getElementById("settingsDone").classList.remove("hidden");
  document.getElementById("settingsDocBack").classList.add("hidden");
}
function showSettingsDoc(kind) {
  settingsDocOpen = true;
  var isPrivacy = kind === "privacy";
  document.getElementById("settingsBadge").textContent = "안내";
  document.getElementById("settingsTitle").textContent = isPrivacy
    ? "개인정보처리방침"
    : "이용약관";
  document.getElementById("settingsList").classList.add("hidden");
  document.getElementById("settingsDoc").classList.remove("hidden");
  document.getElementById("privacyDoc").classList.toggle("hidden", !isPrivacy);
  document.getElementById("termsDoc").classList.toggle("hidden", isPrivacy);
  document.getElementById("settingsDoc").scrollTop = 0;
  document.getElementById("settingsDone").classList.add("hidden");
  document.getElementById("settingsDocBack").classList.remove("hidden");
  playSound("pop");
}
function openSettings() {
  ensureAudio();
  syncSettings();
  showSettingsList(); /* 다시 열 때는 항상 설정 목록부터 */
  settingsOverlay.classList.remove("hidden");
  playSound("pop");
}
function closeSettings() {
  settingsOverlay.classList.add("hidden");
  showSettingsList();
  if (document.activeElement && document.activeElement.blur)
    document.activeElement.blur();
}
/* 게임 설명 팝업: 처음 시작할 때 한 번 뜨고(profile.tutorialSeen 저장),
   설정의 "게임 설명 다시 보기"로 언제든 다시 열 수 있다. */
var tutorialOverlay = document.getElementById("tutorialOverlay");
var tutorialPendingStart = false; /* 설명을 닫으면 게임 시작 */
var tutorialReturnToSettings = false; /* 설정에서 열었으면 닫을 때 설정으로 복귀 */
function openTutorial(pendingStart, returnToSettings) {
  ensureAudio();
  tutorialPendingStart = !!pendingStart;
  tutorialReturnToSettings = !!returnToSettings;
  document.getElementById("tutorialDone").textContent = tutorialPendingStart
    ? "시작하기"
    : tutorialReturnToSettings
      ? "설정으로 돌아가기"
      : "닫기";
  document.getElementById("tutorialList").scrollTop = 0;
  tutorialOverlay.classList.remove("hidden");
  playSound("pop");
}
function closeTutorial() {
  if (tutorialOverlay.classList.contains("hidden")) return;
  tutorialOverlay.classList.add("hidden");
  if (!profile.tutorialSeen) {
    profile.tutorialSeen = true;
    saveProfile();
  }
  var pendingStart = tutorialPendingStart;
  var returnToSettings = tutorialReturnToSettings;
  tutorialPendingStart = false;
  tutorialReturnToSettings = false;
  if (pendingStart) beginGame();
  else if (returnToSettings) openSettings();
}
document.getElementById("tutorialDone").addEventListener("click", closeTutorial);
document.getElementById("tutorialClose").addEventListener("click", closeTutorial);
tutorialOverlay.addEventListener("click", function (e) {
  if (e.target === tutorialOverlay) closeTutorial();
});
document.getElementById("setTutorialBtn").addEventListener("click", function () {
  closeSettings();
  openTutorial(false, true);
});
document.getElementById("settingsBtn").addEventListener("click", openSettings);
document.getElementById("settingsClose").addEventListener("click", closeSettings);
document.getElementById("settingsDone").addEventListener("click", closeSettings);
document.getElementById("setPrivacyBtn").addEventListener("click", function () {
  showSettingsDoc("privacy");
});
document.getElementById("setTermsBtn").addEventListener("click", function () {
  showSettingsDoc("terms");
});
document
  .getElementById("settingsDocBack")
  .addEventListener("click", showSettingsList);
settingsOverlay.addEventListener("click", function (e) {
  if (e.target === settingsOverlay) closeSettings();
});
document.getElementById("setMusicToggle").addEventListener("click", function () {
  setMusicOn(!profile.musicOn);
});
document.getElementById("setSfxToggle").addEventListener("click", function () {
  setSfxOn(!profile.sfxOn);
});
document
  .getElementById("setVibrateToggle")
  .addEventListener("click", function () {
    profile.vibrateOn = !profile.vibrateOn;
    syncToggle("setVibrateToggle", profile.vibrateOn);
    saveProfile();
    if (profile.vibrateOn) vibrate(20); /* 켜는 순간 짧게 확인 진동 */
  });
document
  .getElementById("setShadowToggle")
  .addEventListener("click", function () {
    setShadowOn(!profile.shadowOn);
  });
/* 닉네임 변경은 설정 팝업에서만 한다 (랭킹 팝업은 표시만).
   토스트는 팝업 뒤에 가려지므로 버튼 글자로 완료를 알린다. */
var setNickSaveBtn = document.getElementById("setNickSave");
var setNickSaveTimer = null;
async function saveSettingsNickname() {
  var result = await tryApplyNickname(setNickInput.value);
  if (result.ok) {
    hideSettingsNickNotice();
    setNickInput.value = profile.nickname;
    syncNicknameHint();
    playSound("happy");
    setNickSaveBtn.textContent = "완료!";
    clearTimeout(setNickSaveTimer);
    setNickSaveTimer = setTimeout(function () {
      setNickSaveBtn.textContent = "변경";
    }, 1400);
  } else {
    showSettingsNickNotice(result.message);
    playSound("deny");
    setNickInput.focus();
  }
}
setNickSaveBtn.addEventListener("click", saveSettingsNickname);
setNickInput.addEventListener("input", hideSettingsNickNotice);
setNickInput.addEventListener("keydown", function (e) {
  if (e.key === "Enter") saveSettingsNickname();
});
/* 데이터 초기화: 설정 팝업을 닫고 기존 초기화 확인 팝업을 연다 */
document.getElementById("setResetBtn").addEventListener("click", function () {
  closeSettings();
  resetOverlay.classList.remove("hidden");
});
/* 이메일 연동 팝업: 설정 위에 겹쳐 뜬다.
   이메일 주소로 매직 링크 인증 메일을 보내고, 메일 속 링크를
   눌러 게임으로 돌아오면 연동이 완료된다. 입력받은 이메일은
   팝업 상태로만 들고 있고 게임 저장 데이터에는 넣지 않는다. */
var emailLinkOverlay = document.getElementById("emailLinkOverlay");
var emailLinkInput = document.getElementById("emailLinkInput");
var emailLinkAgree = document.getElementById("emailLinkAgree");
var emailLinkSendBtn = document.getElementById("emailLinkSend");
var emailLinkNotice = document.getElementById("emailLinkNotice");
var emailLinkSending = false;
function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
function showEmailLinkNotice(message, kind) {
  emailLinkNotice.textContent = message;
  emailLinkNotice.classList.remove("hidden", "is-success", "is-error");
  if (kind === "success") emailLinkNotice.classList.add("is-success");
  if (kind === "error") emailLinkNotice.classList.add("is-error");
}
function hideEmailLinkNotice() {
  emailLinkNotice.textContent = "";
  emailLinkNotice.classList.add("hidden");
  emailLinkNotice.classList.remove("is-success", "is-error");
}
/* 이메일 형식이 맞고 방침·약관에 동의해야 버튼이 활성화된다 */
function syncEmailLinkSend() {
  emailLinkSendBtn.disabled =
    emailLinkSending ||
    !(validEmail(emailLinkInput.value) && emailLinkAgree.checked);
  emailLinkSendBtn.textContent = emailLinkSending
    ? "인증 메일 보내는 중..."
    : "인증 메일 보내기";
}
function openEmailLink() {
  ensureAudio();
  if (DataStore.getAccountState().mode === "linked") {
    syncAccountRow();
    return;
  }
  hideEmailLinkNotice();
  syncEmailLinkSend();
  emailLinkOverlay.classList.remove("hidden");
  playSound("pop");
}
function closeEmailLink() {
  emailLinkOverlay.classList.add("hidden");
  if (document.activeElement && document.activeElement.blur)
    document.activeElement.blur();
}
document
  .getElementById("setEmailLinkBtn")
  .addEventListener("click", openEmailLink);
document
  .getElementById("startEmailLinkBtn")
  .addEventListener("click", openEmailLink);
document
  .getElementById("emailLinkClose")
  .addEventListener("click", closeEmailLink);
document
  .getElementById("emailLinkCancel")
  .addEventListener("click", closeEmailLink);
emailLinkOverlay.addEventListener("click", function (e) {
  if (e.target === emailLinkOverlay) closeEmailLink();
});
emailLinkInput.addEventListener("input", syncEmailLinkSend);
emailLinkAgree.addEventListener("change", syncEmailLinkSend);
emailLinkInput.addEventListener("keydown", function (e) {
  if (e.key === "Enter" && !emailLinkSendBtn.disabled)
    emailLinkSendBtn.click();
});
/* 동의 문구의 방침·약관 보기: 연동 팝업을 닫고 설정 안 문서로 이동 */
function openPolicyFromEmailLink(kind) {
  closeEmailLink();
  if (settingsOverlay.classList.contains("hidden")) openSettings();
  showSettingsDoc(kind);
}
document
  .getElementById("emailLinkPrivacyBtn")
  .addEventListener("click", function (e) {
    e.preventDefault(); /* label 안 버튼이라 체크 토글 방지 */
    openPolicyFromEmailLink("privacy");
  });
document
  .getElementById("emailLinkTermsBtn")
  .addEventListener("click", function (e) {
    e.preventDefault();
    openPolicyFromEmailLink("terms");
  });
function emailLinkSendErrorMessage(res) {
  if (res && res.reason === "offline")
    return (
      "연결이 안 돼요. 인터넷 연결을 확인하고 다시 시도해 주세요. " +
      "게스트 기록은 이 브라우저에 그대로 남아 있어요."
    );
  if (res && res.reason === "rate-limit")
    return (
      "인증 메일을 너무 자주 요청했어요. 이미 받은 메일이 있으면 " +
      "지금 플레이 중인 같은 브라우저에서 메일 속 링크를 열어 주세요."
    );
  return "메일 발송에 실패했어요. 게스트 기록은 그대로예요. 이메일 주소를 확인하거나 잠시 뒤 다시 시도해 주세요.";
}
emailLinkSendBtn.addEventListener("click", function () {
  if (emailLinkSending || emailLinkSendBtn.disabled) return;
  var email = emailLinkInput.value.trim();
  if (!validEmail(email)) {
    showEmailLinkNotice("이메일 주소를 다시 확인해 주세요.", "error");
    return;
  }
  if (!emailLinkAgree.checked) {
    showEmailLinkNotice(
      "개인정보처리방침과 이용약관에 동의해 주세요.",
      "error",
    );
    return;
  }
  preserveLocalRecordBeforeLink();
  emailLinkSending = true;
  showEmailLinkNotice("인증 메일을 보내고 있어요...", "");
  syncEmailLinkSend();
  DataStore.requestEmailLink(email)
    .then(function (res) {
      emailLinkSending = false;
      if (res && res.ok) {
        showEmailLinkNotice(
          email +
            "로 인증 메일을 보냈어요. 지금 게스트 기록을 이어받으려면 " +
            "메일 속 링크를 지금 플레이 중인 같은 브라우저에서 열어 주세요. " +
            "다른 브라우저나 새 창에서 열면 기록이 이어지지 않을 수 있어요.",
          "success",
        );
        playSound("pop");
      } else {
        showEmailLinkNotice(emailLinkSendErrorMessage(res), "error");
        playSound("deny");
      }
      syncEmailLinkSend();
    })
    .catch(function () {
      emailLinkSending = false;
      showEmailLinkNotice(
        emailLinkSendErrorMessage({ reason: "offline" }),
        "error",
      );
      playSound("deny");
      syncEmailLinkSend();
    });
});
/* 구글 연동 팝업: 게스트 연동 유도의 메인 버튼으로 연다.
   방침·약관 동의 후 현재 기록을 저장하고 구글 로그인 화면으로
   이동하며, 끝나면 게임 주소로 돌아와 기존 로그인 병합 흐름을
   탄다. 이메일 연동 사용자의 세션은 그대로 유지된다. */
var googleLinkOverlay = document.getElementById("googleLinkOverlay");
var googleLinkAgree = document.getElementById("googleLinkAgree");
var googleLinkStartBtn = document.getElementById("googleLinkStart");
var googleLinkNotice = document.getElementById("googleLinkNotice");
var googleLinkStarting = false;
function showGoogleLinkNotice(message, kind) {
  googleLinkNotice.textContent = message;
  googleLinkNotice.classList.remove("hidden", "is-success", "is-error");
  if (kind === "success") googleLinkNotice.classList.add("is-success");
  if (kind === "error") googleLinkNotice.classList.add("is-error");
}
function hideGoogleLinkNotice() {
  googleLinkNotice.textContent = "";
  googleLinkNotice.classList.add("hidden");
  googleLinkNotice.classList.remove("is-success", "is-error");
}
function syncGoogleLinkStart() {
  googleLinkStartBtn.disabled =
    googleLinkStarting || !googleLinkAgree.checked;
  googleLinkStartBtn.lastChild.textContent = googleLinkStarting
    ? " 구글 로그인으로 이동 중..."
    : " 구글로 연동하기";
}
function openGoogleLink() {
  ensureAudio();
  if (DataStore.getAccountState().mode === "linked") {
    syncAccountRow();
    return;
  }
  hideGoogleLinkNotice();
  googleLinkOverlay.classList.remove("hidden");
  syncGoogleLinkStart();
  playSound("pop");
}
function closeGoogleLink() {
  googleLinkOverlay.classList.add("hidden");
  if (document.activeElement && document.activeElement.blur)
    document.activeElement.blur();
}
document
  .getElementById("setGoogleLinkBtn")
  .addEventListener("click", function () {
    if (DataStore.getAccountState().mode !== "linked") {
      openGoogleLink();
      return;
    }
    preserveLocalRecordBeforeLink();
    DataStore.signOut().then(function (res) {
      syncAccountRow();
      if (res && res.ok)
        toast(
          "로그아웃했어요",
          "기록은 계정에 남아 있어요. 이 브라우저는 새 게스트로 시작해요",
        );
      else
        toast("로그아웃하지 못했어요", "연결을 확인하고 다시 시도해 주세요");
    });
  });
document
  .getElementById("startGoogleLinkBtn")
  .addEventListener("click", openGoogleLink);
document
  .getElementById("googleLinkClose")
  .addEventListener("click", closeGoogleLink);
document
  .getElementById("googleLinkCancel")
  .addEventListener("click", closeGoogleLink);
googleLinkOverlay.addEventListener("click", function (e) {
  if (e.target === googleLinkOverlay) closeGoogleLink();
});
googleLinkAgree.addEventListener("change", syncGoogleLinkStart);
/* 동의 문구의 방침·약관 보기: 팝업을 닫고 설정 안 문서로 이동 */
function openPolicyFromGoogleLink(kind) {
  closeGoogleLink();
  if (settingsOverlay.classList.contains("hidden")) openSettings();
  showSettingsDoc(kind);
}
document
  .getElementById("googleLinkPrivacyBtn")
  .addEventListener("click", function (e) {
    e.preventDefault(); /* label 안 버튼이라 체크 토글 방지 */
    openPolicyFromGoogleLink("privacy");
  });
document
  .getElementById("googleLinkTermsBtn")
  .addEventListener("click", function (e) {
    e.preventDefault();
    openPolicyFromGoogleLink("terms");
  });
function googleLinkErrorMessage(res) {
  if (res && res.reason === "offline")
    return (
      "연결이 안 돼요. 인터넷 연결을 확인하고 다시 시도해 주세요. " +
      "게스트 기록은 이 브라우저에 그대로 남아 있어요."
    );
  if (res && res.reason === "provider-disabled")
    return "구글 연동이 아직 준비 중이에요. 게스트 기록은 그대로예요. 잠시 뒤 다시 시도해 주세요.";
  if (res && res.reason === "cancelled")
    return "구글 연동을 취소했어요. 게스트 기록은 그대로예요. 필요하면 다시 연동해 주세요.";
  return "구글 연동을 시작하지 못했어요. 게스트 기록은 그대로예요. 잠시 뒤 다시 시도해 주세요.";
}
googleLinkStartBtn.addEventListener("click", function () {
  if (googleLinkStarting) return;
  if (!googleLinkAgree.checked) {
    showGoogleLinkNotice(
      "개인정보처리방침과 이용약관에 동의해 주세요.",
      "error",
    );
    return;
  }
  preserveLocalRecordBeforeLink();
  googleLinkStarting = true;
  showGoogleLinkNotice("현재 기록을 저장했어요. 구글 로그인 화면으로 이동해요...", "");
  syncGoogleLinkStart();
  DataStore.signInWithGoogle()
    .then(function (res) {
      if (res && res.ok) {
        /* 라이브러리가 구글 로그인 화면으로 이동시킨다.
           이동이 막힌 환경이면 받은 주소로 직접 이동한다. */
        if (res.url) window.location.href = res.url;
        return;
      }
      googleLinkStarting = false;
      showGoogleLinkNotice(googleLinkErrorMessage(res), "error");
      playSound("deny");
      syncGoogleLinkStart();
    })
    .catch(function () {
      googleLinkStarting = false;
      showGoogleLinkNotice(
        googleLinkErrorMessage({ reason: "offline" }),
        "error",
      );
      playSound("deny");
      syncGoogleLinkStart();
    });
});
/* 구글 로그인에서 취소·실패로 돌아오면 주소에 error가 붙는다.
   토큰 정리는 DataStore가 하고, 여기서는 이유만 안내한다. */
(function checkOAuthReturnError() {
  try {
    var params = new URLSearchParams(window.location.search);
    var hashParams = new URLSearchParams(
      String(window.location.hash || "").replace(/^#/, ""),
    );
    var err = params.get("error") || hashParams.get("error");
    if (!err) return;
    var cancelled = err === "access_denied";
    setTimeout(function () {
      toast(
        cancelled ? "구글 연동을 취소했어요" : "구글 연동에 실패했어요",
        "게스트 기록은 이 브라우저에 그대로 남아 있어요. 필요하면 다시 연동해 주세요",
      );
    }, 700);
  } catch (e) {}
})();
/* 백그라운드로 가거나 페이지를 떠날 때 저장만 한다. 자리 비운 시간만큼의
   수익은 지급하지 않으며, 다른 지점 자동 수익은 플레이 중에만 쌓인다. */
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "hidden") {
    saveGame();
    DataStore.flushServerSync(); /* 연동 상태면 서버에도 바로 저장 시도 */
    stopMusic(); /* 백그라운드에서는 배경음악도 멈춘다 */
  } else if (G.started) {
    startMusic(); /* 돌아오면 켜짐 상태일 때만 다시 재생 */
  }
});
window.addEventListener("pagehide", function () {
  saveGame();
  DataStore.flushServerSync();
});
window.addEventListener("beforeunload", saveGame);
/* 닉네임 / 랭킹 팝업 */
var nickInput = document.getElementById("nickInput");
/* 여자/남자 사장 선택: 저장된 성별을 반영하고, 바꾸면 즉시 외형 교체 + 저장 */
function syncGenderButtons() {
  var female = profile.ownerGender !== "male";
  var bf = document.getElementById("genderFemale");
  var bm = document.getElementById("genderMale");
  bf.classList.toggle("active", female);
  bm.classList.toggle("active", !female);
  bf.setAttribute("aria-checked", female ? "true" : "false");
  bm.setAttribute("aria-checked", female ? "false" : "true");
}
function selectGender(gender) {
  profile.ownerGender = gender === "male" ? "male" : "female";
  syncGenderButtons();
  refreshPlayerAppearance(profile.ownerGender);
  saveProfile();
}
document.getElementById("genderFemale").addEventListener("click", function () {
  ensureAudio();
  selectGender("female");
  playSound("pop");
});
document.getElementById("genderMale").addEventListener("click", function () {
  ensureAudio();
  selectGender("male");
  playSound("pop");
});
syncGenderButtons();
refreshPlayerAppearance(profile.ownerGender);
/* 시작 화면 사장님 선택 카드: 게임 속 캐릭터를 작은 3D 캔버스로 보여준다.
   선택된 쪽은 살짝 통통 튀고, 카드는 CSS 테두리·배경으로 표시한다. */
function makeGenderPreview(canvas, gender) {
  var renderer2 = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  renderer2.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer2.shadowMap.enabled = true;
  renderer2.shadowMap.type = THREE.PCFShadowMap;
  if ("outputColorSpace" in renderer2 && THREE.SRGBColorSpace)
    renderer2.outputColorSpace = THREE.SRGBColorSpace;
  renderer2.toneMapping = THREE.ACESFilmicToneMapping;
  renderer2.toneMappingExposure = 1.25;
  var scene3 = new THREE.Scene();
  scene3.background = new THREE.Color(gender === "male" ? 0xeaf4ff : 0xfff0f3);
  var cam3 = new THREE.PerspectiveCamera(34, 0.9, 0.1, 30);
  cam3.position.set(0.55, 1.55, 4.35);
  cam3.lookAt(0, 1.02, 0);
  scene3.add(new THREE.HemisphereLight(0xfff6e0, 0x8ab8d9, 1.5));
  var sun3 = new THREE.DirectionalLight(0xfff1d6, 2.3);
  sun3.position.set(3, 6, 5);
  sun3.castShadow = true;
  sun3.shadow.mapSize.set(512, 512);
  scene3.add(sun3);
  var fill3 = new THREE.DirectionalLight(0xdceeff, 0.9);
  fill3.position.set(-4, 3, -3);
  scene3.add(fill3);
  var ground = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 36),
    new THREE.MeshStandardMaterial({ color: 0xf7e3bd, roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.01;
  ground.receiveShadow = true;
  scene3.add(ground);
  var ring = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.74, 36),
    new THREE.MeshBasicMaterial({ color: 0xe33e2b, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  scene3.add(ring);
  var char3 = makeCharacter(ownerLook(gender, true));
  char3.group.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
  scene3.add(char3.group);
  function render(t, active) {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    var pr = renderer2.getPixelRatio();
    if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
      renderer2.setSize(w, h, false);
      cam3.aspect = w / h;
      cam3.updateProjectionMatrix();
    }
    char3.group.rotation.y = Math.sin(t * 0.9) * 0.16;
    char3.rig.position.y = active ? Math.abs(Math.sin(t * 3.2)) * 0.07 : 0;
    ring.material.opacity = active ? 0.95 : 0.3;
    renderer2.render(scene3, cam3);
  }
  return { render: render };
}
var genderPreviewFemale = makeGenderPreview(document.getElementById("genderFemaleCanvas"), "female");
var genderPreviewMale = makeGenderPreview(document.getElementById("genderMaleCanvas"), "male");

/* ============================================================ 접속 인트로
   하얀 배경, 화면 중앙에 작게 여자 사장님이 제자리 걷고 머리 위에
   게임 버거(tier 4, 옆에 음료컵+빨대)가 하나씩 쌓인다.
   발 아래 10px에 "가게 들어가는 중..." 타이핑.
   최소 2초 보여준 뒤 로딩(초기화/세션 확인)이 끝나면 시작 화면으로
   페이드 전환한다. 로딩이 길어지면 버거만 사라졌다 다시 쌓이는
   반복이 이어지고 걷기·타이핑은 끊기지 않는다. 탭하면 건너뛴다.
   타이밍·타이핑 계산은 js/design/intro.js 순수 로직을 쓴다. */
var introOverlay = document.getElementById("introOverlay");
var intro = {
  active: !!introOverlay,
  fading: false,
  elapsed: 0,
  loadingDone: false,
  skipped: false,
  renderer: null,
  scene: null,
  camera: null,
  char: null,
  stackGroup: null,
  burgers: [],
  textEl: document.getElementById("introText"),
  textValueEl: document.getElementById("introTextValue"),
  lastText: "",
  readyShown: false,
  fontReady: !(document.fonts && document.fonts.load),
  sizedW: 0,
  sizedH: 0,
};
if (intro.active) {
  /* 인트로 글씨는 페이퍼로지가 준비된 뒤에 보여줘 폰트 교체로
     너비·자리가 흔들리지 않게 한다(늦으면 updateIntro에서 상한 적용). */
  if (!intro.fontReady) {
    document.fonts
      .load('800 22px "Paperlogy"', "가게 들어가는 중...")
      .then(
        function () { intro.fontReady = true; },
        function () { intro.fontReady = true; },
      );
  }
  /* 초기화는 이 모듈 실행으로 끝났고, 남은 로딩은 세션 확인이다.
     연결이 안 돼도 게스트 상태로 resolve되어 플레이를 막지 않는다. */
  if (accountInitPromise && accountInitPromise.then) {
    accountInitPromise.then(
      function () { intro.loadingDone = true; },
      function () { intro.loadingDone = true; },
    );
  } else {
    intro.loadingDone = true;
  }
  try {
    intro.renderer = new THREE.WebGLRenderer({
      canvas: document.getElementById("introCanvas"),
      antialias: true,
    });
    intro.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    intro.renderer.shadowMap.enabled = true;
    intro.renderer.shadowMap.type = THREE.PCFShadowMap;
    if ("outputColorSpace" in intro.renderer && THREE.SRGBColorSpace)
      intro.renderer.outputColorSpace = THREE.SRGBColorSpace;
    intro.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    intro.renderer.toneMappingExposure = 1.25;
    intro.scene = new THREE.Scene();
    intro.scene.background = new THREE.Color(0xffffff);
    intro.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
    intro.scene.add(new THREE.HemisphereLight(0xfff6e0, 0x8ab8d9, 1.5));
    var introSun = new THREE.DirectionalLight(0xfff1d6, 2.3);
    introSun.position.set(3, 7, 5);
    introSun.castShadow = true;
    introSun.shadow.mapSize.set(1024, 1024);
    introSun.shadow.camera.left = -3;
    introSun.shadow.camera.right = 3;
    introSun.shadow.camera.top = 6;
    introSun.shadow.camera.bottom = -2;
    intro.scene.add(introSun);
    var introFill = new THREE.DirectionalLight(0xdceeff, 0.9);
    introFill.position.set(-4, 3, -3);
    intro.scene.add(introFill);
    /* 하얀 배경 위에 발밑 그림자만 살짝 */
    var introGround = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.ShadowMaterial({ opacity: 0.14 }),
    );
    introGround.rotation.x = -Math.PI / 2;
    introGround.receiveShadow = true;
    intro.scene.add(introGround);
    /* 여자 사장님 기본 모습 (마스코트 옷 없이) 제자리 걷기 */
    intro.char = makeCharacter(ownerLook("female", true));
    intro.char.moving = true;
    intro.char.speedNow = 0.9;
    intro.char.facing = 0.16;
    intro.char.phase = 0;
    intro.scene.add(intro.char.group);
    /* 머리 위 버거 탑: 게임 스택과 같은 기준점(1.98)·간격(0.215).
       tier 4 버거라 옆에 음료컵+빨대가 붙어 줄지어 쌓인다.
       음료가 한쪽에 모이도록 회전은 작게 번갈아 준다. */
    intro.stackGroup = new THREE.Group();
    intro.stackGroup.position.set(0, 1.98, 0);
    intro.char.group.add(intro.stackGroup);
    for (var introI = 0; introI < INTRO_BURGER_COUNT; introI++) {
      var introHolder = new THREE.Group();
      introHolder.add(makeFood(THEMES[0], 4));
      introHolder.position.y = introI * 0.215;
      introHolder.rotation.y = introI % 2 ? -0.07 : 0.07;
      introHolder.visible = false;
      intro.stackGroup.add(introHolder);
      intro.burgers.push({
        holder: introHolder,
        baseY: introI * 0.215,
        baseRotY: introHolder.rotation.y,
      });
    }
  } catch (e) {
    /* WebGL을 못 써도 하얀 배경+타이핑만으로 인트로는 동작한다 */
    intro.renderer = null;
  }
  introOverlay.addEventListener("pointerdown", function () {
    intro.skipped = true;
  });
  document.addEventListener("keydown", function (e) {
    if (!intro.active || intro.fading) return;
    if (e.key === "Enter" || e.key === " " || e.key === "Escape")
      intro.skipped = true;
  });
}
function finishIntro() {
  if (!intro.active || intro.fading) return;
  intro.fading = true;
  introOverlay.classList.add("intro-hide");
  setTimeout(function () {
    intro.active = false;
    intro.fading = false;
    if (introOverlay.parentNode) introOverlay.parentNode.removeChild(introOverlay);
    if (intro.renderer) {
      /* 재질은 게임과 공유하는 캐시라 건드리지 않고,
         인트로 전용 WebGL 컨텍스트만 정리한다. */
      intro.renderer.dispose();
      if (intro.renderer.forceContextLoss) intro.renderer.forceContextLoss();
      intro.renderer = null;
    }
  }, 420);
}
/* 메인 루프(frame)에서 매 프레임 부른다. */
function updateIntro(dt) {
  if (!intro.active) return;
  intro.elapsed += dt;
  /* 타이핑 문구 (걷기와 함께 사이클과 무관하게 계속 반복) */
  var text = introTypingText(intro.elapsed);
  if (text !== intro.lastText && intro.textValueEl) {
    intro.lastText = text;
    intro.textValueEl.textContent = text;
  }
  if (intro.renderer && intro.scene && intro.camera) {
    var w = window.innerWidth,
      h = window.innerHeight;
    if (w !== intro.sizedW || h !== intro.sizedH) {
      intro.sizedW = w;
      intro.sizedH = h;
      intro.renderer.setSize(w, h, false);
      intro.camera.aspect = w / h;
      /* 캐릭터+버거 탑이 화면 높이의 약 42%로 중앙에 작게 보이게.
         좁은 화면일수록 카메라를 조금 더 물린다. */
      var dist = intro.camera.aspect < 0.7 ? 16.5 : intro.camera.aspect < 1.2 ? 15.6 : 14.8;
      intro.camera.position.set(1.1, 2.7, dist);
      intro.camera.lookAt(0, 2.05, 0);
      intro.camera.updateProjectionMatrix();
      /* 글씨를 캐릭터 발 바로 아래 10px에 붙인다 */
      if (intro.textEl) {
        var feet = new THREE.Vector3(0, 0, 0).project(intro.camera);
        var feetY = ((1 - feet.y) / 2) * h;
        intro.textEl.style.top = Math.round(feetY + 10) + "px";
      }
    }
    /* 제자리 걷기: 위상은 계속 이어져 버거 반복과 무관하게 걷는다 */
    animateChar(intro.char, dt);
    intro.stackGroup.rotation.z = Math.sin(intro.char.phase) * 0.04;
    for (var i = 0; i < intro.burgers.length; i++) {
      var b = intro.burgers[i];
      var st = introBurgerState(intro.elapsed, i);
      b.holder.visible = st.visible;
      if (!st.visible) continue;
      var p = st.progress;
      var fall = p * p * (2 - p); /* 떨어지며 빨라지는 느낌 */
      b.holder.position.set(
        (1 - p) * 0.85,
        b.baseY + (1 - fall) * 1.25,
        0,
      );
      b.holder.rotation.y = b.baseRotY + (1 - p) * 0.5;
      b.holder.rotation.z = (1 - p) * 0.3;
      b.holder.scale.set(st.scaleXZ, st.scaleY, st.scaleXZ);
    }
    intro.renderer.render(intro.scene, intro.camera);
  }
  /* 글씨는 캐릭터 첫 프레임(발 위치 top까지 맞춘 뒤 렌더 완료,
     또는 WebGL 불가 시 타이핑 첫 글자)과 페이퍼로지 폰트가
     준비된 뒤에만 보여준다. 폰트가 늦으면 0.8초까지만 기다린다.
     그전에는 index.html 인라인 CSS가 하얀 인트로 배경만 깔고
     글씨를 숨긴다(자리 잡기 전 노출·FOUC 방지). */
  if (!intro.readyShown && (intro.fontReady || intro.elapsed >= 0.8)) {
    intro.readyShown = true;
    introOverlay.classList.add("intro-ready");
  }
  if (introShouldFinish(intro.elapsed, intro.loadingDone, intro.skipped))
    finishIntro();
}
var rankOverlay = document.getElementById("rankOverlay");
if (profile.nickname) nickInput.value = profile.nickname;
/* 닉네임 규칙: 공백·자음/모음만 있는 이름·욕설/비속어는 막고,
   처음 설정은 제한 없음, 변경은 주 1회만,
   다른 사장님이 쓰는 이름은 중복으로 막는다.
   중복 검사는 데이터 계층(DataStore.checkNicknameAvailable)이
   Supabase RPC로 처리하므로 tryApplyNickname은 비동기다. */
var NICKNAME_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
function nicknameNextChangeAt() {
  return profile.nicknameChangedAt > 0
    ? profile.nicknameChangedAt + NICKNAME_COOLDOWN_MS
    : 0;
}
function nicknameCooldownDaysLeft() {
  var nextAt = nicknameNextChangeAt();
  if (nextAt <= Date.now()) return 0;
  return Math.ceil((nextAt - Date.now()) / (24 * 60 * 60 * 1000));
}
async function tryApplyNickname(raw) {
  var rawName = String(raw || "").replace(/[<>&"']/g, "");
  var name = rawName.trim().slice(0, 12);
  if (!name)
    return { ok: false, reason: "empty", message: "닉네임을 입력해 주세요." };
  /* 주 1회 제한 같은 로컬 규칙을 먼저 보고, 통과하면 서버(RPC)로
     중복을 검사한다. 연결이 안 되면 검사를 건너뛰고 통과시킨다. */
  var result = DataStore.validateNicknameChange({
    name: rawName,
    currentNickname: profile.nickname,
    changedAt: profile.nicknameChangedAt,
    now: Date.now(),
    taken: false,
  });
  if (!result.ok) {
    if (result.reason === "spaces")
      result.message =
        "닉네임에는 띄어쓰기를 넣을 수 없어요. 공백 없이 입력해 주세요.";
    else if (result.reason === "jamo-only")
      result.message =
        "자음이나 모음만으로는 닉네임을 만들 수 없어요. 완성된 글자로 입력해 주세요.";
    else if (result.reason === "profanity")
      result.message =
        "욕설이나 비속어가 들어간 닉네임은 사용할 수 없어요.";
    else if (result.reason === "cooldown")
      result.message =
        "닉네임은 주 1회만 바꿀 수 있어요. " +
        result.daysLeft +
        "일 뒤에 다시 바꿀 수 있어요.";
    else result.message = "닉네임을 입력해 주세요.";
    return result;
  }
  if (!result.isSame) {
    var duplicate = await DataStore.checkNicknameAvailable(
      name,
      profile.nickname,
    );
    if (!duplicate.available && duplicate.reason === "duplicate")
      return {
        ok: false,
        reason: "duplicate",
        message: "이미 사용 중인 닉네임이에요. 다른 이름을 입력해 주세요.",
      };
  }
  var isChange = !!profile.nickname && !result.isSame;
  profile.nickname = name;
  if (isChange) profile.nicknameChangedAt = Date.now();
  nickInput.value = name;
  saveProfile();
  return result;
}
function showStartNickNotice(message) {
  var el = document.getElementById("nickNotice");
  el.textContent = message;
  el.classList.remove("hidden");
}
function hideStartNickNotice() {
  var el = document.getElementById("nickNotice");
  if (!el) return;
  el.textContent = "";
  el.classList.add("hidden");
}

/* 닉네임 추천 버튼: 따뜻한 말투와 요즘 말투, 음식명을 섞은
   공백 없는 후보를 중복 검사까지 거쳐 입력창에 채운다.
   채워진 이름은 그대로 쓰거나 사용자가 고쳐 쓸 수 있다. */
async function fillRecommendedNickname(input, button, options) {
  options = options || {};
  if (!input || (button && button.disabled)) return false;
  var initialValue = input.value;
  if (button) {
    button.disabled = true;
    button.classList.add("loading");
    button.setAttribute("aria-busy", "true");
  }
  try {
    var result = await DataStore.suggestNickname(
      profile.nickname,
      input.value,
    );
    if (!result || !result.ok || !result.nickname) {
      if (!options.silent && options.showNotice)
        options.showNotice(
          "추천할 닉네임을 찾지 못했어요. 한 번 더 눌러 주세요.",
        );
      return false;
    }
    /* 자동 추천이 늦게 도착했을 때, 그 사이 저장된 이름이 생겼거나
       사용자가 직접 입력했다면 그 값을 덮어쓰지 않는다. */
    if (
      options.onlyIfUnchanged &&
      (profile.nickname || input.value !== initialValue)
    )
      return false;
    input.value = result.nickname;
    if (options.hideNotice) options.hideNotice();
    if (!options.silent) {
      ensureAudio();
      playSound("pop");
      input.focus();
      if (input.select) input.select();
    }
    return true;
  } catch (e) {
    if (!options.silent && options.showNotice)
      options.showNotice(
        "추천할 닉네임을 찾지 못했어요. 한 번 더 눌러 주세요.",
      );
    return false;
  } finally {
    if (button) {
      button.disabled = false;
      button.classList.remove("loading");
      button.removeAttribute("aria-busy");
    }
  }
}
var nickRecommendBtn = document.getElementById("nickRecommendBtn");
var setNickRecommendBtn = document.getElementById("setNickRecommendBtn");
if (nickRecommendBtn)
  nickRecommendBtn.addEventListener("click", function () {
    fillRecommendedNickname(nickInput, nickRecommendBtn, {
      showNotice: showStartNickNotice,
      hideNotice: hideStartNickNotice,
    });
  });
if (setNickRecommendBtn)
  setNickRecommendBtn.addEventListener("click", function () {
    fillRecommendedNickname(setNickInput, setNickRecommendBtn, {
      showNotice: showSettingsNickNotice,
      hideNotice: hideSettingsNickNotice,
    });
  });
/* 처음 들어오면 추천 닉네임을 미리 채워 둔다.
   이미 저장된 닉네임이 있으면 그 이름을 보여 준다. */
function autoFillStartNickname() {
  if (profile.nickname) {
    nickInput.value = profile.nickname;
    return;
  }
  if (nickInput.value) return;
  fillRecommendedNickname(nickInput, nickRecommendBtn, {
    silent: true,
    onlyIfUnchanged: true,
    hideNotice: hideStartNickNotice,
  });
}
autoFillStartNickname();
/* 마이페이지: 예전 랭킹 내 기록(프로필·자산·통계) + 마스코트 옷장 */
function renderMyPage() {
  profile.bestLevel = Math.max(profile.bestLevel, G.level);
  document.getElementById("rankName").textContent = displayNickname();
  document.getElementById("rankTitle").textContent = rankTitleFor(G.level);
  document.getElementById("rankSales").textContent = fmtNum(profile.totalSales);
  document.getElementById("statShops").textContent = openedShopCount() + "개";
  document.getElementById("statBest").textContent = "Lv." + profile.bestLevel;
  document.getElementById("profileSummary").textContent =
    "서빙 " + fmtNum(profile.totalServed) + "개 · 직원 " + G.employees.length + "명";
  renderAssetBox();
  renderWardrobe();
  renderDecorBox();
  switchMyPageTab(myPageTab);
}
/* 마스코트 옷장: 기본 모습 + 구매한 옷 목록, 입기/벗기 */
function renderWardrobe() {
  document.getElementById("wardrobeCount").textContent =
    profile.ownedCostumes.length + "/" + COSTUME_IDS.length + "벌";
  var list = document.getElementById("wardrobeList");
  list.innerHTML = "";
  function addRow(name, subText, wearing, btnText, onClick, takeoff) {
    var row = document.createElement("div");
    row.className = "wardrobe-row" + (wearing ? " wearing" : "");
    var label = document.createElement("div");
    label.className = "wardrobe-name";
    label.innerHTML = name + (subText ? "<small>" + subText + "</small>" : "");
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wardrobe-btn" + (takeoff ? " takeoff" : "");
    btn.textContent = btnText;
    btn.disabled = wearing && !takeoff;
    if (onClick) btn.addEventListener("click", onClick);
    row.appendChild(label);
    row.appendChild(btn);
    list.appendChild(row);
  }
  addRow("기본 모습", "마스코트 옷 없이 일하는 사장님", !profile.equippedCostume,
    !profile.equippedCostume ? "착용 중" : "입기",
    function () { equipCostume(""); });
  if (!profile.ownedCostumes.length) {
    var empty = document.createElement("div");
    empty.className = "wardrobe-empty";
    empty.textContent = "아직 구매한 마스코트 옷이 없어요";
    list.appendChild(empty);
  }
  COSTUME_IDS.forEach(function (id) {
    if (profile.ownedCostumes.indexOf(id) < 0) return;
    var wearing = profile.equippedCostume === id;
    addRow(COSTUME_STYLES[id].name, wearing ? "지금 입고 있어요" : "구매 완료",
      wearing, wearing ? "벗기" : "입기",
      function () { equipCostume(wearing ? "" : id); }, wearing);
  });
}
/* 마스코트 옷 입기/벗기: 게임 속 사장님과 마이페이지 장면에 바로 반영 */
function equipCostume(id) {
  if (id && profile.ownedCostumes.indexOf(id) < 0) return false;
  profile.equippedCostume = id || "";
  refreshPlayerAppearance(profile.ownerGender);
  saveProfile();
  renderMyPage();
  if (typeof renderStyleShop === "function") renderStyleShop();
  playSound("pop");
  return true;
}
/* 마스코트 옷 구매: 전체 금액에서 차감하고 바로 입혀진다 */
function buyCostume(id) {
  var style = costumeStyle(id);
  if (!style || !G.started) return false;
  if (profile.ownedCostumes.indexOf(id) >= 0) return equipCostume(id);
  var price = BALANCE.styles.costumePrice;
  if (!deductTotalMoney(price)) {
    toast("돈이 부족해요",
      style.name + "까지 " + fmtNum(price - totalMoney()) + " 더 필요해요");
    playSound("deny");
    return false;
  }
  profile.ownedCostumes.push(id);
  profile.equippedCostume = id; /* 구매하면 바로 입혀짐 */
  refreshPlayerAppearance(profile.ownerGender);
  updateHUD(true);
  saveProfile();
  saveGame();
  renderMyPage();
  playSound("unlock");
  confettiBurst(playerPos(), 70);
  toast(style.name + " 구매!", "바로 입혀졌어요. 마이페이지 옷장에서 갈아입을 수 있어요");
  return true;
}
/* 장식 테마 적용/해제: 매장 세트와 테이블 장식을 바로 다시 짓는다 */
function equipDecoration(id) {
  if (id && profile.ownedDecorations.indexOf(id) < 0) return false;
  profile.equippedDecoration = id || "";
  buildStoreDecoration();
  setMusicTheme(G.themeId); /* 장식 음악 적용/원래 지점 음악 복귀 */
  saveProfile();
  renderMyPage();
  if (typeof renderDecorShop === "function") renderDecorShop();
  playSound("pop");
  return true;
}
/* 장식 테마 구매: 전체 금액에서 차감하고 바로 매장에 적용된다 */
function buyDecoration(id) {
  var theme = decorationTheme(id);
  if (!theme || !G.started) return false;
  if (profile.ownedDecorations.indexOf(id) >= 0) return equipDecoration(id);
  if (!deductTotalMoney(theme.price)) {
    toast("돈이 부족해요",
      theme.name + "까지 " + fmtNum(theme.price - totalMoney()) + " 더 필요해요");
    playSound("deny");
    return false;
  }
  profile.ownedDecorations.push(id);
  profile.equippedDecoration = id; /* 구매하면 바로 적용됨 */
  buildStoreDecoration();
  setMusicTheme(G.themeId); /* 장식 음악으로 크로스페이드 (토글 꺼짐이면 유지) */
  updateHUD(true);
  saveProfile();
  saveGame();
  renderMyPage();
  playSound("unlock");
  confettiBurst(playerPos(), 70);
  toast(theme.name + " 구매!", "매장에 바로 적용됐어요. 마이페이지 장식 탭에서 켜고 끌 수 있어요");
  return true;
}
/* 마이페이지 장식 탭: 장식 없음 + 구매한 테마 목록, 적용/해제 */
function renderDecorBox() {
  document.getElementById("decorCount").textContent =
    profile.ownedDecorations.length + "/" + DECORATION_IDS.length + "개";
  var list = document.getElementById("decorList");
  list.innerHTML = "";
  function addRow(name, subText, active, btnText, onClick, takeoff, disabled) {
    var row = document.createElement("div");
    row.className = "wardrobe-row" + (active ? " wearing" : "");
    var label = document.createElement("div");
    label.className = "wardrobe-name";
    label.innerHTML = name + (subText ? "<small>" + subText + "</small>" : "");
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wardrobe-btn" + (takeoff ? " takeoff" : "");
    btn.textContent = btnText;
    btn.disabled = !!disabled;
    if (onClick) btn.addEventListener("click", onClick);
    row.appendChild(label);
    row.appendChild(btn);
    list.appendChild(row);
  }
  addRow("장식 없음", "평소 매장 모습", !profile.equippedDecoration,
    !profile.equippedDecoration ? "적용 중" : "적용",
    function () { equipDecoration(""); }, false, !profile.equippedDecoration);
  DECORATION_IDS.forEach(function (id) {
    var theme = DECORATION_THEMES[id];
    var owned = profile.ownedDecorations.indexOf(id) >= 0;
    var active = profile.equippedDecoration === id;
    if (!owned) {
      addRow(theme.name, theme.desc + " · " + fmtNum(theme.price),
        false, "상점에서 구매", null, false, true);
    } else {
      addRow(theme.name, active ? "지금 매장에 적용 중이에요" : theme.desc,
        active, active ? "해제" : "적용",
        function () { equipDecoration(active ? "" : id); }, active, false);
    }
  });
}
/* 마이페이지 스타일/장식 탭 전환 */
var myPageTab = "style";
function switchMyPageTab(tab) {
  myPageTab = tab === "decor" ? "decor" : "style";
  document.getElementById("tabMyStyle").classList.toggle("active", myPageTab === "style");
  document.getElementById("tabMyDecor").classList.toggle("active", myPageTab === "decor");
  document.getElementById("myStylePanel").classList.toggle("hidden", myPageTab !== "style");
  document.getElementById("myDecorPanel").classList.toggle("hidden", myPageTab !== "decor");
}
document.getElementById("tabMyStyle").addEventListener("click", function () {
  switchMyPageTab("style"); playSound("pop");
});
document.getElementById("tabMyDecor").addEventListener("click", function () {
  switchMyPageTab("decor"); playSound("pop");
});
/* 내 자산 장면 + 구매 버튼 + 단계 칩 */
var myAssetScene = null;
function renderAssetBox() {
  if (!myAssetScene)
    myAssetScene = makeAssetScene(document.getElementById("assetCanvas"));
  myAssetScene.set(profile.assetTier, profile.ownerGender, profile.equippedCostume);
  document.getElementById("assetTierLabel").textContent =
    Math.max(0, profile.assetTier + 1) + "/" + ASSETS.length + "단계";
  var nameEl = document.getElementById("assetName");
  nameEl.textContent =
    profile.assetTier >= 0
      ? ASSETS[profile.assetTier].name + " 앞에서 한 컷"
      : "아직 자산이 없어요. 첫 자산은 자전거예요";
  document.getElementById("assetChips").innerHTML = ASSETS.map(
    function (a, i) {
      var cls =
        "asset-chip" +
        (i === profile.assetTier ? " current" : i < profile.assetTier ? " owned" : "");
      return '<span class="' + cls + '">' + a.name + "</span>";
    },
  ).join("");
  var btn = document.getElementById("assetBuyBtn");
  var next = profile.assetTier + 1;
  if (next >= ASSETS.length) {
    btn.textContent = "건물주 달성! 더 살 자산이 없어요";
    btn.disabled = true;
  } else if (!G.started) {
    btn.textContent =
      ASSETS[next].name + " 사기 · " + fmtNum(ASSETS[next].price) + " (가게 열고 구매)";
    btn.disabled = true;
  } else if (!assetShopRequirementMet(ASSETS[next])) {
    /* 조건 문구는 짧게: 예) "요트 · 5호점부터 (현재 4개)" */
    btn.textContent =
      ASSETS[next].name + " · " + ASSETS[next].requiredShops +
      "호점부터 (현재 " + openedShopCount() + "개)";
    btn.disabled = true;
  } else if (totalMoney() < ASSETS[next].price) {
    btn.textContent =
      ASSETS[next].name + " 사기 · " + assetProgressText(ASSETS[next]) + " · 부족";
    btn.disabled = true;
  } else {
    btn.textContent =
      ASSETS[next].name + " 사기 · " + assetProgressText(ASSETS[next]);
    btn.disabled = false;
  }
}
/* 다음 자산 구매 (마이페이지 버튼과 상점 자산 탭이 같은 로직·상태를 공유).
   자산은 순서대로만 살 수 있고, 돈은 모든 가게 합산 전체 금액에서 차감한다. */
/* 자산 해금 조건: 개방 지점 수가 모자라면 돈이 있어도 못 산다 */
function assetShopRequirementMet(asset) {
  return openedShopCount() >= (asset.requiredShops || 0);
}
function assetProgressText(asset) {
  /* 돈 진행률만 짧게 보여준다. 지점 조건은 버튼 문구에서 따로 안내한다. */
  var total = totalMoney();
  var pct = Math.min(100, Math.floor((total / asset.price) * 100));
  return (
    "전체 금액 " + fmtNum(total) + " / " + fmtNum(asset.price) +
    " (" + pct + "%)"
  );
}
function buyNextAsset() {
  var next = profile.assetTier + 1;
  if (next >= ASSETS.length || !G.started) return false;
  if (!assetShopRequirementMet(ASSETS[next])) {
    toast(
      ASSETS[next].name + "은 " + ASSETS[next].requiredShops + "호점부터예요",
      "현재 개방 지점 " + openedShopCount() + "개 · 지점을 더 열어보세요",
    );
    playSound("deny");
    return false;
  }
  var price = ASSETS[next].price;
  if (!deductTotalMoney(price)) {
    toast(
      "돈이 부족해요",
      ASSETS[next].name + "까지 " + fmtNum(price - totalMoney()) + " 더 필요해요",
    );
    playSound("deny");
    return false;
  }
  profile.assetTier = next;
  updateHUD(true);
  saveProfile();
  saveGame();
  renderMyPage();
  playSound("unlock");
  confettiBurst(playerPos(), 70);
  toast(ASSETS[next].name + " 구매!", "마이페이지에서 자랑할 수 있어요");
  return true;
}
document.getElementById("assetBuyBtn").addEventListener("click", buyNextAsset);


/* 사진 저장 전용 프레임 합성.
   마이페이지 화면에는 프레임을 보여주지 않고, 저장할 때만
   three 장면 캡처 위에 크림 매트 프레임 + 안쪽 금선 + 아래 띠를 그린다.
   아래 띠: 왼쪽 로고 "HY FOOD TYCOON", 그 아래 "© HY STUDIO", 오른쪽 닉네임. */
function composeFramedAssetPhoto(sourceCanvas, nickname) {
  var srcW = sourceCanvas.width, srcH = sourceCanvas.height;
  if (!srcW || !srcH) return sourceCanvas;
  /* 글자가 또렷하게 보이도록 가로 1200px 기준으로 합성한다. */
  var W = 1200;
  var pad = 40;              /* 크림 매트 여백 */
  var bandH = 168;           /* 아래 띠 높이 */
  var imgW = W - pad * 2;
  var imgH = Math.round(imgW * srcH / srcW);
  var H = pad + imgH + bandH;
  var out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  var ctx = out.getContext("2d");
  if (!ctx) return sourceCanvas;

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* 크림 매트 배경 (모서리 둥글게, 바깥은 투명) */
  roundRect(0, 0, W, H, 44);
  ctx.fillStyle = "#fff8ec";
  ctx.fill();
  ctx.save();
  roundRect(0, 0, W, H, 44);
  ctx.clip();

  /* 자산 장면 사진 */
  ctx.save();
  roundRect(pad, pad, imgW, imgH, 26);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sourceCanvas, pad, pad, imgW, imgH);
  ctx.restore();

  /* 사진 안쪽 금선 */
  roundRect(pad + 7, pad + 7, imgW - 14, imgH - 14, 20);
  ctx.strokeStyle = "rgba(201, 154, 62, 0.9)";
  ctx.lineWidth = 3;
  ctx.stroke();
  /* 사진 테두리 */
  roundRect(pad, pad, imgW, imgH, 26);
  ctx.strokeStyle = "rgba(120, 84, 40, 0.25)";
  ctx.lineWidth = 2;
  ctx.stroke();

  /* 아래 띠 구분선 */
  var bandY = pad + imgH;
  ctx.beginPath();
  ctx.moveTo(pad, bandY + 18);
  ctx.lineTo(W - pad, bandY + 18);
  ctx.strokeStyle = "rgba(201, 154, 62, 0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();

  var fontFamily = '"Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
  /* 왼쪽: 로고 + 그 아래 저작권 */
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#26355e";
  ctx.font = "900 44px " + fontFamily;
  ctx.fillText("HY FOOD TYCOON", pad + 6, bandY + 84);
  ctx.fillStyle = "#8a7a63";
  ctx.font = "700 27px " + fontFamily;
  ctx.fillText("© HY STUDIO", pad + 8, bandY + 128);

  /* 오른쪽: 닉네임 크게 (길면 글자 크기 축소) */
  var nick = nickname || "버거사장";
  var nickMaxW = W * 0.42;
  var nickSize = 56;
  ctx.font = "900 " + nickSize + "px " + fontFamily;
  while (ctx.measureText(nick).width > nickMaxW && nickSize > 28) {
    nickSize -= 4;
    ctx.font = "900 " + nickSize + "px " + fontFamily;
  }
  ctx.textAlign = "right";
  ctx.fillStyle = "#26355e";
  ctx.fillText(nick, W - pad - 6, bandY + 108);

  ctx.restore();
  /* 바깥 테두리 */
  roundRect(1.5, 1.5, W - 3, H - 3, 43);
  ctx.strokeStyle = "rgba(201, 154, 62, 0.7)";
  ctx.lineWidth = 3;
  ctx.stroke();
  return out;
}

/* 현재 자산 장면을 PNG 사진으로 저장한다.
   모바일에서 파일 공유 시트가 지원되면 사진 앱 등에 저장할 수 있게 공유하고,
   그 외에는 다운로드 링크를 쓰며, 막히면 새 탭으로 이미지를 연다. */
var assetSavePhotoBusy = false;
function saveAssetPhoto() {
  if (assetSavePhotoBusy) return;
  var btn = document.getElementById("assetSavePhotoBtn");
  var canvas = document.getElementById("assetCanvas");
  var assetName =
    profile.assetTier >= 0 ? ASSETS[profile.assetTier].name : "사장님";
  var fileName = "hy-food-tycoon-" + assetName + ".png";
  assetSavePhotoBusy = true;
  btn.disabled = true;
  var framedCanvas = null;
  var originalText = btn.textContent;
  btn.textContent = "📸 저장 중…";

  function finish(message) {
    btn.textContent = message;
    setTimeout(function () {
      btn.textContent = originalText;
      btn.disabled = false;
      assetSavePhotoBusy = false;
    }, 1400);
  }
  function openImageFallback() {
    try {
      var opened = window.open((framedCanvas || canvas).toDataURL("image/png"), "_blank");
      finish(opened ? "📸 새 탭에서 저장해요" : "📸 저장이 막혔어요");
    } catch (e) {
      finish("📸 저장이 막혔어요");
    }
  }
  function downloadBlob(blob) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 4000);
    finish("📸 저장했어요!");
  }

  try {
    if (!myAssetScene) renderAssetBox();
    /* 클릭한 순간의 반짝이·사장님·자산이 그대로 담기도록 한 프레임 다시 그린다. */
    myAssetScene.render(G.time);
    /* 저장할 때만 프레임+저작권+닉네임을 합성한다 (화면에는 안 보임). */
    framedCanvas = composeFramedAssetPhoto(canvas, displayNickname());
    if (!framedCanvas.toBlob) {
      openImageFallback();
      return;
    }
    framedCanvas.toBlob(function (blob) {
      if (!blob) {
        openImageFallback();
        return;
      }
      var file = null;
      try {
        file = new File([blob], fileName, { type: "image/png" });
      } catch (e) {
        file = null;
      }
      if (
        file &&
        navigator.share &&
        navigator.canShare &&
        navigator.canShare({ files: [file] })
      ) {
        navigator
          .share({
            files: [file],
            title: "HY 푸드 타이쿤 현재 자산",
            text: assetName + " 앞에서 한 컷",
          })
          .then(function () {
            finish("📸 저장했어요!");
          })
          .catch(function (err) {
            if (err && err.name === "AbortError") finish(originalText);
            else downloadBlob(blob);
          });
      } else {
        downloadBlob(blob);
      }
    }, "image/png");
  } catch (e) {
    openImageFallback();
  }
}
document
  .getElementById("assetSavePhotoBtn")
  .addEventListener("click", saveAssetPhoto);

/* ============================================================ 자산 상점 */
/* HUD 상점 버튼 → 팝업에 자산 7단계를 리스트로 보여준다.
   미리보기는 랭킹 자산 장면과 같은 무대(buildAssetStage)를 쓰되 캐릭터 없이
   자산 모형만 뱅글뱅글 돌려 보여준다(사장님은 보유 후 랭킹 장면에서 등장).
   WebGL 컨텍스트를 아끼려고 렌더러 하나를 공유해 각 행 캔버스에 복사해 그린다. */
var assetShopOverlay = document.getElementById("assetShopOverlay");
var assetShopPreviews = null; /* { renderer, canvas, scenes:[{scene,cam,stage,rowCanvas}] } */
function buildAssetShopPreviews() {
  var list = document.getElementById("assetShopList");
  list.innerHTML = "";
  var off = document.createElement("canvas");
  var renderer = new THREE.WebGLRenderer({
    canvas: off,
    antialias: true,
    preserveDrawingBuffer: true, /* 행 캔버스로 복사하기 위해 필요 */
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  if ("outputColorSpace" in renderer && THREE.SRGBColorSpace)
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  var scenes = ASSETS.map(function (asset, tier) {
    var row = document.createElement("div");
    row.className = "asset-shop-row";
    row.innerHTML =
      '<div class="asset-shop-preview"><canvas></canvas></div>' +
      '<div class="asset-shop-info">' +
      '<div class="asset-shop-name">' + asset.name + "</div>" +
      '<div class="asset-shop-price">' + fmtNum(asset.price) + "</div>" +
      '<button class="asset-shop-buy" type="button"></button>' +
      "</div>";
    list.appendChild(row);
    var scene3 = new THREE.Scene();
    scene3.add(new THREE.HemisphereLight(0xfff6e0, 0x8ab8d9, 1.45));
    var sun3 = new THREE.DirectionalLight(0xfff1d6, 2.4);
    sun3.position.set(5, 9, 7);
    sun3.castShadow = true;
    sun3.shadow.mapSize.set(512, 512);
    sun3.shadow.camera.left = -7;
    sun3.shadow.camera.right = 7;
    sun3.shadow.camera.top = 8;
    sun3.shadow.camera.bottom = -3;
    scene3.add(sun3);
    var fill3 = new THREE.DirectionalLight(0xdceeff, 1.0);
    fill3.position.set(-6, 4, -5);
    scene3.add(fill3);
    scene3.add(new THREE.AmbientLight(0xffffff, 0.35));
    var stage = buildAssetStage(tier, profile.ownerGender, false);
    scene3.add(stage.group);
    scene3.background = stage.background;
    var cam = new THREE.PerspectiveCamera(38, 1.35, 0.1, 60);
    cam.position.set(stage.targetX + stage.camDist * 0.3, stage.camY, stage.camDist * 0.95);
    cam.lookAt(stage.targetX, stage.lookY, 0);
    var buyBtn = row.querySelector(".asset-shop-buy");
    buyBtn.addEventListener("click", function () {
      if (buyNextAsset()) renderAssetShop();
    });
    return {
      scene: scene3,
      cam: cam,
      stage: stage,
      row: row,
      canvas: row.querySelector("canvas"),
      buyBtn: buyBtn,
    };
  });
  assetShopPreviews = {
    renderer: renderer,
    canvas: off,
    scenes: scenes,
  };
}
/* 상점 전체 금액 표시 (자산·스타일 탭 공통) */
function updateShopTotal() {
  var total = totalMoney();
  document.getElementById("assetShopTotal").textContent = fmtNum(total);
  document.getElementById("assetShopBreakdown").innerHTML =
    shopMoneyBreakdown()
      .map(function (r) {
        return (
          "<span>" + r.theme.name + (r.current ? " (플레이 중)" : "") +
          " <b>" + fmtNum(r.amount) + "</b></span>"
        );
      })
      .join("");
  return total;
}
function renderAssetShop() {
  if (!assetShopPreviews) buildAssetShopPreviews();
  var total = updateShopTotal();
  var next = profile.assetTier + 1;
  assetShopPreviews.scenes.forEach(function (pv, tier) {
    var asset = ASSETS[tier];
    pv.row.classList.toggle("owned", tier <= profile.assetTier);
    pv.row.classList.toggle("locked", tier > next);
    if (tier <= profile.assetTier) {
      pv.buyBtn.textContent = "보유 중";
      pv.buyBtn.disabled = true;
    } else if (tier > next) {
      pv.buyBtn.textContent = ASSETS[next].name + " 먼저 구매";
      pv.buyBtn.disabled = true;
    } else if (!G.started) {
      pv.buyBtn.textContent = "가게 열고 구매";
      pv.buyBtn.disabled = true;
    } else if (!assetShopRequirementMet(asset)) {
      pv.buyBtn.textContent =
        asset.requiredShops + "호점 개방 필요 · 현재 " + openedShopCount() + "개";
      pv.buyBtn.disabled = true;
    } else if (total < asset.price) {
      pv.buyBtn.textContent =
        "돈 부족 · " + fmtNum(asset.price - total) + " 더 필요 (" +
        Math.min(100, Math.floor((total / asset.price) * 100)) + "%)";
      pv.buyBtn.disabled = true;
    } else {
      pv.buyBtn.textContent = asset.name + " 사기";
      pv.buyBtn.disabled = false;
    }
  });
}
/* 상점 팝업이 열려 있는 동안 보이는 행만 돌려 그린다 */
function renderAssetShopPreviews(t) {
  if (!assetShopPreviews || shopTab !== "asset") return;
  var listRect = document
    .getElementById("assetShopList")
    .getBoundingClientRect();
  var pv0 = assetShopPreviews;
  pv0.scenes.forEach(function (pv) {
    var rect = pv.canvas.getBoundingClientRect();
    if (rect.bottom < listRect.top || rect.top > listRect.bottom) return;
    var w = pv.canvas.clientWidth,
      h = pv.canvas.clientHeight;
    if (!w || !h) return;
    var ratio = pv0.renderer.getPixelRatio();
    if (pv.canvas.width !== Math.round(w * ratio)) {
      pv.canvas.width = Math.round(w * ratio);
      pv.canvas.height = Math.round(h * ratio);
    }
    pv0.renderer.setSize(w, h, false);
    pv.cam.aspect = w / h;
    pv.cam.updateProjectionMatrix();
    /* 미리보기 비율이 좁아지면 조금 뒤로 빼 회전 중 자산 끝이 잘리지 않게 */
    var shopFit = w / h >= 1.25 ? 1 : Math.min(1.15, 1.25 / Math.max(w / h, 0.8));
    pv.cam.position.set(
      pv.stage.targetX + pv.stage.camDist * shopFit * 0.3,
      pv.stage.camY,
      pv.stage.camDist * shopFit * 0.95,
    );
    pv.cam.lookAt(pv.stage.targetX, pv.stage.lookY, 0);
    animateAssetSparks(pv.stage.sparks, t);
    pv.stage.group.rotation.y = t * 0.55; /* 뱅글뱅글 자동 회전 */
    pv0.renderer.render(pv.scene, pv.cam);
    pv.canvas
      .getContext("2d")
      .drawImage(pv0.canvas, 0, 0, pv.canvas.width, pv.canvas.height);
  });
}

/* ── 상점 스타일 탭: 마스코트 옷 8종 ──
   미리보기는 마스코트 옷을 입은 사장님이 뱅글뱅글 도는 3D 장면.
   자산 미리보기와 같은 방식(렌더러 공유 + 보이는 행만 그리기). */
var styleShopPreviews = null;
var shopTab = "asset";
function buildStyleShopPreviews() {
  var list = document.getElementById("styleShopList");
  list.innerHTML = "";
  var off = document.createElement("canvas");
  var renderer = new THREE.WebGLRenderer({
    canvas: off,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  if ("outputColorSpace" in renderer && THREE.SRGBColorSpace)
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  var scenes = COSTUME_IDS.map(function (id) {
    var style = COSTUME_STYLES[id];
    var row = document.createElement("div");
    row.className = "asset-shop-row";
    row.innerHTML =
      '<div class="asset-shop-preview"><canvas></canvas></div>' +
      '<div class="asset-shop-info">' +
      '<div class="asset-shop-name">' + style.name + "</div>" +
      '<div class="asset-shop-price">' + fmtNum(BALANCE.styles.costumePrice) + "</div>" +
      '<button class="asset-shop-buy" type="button"></button>' +
      "</div>";
    list.appendChild(row);
    var scene3 = new THREE.Scene();
    scene3.background = gradientTexture(style.bg[0], style.bg[1]);
    scene3.add(new THREE.HemisphereLight(0xfff6e0, 0x8ab8d9, 1.45));
    var sun3 = new THREE.DirectionalLight(0xfff1d6, 2.4);
    sun3.position.set(4, 7, 6);
    sun3.castShadow = true;
    sun3.shadow.mapSize.set(512, 512);
    scene3.add(sun3);
    var fill3 = new THREE.DirectionalLight(0xdceeff, 1.0);
    fill3.position.set(-5, 3, -4);
    scene3.add(fill3);
    scene3.add(new THREE.AmbientLight(0xffffff, 0.35));
    var ground = cyl(scene3, 1.35, 1.45, 0.16, 0, -0.08, 0, 0xf7e3bd, 36);
    ground.receiveShadow = true;
    var owner = makeCharacter({
      role: "owner",
      gender: profile.ownerGender,
      hair: profile.ownerGender === "male" ? 0x3a2417 : 0x4a2c18,
      skin: 0xffd9b3,
      pants: 0x3a4a6b,
      shoes: 0xffffff,
      costume: id,
    });
    owner.armL.rotation.z = 0.35;
    owner.armR.rotation.z = -0.35;
    scene3.add(owner.group);
    var cam = new THREE.PerspectiveCamera(36, 1.35, 0.1, 40);
    cam.position.set(1.15, 1.65, 4.1);
    cam.lookAt(0, 1.0, 0);
    var buyBtn = row.querySelector(".asset-shop-buy");
    buyBtn.addEventListener("click", function () {
      if (buyCostume(id)) {
        renderStyleShop();
        renderAssetShop();
      }
    });
    return {
      id: id, scene: scene3, cam: cam, owner: owner,
      row: row, canvas: row.querySelector("canvas"), buyBtn: buyBtn,
    };
  });
  styleShopPreviews = { renderer: renderer, canvas: off, scenes: scenes };
}
function renderStyleShop() {
  if (!styleShopPreviews) buildStyleShopPreviews();
  var total = updateShopTotal();
  var price = BALANCE.styles.costumePrice;
  styleShopPreviews.scenes.forEach(function (pv) {
    var owned = profile.ownedCostumes.indexOf(pv.id) >= 0;
    var wearing = profile.equippedCostume === pv.id;
    pv.row.classList.toggle("owned", owned && !wearing);
    pv.row.classList.toggle("wearing", wearing);
    if (wearing) {
      pv.buyBtn.textContent = "착용 중";
      pv.buyBtn.disabled = true;
    } else if (owned) {
      pv.buyBtn.textContent = "입기";
      pv.buyBtn.disabled = false;
    } else if (!G.started) {
      pv.buyBtn.textContent = "가게 열고 구매";
      pv.buyBtn.disabled = true;
    } else if (total < price) {
      pv.buyBtn.textContent =
        "돈 부족 · " + fmtNum(price - total) + " 더 필요 (" +
        Math.min(100, Math.floor((total / price) * 100)) + "%)";
      pv.buyBtn.disabled = true;
    } else {
      pv.buyBtn.textContent = "사서 바로 입기";
      pv.buyBtn.disabled = false;
    }
  });
}
function renderStyleShopPreviews(t) {
  if (!styleShopPreviews || shopTab !== "style") return;
  var listRect = document.getElementById("styleShopList").getBoundingClientRect();
  var pv0 = styleShopPreviews;
  pv0.scenes.forEach(function (pv) {
    var rect = pv.canvas.getBoundingClientRect();
    if (rect.bottom < listRect.top || rect.top > listRect.bottom) return;
    var w = pv.canvas.clientWidth, h = pv.canvas.clientHeight;
    if (!w || !h) return;
    var ratio = pv0.renderer.getPixelRatio();
    if (pv.canvas.width !== Math.round(w * ratio)) {
      pv.canvas.width = Math.round(w * ratio);
      pv.canvas.height = Math.round(h * ratio);
    }
    pv0.renderer.setSize(w, h, false);
    pv.cam.aspect = w / h;
    pv.cam.updateProjectionMatrix();
    pv.owner.group.rotation.y = t * 0.7; /* 뱅글뱅글 자동 회전 */
    pv.owner.rig.position.y = Math.abs(Math.sin(t * 3 + pv.id.length)) * 0.045;
    animateCostumeSparkles(pv.owner.costumeSparks, t);
    pv0.renderer.render(pv.scene, pv.cam);
    pv.canvas.getContext("2d")
      .drawImage(pv0.canvas, 0, 0, pv.canvas.width, pv.canvas.height);
  });
}
/* ── 상점 장식 탭: 장식 테마 (DECORATION_THEMES 데이터로 목록 구성) ──
   미리보기는 테마 buildPreview 무대가 뱅글뱅글 도는 3D 장면.
   자산·스타일 미리보기와 같은 방식(렌더러 공유 + 보이는 행만 그리기). */
var decorShopPreviews = null;
function buildDecorShopPreviews() {
  var list = document.getElementById("decorShopList");
  list.innerHTML = "";
  var off = document.createElement("canvas");
  var renderer = new THREE.WebGLRenderer({
    canvas: off,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  if ("outputColorSpace" in renderer && THREE.SRGBColorSpace)
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05; /* 저녁 분위기 미리보기 */
  var scenes = DECORATION_IDS.map(function (id) {
    var theme = DECORATION_THEMES[id];
    var row = document.createElement("div");
    row.className = "asset-shop-row";
    row.innerHTML =
      '<div class="asset-shop-preview"><canvas></canvas></div>' +
      '<div class="asset-shop-info">' +
      '<div class="asset-shop-name">' + theme.name + "</div>" +
      '<div class="asset-shop-price">' + fmtNum(theme.price) + "</div>" +
      '<button class="asset-shop-buy" type="button"></button>' +
      "</div>";
    list.appendChild(row);
    var scene3 = new THREE.Scene();
    scene3.background = gradientTexture(theme.bg[0], theme.bg[1]);
    /* 나열 페이지처럼 조명을 낮춰 전구·촛불이 빛나게 */
    scene3.add(new THREE.HemisphereLight(0xfff6e0, 0x3a5f46, 0.55));
    var sun3 = new THREE.DirectionalLight(0xfff1d6, 0.9);
    sun3.position.set(4, 7, 6);
    sun3.castShadow = true;
    sun3.shadow.mapSize.set(512, 512);
    scene3.add(sun3);
    var fill3 = new THREE.DirectionalLight(0xffd9a0, 0.35);
    fill3.position.set(-5, 3, -4);
    scene3.add(fill3);
    scene3.add(new THREE.AmbientLight(0xffe9c4, 0.12));
    var ground = cyl(scene3, 2.5, 2.65, 0.16, 0, -0.08, 0, 0xe8d3ac, 36);
    ground.receiveShadow = true;
    var anim = newDecorAnim();
    var stage = theme.buildPreview(scene3, anim);
    var cam = new THREE.PerspectiveCamera(36, 1.35, 0.1, 40);
    cam.position.set(1.6, 2.1, 5.6);
    cam.lookAt(0, 1.25, 0);
    var buyBtn = row.querySelector(".asset-shop-buy");
    buyBtn.addEventListener("click", function () {
      var owned = profile.ownedDecorations.indexOf(id) >= 0;
      var active = profile.equippedDecoration === id;
      var ok = owned ? equipDecoration(active ? "" : id) : buyDecoration(id);
      if (ok) {
        renderDecorShop();
        renderAssetShop();
      }
    });
    return {
      id: id, scene: scene3, cam: cam, stage: stage, anim: anim,
      row: row, canvas: row.querySelector("canvas"), buyBtn: buyBtn,
    };
  });
  decorShopPreviews = { renderer: renderer, canvas: off, scenes: scenes };
}
function renderDecorShop() {
  if (!decorShopPreviews) buildDecorShopPreviews();
  var total = updateShopTotal();
  decorShopPreviews.scenes.forEach(function (pv) {
    var theme = DECORATION_THEMES[pv.id];
    var owned = profile.ownedDecorations.indexOf(pv.id) >= 0;
    var active = profile.equippedDecoration === pv.id;
    pv.row.classList.toggle("owned", owned && !active);
    pv.row.classList.toggle("wearing", active);
    if (active) {
      pv.buyBtn.textContent = "적용 중 · 눌러서 해제";
      pv.buyBtn.disabled = false;
    } else if (owned) {
      pv.buyBtn.textContent = "적용하기";
      pv.buyBtn.disabled = false;
    } else if (!G.started) {
      pv.buyBtn.textContent = "가게 열고 구매";
      pv.buyBtn.disabled = true;
    } else if (total < theme.price) {
      pv.buyBtn.textContent =
        "돈 부족 · " + fmtNum(theme.price - total) + " 더 필요 (" +
        Math.min(100, Math.floor((total / theme.price) * 100)) + "%)";
      pv.buyBtn.disabled = true;
    } else {
      pv.buyBtn.textContent = "사서 바로 적용";
      pv.buyBtn.disabled = false;
    }
  });
}
function renderDecorShopPreviews(t) {
  if (!decorShopPreviews || shopTab !== "decor") return;
  var listRect = document.getElementById("decorShopList").getBoundingClientRect();
  var pv0 = decorShopPreviews;
  pv0.scenes.forEach(function (pv) {
    var rect = pv.canvas.getBoundingClientRect();
    if (rect.bottom < listRect.top || rect.top > listRect.bottom) return;
    var w = pv.canvas.clientWidth, h = pv.canvas.clientHeight;
    if (!w || !h) return;
    var ratio = pv0.renderer.getPixelRatio();
    if (pv.canvas.width !== Math.round(w * ratio)) {
      pv.canvas.width = Math.round(w * ratio);
      pv.canvas.height = Math.round(h * ratio);
    }
    pv0.renderer.setSize(w, h, false);
    pv.cam.aspect = w / h;
    pv.cam.updateProjectionMatrix();
    pv.stage.rotation.y = Math.sin(t * 0.45) * 0.5; /* 좌우로 살랑살랑 */
    animateDecoration(pv.anim, t);
    pv0.renderer.render(pv.scene, pv.cam);
    pv.canvas.getContext("2d")
      .drawImage(pv0.canvas, 0, 0, pv.canvas.width, pv.canvas.height);
  });
}
function switchShopTab(tab) {
  shopTab = tab === "style" || tab === "decor" ? tab : "asset";
  document.getElementById("tabShopAsset").classList.toggle("active", shopTab === "asset");
  document.getElementById("tabShopStyle").classList.toggle("active", shopTab === "style");
  document.getElementById("tabShopDecor").classList.toggle("active", shopTab === "decor");
  document.getElementById("assetShopList").classList.toggle("hidden", shopTab !== "asset");
  document.getElementById("styleShopList").classList.toggle("hidden", shopTab !== "style");
  document.getElementById("decorShopList").classList.toggle("hidden", shopTab !== "decor");
  if (shopTab === "style") renderStyleShop();
  else if (shopTab === "decor") renderDecorShop();
  else renderAssetShop();
}
document.getElementById("tabShopAsset").addEventListener("click", function () {
  switchShopTab("asset"); playSound("pop");
});
document.getElementById("tabShopStyle").addEventListener("click", function () {
  switchShopTab("style"); playSound("pop");
});
document.getElementById("tabShopDecor").addEventListener("click", function () {
  switchShopTab("decor"); playSound("pop");
});
function openAssetShop() {
  ensureAudio();
  switchShopTab(shopTab);
  assetShopOverlay.classList.remove("hidden");
  playSound("pop");
}
function closeAssetShop() {
  assetShopOverlay.classList.add("hidden");
}
document.getElementById("assetShopBtn").addEventListener("click", openAssetShop);
document.getElementById("assetShopClose").addEventListener("click", closeAssetShop);
document.getElementById("assetShopDone").addEventListener("click", closeAssetShop);
assetShopOverlay.addEventListener("click", function (e) {
  if (e.target === assetShopOverlay) closeAssetShop();
});

/* ── 전체 랭킹 ──
   데이터는 데이터 계층(DataStore.fetchRankings)이 Supabase
   rankings 테이블에서 가져온다 (게스트도 조회 가능). */
function _escHtml(s) {
  return String(s).replace(/[<>&"']/g, function(c) {
    return { "<":"&lt;", ">":"&gt;", "&":"&amp;", '"':"&quot;", "'":'&#39;' }[c];
  });
}
function _grankRowHtml(rank, entry) {
  var cls = "grank-row";
  if (entry.isMe)  cls += " me";
  else if (rank===1) cls += " gold";
  else if (rank===2) cls += " silver";
  else if (rank===3) cls += " bronze";
  var assetName =
    entry.assetTier >= 0 && ASSETS[entry.assetTier]
      ? ASSETS[entry.assetTier].name
      : "";
  return '<div class="' + cls + '" data-nick="' + _escHtml(entry.nickname) + '">' +
    '<div class="grank-no">' + rank + '</div>' +
    '<div class="grank-nick">' + _escHtml(entry.nickname) + (entry.isMe ? " (나)" : "") + '</div>' +
    '<div class="grank-asset">' + assetName + '</div>' +
    '<div class="grank-shops">' + entry.shops + '곳</div>' +
    '<div class="grank-sales">' + fmtNum(entry.sales) + '</div>' +
    '</div>';
}
var currentRankList = [];
var rankRenderSeq = 0;
/* 게스트/익명 안내: 연동 완료면 숨기고, 익명이면 "브라우저 초기화 시
   기록 사라질 수 있다"는 안내로 바꾼다. */
function syncGuestRankNotice() {
  var notice = document.getElementById("grankGuestNotice");
  if (!notice) return;
  var mode = DataStore.getAccountState().mode;
  notice.classList.toggle("hidden", mode === "linked");
  var msgEl = notice.querySelector("strong");
  var descEl = notice.querySelector("span");
  if (mode === "anon") {
    if (msgEl) msgEl.textContent = "랭킹에 올라가 있어요";
    if (descEl)
      descEl.textContent =
        "계정 연동 없이는 브라우저 데이터를 초기화하거나 다른 기기를 쓰면 기록이 사라질 수 있어요. 연동하면 어디서든 이어할 수 있어요.";
  } else {
    if (msgEl) msgEl.textContent = "지금은 게스트예요";
    if (descEl)
      descEl.textContent =
        "랭킹 등록과 다른 기기 이어하기는 연동이 필요해요. 연동하지 않으면 기록은 이 브라우저에만 저장되고, 지금 보이는 내 순위는 미리 본 순위예요.";
  }
}
async function renderGlobalRank() {
  syncGuestRankNotice();
  var seq = ++rankRenderSeq;
  var myEntry = {
    nickname: displayNickname(), shops: openedShopCount(),
    sales: profile.totalSales, isMe: true,
    gender: profile.ownerGender, assetTier: profile.assetTier,
    costume: profile.equippedCostume,
  };
  document.getElementById("grankList").innerHTML =
    '<div class="grank-empty">랭킹을 불러오는 중이에요…</div>';
  document.getElementById("grankMyRow").innerHTML =
    _grankRowHtml("–", myEntry);
  currentRankList = [myEntry];
  /* 연동 또는 익명 상태면 내 최신 기록을 먼저 올리고 조회한다 */
  var acctMode = DataStore.getAccountState().mode;
  if (acctMode === "linked" || acctMode === "anon") {
    saveProfile();
    DataStore.setRankingMeta({ shopsOpened: openedShopCount() });
    await DataStore.flushServerSync();
  }
  var res = await DataStore.fetchRankings();
  if (seq !== rankRenderSeq) return; /* 그 사이 다시 열었으면 최신 것만 그림 */
  var list = (res.rows || []).map(function(e) {
    return {
      userId: e.userId || "",
      nickname: e.nickname, shops: e.shops, sales: e.sales, isMe: false,
      gender: e.gender === "male" ? "male" : "female",
      assetTier: typeof e.assetTier === "number" ? e.assetTier : -1,
      costume: costumeStyle(e.costume) ? e.costume : "",
    };
  });
  /* 서버 목록에서 내 행을 찾는다.
     1순위: user_id 일치 (닉네임이 달라도 정확히 내 행을 찾음)
     2순위: 닉네임 일치 (로그인 없는 경우 폴백) */
  var myUserId = DataStore.getAccountState().userId || "";
  var myNorm = DataStore.normalizeNickname(profile.nickname);
  var mineIdx = -1;
  if (myUserId) {
    for (var mi = 0; mi < list.length; mi++) {
      if (list[mi].userId === myUserId) { mineIdx = mi; break; }
    }
  }
  if (mineIdx < 0 && myNorm) {
    for (var mi = 0; mi < list.length; mi++) {
      if (DataStore.normalizeNickname(list[mi].nickname) === myNorm) {
        mineIdx = mi;
        break;
      }
    }
  }
  if (mineIdx >= 0) list[mineIdx] = myEntry;
  else list.push(myEntry);
  list.sort(function(a, b) { return b.sales - a.sales; });
  var myRank = -1;
  for (var i = 0; i < list.length; i++) { if (list[i].isMe) { myRank = i + 1; break; } }
  var html = "";
  /* 내 행도 리스트에 포함한다 (아래 고정 내 순위와 함께 표시).
     내 행은 .me 스타일로 하이라이트된다. */
  list.forEach(function(entry, idx) { html += _grankRowHtml(idx + 1, entry); });
  if (!res.ok) {
    html =
      '<div class="grank-empty">랭킹을 불러오지 못했어요.<br>' +
      "인터넷 연결을 확인하고 다시 열어주세요.</div>";
    myRank = "–";
  } else if (!res.rows || !res.rows.length) {
    /* 서버 기록이 아직 없으면 내 행 아래에 안내를 덧붙인다 */
    html +=
      '<div class="grank-empty">아직 랭킹 기록이 없어요.<br>' +
      (DataStore.getAccountState().mode === "linked"
        ? "첫 기록의 주인공이 되어보세요!"
        : "연동하면 내 기록도 여기에 올라가요.") +
      "</div>";
  }
  document.getElementById("grankList").innerHTML = html;
  document.getElementById("grankMyRow").innerHTML = _grankRowHtml(myRank, myEntry);
  currentRankList = list;
}
/* 랭킹에서 닉네임 클릭 → 그 사장님 프로필(자산 앞 장면) 보기.
   rankings 행(닉네임·자산 단계·성별·매출·마스코트 옷)만으로
   장면을 로컬에서 다시 그린다. 사진 파일은 저장하지 않는다. */
var otherAssetScene = null;
function openOtherProfile(entry) {
  if (!otherAssetScene)
    otherAssetScene = makeAssetScene(document.getElementById("otherAssetCanvas"));
  otherAssetScene.set(entry.assetTier, entry.gender, entry.costume || "");
  document.getElementById("otherName").textContent = entry.nickname + " 사장님";
  document.getElementById("otherAssetName").textContent =
    entry.assetTier >= 0 && ASSETS[entry.assetTier]
      ? ASSETS[entry.assetTier].name + " 앞에서 한 컷"
      : "아직 자산이 없어요";
  document.getElementById("otherStats").textContent =
    "연 가게 " + entry.shops + "곳 · 누적 매출 " + fmtNum(entry.sales);
  document.getElementById("profileOverlay").classList.remove("hidden");
  playSound("pop");
}
function closeOtherProfile() {
  document.getElementById("profileOverlay").classList.add("hidden");
}
function _rankRowClick(e) {
  var row = e.target.closest ? e.target.closest(".grank-row") : null;
  if (!row) return;
  var nick = row.getAttribute("data-nick");
  for (var i = 0; i < currentRankList.length; i++) {
    if (currentRankList[i].nickname === nick) {
      openOtherProfile(currentRankList[i]);
      return;
    }
  }
}
document.getElementById("grankList").addEventListener("click", _rankRowClick);
document.getElementById("grankMyRow").addEventListener("click", _rankRowClick);
document.getElementById("profileClose").addEventListener("click", closeOtherProfile);
document.getElementById("profileDone").addEventListener("click", closeOtherProfile);
document.getElementById("profileOverlay").addEventListener("click", function (e) {
  if (e.target === document.getElementById("profileOverlay")) closeOtherProfile();
});

/* 전체 랭킹 팝업 (내 기록은 마이페이지로 분리) */
function openRank() {
  ensureAudio();
  renderGlobalRank();
  rankOverlay.classList.remove("hidden");
  playSound("pop");
}
function closeRank() {
  rankOverlay.classList.add("hidden");
  if (document.activeElement && document.activeElement.blur)
    document.activeElement.blur();
}
document.getElementById("rankBtn").addEventListener("click", openRank);
document.getElementById("rankClose").addEventListener("click", closeRank);
document.getElementById("rankDone").addEventListener("click", closeRank);
/* 게스트 안내의 연동 버튼: 구글을 메인으로 두고, 이메일은
   보조로 둔다. 둘 다 랭킹 위에 연동 팝업을 연다. */
document
  .getElementById("grankGoogleLinkBtn")
  .addEventListener("click", openGoogleLink);
document
  .getElementById("grankEmailLinkBtn")
  .addEventListener("click", openEmailLink);
rankOverlay.addEventListener("click", function (e) {
  if (e.target === rankOverlay) closeRank();
});

/* 마이페이지 팝업: 내 기록 + 자산 장면·사진 저장 + 마스코트 옷장 */
var myPageOverlay = document.getElementById("myPageOverlay");
async function openMyPage() {
  ensureAudio();
  if (nickInput.value.trim()) {
    var nickResult = await tryApplyNickname(nickInput.value);
    if (!nickResult.ok) {
      showStartNickNotice(nickResult.message);
      playSound("deny");
      nickInput.focus();
      return;
    }
    hideStartNickNotice();
  }
  renderMyPage();
  myPageOverlay.classList.remove("hidden");
  playSound("pop");
}
function closeMyPage() {
  myPageOverlay.classList.add("hidden");
  if (document.activeElement && document.activeElement.blur)
    document.activeElement.blur();
}
document.getElementById("myPageBtn").addEventListener("click", openMyPage);
document.getElementById("startRankBtn").addEventListener("click", openRank);
document.getElementById("myPageClose").addEventListener("click", closeMyPage);
document.getElementById("myPageDone").addEventListener("click", closeMyPage);
myPageOverlay.addEventListener("click", function (e) {
  if (e.target === myPageOverlay) closeMyPage();
});
nickInput.addEventListener("keydown", function (e) {
  if (e.key === "Enter") document.getElementById("startBtn").click();
});
document.addEventListener("keydown", function (e) {
  /* 연동 팝업이 설정 위에 겹쳐 있으면 그것부터 닫는다 */
  if (e.key === "Escape" && !googleLinkOverlay.classList.contains("hidden")) {
    closeGoogleLink();
    return;
  }
  if (e.key === "Escape" && !emailLinkOverlay.classList.contains("hidden")) {
    closeEmailLink();
    return;
  }
  if (e.key === "Escape" && !rankOverlay.classList.contains("hidden"))
    closeRank();
  if (e.key === "Escape" && !myPageOverlay.classList.contains("hidden"))
    closeMyPage();
  if (e.key === "Escape" && !shopOverlay.classList.contains("hidden"))
    closeShop();
  if (e.key === "Escape" && !assetShopOverlay.classList.contains("hidden"))
    closeAssetShop();
  if (e.key === "Escape" && !tutorialOverlay.classList.contains("hidden"))
    closeTutorial();
  if (e.key === "Escape" && !settingsOverlay.classList.contains("hidden")) {
    /* 문서 보는 중이면 설정 목록으로, 목록이면 팝업 닫기 */
    if (settingsDocOpen) showSettingsList();
    else closeSettings();
  }
});

/* 가게 전환 팝업 */
var shopOverlay = document.getElementById("shopOverlay");
var SHOP_ICON_SVG = {
  burger:
    '<svg viewBox="0 0 24 24" fill="none" stroke="#3a2417" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10a7 5.5 0 0 1 14 0z"/><path d="M4 14c2.7 1.8 5.3-1.8 8 0s5.3-1.8 8 0"/><path d="M5 17h14v1.5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18.5z"/></svg>',
  pizzaBox:
    '<svg viewBox="0 0 24 24" fill="none" stroke="#3a2417" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.5 4.2 8.6a10.5 10.5 0 0 1 15.6 0z"/><path d="M4.2 8.6a10.5 10.5 0 0 1 15.6 0"/><path d="M9.2 11.4h.01M13.8 13.6h.01M11.4 16.4h.01" stroke-width="2.6"/></svg>',
  donut:
    '<svg viewBox="0 0 24 24" fill="none" stroke="#3a2417" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/></svg>',
  sushiTray:
    '<svg viewBox="0 0 24 24" fill="none" stroke="#3a2417" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 15a5 3 0 0 1 10 0H7z"/><path d="M7 15h10v1.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 16.5V15z"/><path d="M9 10c0-1.8 1.3-3 3-3s3 1.2 3 3"/></svg>',
  ramenBowl:
    '<svg viewBox="0 0 24 24" fill="none" stroke="#3a2417" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13h14"/><path d="M5 13c0 3.5 3.1 6 7 6s7-2.5 7-6"/><path d="M8 10c0-1.5 1-2.5 2-2.5M13 10c0-1.5 1-2.5 2-2.5"/></svg>',
  cakePlate:
    '<svg viewBox="0 0 24 24" fill="none" stroke="#3a2417" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c-1.5 0-3 1-3 2.5V7H6a2 2 0 0 0-2 2v9h16V9a2 2 0 0 0-2-2h-3V5.5C15 4 13.5 3 12 3z"/><path d="M4 14h16"/></svg>',
  iceCreamCone:
    '<svg viewBox="0 0 24 24" fill="none" stroke="#3a2417" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10a5 5 0 0 1 10 0"/><path d="M6.5 10.5h11L12 21z"/><path d="M9 14.5h6"/></svg>',
  bungeoppang:
    '<svg viewBox="0 0 24 24" fill="none" stroke="#3a2417" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12c2.5-3.5 6-5.5 9.5-5.5 3 0 5.5 2 7.5 5.5-2 3.5-4.5 5.5-7.5 5.5C10 17.5 6.5 15.5 4 12z"/><path d="M4 12 2 8.5M4 12l-2 3.5"/><path d="M16.5 10.5h.01" stroke-width="2.6"/></svg>', 
};
function renderShopList() {
  /* 현재 가게 스냅샷을 최신으로 맞춰 자동 수익 계산이 정확하게 */
  if (G.started) SHOPS[G.themeId] = snapshotCurrentShop();
  var list = document.getElementById("shopList");
  list.innerHTML = "";
  THEMES.forEach(function (theme) {
    var state = SHOPS[theme.id];
    var unlocked = isThemeUnlocked(theme);
    var current = theme.id === G.themeId;
    var row = document.createElement("button");
    row.className =
      "shop-row" + (current ? " current" : unlocked ? "" : " locked");
    var sub, go;
    if (current) {
      var curStar = shopStar(theme);
      sub =
        starText(curStar) +
        " · Lv." +
        G.level +
        " · " +
        menuTierInfo(theme, G.menuTier).name +
        " · 보유 " +
        fmtNum(G.money);
      go = "플레이 중";
    } else if (!unlocked) {
      sub =
        unlockDesc(theme) + (state ? "<br>진행 데이터는 보관 중이에요" : "");
      go = "잠김";
    } else if (!state) {
      sub = "새 가게가 열렸어요! 눌러서 오픈해요";
      go = "오픈하기";
    } else {
      var rateMin = passiveRatePerMin(theme, state);
      var pending = Math.floor(state.pendingPassive || 0);
      var star = shopStar(theme, state);
      sub =
        starText(star) +
        " · Lv." +
        state.level +
        " · " +
        menuTierInfo(theme, state.menuTier).name +
        "<br>자동 수익 분당 " +
        fmtNum(Math.round(rateMin)) +
        (starAutoBonus(star) > 0
          ? " (별 보너스 +" + Math.round(starAutoBonus(star) * 100) + "%)"
          : "") +
        " · 누적 +" +
        fmtNum(pending);
      go = "이동하기";
    }
    row.innerHTML =
      '<span class="shop-ico" style="background:' +
      theme.colors.chip +
      '">' +
      (SHOP_ICON_SVG[theme.stackShape] || SHOP_ICON_SVG.burger) +
      "</span>" +
      '<span class="shop-who"><span class="shop-name">' +
      theme.name +
      "</span>" +
      '<span class="shop-sub" style="display:block">' +
      sub +
      "</span></span>" +
      '<span class="shop-go">' +
      go +
      "</span>";
    if (unlocked && !current) {
      row.addEventListener("click", function () {
        closeShop();
        switchShop(theme.id);
      });
    }
    list.appendChild(row);
  });
}
function openShop() {
  ensureAudio();
  renderShopList();
  shopOverlay.classList.remove("hidden");
  playSound("pop");
}
function closeShop() {
  shopOverlay.classList.add("hidden");
}
document.getElementById("shopBtn").addEventListener("click", openShop);
document.getElementById("shopClose").addEventListener("click", closeShop);
document.getElementById("shopDone").addEventListener("click", closeShop);
shopOverlay.addEventListener("click", function (e) {
  if (e.target === shopOverlay) closeShop();
});

function beginGame() {
  G.started = true;
  document.getElementById("startOverlay").classList.add("hidden");
  startMusic(); /* 사용자 상호작용 뒤라 배경음악 재생 가능 */
  playSound("unlock");
  if (restoredFromSave) {
    toast(
      displayNickname() + " 사장님, 이어서 플레이해요!",
      "Lv." + G.level + " · 보유 " + fmtNum(G.money),
    );
  } else {
    toast(
      displayNickname() + " 사장님, 가게 오픈!",
      "주방에서 " + G.theme.foodName + "를 받아보세요",
    );
  }
  saveGame();
}
nickInput.addEventListener("input", hideStartNickNotice);
document.getElementById("startBtn").addEventListener("click", async function () {
  ensureAudio();
  if (nickInput.value.trim()) {
    var nickResult = await tryApplyNickname(nickInput.value);
    if (!nickResult.ok) {
      showStartNickNotice(nickResult.message);
      playSound("deny");
      nickInput.focus();
      return;
    }
    hideStartNickNotice();
  } else if (!profile.nickname) {
    profile.nickname = "버거사장";
    nickInput.value = profile.nickname;
    saveProfile();
  }
  document.getElementById("startOverlay").classList.add("hidden");
  /* 처음 시작하는 사람에게는 게임 설명을 먼저 보여주고, 닫으면 시작한다 */
  if (!profile.tutorialSeen) openTutorial(true, false);
  else beginGame();
});

/* ============================================================ 메인 루프 */
var lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  try {
    var realDt = Math.max(0, (now - lastT) / 1000);
    var dt = Math.min(0.033, realDt); /* 물리·애니메이션용 제한 */
    lastT = now;
    G.time += dt;

    updatePlayer(dt);
    if (G.started) {
      updateSpawning(dt);
      G.employees.forEach(function (e) {
        updateEmployee(e, dt);
      });
      updateDelivery(dt);
      updatePads(dt);
      updateGuide(dt);
      tickPassiveIncome(realDt); /* 자동 수익은 실제 시간 기준 */
      G.saveTimer += dt;
      if (G.saveTimer >= 2.5) {
        G.saveTimer = 0;
        saveGame();
      }
    }
    G.customers.forEach(function (cust) {
      updateCustomer(cust, dt);
    });

    /* 요리사 애니메이션 */
    if (cook) {
      cook.armR.rotation.x = -0.9 + Math.sin(G.time * 5.2) * 0.45;
      cook.armL.rotation.x = -0.5 + Math.cos(G.time * 5.2) * 0.2;
      cook.rig.position.y = Math.abs(Math.sin(G.time * 5.2)) * 0.03;
      cook.group.rotation.y = cook.facing + Math.sin(G.time * 0.9) * 0.18;
    }
    grillItems.forEach(function (it, i) {
      if (it.userData.baseY === undefined) it.userData.baseY = it.position.y;
      it.position.y =
        it.userData.baseY + Math.max(0, Math.sin(G.time * 7 + i * 1.7)) * 0.015;
    });
    if (G._pickupRing) {
      var pr = 1 + Math.sin(G.time * 3.4) * 0.1;
      G._pickupRing.scale.set(pr, pr, 1);
      G._pickupRing.material.opacity =
        player.stack.count < G.carryCap ? 0.75 : 0.25;
    }
    G.tables.forEach(function (t) {
      if (t.ring.visible) {
        var rs = 1 + Math.sin(G.time * 5) * 0.16;
        t.ring.scale.set(rs, rs, 1);
      }
      if (t.popT > 0) {
        t.popT = Math.max(0, t.popT - dt * 1.8);
        var s = 1 + Math.sin(t.popT * Math.PI) * 0.22;
        t.group.scale.set(s, 2 - s, s);
        if (t.popT === 0) t.group.scale.set(1, 1, 1);
      }
    });
    if (sideStation && sideStation.popT > 0) {
      sideStation.popT = Math.max(0, sideStation.popT - dt * 1.8);
      var fs = 1 + Math.sin(sideStation.popT * Math.PI) * 0.15;
      sideStation.group.scale.set(fs, 2 - fs, fs);
      if (sideStation.popT === 0) sideStation.group.scale.set(1, 1, 1);
    }

    if (G.expandAnim) {
      G.expandAnim.t += dt / 0.9;
      var et = Math.min(1, G.expandAnim.t);
      var ease = 1 - Math.pow(1 - et, 3);
      var ea = G.expandAnim;
      G.zoomExp = ea.fromZoom + (ea.toZoom - ea.fromZoom) * ease;
      var curExp = ea.fromExp + (ea.toExp - ea.fromExp) * ease;
      setStoreSize(curExp);
      layoutSouthPads(curExp); /* 1차 확장 때 남쪽 패드 3개가 한 칸 뒤로 */
      layoutChristmasBulbStrings(curExp); /* 전구 줄도 벽 끝까지 따라 늘어난다 */
      resize();
      if (et >= 1) {
        G.expandAnim = null;
        if (G.pendingExpand) {
          var pe = G.pendingExpand;
          G.pendingExpand = null;
          finishExpansion(pe.level, false);
        }
      }
    }

    if (decorOn()) animateDecoration(decorAnim, G.time);
    updateDecorationLighting(dt);
    updateDevMetrics(dt);
    updateFly(dt);
    updateConfetti(dt);
    updateHearts(dt);
    updatePopups(dt);

    /* 카메라 팔로우: 캐릭터를 화면 중앙 근처에 두고 부드럽게 따라간다.
       확장 단계에 따른 줌아웃(resize)은 그대로 두고 위치만 추적하며,
       매장 경계 밖으로 너무 벗어나지 않게 중심 이동 범위를 제한한다. */
    var p = playerPos();
    var aspect = window.innerWidth / window.innerHeight;
    var marginX = aspect < 0.95 ? 2.3 : aspect < 1.45 ? 3.2 : 4.2;
    var marginZ = aspect < 0.95 ? 1.9 : 2.5;
    var lookX = clamp(player.vx * 0.12, -0.6, 0.6);
    var lookZ = clamp(player.vz * 0.12, -0.6, 0.6);
    camGoal.set(
      clamp(p.x + lookX, BOUNDS.xMin + marginX, BOUNDS.x - marginX),
      0,
      clamp(p.z + lookZ, BOUNDS.zMin + marginZ, BOUNDS.zMax - marginZ),
    );
    if (!G.started) {
      var center = storeCenter();
      camGoal.set(center.x, 0, center.z);
    }
    camTarget.lerp(camGoal, Math.min(1, dt * 4.2));
    /* 사용자 줌을 목표 배율로 부드럽게 따라간다 */
    if (Math.abs(userZoomTarget - userZoom) > 0.0005) {
      userZoom += (userZoomTarget - userZoom) * Math.min(1, dt * 10);
      if (Math.abs(userZoomTarget - userZoom) <= 0.0005)
        userZoom = userZoomTarget;
      applyCameraFrustum();
    }
    placeCamera();
    updateDeliveryDirection();

    /* 접속 인트로 중에는 인트로 장면만 그리고, 페이드아웃이 시작되면
       게임 장면도 함께 그려 시작 화면으로 자연스럽게 넘어간다. */
    if (intro.active) updateIntro(dt);
    if (!intro.active || intro.fading) renderer.render(scene, camera);
    if (!intro.active && !document.getElementById("startOverlay").classList.contains("hidden")) {
      genderPreviewFemale.render(G.time, profile.ownerGender !== "male");
      genderPreviewMale.render(G.time, profile.ownerGender === "male");
    }
    if (!myPageOverlay.classList.contains("hidden") && myAssetScene)
      myAssetScene.render(G.time);
    if (
      !document.getElementById("profileOverlay").classList.contains("hidden") &&
      otherAssetScene
    )
      otherAssetScene.render(G.time);
    if (!assetShopOverlay.classList.contains("hidden")) {
      renderAssetShopPreviews(G.time);
      renderStyleShopPreviews(G.time);
      renderDecorShopPreviews(G.time);
    }
  } catch (err) {
    var b = document.getElementById("errBox");
    b.style.display = "block";
    b.textContent = "오류: " + (err && err.message ? err.message : err);
    throw err;
  }
}
requestAnimationFrame(frame);
