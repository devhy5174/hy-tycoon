import { THEMES, themeById, menuTierInfo } from "./data/themes.js";
import { roundCost, scalingCost } from "./data/balance.js";
import { DataStore } from "./data/store.js"; /* 저장·랭킹·계정 데이터 계층 */
import { makeFood, makeSideItem, makeCompanionDrink } from "./themes/shapes.js";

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
    money: theme.startMoney,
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
/* ★★★ 지점 잠금 임시 해제 스위치 ★★★
   포스터 확인용 임시 해제입니다. 모든 지점(버거·피자·도넛·스시·라멘·디저트 카페)이
   바로 열립니다. 다시 잠그려면 아래 true를 false로 바꾸세요.
   false로 바꾸면 원래 잠금(앞 지점 매장 확장 4차 해금)으로 즉시 돌아갑니다.
   원래 해금 조건 데이터(js/data/themes.js의 unlock)와 판정 로직은 그대로 있습니다. */
var DEV_UNLOCK_ALL = false;
/* 해금 판정은 조건 달성 여부로만 한다.
   테스트 등으로 진행 데이터(SHOPS)가 이미 있어도 조건 미달성이면 잠긴 상태로 두고,
   데이터는 보존했다가 조건을 달성하면 그대로 이어서 플레이한다. */
function isThemeUnlocked(theme) {
  if (DEV_UNLOCK_ALL) return true; /* 임시 해제 중: 전 지점 개방 */
  if (!theme.unlock) return true;
  var u = theme.unlock;
  if (u.type === "expansion") {
    /* 현재 가게 확장 단계와 저장된 스냅샷 중 큰 쪽 기준 (확장은 줄어들지 않음) */
    var base = Math.max(
      u.shop === G.themeId ? G.expansion : 0,
      SHOPS[u.shop] ? SHOPS[u.shop].expansion : 0,
    );
    /* 앞 지점 자체가 잠겨 있으면(테스트 진행분) 그 확장 단계로 다음 지점을 열 수 없다 */
    return base >= u.value && isThemeUnlocked(themeById(u.shop));
  }
  return false;
}
/* 실제로 열린 가게 수 (잠긴 테스트 진행분은 세지 않음) */
function openedShopCount() {
  return THEMES.filter(function (theme) {
    return (
      isThemeUnlocked(theme) && (SHOPS[theme.id] || theme.id === G.themeId)
    );
  }).length;
}
function unlockDesc(theme) {
  var u = theme.unlock;
  if (!u) return "";
  if (u.type === "expansion")
    return themeById(u.shop).name + " 매장 확장 " + u.value + "차 달성 시 오픈";
  return "조건 달성 시 오픈";
}
function shopPrice(theme, state) {
  var base = menuTierInfo(theme, state.menuTier).price;
  return base + Math.floor((state.level - 1) * Math.max(1, base * 0.05));
}
/* 자동 수익(시간당): 단가와 가게 규모(직원·테이블)에 비례한다 */
function passiveRatePerHour(theme, state) {
  if (!state) return 0;
  return Math.round(
    shopPrice(theme, state) *
      (4 + state.employees * 2 + state.unlockedCount * 0.5),
  );
}

/* ============================================================ 상태 */
var G = {
  started: false,
  themeId: "burger",
  theme: THEMES[0],
  money: 20,
  price: 10,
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
/* 레벨이 오를 때마다 단가가 최소 1씩 오른다 (레벨업 보상) */
function recalcPrice() {
  var base = menuTierInfo(G.theme, G.menuTier).price;
  G.price = base + Math.floor((G.level - 1) * Math.max(1, base * 0.05));
  return G.price;
}
function maxEmployees() {
  return 3 + G.expansion;
}
/* 매장 확장은 공간(테이블 최대 개수·직원 최대 인원)만 늘리고,
   테이블 자체는 테이블 추가 패드에서 하나씩 따로 산다 */
function maxTables() {
  return 4 + G.expansion * 2;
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
var BOUNDS = { x: 6.05, zMin: -4.55, zMax: 4.65 };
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

scene.add(new THREE.HemisphereLight(0xfff6e0, 0x7fae5a, 0.95));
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
  menuMesh = null;
  cook = null;
  sideStation = null;
  guideArrow = null;
  guideRing = null;
  bubbleRedraws = [];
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
  donut:
    "M12 3a9 9 0 1 0 0 18A9 9 0 0 0 12 3z M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  sushi:
    "M7 15a5 3 0 0 1 10 0H7z M7 15h10v1.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 16.5V15z M9 10c0-1.8 1.3-3 3-3s3 1.2 3 3",
  ramen:
    "M5 13h14 M5 13c0 3.5 3.1 6 7 6s7-2.5 7-6 M8 10c0-1.5 1-2.5 2-2.5 M12 10c0-1.5 1-2.5 2-2.5",
  cake: "M12 3c-1.5 0-3 1-3 2.5V7H6a2 2 0 0 0-2 2v9h16V9a2 2 0 0 0-2-2h-3V5.5C15 4 13.5 3 12 3z M4 14h16 M9 7h6",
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
  function draw(n, happy) {
    lastBubble = [n, happy];
    ctx.clearRect(0, 0, 256, 176);
    bubbleBox(ctx, 26, 12, 204, 118, BUBBLE_BG);
    if (happy) {
      ctx.fillStyle = "#e33e2b";
      ctx.beginPath();
      ctx.moveTo(128, 108);
      ctx.bezierCurveTo(70, 66, 88, 26, 112, 40);
      ctx.bezierCurveTo(122, 46, 128, 54, 128, 60);
      ctx.bezierCurveTo(128, 54, 134, 46, 144, 40);
      ctx.bezierCurveTo(168, 26, 186, 66, 128, 108);
      ctx.fill();
    } else if (G.theme.stackShape === "cakePlate") {
      /* 케이크 아이콘 — 접시 + 조각 케이크 + 토핑 */
      var cakeC = [
        "#fce4ec",
        "#8b4513",
        "#fff3c4",
        "#c5e8b0",
        "#ffc9d6",
        "#ffd23e",
        "#fff3c4",
      ][Math.min(G.menuTier, 6)];
      var tpC = [
        "#e33e5a",
        "#3b2412",
        "#ffa62b",
        "#58b368",
        "#ff6b8a",
        "#ffffff",
        "#e33e2b",
      ][Math.min(G.menuTier, 6)];
      /* 접시 */
      ctx.fillStyle = "#ffeef5";
      ctx.beginPath();
      ctx.ellipse(90, 82, 36, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      /* 케이크 조각 (부채꼴) */
      ctx.fillStyle = cakeC;
      ctx.beginPath();
      ctx.moveTo(90, 82);
      ctx.arc(90, 82, 28, -0.6, 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      /* 크림 층 */
      ctx.fillStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(90 + 28 * Math.cos(-0.6), 82 + 28 * Math.sin(-0.6));
      ctx.arc(90, 82, 22, -0.6, 0.6);
      ctx.stroke();
      /* 토핑 */
      ctx.fillStyle = tpC;
      ctx.beginPath();
      ctx.arc(
        90 + 22 * Math.cos(0),
        82 + 22 * Math.sin(0) - 4,
        7,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.fillStyle = BUBBLE_TITLE;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = "800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×" + n, 140, 74);
    } else if (G.theme.stackShape === "ramenBowl") {
      /* 라멘 아이콘 — 그릇 + 국물 + 면 */
      var soupC = [
        "#8a5a2b",
        "#d9a441",
        "#f3e5c3",
        "#c22e1f",
        "#6b4a2f",
        "#ffc93e",
        "#ffd23e",
      ][Math.min(G.menuTier, 6)];
      var bowlC = [
        "#2e4a6b",
        "#2e4a6b",
        "#c22e1f",
        "#1e2b26",
        "#3b2f4a",
        "#ffc93e",
        "#fff3c4",
      ][Math.min(G.menuTier, 6)];
      /* 그릇 몸통 */
      ctx.fillStyle = bowlC;
      ctx.beginPath();
      ctx.ellipse(90, 82, 36, 20, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      /* 테두리 */
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(90, 62, 38, 8, 0, Math.PI, 0);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      /* 국물 + 면 */
      ctx.fillStyle = soupC;
      ctx.beginPath();
      ctx.ellipse(90, 62, 34, 6, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "#f7d774";
      ctx.beginPath();
      ctx.ellipse(84, 60, 16, 5, 0.3, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = BUBBLE_TITLE;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = "800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×" + n, 140, 74);
    } else if (G.theme.stackShape === "sushiTray") {
      /* 스시 아이콘 — 흰 밥 위에 티어별 네타 */
      var sushiC = [
        "#ff9e7a",
        "#e33e5a",
        "#ffb3a0",
        "#8a5a3b",
        "#ffa62b",
        "#ffc93e",
        "#ffd23e",
      ][Math.min(G.menuTier, 6)];
      ctx.fillStyle = "#f8f8f8"; /* 밥 */
      ctx.beginPath();
      ctx.ellipse(90, 80, 36, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      ctx.fillStyle = sushiC; /* 네타 */
      ctx.beginPath();
      ctx.ellipse(90, 63, 32, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      ctx.fillStyle = BUBBLE_TITLE;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = "800 56px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
      ctx.fillText("×" + n, 140, 74);
    } else if (G.theme.stackShape === "donut") {
      /* 도넛 아이콘 */
      var frostC = [
        "#ffd23e",
        "#ff9eb5",
        "#4a2912",
        "#ff6b8a",
        "#c77dff",
        "#ffc93e",
        "#ffd23e",
      ][Math.min(G.menuTier, 6)];
      ctx.fillStyle = "#f5c27a";
      ctx.beginPath();
      ctx.arc(92, 74, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      ctx.fillStyle = frostC;
      ctx.beginPath();
      ctx.arc(92, 74, 25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = BUBBLE_BG;
      ctx.beginPath();
      ctx.arc(92, 74, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      ctx.fillStyle = BUBBLE_TITLE;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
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
    tex.needsUpdate = true;
  }
  /* 기다림 말풍선: 주문 말풍선과 같은 크림 배경·테두리·꼬리, 가운데 이모티콘 표정만 크게 */
  function drawWait(text) {
    lastBubble = ["wait", text];
    ctx.clearRect(0, 0, 256, 176);
    bubbleBox(ctx, 26, 12, 204, 118, BUBBLE_BG);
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
    ctx.fillText(text, 128, 74);
    tex.needsUpdate = true;
  }
  bubbleRedraws.push(function () {
    if (!lastBubble) return;
    if (lastBubble[0] === "wait") drawWait(lastBubble[1]);
    else draw(lastBubble[0], lastBubble[1]);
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
  var anchor = tray ? { x: 0, y: 1.06, z: 0.58 } : { x: 0, y: 1.98, z: 0 };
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
      return n > 8
        ? Math.max(0.085, Math.min(baseSpacing, 1.55 / (n - 1)))
        : baseSpacing;
    }
    /* 많이 쌓일수록 간격을 좁혀 탑이 화면 밖으로 나가지 않게 */
    return n > 12
      ? Math.max(0.09, ((baseSpacing / 0.215) * 2.7) / n)
      : baseSpacing;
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
  burger: { stripe: 0xe33e2b, apron: 0xe33e2b, hat: 0x35507a, icon: "burger" },
  pizza: { stripe: 0x3e9e5f, apron: 0x3e9e5f, hat: 0xc22e1f, icon: "pizza" },
  donut: { stripe: 0xa855f7, apron: 0xc77dff, hat: 0x7c3aed, icon: "donut" },
  sushi: { stripe: 0x2e4a6b, apron: 0x2e4a6b, hat: 0x1e2b40, icon: "sushi" },
  ramen: { stripe: 0x2e2e2e, apron: 0xc22e1f, hat: 0x1e1e1e, icon: "ramen" },
  dessert: { stripe: 0xe85d75, apron: 0xf06a8a, hat: 0xe85d75, icon: "cake" },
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
function makeCharacter(opt) {
  opt = opt || {};
  var role = opt.role || "customer";
  var g = new THREE.Group(),
    rig = new THREE.Group();
  g.add(rig);
  var skin = opt.skin || SKIN[0],
    pants = opt.pants || 0x3a4a6b,
    hair = opt.hair || 0x5a3a22;
  var staff =
    role === "staff" ? STAFF_STYLE[opt.themeId] || STAFF_STYLE.burger : null;
  /* 음식 모형 나열 페이지 직원 헤어: 도넛·스시·라멘·디저트는 헤어 색·스타일·장식을 페이지와 동일하게 */
  var STAFF_HAIR = {
    donut: 0x6b4226,
    sushi: 0x1e1e24,
    ramen: 0x2b2118,
    dessert: 0x5a3a22,
  };
  var themedHair = !!(staff && STAFF_HAIR[opt.themeId]);
  if (themedHair) hair = STAFF_HAIR[opt.themeId];
  var sideHair =
    themedHair && (opt.themeId === "donut" || opt.themeId === "dessert");
  var shirt = role === "owner" || staff ? 0xffffff : opt.shirt || 0x4aa3df;
  var sleeveColor = role === "owner" ? 0x24406e : staff ? staff.stripe : shirt;

  function limb(x, y, color, w, len) {
    var pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    rig.add(pivot);
    box(pivot, w, len, w + 0.02, 0, -len / 2 + 0.04, 0, color);
    return pivot;
  }
  /* 다리 (짧고 통통하게) */
  var legL = limb(-0.16, 0.56, pants, 0.22, 0.52),
    legR = limb(0.16, 0.56, pants, 0.22, 0.52);
  [legL, legR].forEach(function (leg) {
    box(leg, 0.23, 0.1, 0.34, 0, -0.5, 0.07, opt.shoes || 0x333333);
    sph(leg, 0.115, 0, -0.5, 0.22, opt.shoes || 0x333333, 1, 0.55, 1);
  });
  /* 몸통: 통통한 배 */
  var torso = cyl(rig, 0.33, 0.43, 0.64, 0, 0.89, 0, shirt, 24);
  torso.scale.z = 0.9;
  var belly = sph(rig, 0.37, 0, 0.84, 0.02, shirt, 1.02, 0.92, 0.9);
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
  if (role === "owner") {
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
    texPlane(
      rig,
      0.15,
      0.15,
      -0.19,
      1.0,
      0.385,
      iconTexture(staff.icon, staff.stripe),
    );
    /* 등판 큰 아이콘 */
    texPlane(
      rig,
      0.42,
      0.42,
      0,
      1.02,
      -0.385,
      iconTexture(staff.icon, staff.stripe),
      Math.PI,
    );
    addWaistApron(rig, staff.apron);
  } else if (opt.apron !== undefined && opt.apron !== null) {
    box(rig, 0.48, 0.56, 0.07, 0, 0.84, 0.32, opt.apron);
    box(rig, 0.48, 0.09, 0.08, 0, 1.1, 0.32, opt.apron);
  }

  /* 머리: 크고 둥글게 */
  sph(rig, 0.36, 0, 1.54, 0, skin, 1, 0.95, 0.96);
  sph(rig, 0.09, -0.35, 1.52, 0, skin, 0.55, 0.8, 0.8);
  sph(rig, 0.09, 0.35, 1.52, 0, skin, 0.55, 0.8, 0.8);
  if (opt.sunglasses) {
    box(rig, 0.52, 0.07, 0.05, 0, 1.6, 0.33, 0x1c1c22);
    var lensL = box(rig, 0.19, 0.15, 0.04, -0.14, 1.56, 0.345, 0x1c1c22);
    var lensR = box(rig, 0.19, 0.15, 0.04, 0.14, 1.56, 0.345, 0x1c1c22);
    lensL.material = shinyMat(0x22222e, 0.15, 0.7);
    lensR.material = shinyMat(0x22222e, 0.15, 0.7);
  } else {
    sph(rig, 0.042, -0.13, 1.57, 0.325, 0x2b2b2b, 1, 1.25, 0.6);
    sph(rig, 0.042, 0.13, 1.57, 0.325, 0x2b2b2b, 1, 1.25, 0.6);
    sph(rig, 0.016, -0.115, 1.595, 0.355, 0xffffff);
    sph(rig, 0.016, 0.145, 1.595, 0.355, 0xffffff);
  }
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

  /* 머리카락·모자 */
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
  if (opt.crown || opt.hat === "crown") {
    var crownBand = cyl(rig, 0.27, 0.3, 0.2, 0, 1.94, 0, 0xffd23e, 16);
    crownBand.material = shinyMat(0xffd23e, 0.25, 0.85);
    for (var ci = 0; ci < 5; ci++) {
      var ca = (ci / 5) * Math.PI * 2;
      var tip = sph(
        rig,
        0.065,
        Math.cos(ca) * 0.26,
        2.1,
        Math.sin(ca) * 0.26,
        0xffd23e,
      );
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
      /* 도넛 모자 */
      var doughnut = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.13, 12, 28),
        mat(0xf2b96e),
      );
      doughnut.position.set(0, 1.86, 0);
      doughnut.rotation.x = Math.PI / 2;
      doughnut.castShadow = true;
      rig.add(doughnut);
      var frost = new THREE.Mesh(
        new THREE.TorusGeometry(0.235, 0.105, 12, 28),
        mat(0xff9eb5),
      );
      frost.position.set(0, 1.92, 0);
      frost.rotation.x = Math.PI / 2;
      frost.scale.z = 0.55;
      frost.castShadow = true;
      rig.add(frost);
      /* 스프링클 + 살짝 기울인 도넛 모자 (나열 페이지와 동일) */
      doughnut.position.x = 0.05;
      frost.position.x = 0.05;
      doughnut.rotation.z = 0.14;
      frost.rotation.z = 0.14;
      var SPRINKLE = [
        0xff6b8a, 0xffd23e, 0x4ecdc4, 0xa855f7, 0xffffff, 0x58b368,
      ];
      for (var si = 0; si < 10; si++) {
        var sa = (si / 10) * Math.PI * 2;
        var sp = box(
          rig,
          0.05,
          0.016,
          0.016,
          0.05 + Math.cos(sa) * 0.235,
          2.0,
          Math.sin(sa) * 0.235,
          SPRINKLE[si % SPRINKLE.length],
        );
        sp.rotation.y = sa + si * 0.6;
      }
    } else if (staff && (opt.themeId === "sushi" || opt.themeId === "ramen")) {
      /* 머리띠(하치마키): 스시=흰색, 라멘=빨간색. 앞 emblem + 뒤 매듭·꼬리 */
      var bandColor = opt.themeId === "sushi" ? 0xffffff : 0xc22e1f;
      var band = new THREE.Mesh(
        new THREE.TorusGeometry(0.355, 0.068, 12, 36),
        mat(bandColor),
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = 1.74;
      band.scale.set(1, 1, 1);
      band.castShadow = true;
      rig.add(band);
      var emblem = cyl(
        rig,
        0.055,
        0.055,
        0.03,
        0,
        1.74,
        0.4,
        opt.themeId === "sushi" ? 0xe33e5a : 0xffffff,
        18,
      );
      emblem.rotation.x = Math.PI / 2;
      sph(rig, 0.06, 0.3, 1.76, -0.22, bandColor);
      var tail1 = box(rig, 0.07, 0.24, 0.025, 0.36, 1.6, -0.26, bandColor);
      tail1.rotation.z = -0.35;
      var tail2 = box(rig, 0.07, 0.2, 0.025, 0.28, 1.58, -0.3, bandColor);
      tail2.rotation.z = 0.2;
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
}
function moveChar(c, tx, tz, speed, dt, arriveDist) {
  var p = c.group.position;
  var dx = tx - p.x,
    dz = tz - p.z,
    d = Math.sqrt(dx * dx + dz * dz);
  if (d <= (arriveDist || 0.12)) {
    c.moving = false;
    c.speedNow = 0;
    return true;
  }
  var step = Math.min(d, speed * dt);
  p.x += (dx / d) * step;
  p.z += (dz / d) * step;
  c.facing = lerpAngle(c.facing, Math.atan2(dx, dz), Math.min(1, dt * 12));
  c.moving = true;
  c.speedNow = speed;
  resolveCollisions(p, 0.34);
  return d - step <= (arriveDist || 0.12);
}

/* 충돌 */
var tableObstacles = [];
function resolveCollisions(p, r) {
  p.x = clamp(p.x, -BOUNDS.x, BOUNDS.x);
  p.z = clamp(
    p.z,
    BOUNDS.zMin,
    Math.max(BOUNDS.zMax, p.z > BOUNDS.zMax ? BOUNDS.zMax + 2.35 : BOUNDS.zMax),
  );
  if (p.z > BOUNDS.zMax && Math.abs(p.x - ENTRANCE.x) > 1.1) p.z = BOUNDS.zMax;
  /* 주방 카운터 */
  if (p.x > -6.1 && p.x < 2.0 && p.z < -3.55 && p.z > -5.2) p.z = -3.55;
  for (var i = 0; i < tableObstacles.length; i++) {
    var o = tableObstacles[i];
    var dx = p.x - o.x,
      dz = p.z - o.z,
      d = Math.sqrt(dx * dx + dz * dz),
      min = o.r + r;
    if (d < min && d > 0.0001) {
      p.x = o.x + (dx / d) * min;
      p.z = o.z + (dz / d) * min;
    }
  }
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
  ctx.fillStyle = hexCss(G.theme.colors.accent);
  rr(ctx, 6, 6, 1012, 244, 44);
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#fffbf0";
  rr(ctx, 22, 22, 980, 212, 34);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "118px Jua, 'Apple SD Gothic Neo', sans-serif";
  ctx.fillStyle = "#fffbf0";
  ctx.fillText(G.theme.signTitle, 512, 104);
  ctx.font = "52px Jua, sans-serif";
  ctx.fillStyle = "#ffd23e";
  ctx.fillText(G.theme.signSub, 512, 196);
  var tex = new THREE.CanvasTexture(cv);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  var W = variant ? 512 : 384,
    H = variant ? 384 : 320;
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
      ctx.arc(
        28 + ((ci * 83) % (W - 56)),
        26 + ((ci * 57) % (H - 52)),
        4 + (ci % 3) * 2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    /* 음식 뒤 크림 원판 */
    ctx.fillStyle = "#fffbf0";
    ctx.beginPath();
    ctx.arc(W / 2, 168, 126, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#3a2417";
    ctx.stroke();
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
      ctx.save();
      ctx.translate(si * 56, 0);
      ctx.rotate(0.5);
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
    ctx.translate(W / 2, 168);
    ctx.scale(1.12, 1.12);
    ctx.translate(-192, -145);
  } else if (variant === 2) {
    ctx.translate(W / 2, 122);
    ctx.scale(0.68, 0.68);
    ctx.translate(-192, -145);
  }
  if (G.theme.stackShape === "cakePlate") {
    /* 원형 케이크 */
    ctx.fillStyle = "#ffeef5";
    ctx.beginPath();
    ctx.arc(192, 152, 88, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#3a2417";
    ctx.stroke();
    ctx.fillStyle = "#fff0f3";
    ctx.beginPath();
    ctx.arc(192, 152, 72, 0, Math.PI * 2);
    ctx.fill();
    /* 프로스팅 방울 */
    for (var fw = 0; fw < 10; fw++) {
      var fa = (fw / 10) * Math.PI * 2;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(
        192 + Math.cos(fa) * 72,
        152 + Math.sin(fa) * 72,
        9,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    /* 딸기 */
    ctx.fillStyle = "#e33e5a";
    ctx.beginPath();
    ctx.ellipse(192, 142, 16, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#3a2417";
    ctx.stroke();
    ctx.fillStyle = "#58b368";
    ctx.beginPath();
    ctx.ellipse(192, 130, 5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    /* 작은 꽃 장식 */
    [
      [225, 135],
      [162, 148],
      [215, 168],
    ].forEach(function (p) {
      ctx.fillStyle = "#ff9eb5";
      ctx.beginPath();
      ctx.arc(p[0], p[1], 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(p[0], p[1], 3, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (G.theme.stackShape === "ramenBowl") {
    /* 라멘 그릇 일러스트 */
    ctx.fillStyle = "#2e4a6b";
    ctx.beginPath();
    ctx.ellipse(192, 195, 100, 58, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#3a2417";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(192, 137, 104, 22, 0, Math.PI, 0);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#3a2417";
    ctx.stroke();
    ctx.fillStyle = "#8a5a2b";
    ctx.beginPath();
    ctx.ellipse(192, 137, 96, 18, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#f7d774";
    ctx.beginPath();
    ctx.ellipse(178, 134, 42, 13, 0.4, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#b56a4a";
    ctx.beginPath();
    ctx.ellipse(228, 130, 22, 10, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#3a2417";
    ctx.stroke();
    ctx.fillStyle = "#1e2b26";
    ctx.save();
    ctx.translate(152, 120);
    ctx.rotate(-0.3);
    ctx.fillRect(-8, -16, 16, 32);
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#3a2417";
    ctx.save();
    ctx.translate(152, 120);
    ctx.rotate(-0.3);
    ctx.strokeRect(-8, -16, 16, 32);
    ctx.restore();
    ctx.fillStyle = "#58b368";
    [
      [200, 122],
      [212, 118],
      [224, 122],
    ].forEach(function (p) {
      ctx.beginPath();
      ctx.ellipse(p[0], p[1], 4, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (G.theme.stackShape === "sushiTray") {
    /* 스시 2개 — 흰 밥 + 연어·참치 네타 */
    [
      [160, 148, 0xff9e7a],
      [222, 158, 0xe33e5a],
    ].forEach(function (s) {
      ctx.fillStyle = "#f8f8f8";
      ctx.beginPath();
      ctx.ellipse(s[0], s[1], 52, 30, -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
      ctx.fillStyle = s[2];
      ctx.beginPath();
      ctx.ellipse(s[0], s[1] - 18, 47, 19, -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#3a2417";
      ctx.stroke();
    });
    ctx.fillStyle = "#7ac74f";
    ctx.beginPath();
    ctx.arc(145, 196, 16, 0, Math.PI * 2);
    ctx.fill(); /* 와사비 */
    ctx.fillStyle = "#ffc9d6";
    ctx.beginPath();
    ctx.ellipse(166, 200, 16, 8, 0.4, 0, Math.PI * 2);
    ctx.fill(); /* 생강 */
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
    ctx.beginPath();
    ctx.arc(192, 138, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#3a2417";
    ctx.stroke();
    ctx.fillStyle = hexCss(G.theme.colors.accent); /* 프로스팅 */
    ctx.beginPath();
    ctx.arc(192, 138, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd23e"; /* 도넛 구멍 */
    ctx.beginPath();
    ctx.arc(192, 138, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#3a2417";
    ctx.stroke();
    var sprC = ["#e33e2b", "#4aa3df", "#58b368", "#fda4cf", "#fff8d8"];
    [
      [148, 106],
      [234, 114],
      [170, 170],
      [218, 164],
      [192, 96],
      [158, 152],
      [226, 140],
    ].forEach(function (p, i) {
      ctx.fillStyle = sprC[i % sprC.length];
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(i * 0.85);
      ctx.beginPath();
      ctx.ellipse(0, 0, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();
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

  /* 벽 (뒤/왼쪽) */
  envRefs.wallBack = box(worldGroup, 13.4, 3.1, 0.28, 0, 1.55, -5.32, C.wall);
  /* 지붕 띠는 벽보다 양쪽으로 0.04씩 길게 빼서 끝면이 벽 끝면과
     같은 평면에 겹치지 않게 한다(겹치면 끝자락이 지지직거린다).
     확장 스케일(W/13.4)을 곱해도 돌출 비율이 유지된다. */
  envRefs.wallTrim = box(
    worldGroup,
    13.48,
    0.55,
    0.32,
    0,
    2.85,
    -5.32,
    C.wallTrim,
  );
  envRefs.wallWest = box(
    worldGroup,
    0.28,
    3.1,
    10.6,
    -6.72,
    1.55,
    0,
    C.wallWest,
  );
  /* 서쪽 지붕 띠도 양쪽으로 0.04씩 길게 빼고, 높이를 0.03 높여
     북서쪽 모서리에서 뒤쪽 띠와 윗면이 같은 평면에 겹치지 않게 한다. */
  envRefs.wallWestTrim = box(
    worldGroup,
    0.32,
    0.58,
    10.68,
    -6.72,
    2.865,
    0,
    C.wallTrim,
  );
  /* 벽 평면 데칼 공통 옵션 — polygonOffset으로 벽과 같은 z에서도 항상 앞에 렌더 */
  function wallDecal(geo, map) {
    return new THREE.MeshBasicMaterial({
      map: map,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }
  /* 간판 */
  var sign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.0, 1.25),
    wallDecal(null, signTexture()),
  );
  sign.position.set(
    -1.3,
    2.42,
    -5.14,
  ); /* 지붕 띠 앞면(-5.16)과 같은 평면이 되지 않게 0.02 앞 */
  worldGroup.add(sign);
  /* 메뉴판 */
  menuMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.58),
    wallDecal(null, menuTexture()),
  );
  menuMesh.position.set(3.4, 1.85, -5.14);
  worldGroup.add(menuMesh);
  var menu2 = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.58),
    wallDecal(null, posterTexture()),
  );
  menu2.position.set(5.6, 1.85, -5.14);
  worldGroup.add(menu2);
  /* 왼쪽 벽 홍보 포스터 2장 (테마별 음식·문구, 서로 다른 디자인) */
  for (var wI = 0; wI < 2; wI++) {
    var posterZ = -2.4 + wI * 3.6;
    /* 그림자판 + 프레임: 벽 안쪽면(x=-6.58)에서 띄워 지지직거림 방지 */
    box(
      worldGroup,
      0.035,
      1.48,
      2.04,
      -6.562,
      1.78,
      posterZ + 0.035,
      0x3a2417,
      0.9,
    );
    box(worldGroup, 0.045, 1.44, 2.0, -6.55, 1.82, posterZ, 0xffffff, 0.7);
    var promo = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.35),
      wallDecal(null, posterTexture(wI + 1)),
    );
    promo.rotation.y = Math.PI / 2;
    promo.position.set(-6.522, 1.82, posterZ);
    worldGroup.add(promo);
    /* 포스터를 붙인 테이프 */
    box(worldGroup, 0.02, 0.16, 0.42, -6.515, 2.52, posterZ, C.accent2, 0.8);
  }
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

  /* 나무/덤불/가로등 */
  var treePos = [
    [-9, -3],
    [-8.6, 3.5],
    [9, -4],
    [9.4, 2],
    [-4, -8.5],
    [4.5, -8.8],
    [10.5, 6.5],
    [-10, 7],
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
  });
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
  envRefs.wallBack.scale.x = W / 13.4;
  envRefs.wallBack.position.x = cx;
  envRefs.wallTrim.scale.x = W / 13.4;
  envRefs.wallTrim.position.x = cx;
  envRefs.wallWest.scale.z = D / 10.6;
  envRefs.wallWest.position.z = cz;
  envRefs.wallWestTrim.scale.z = D / 10.6;
  envRefs.wallWestTrim.position.z = cz;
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
  ENTRANCE.z = south + 0.6;
  BOUNDS.x = east - 0.65;
  BOUNDS.zMax = south - 0.65;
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
  if (G.theme.stackShape === "cakePlate") {
    /* 디저트 — 케이크 진열 케이스 */
    box(k, 1.9, 0.8, 0.95, -4.6, 1.5, -4.45, 0xfff0f5, 0.12); /* 유리 케이스 */
    box(
      k,
      2.1,
      0.07,
      1.05,
      -4.6,
      1.935,
      -4.45,
      0xe85d75,
    ); /* 상단 핑크 테두리 */
    box(
      k,
      2.1,
      0.07,
      1.05,
      -4.6,
      1.065,
      -4.45,
      0xe85d75,
    ); /* 하단 핑크 테두리 */
    box(k, 0.07, 0.8, 1.0, -5.6, 1.5, -4.45, 0xe85d75); /* 왼쪽 판 */
    /* 미니 케이크 조각 3개 */
    var cakeColors = [0xfff0f3, 0x8b4513, 0xa8d5a2];
    for (var i = 0; i < 3; i++) {
      var cg = new THREE.Group();
      cyl(cg, 0.1, 0.12, 0.028, 0, 0, 0, 0xffffff, 18); /* 접시 */
      cyl(cg, 0.08, 0.08, 0.1, 0, 0.064, 0, cakeColors[i], 14); /* 케이크 */
      sph(
        cg,
        0.04,
        0.05,
        0.14,
        0,
        [0xe33e5a, 0x3b2412, 0x58b368][i],
      ); /* 토핑 */
      cg.position.set(-5.3 + i * 0.55, 1.46, -3.98);
      k.add(cg);
      grillItems.push(cg);
    }
  } else if (G.theme.stackShape === "ramenBowl") {
    /* 라멘 — 대형 육수 솥 + 화구 */
    cyl(k, 0.42, 0.38, 0.55, -4.9, 1.38, -4.45, 0x3a3a3a, 20); /* 육수 솥 */
    cyl(k, 0.44, 0.44, 0.06, -4.9, 1.69, -4.45, 0x222222, 20); /* 솥 뚜껑 */
    cyl(k, 0.3, 0.3, 0.04, -4.9, 1.74, -4.45, 0x8a5a2b, 18); /* 국물 표면 */
    box(k, 1.2, 0.08, 0.95, -4.9, 1.14, -4.35, 0x1e1e1e); /* 화구 판 */
    /* 불꽃 — 주황 구 2개 */
    sph(k, 0.08, -4.9, 1.14, -4.35, 0xff8c42);
    sph(k, 0.06, -4.72, 1.12, -4.2, 0xffd23e);
    /* 집게 + 국자 */
    box(k, 0.06, 0.55, 0.06, -4.2, 1.42, -4.72, 0x888888);
    box(k, 0.06, 0.55, 0.06, -4.08, 1.38, -4.72, 0x888888);
    /* 선반 위 간장병 */
    box(k, 2.5, 0.09, 0.5, -5.05, 1.95, -5.0, 0x5a4a3a);
    cyl(k, 0.1, 0.1, 0.38, -5.7, 2.17, -5.0, 0x2e2e2e, 10);
    cyl(k, 0.11, 0.11, 0.06, -5.7, 2.38, -5.0, 0xe33e2b, 10); /* 빨간 뚜껑 */
    for (var i = 0; i < 2; i++) {
      var rg = new THREE.Group();
      cyl(rg, 0.09, 0.09, 0.26, 0, 0, 0, 0xc9a06a, 10);
      cyl(rg, 0.095, 0.095, 0.03, 0, 0.145, 0, 0x8a5a3b, 10);
      rg.position.set(-5.3 + i * 0.5, 2.1, -5.0);
      k.add(rg);
      grillItems.push(rg);
    }
  } else if (G.theme.stackShape === "sushiTray") {
    /* 스시 — 얼음 쇼케이스 */
    box(k, 1.9, 0.6, 0.95, -4.6, 1.42, -4.45, 0xd6ecff, 0.15); /* 유리 케이스 */
    box(k, 2.1, 0.07, 1.05, -4.6, 1.755, -4.45, 0x2e4a6b); /* 상단 테두리 */
    box(k, 2.1, 0.07, 1.05, -4.6, 1.085, -4.45, 0x2e4a6b); /* 하단 테두리 */
    box(k, 0.07, 0.6, 1.0, -5.6, 1.42, -4.45, 0x2e4a6b); /* 왼쪽 판 */
    /* 케이스 안 미니 스시 */
    var fishC = [0xff9e7a, 0xe33e5a, 0xffb3a0];
    for (var i = 0; i < 3; i++) {
      var sg = new THREE.Group();
      cyl(sg, 0.075, 0.09, 0.03, 0, 0, 0, 0xffffff, 16); /* 밥 */
      cyl(sg, 0.078, 0.078, 0.02, 0, 0.025, 0, fishC[i], 14); /* 네타 */
      sg.position.set(-5.3 + i * 0.55, 1.46, -3.98);
      k.add(sg);
      grillItems.push(sg);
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
        mat(dColors[i], 0.5),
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
  /* 선반 + 재료 */
  box(k, 2.5, 0.09, 0.5, -5.05, 1.92, -5.0, 0xb5774a);
  var jarColors = [0xe33e2b, 0xffd23e, 0x58b368, 0xf0a94e];
  for (var j = 0; j < 4; j++) {
    cyl(k, 0.16, 0.16, 0.42, -5.95 + j * 0.62, 2.18, -5.0, jarColors[j], 12);
    cyl(k, 0.17, 0.17, 0.07, -5.95 + j * 0.62, 2.42, -5.0, 0x8a5a3b, 12);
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
  cook.group.position.set(-3.55, 0, -4.95);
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
    box(g, 0.88, 0.7, 0.8, 0.95, 1.46, -4.5, 0xe8e8e8); /* 에스프레소 머신 */
    box(g, 0.65, 0.18, 0.06, 0.95, 1.65, -4.08, 0xffffff); /* 패널 */
    cyl(g, 0.08, 0.1, 0.22, 0.75, 1.14, -4.08, 0xffffff, 12); /* 커피컵 */
    cyl(
      g,
      0.085,
      0.085,
      0.015,
      0.75,
      1.255,
      -4.08,
      0x8a5a3b,
      12,
    ); /* 커피 표면 */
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
  /* 파라솔 없는 대신 작은 화병 */
  cyl(g, 0.09, 0.12, 0.22, 0.3, 1.08, 0.25, 0x4aa3df, 10);
  sph(g, 0.13, 0.3, 1.3, 0.25, 0xff7fa5);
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
    ring: ring,
    popT: 0,
    saved: null,
    spawnDelay: Math.random() * 1.5,
  };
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
function ownerLook(gender) {
  return {
    role: "owner",
    gender: gender === "male" ? "male" : "female",
    hair: gender === "male" ? 0x3a2417 : 0x4a2c18,
    skin: 0xffd9b3,
    pants: 0x3a4a6b,
    shoes: 0xffffff,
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
    sinceServeT: 0 /* 앉은 뒤/마지막 서빙 뒤 경과 시간 (기다림 말풍선용) */,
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
  cust.state = "happy";
  cust.waitT = 0;
  cust.bubble.draw(0, true);
  cust.table.ring.visible = false;
  heartBurst(cust.char.group.position);
  playSound("happy");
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
    holdTray: true /* 직원은 쟁반을 들고 서빙한다 */,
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
    if (moveChar(c, emp.pickupPoint.x, emp.pickupPoint.z, speed, dt, 0.2))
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
}

/* ============================================================ 배경음악 */
/* 파일 없이 WebAudio로 생성한다. 미리듣기에서 고른 A 상큼 카페와
   B 통통 팝을 기본 곡으로 쓰고, 지점마다 템포·조·음색·타악기 세기를
   바꿔 테마별 변주로 재생한다. 지점을 바꾸면 이전 곡과 새 곡이
   약 1.2초 동안 크로스페이드된다.
   오래 들어도 귀 아프지 않게 낮은 볼륨, 로우패스, 컴프레서를 거치며,
   효과음(masterGain)과 별도 채널이라 음소거도 따로 조작한다. */
var musicGain = null /* 배경음악 전용 마스터 볼륨 (페이드 인/아웃) */,
  musicFilter = null,
  musicNoiseBuf = null,
  musicCurrent = null /* 현재 재생 중인 곡 상태 */,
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
      [0, 0, 76, 2],
      [0, 3, 74, 1],
      [0, 4, 72, 3],
      [0, 8, 74, 2],
      [0, 11, 76, 1],
      [0, 12, 72, 4],
      [1, 0, 69, 3],
      [1, 4, 72, 2],
      [1, 6, 76, 2],
      [1, 8, 74, 3],
      [1, 12, 72, 2],
      [1, 14, 69, 2],
      [2, 0, 74, 2],
      [2, 2, 72, 2],
      [2, 4, 69, 2],
      [2, 6, 72, 2],
      [2, 8, 74, 4],
      [2, 12, 72, 2],
      [2, 14, 74, 2],
      [3, 0, 74, 3],
      [3, 4, 71, 2],
      [3, 6, 74, 2],
      [3, 8, 76, 3],
      [3, 12, 74, 2],
      [3, 14, 71, 2],
      [4, 0, 76, 2],
      [4, 3, 76, 1],
      [4, 4, 74, 2],
      [4, 6, 72, 2],
      [4, 8, 74, 3],
      [4, 12, 76, 4],
      [5, 0, 76, 2],
      [5, 2, 74, 2],
      [5, 4, 72, 2],
      [5, 6, 69, 2],
      [5, 8, 72, 3],
      [5, 12, 74, 4],
      [6, 0, 74, 2],
      [6, 4, 77, 2],
      [6, 6, 76, 2],
      [6, 8, 74, 2],
      [6, 10, 72, 2],
      [6, 12, 69, 4],
      [7, 0, 71, 2],
      [7, 4, 74, 2],
      [7, 8, 76, 3],
      [7, 12, 74, 2],
      [7, 14, 72, 2],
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
      [0, 0, 78, 1],
      [0, 2, 78, 1],
      [0, 4, 76, 2],
      [0, 8, 74, 1],
      [0, 10, 76, 1],
      [0, 12, 78, 3],
      [1, 0, 76, 2],
      [1, 4, 73, 1],
      [1, 6, 76, 2],
      [1, 8, 78, 2],
      [1, 12, 76, 2],
      [1, 14, 73, 2],
      [2, 0, 74, 1],
      [2, 3, 74, 1],
      [2, 4, 71, 2],
      [2, 8, 74, 2],
      [2, 12, 78, 2],
      [2, 14, 76, 2],
      [3, 0, 76, 3],
      [3, 4, 74, 2],
      [3, 6, 71, 2],
      [3, 8, 74, 4],
      [3, 12, 71, 2],
      [3, 14, 74, 2],
      [4, 0, 78, 1],
      [4, 2, 76, 1],
      [4, 4, 74, 2],
      [4, 6, 76, 2],
      [4, 8, 78, 3],
      [4, 12, 81, 2],
      [4, 14, 78, 2],
      [5, 0, 76, 2],
      [5, 4, 78, 2],
      [5, 8, 76, 2],
      [5, 10, 73, 2],
      [5, 12, 76, 4],
      [6, 0, 74, 1],
      [6, 2, 74, 1],
      [6, 4, 78, 2],
      [6, 8, 76, 2],
      [6, 12, 74, 2],
      [6, 14, 71, 2],
      [7, 0, 71, 2],
      [7, 4, 74, 2],
      [7, 8, 76, 3],
      [7, 12, 74, 2],
      [7, 14, 78, 2],
    ],
  },
};

/* 테마별 변주: 기본 곡 + 템포/조(transpose)/음색(bright)/타악기 세기 조정 */
var THEME_MUSIC = {
  burger: {
    base: "a",
    bpm: 104,
    transpose: 0,
    swing: 0.12,
    bright: 2600,
    perc: 1,
    melodyGain: 0.115,
  },
  pizza: {
    base: "b",
    bpm: 112,
    transpose: 0,
    swing: 0.04,
    bright: 3000,
    perc: 1,
    melodyGain: 0.12,
  },
  donut: {
    base: "a",
    bpm: 100,
    transpose: 2,
    swing: 0.16,
    bright: 3000,
    perc: 0.9,
    melodyGain: 0.12,
  },
  sushi: {
    base: "a",
    bpm: 88,
    transpose: -2,
    swing: 0.05,
    bright: 2000,
    perc: 0.45,
    melodyGain: 0.095,
  },
  ramen: {
    base: "b",
    bpm: 120,
    transpose: 2,
    swing: 0.03,
    bright: 3200,
    perc: 1.05,
    melodyGain: 0.12,
  },
  dessert: {
    base: "a",
    bpm: 108,
    transpose: 3,
    swing: 0.1,
    bright: 3600,
    perc: 0.85,
    melodyGain: 0.115,
    sparkle: true,
  },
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

/* --- 스텝 스케줄링 --- */
function scheduleMusicStep(state, bar, step, time) {
  var cfg = state.config;
  var song = MUSIC_BASE_SONGS[cfg.base];
  var chord = song.chords[bar % 4];
  var tr = cfg.transpose;
  var tones = chord.tones;
  var root = chord.root + tr;
  var fifth = root + 7;
  var octave = root + 12;
  var bus = state.bus;
  var bright = cfg.bright;
  var perc = cfg.perc;

  if (cfg.base === "a") {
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
  musicThemeId = themeId;

  function tick() {
    if (musicCurrent !== state) return;
    while (state.nextTime < audioCtx.currentTime + 0.14) {
      var total = state.nextStep;
      var bar = Math.floor(total / MUSIC_STEPS_PER_BAR) % MUSIC_BARS;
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

/* 지점 전환 시 호출: 재생 중이면 새 테마 곡으로 크로스페이드,
   꺼져 있으면 다음에 켤 때 쓸 테마만 기억한다. */
function setMusicTheme(themeId) {
  musicThemeId = themeId;
  if (!musicPlaying || !audioCtx || !musicGain) return;
  if (musicCurrent && musicCurrent.themeId === themeId) return;
  if (typeof profile !== "undefined" && !profile.musicOn) return;
  if (document.visibilityState === "hidden") return;
  startMusicTheme(themeId, 1.2);
}

function startMusic() {
  if (!profile.musicOn || document.visibilityState === "hidden") return;
  ensureAudio();
  if (!audioCtx) return;
  ensureMusicChain();
  var now = audioCtx.currentTime;
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setTargetAtTime(
    MUSIC_VOLUME,
    now,
    0.9,
  ); /* 부드럽게 페이드 인 */
  var themeId = (typeof G !== "undefined" && G.themeId) || musicThemeId;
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
  G.level++;
  profile.bestLevel = Math.max(profile.bestLevel, G.level);
  playSound("unlock");
  vibrate([30, 40, 30]);
  confettiBurst(new THREE.Vector3(pad.x, 0.6, pad.z), 70);
  confettiBurst(playerPos(), 40);
  var info = pad.apply(pad) || {};
  recalcPrice();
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
  /* 새 가게 해금 조건을 방금 달성했으면 크게 알린다 */
  for (var i = 0; i < THEMES.length; i++) {
    var t = THEMES[i],
      u = t.unlock;
    if (
      u &&
      u.type === "expansion" &&
      u.shop === G.themeId &&
      G.expansion === u.value
    ) {
      updateShopBadge();
      return {
        title: t.name + " 오픈!",
        sub: "상단 가게 버튼에서 새 가게로 이동할 수 있어요",
      };
    }
  }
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
      new THREE.MeshBasicMaterial({
        map: posterTexture(),
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    poster.position.set(east - 1.15, 1.85, -5.14);
    worldGroup.add(poster);
  }
  if (level >= 3 && level % 2 === 1) {
    var posterW = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.58),
      new THREE.MeshBasicMaterial({
        map: posterTexture(),
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    posterW.rotation.y = Math.PI / 2;
    posterW.position.set(
      -6.54,
      1.85,
      south - 1.15,
    ); /* 서쪽 지붕 띠 안쪽면(-6.56)과 겹치지 않게 0.02 앞 */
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
    costFn: scalingCost([50, 150, 350, 700, 1400, 2600], 1.75),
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
    costFn: scalingCost(G.theme.menuCosts, 1.75),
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
      /* 다음 확장에서 새 가게가 열리면 패드에도 알려준다 */
      for (var i = 0; i < THEMES.length; i++) {
        var u = THEMES[i].unlock;
        if (
          u &&
          u.type === "expansion" &&
          u.shop === G.themeId &&
          G.expansion + 1 === u.value
        )
          return base + " · " + THEMES[i].name + " 오픈!";
      }
      return base;
    },
    costFn: scalingCost([200, 500, 1100, 2400, 5200], 1.75),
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
    costFn: scalingCost([50, 130, 300, 650, 1400, 3000], 1.75),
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
    costFn: scalingCost([60, 150, 330, 700, 1500, 3200], 1.75),
    apply: function () {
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
    costFn: scalingCost([40, 110, 240, 480, 950, 1900, 3600], 1.75),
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
  if (player.stack.count > 0 && wait) {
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
    "startOverlay",
    "resetOverlay",
    "rankOverlay",
    "profileOverlay",
    "shopOverlay",
    "assetShopOverlay",
    "settingsOverlay",
    "tutorialOverlay",
    "emailLinkOverlay",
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
      player.tapTarget = {
        x: clamp(hit.x, -BOUNDS.x, BOUNDS.x),
        z: clamp(hit.z, BOUNDS.zMin, BOUNDS.zMax),
      };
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
  p.x += player.vx * dt;
  p.z += player.vz * dt;
  resolveCollisions(p, 0.36);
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
  ownerGender: "female" /* 여자/남자 사장 선택 (기존 세이브는 여자 기본) */,
  assetTier: -1 /* 보유 자산 단계 -1=없음, 0=자전거 … 6=건물주 */,
  musicOn: true /* 배경음악 켜짐/꺼짐 (효과음과 별개로 저장) */,
  sfxOn: true /* 효과음 켜짐/꺼짐 (배경음악과 별개로 저장) */,
  vibrateOn: true /* 진동 켜짐/꺼짐 (설정 팝업, 지원 기기에서만 동작) */,
  tutorialSeen: false /* 게임 설명을 본 적 있는지 (처음 시작할 때 한 번만 표시) */,
  nicknameChangedAt: 0 /* 마지막 닉네임 변경 시각(ms). 변경은 주 1회만 가능 */,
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
  if (typeof data.musicOn === "boolean") profile.musicOn = data.musicOn;
  if (typeof data.sfxOn === "boolean") profile.sfxOn = data.sfxOn;
  if (typeof data.vibrateOn === "boolean") profile.vibrateOn = data.vibrateOn;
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
function rankTitleFor(level) {
  var food = G.theme.foodName;
  var shopCount = openedShopCount();
  if (shopCount >= 2 && level >= 20) return "프랜차이즈 대표";
  if (level >= 80) return "전설의 " + food + " 사장";
  if (level >= 50) return food + " 제국의 주인";
  if (level >= 35) return "지역 명물 맛집";
  if (level >= 20) return food + " 장인";
  if (level >= 10) return "줄 서는 가게";
  if (level >= 5) return "동네 맛집 사장";
  return "새내기 사장";
}

/* ============================================================ 사장님 자산 자랑 */
/* 번 돈으로 사는 자기만족 자산. 랭킹 프로필 배경 장면으로 보여준다.
   저장되는 건 자산 단계 번호(profile.assetTier)뿐이라 서버에 붙여도 가볍다.
   다른 사람 프로필도 단계·성별만 받아 이 장면을 로컬에서 다시 그린다. */
var ASSETS = [
  { name: "자전거", price: 1000, bg: ["#8fd4ff", "#ffe9c9"], ground: 0x9fd66e },
  { name: "경차", price: 10000, bg: ["#ffc98a", "#fff0d6"], ground: 0xe6d3ae },
  {
    name: "외제차",
    price: 50000,
    bg: ["#a8b8ff", "#ffe3ec"],
    ground: 0xc3c9e6,
  },
  {
    name: "스포츠카",
    price: 200000,
    bg: ["#ff9e7a", "#ffe0c2"],
    ground: 0xe0b3a4,
  },
  { name: "요트", price: 800000, bg: ["#7ec8f7", "#ffe9c9"], ground: 0x3f9fd8 },
  {
    name: "경비행기",
    price: 3000000,
    bg: ["#8fd8ff", "#fff3d6"],
    ground: 0xd3dee6,
  },
  {
    name: "건물주",
    price: 10000000,
    bg: ["#ffb86e", "#fff0c2"],
    ground: 0xe6d3ae,
  },
];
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
        amount: Math.floor(st.money || 0) + Math.floor(st.pendingPassive || 0),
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
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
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
    var rim = new THREE.Mesh(
      new THREE.TorusGeometry(r * 0.62, r * 0.1, 10, 28),
      gold,
    );
    rim.position.set(x, y, z + dz);
    rim.castShadow = true;
    parent.add(rim);
    for (var s = 0; s < 5; s++) {
      var a = (s / 5) * Math.PI * 2;
      var spoke = box(
        parent,
        r * 0.62,
        r * 0.16,
        0.05,
        x + Math.cos(a) * r * 0.3,
        y + Math.sin(a) * r * 0.3,
        z + dz,
        0xffd23e,
      );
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
  sph(g, 1, 0, bodyY, 0, color, 1.95, sport ? 0.34 : 0.42, 0.82).material =
    paint;
  sph(
    g,
    1,
    -1.15,
    bodyY + 0.06,
    0,
    color,
    0.95,
    sport ? 0.3 : 0.38,
    0.78,
  ).material = paint;
  sph(
    g,
    1,
    1.25,
    bodyY + 0.08,
    0,
    color,
    0.85,
    sport ? 0.32 : 0.4,
    0.78,
  ).material = paint;
  /* 아래 스커트 + 금색 라인 */
  sph(g, 1, 0, bodyY - 0.24, 0, color, 1.9, 0.2, 0.8).material = paint;
  box(g, 3.7, 0.06, 1.62, 0, bodyY - 0.18, 0, 0xffd23e).material = gold;
  /* 유리 캐빈 곡면 + 지붕 */
  var cabX = sport ? 0.3 : -0.05,
    cabY = sport ? 0.98 : 1.22;
  sph(
    g,
    1,
    cabX,
    cabY,
    0,
    0x2c4a72,
    sport ? 0.95 : 1.02,
    sport ? 0.34 : 0.42,
    0.72,
  ).material = glassM;
  sph(
    g,
    1,
    cabX + 0.05,
    cabY + (sport ? 0.24 : 0.3),
    0,
    color,
    sport ? 0.78 : 0.85,
    0.16,
    0.62,
  ).material = paint;
  /* 창틀 크롬 라인 */
  [-0.74, 0.74].forEach(function (z) {
    box(
      g,
      sport ? 1.7 : 1.9,
      0.05,
      0.03,
      cabX,
      cabY - 0.18,
      z,
      0xf4f7fb,
    ).material = chrome;
    /* 옆면 하이라이트 + 도어 손잡이 */
    box(g, 2.9, 0.07, 0.03, 0, bodyY + 0.14, z * 1.08, 0xffffff).material =
      chrome;
    box(g, 0.34, 0.05, 0.04, 0.45, bodyY + 0.02, z * 1.1, 0xffd23e).material =
      gold;
    /* 사이드미러 */
    sph(
      g,
      0.13,
      cabX - 0.95,
      cabY + 0.02,
      z * 1.18,
      color,
      1,
      0.7,
      0.55,
    ).material = paint;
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
        tubeBetween(
          g,
          x,
          0.6,
          0,
          x + Math.cos(a) * 0.52,
          0.6 + Math.sin(a) * 0.52,
          0,
          0.018,
          0xd9dee6,
        );
      }
    });
    tubeBetween(g, -1.05, 0.6, 0, -0.25, 1.25, 0, 0.05, 0xe33e2b);
    tubeBetween(g, -0.25, 1.25, 0, 0.75, 1.3, 0, 0.05, 0xe33e2b);
    tubeBetween(g, 0.75, 1.3, 0, 1.05, 0.6, 0, 0.05, 0xe33e2b);
    tubeBetween(g, -0.25, 1.25, 0, 0.1, 0.62, 0, 0.05, 0xe33e2b);
    tubeBetween(g, 0.1, 0.62, 0, -1.05, 0.6, 0, 0.045, 0xc22e1f);
    tubeBetween(g, 0.1, 0.62, 0, 0.75, 1.3, 0, 0.045, 0xc22e1f);
    box(g, 0.5, 0.09, 0.3, -0.32, 1.36, 0, 0x6b4226); /* 안장 */
    tubeBetween(
      g,
      0.75,
      1.3,
      -0.34,
      0.82,
      1.48,
      0.34,
      0.035,
      0x8a8f98,
    ); /* 핸들 */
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
    sph(g, 0.8, 2.35, 0.55, 0, 0xffffff, 0.5, 0.5, 1).material = shinyMat(
      0xffffff,
      0.16,
      0.6,
    );
    /* 금색 워터라인 (선체 표면에서 띄워 지지직거림 방지) */
    box(g, 4.74, 0.09, 1.64, 0, 0.34, 0, 0xffd23e).material = shinyMat(
      0xffd23e,
      0.25,
      0.85,
    );
    /* 현창 */
    for (var wi = 0; wi < 5; wi++) {
      var port = cyl(
        g,
        0.11,
        0.11,
        0.05,
        -1.6 + wi * 0.8,
        0.62,
        0.82,
        0x22304a,
        16,
      );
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
    sph(g, 1.5, 0.35, 1.05, 0, 0xffffff, 1.25, 0.42, 0.52).material = shinyMat(
      0xffffff,
      0.16,
      0.6,
    );
    var glass = box(g, 2.5, 0.34, 1.34, 0.2, 1.22, 0, 0x1c2c48);
    glass.material = shinyMat(0x1c2c48, 0.1, 0.85);
    sph(g, 1.15, 0.75, 1.5, 0, 0xffffff, 1.2, 0.36, 0.5).material = shinyMat(
      0xffffff,
      0.16,
      0.6,
    );
    box(g, 1.7, 0.26, 1.1, 0.7, 1.62, 0, 0x1c2c48).material = shinyMat(
      0x1c2c48,
      0.1,
      0.85,
    );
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
      tubeBetween(
        g,
        -2.4 + rp * 0.92,
        0.92,
        0.72,
        -2.4 + rp * 0.92,
        1.12,
        0.72,
        0.02,
        0xffd23e,
      );
      tubeBetween(
        g,
        -2.4 + rp * 0.92,
        0.92,
        -0.72,
        -2.4 + rp * 0.92,
        1.12,
        -0.72,
        0.02,
        0xffd23e,
      );
    }
    /* 선체 남색 줄무늬 (표면에서 띄움) */
    box(g, 4.74, 0.07, 1.64, 0, 0.78, 0, 0x2c4a72).material = shinyMat(
      0x2c4a72,
      0.2,
      0.6,
    );
    /* 난간 금색 라인 */
    tubeBetween(g, -2.5, 1.12, 0.72, 2.2, 1.12, 0.72, 0.025, 0xffd23e);
    tubeBetween(g, -2.5, 1.12, -0.72, 2.2, 1.12, -0.72, 0.025, 0xffd23e);
  } else if (tier === 5) {
    /* 경비행기 */
    var fus = cyl(g, 0.46, 0.4, 3.9, 0, 1.15, 0, 0xffffff, 24);
    fus.rotation.z = Math.PI / 2;
    fus.material = shinyMat(0xffffff, 0.16, 0.6);
    sph(g, 0.46, -1.95, 1.15, 0, 0xffffff, 0.8, 1, 1).material = shinyMat(
      0xffffff,
      0.16,
      0.6,
    );
    sph(g, 0.4, 1.95, 1.22, 0, 0xffffff, 1.1, 0.8, 0.9).material = shinyMat(
      0xffffff,
      0.16,
      0.6,
    );
    /* 금색 줄무늬 + 창문 */
    var stripe = cyl(g, 0.475, 0.475, 3.2, 0.1, 1.02, 0, 0xffd23e, 24);
    stripe.rotation.z = Math.PI / 2;
    stripe.scale.y = 1;
    stripe.material = shinyMat(0xffd23e, 0.25, 0.85);
    for (var pi = 0; pi < 4; pi++) {
      sph(
        g,
        0.11,
        -0.9 + pi * 0.55,
        1.32,
        0.42,
        0x22304a,
        1,
        1,
        0.45,
      ).material = shinyMat(0x22304a, 0.12, 0.8);
    }
    /* 조종석 유리 */
    sph(g, 0.4, -1.25, 1.42, 0, 0x22304a, 1.15, 0.72, 0.92).material = shinyMat(
      0x22304a,
      0.1,
      0.85,
    );
    /* 날개 + 꼬리 */
    var wing = box(g, 1.05, 0.09, 4.4, -0.25, 1.62, 0, 0xffffff);
    wing.material = shinyMat(0xffffff, 0.18, 0.6);
    box(g, 1.06, 0.1, 0.5, -0.25, 1.62, 2.0, 0xffd23e).material = shinyMat(
      0xffd23e,
      0.25,
      0.85,
    );
    box(g, 1.06, 0.1, 0.5, -0.25, 1.62, -2.0, 0xffd23e).material = shinyMat(
      0xffd23e,
      0.25,
      0.85,
    );
    tubeBetween(g, -0.25, 1.58, 1.2, -0.5, 0.95, 0.35, 0.035, 0x8a8f98);
    tubeBetween(g, -0.25, 1.58, -1.2, -0.5, 0.95, -0.35, 0.035, 0x8a8f98);
    var fin = box(g, 0.75, 0.95, 0.09, 1.95, 1.85, 0, 0xe33e2b);
    fin.material = shinyMat(0xe33e2b, 0.2, 0.6);
    box(g, 0.65, 0.08, 1.7, 2.0, 1.42, 0, 0xffffff).material = shinyMat(
      0xffffff,
      0.18,
      0.6,
    );
    /* 프로펠러 */
    sph(g, 0.16, -2.42, 1.15, 0, 0xffd23e).material = shinyMat(
      0xffd23e,
      0.25,
      0.85,
    );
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
          g,
          0.42,
          0.42,
          0.04,
          -0.95 + fx * 0.63,
          0.75 + fy * 0.62,
          1.07,
          lit ? 0xfff3b8 : 0x5a7a96,
        );
        if (lit) win.material = shinyMat(0xfff3b8, 0.3, 0.4);
      }
    }
    /* 옆면 창문 (유리 커튼월 느낌) */
    for (var sy = 0; sy < 5; sy++) {
      for (var sz = 0; sz < 2; sz++) {
        var swin = box(
          g,
          0.04,
          0.4,
          0.42,
          1.37,
          0.9 + sy * 0.85,
          -0.45 + sz * 0.9,
          (sy + sz) % 3 ? 0xfff3b8 : 0x5a7a96,
        );
        if ((sy + sz) % 3) swin.material = shinyMat(0xfff3b8, 0.3, 0.4);
      }
    }
    /* 금색 간판 + 왕관 장식 */
    box(g, 2.9, 0.55, 2.3, 0, 5.05, 0, 0xffd23e).material = shinyMat(
      0xffd23e,
      0.25,
      0.85,
    );
    for (var ci2 = 0; ci2 < 5; ci2++) {
      sph(g, 0.17, -1.05 + ci2 * 0.52, 5.5, 0.9, 0xffd23e).material = shinyMat(
        0xffd23e,
        0.25,
        0.85,
      );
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
  var glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    }),
  );
  var gs = tier >= 6 ? 11 : 8.5;
  glow.scale.set(gs, gs * 0.72, 1);
  glow.position.set(0.4, tier >= 6 ? 2.6 : 1.7, -2.6);
  parent.add(glow);
  /* 금가루: 단계가 오를수록 많아지는 작은 점 반짝이 */
  var dust = [];
  var dn = 10 + Math.max(0, tier) * 9;
  for (var i = 0; i < dn; i++) {
    var d = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.5 + Math.random() * 0.5,
      }),
    );
    var ds = 0.07 + Math.random() * 0.13;
    d.scale.set(ds, ds, 1);
    d.position.set(
      -3.8 + Math.random() * 7.8,
      0.3 + Math.random() * (tier >= 6 ? 5.4 : 3.0),
      -1.6 + Math.random() * 2.8,
    );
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
function buildAssetStage(tier, gender, includeOwner) {
  var stageGroup = new THREE.Group();
  var sparks = [];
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
        stageGroup,
        0.34,
        -3.4 + wv * 1.1,
        0.02,
        1.7 + (wv % 2) * 0.7,
        0xd6f0ff,
        1.5,
        0.32,
        0.8,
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
    /* 자산 앞에 서 있는 사장님 (랭킹 내 기록·다른 사람 프로필 장면) */
    var owner = makeCharacter({
      role: "owner",
      gender: gender === "male" ? "male" : "female",
      hair: gender === "male" ? 0x3a2417 : 0x4a2c18,
      skin: 0xffd9b3,
      pants: 0x3a4a6b,
      shoes: 0xffffff,
      sunglasses: tier >= 3,
      crown: tier >= 6,
    });
    /* 자산 쪽으로 조금 옮겨 한 컷처럼 보이게 하고, 카메라 정면에서
       살짝 오른쪽으로 틀어 자연스러운 3/4 느낌을 준다
       (자산 없음 단계는 사장님만 가운데). */
    owner.group.position.set(tier < 0 ? -1.7 : -1.85, 0, 1.45);
    owner.group.rotation.y = tier < 0 ? 0.42 : 0.8;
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
  var framing =
    includeOwner === false
      ? [
          { dist: 5.0, camY: 1.9, lookY: 0.85, targetX: 0 } /* 자전거 */,
          { dist: 5.6, camY: 2.0, lookY: 0.9, targetX: 0 } /* 경차 */,
          { dist: 6.3, camY: 2.0, lookY: 0.9, targetX: 0 } /* 외제차 */,
          { dist: 6.3, camY: 2.0, lookY: 0.9, targetX: 0 } /* 스포츠카 */,
          { dist: 7.9, camY: 2.2, lookY: 1.05, targetX: 0 } /* 요트 */,
          {
            dist: 7.7,
            camY: 2.3,
            lookY: 1.1,
            targetX: 0,
          } /* 경비행기 (회전 시 날개) */,
          { dist: 10.8, camY: 4.2, lookY: 2.8, targetX: 0.2 } /* 건물주 */,
        ]
      : [
          { dist: 6.4, camY: 2.0, lookY: 0.95, targetX: -0.25 } /* 자전거 */,
          { dist: 6.3, camY: 2.0, lookY: 0.95, targetX: -0.25 } /* 경차 */,
          { dist: 6.5, camY: 2.0, lookY: 0.95, targetX: -0.1 } /* 외제차 */,
          { dist: 6.5, camY: 2.0, lookY: 0.95, targetX: -0.1 } /* 스포츠카 */,
          { dist: 7.7, camY: 2.3, lookY: 1.1, targetX: 0.25 } /* 요트 */,
          { dist: 7.5, camY: 2.4, lookY: 1.15, targetX: 0.2 } /* 경비행기 */,
          { dist: 10.1, camY: 4.1, lookY: 2.7, targetX: 0.25 } /* 건물주 */,
        ];
  var fr =
    tier < 0
      ? {
          dist: 5.2,
          camY: 1.9,
          lookY: 0.95,
          targetX: -1.7,
        } /* 자산 없음: 사장님만 */
      : framing[Math.min(tier, framing.length - 1)];
  return {
    group: stageGroup,
    sparks: sparks,
    background: background,
    camDist: fr.dist,
    camY: fr.camY,
    lookY: fr.lookY,
    targetX: fr.targetX,
  };
}
function animateAssetSparks(sparks, t) {
  sparks.forEach(function (sp) {
    sp.position.y =
      sp.userData.baseY + Math.sin(t * 2.2 + sp.userData.ph) * 0.12;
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
    curGender = "";
  function set(tier, gender) {
    if (tier === curTier && gender === curGender && stage) return;
    curTier = tier;
    curGender = gender;
    if (stage) {
      scene2.remove(stage.group);
      stage.group.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
      });
    }
    stage = buildAssetStage(tier, gender);
    scene2.add(stage.group);
    scene2.background = stage.background;
    cam.position.set(
      stage.targetX + stage.camDist * 0.3,
      stage.camY,
      stage.camDist * 0.95,
    );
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
      var fitScale =
        aspect >= 1.55 ? 1 : Math.min(1.18, 1.55 / Math.max(aspect, 0.8));
      cam.position.set(
        stage.targetX + stage.camDist * fitScale * 0.3,
        stage.camY,
        stage.camDist * fitScale * 0.95,
      );
      cam.lookAt(stage.targetX, stage.lookY, 0);
      animateAssetSparks(stage.sparks, t);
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
  };
}
function saveGame() {
  if (saveResetting || !G.started) return;
  saveProfile();
  DataStore.saveSaveData(collectSaveData());
}
function clearSave() {
  saveResetting = true; /* 초기화 후 새로고침 때 옛 상태가 다시 저장되지 않게 */
  DataStore.clearSaveData();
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
    money: validSaveInt(data.money, 0, 9000000000000),
    level: validSaveInt(data.level, 1, 9999),
    menuTier: validSaveInt(data.menuTier, 0, 300),
    expansion: validSaveInt(data.expansion, 0, 40),
    capLv: validSaveInt(data.capLv, 0, 300),
    speedLv: validSaveInt(data.speedLv, 0, 300),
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
  norm.unlockedCount = clamp(unlockedCount, 2, 4 + norm.expansion * 2);
  norm.employees = Math.min(norm.employees, 3 + norm.expansion);
  norm.padPaid = {};
  if (data.padPaid && typeof data.padPaid === "object") {
    ["employee", "menu", "expand", "cap", "speed", "table"].forEach(
      function (id) {
        var v = validSaveInt(data.padPaid[id], 0, 1000000000);
        norm.padPaid[id] = v === null ? 0 : v;
      },
    );
  }
  norm.pendingPassive =
    typeof data.pendingPassive === "number" &&
    isFinite(data.pendingPassive) &&
    data.pendingPassive > 0
      ? Math.min(data.pendingPassive, 9000000000000)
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
    norm.unlockedCount = clamp(unlockedCount, 2, 4 + norm.expansion * 2);
  } else if (data.version === 2 && typeof data.history === "string") {
    norm.expansion = data.history.replace(/[^ES]/g, "").slice(0, 40).length;
    norm.unlockedCount = clamp(norm.unlockedCount, 2, 4 + norm.expansion * 2);
    norm.employees = Math.min(norm.employees, 3 + norm.expansion);
  }
  return norm;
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
    return { currentShop: "burger", shops: { burger: burger } };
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
    return { currentShop: current, shops: shops };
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
  G.objective = ""; /* 가이드 문구를 새 테마로 다시 쓰게 한다 */
}
/* 가게 상태 하나를 월드로 펼친다 (첫 로드와 가게 전환 공용) */
function applyShopState(theme, state) {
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
  if (player.companionCup) {
    playerChar.group.remove(player.companionCup);
    player.companionCup = null;
  }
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
/* 다른 가게에서 플레이하는 동안 열어둔 가게가 자동으로 돈을 번다 */
function tickPassiveIncome(dt) {
  THEMES.forEach(function (theme) {
    if (theme.id === G.themeId) return;
    var state = SHOPS[theme.id];
    if (!state) return;
    if (!isThemeUnlocked(theme)) return; /* 잠긴 가게는 자동 수익 없음 */
    state.pendingPassive =
      (state.pendingPassive || 0) +
      (passiveRatePerHour(theme, state) / 3600) * dt;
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
var savedData = loadSave();
if (savedData) {
  restoredFromSave = true;
  SHOPS = savedData.shops;
  /* 저장된 현재 가게가 해금 조건 미달성이면(테스트 진행분 등) 버거 가게에서 시작한다.
     잠긴 가게 진행 데이터는 SHOPS에 그대로 보존되어 조건 달성 시 이어진다. */
  var startShopId = isThemeUnlocked(themeById(savedData.currentShop))
    ? savedData.currentShop
    : "burger";
  if (!SHOPS[startShopId])
    SHOPS[startShopId] = freshShopState(themeById(startShopId));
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
  clearSave();
  window.location.reload();
});
/* 설정 팝업 (오른쪽 아래 톱니 버튼). 소리 토글은 HUD 버튼과 같은
   profile.musicOn/sfxOn을 쓰고, 진동은 profile.vibrateOn에 저장한다. */
var settingsOverlay = document.getElementById("settingsOverlay");
var setNickInput = document.getElementById("setNickInput");
function syncSettings() {
  syncToggle("setMusicToggle", profile.musicOn);
  syncToggle("setSfxToggle", profile.sfxOn);
  syncToggle("setVibrateToggle", profile.vibrateOn);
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
/* 계정 표시: 게스트면 "게스트로 플레이 중" + 연동 버튼,
   연동되면 이메일 표시 + 버튼 비활성화. 값은 데이터 계층이 준다. */
function syncAccountRow() {
  var account = DataStore.getAccountState();
  var statusEl = document.getElementById("setAccountStatus");
  var linkBtn = document.getElementById("setEmailLinkBtn");
  var startNoticeEl = document.getElementById("startGuestNotice");
  var startLinkBtn = document.getElementById("startEmailLinkBtn");
  if (account.mode === "linked" && account.email) {
    statusEl.textContent = account.email + "\n이메일 연동 완료";
    linkBtn.textContent = "연동 완료";
    linkBtn.disabled = true;
    startNoticeEl.textContent = account.email + " 계정으로 연동됐어요.";
    startLinkBtn.textContent = "연동 완료";
    startLinkBtn.disabled = true;
  } else {
    statusEl.textContent = "게스트로 플레이 중\n기록은 이 기기에만 저장돼요";
    linkBtn.textContent = "이메일 연동하기";
    linkBtn.disabled = false;
    startNoticeEl.textContent =
      "지금은 게스트 모드예요. 기록은 이 기기에만 저장돼요.";
    startLinkBtn.textContent = "이메일 연동하기";
    startLinkBtn.disabled = false;
  }
}
syncAccountRow();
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
document
  .getElementById("tutorialDone")
  .addEventListener("click", closeTutorial);
document
  .getElementById("tutorialClose")
  .addEventListener("click", closeTutorial);
tutorialOverlay.addEventListener("click", function (e) {
  if (e.target === tutorialOverlay) closeTutorial();
});
document
  .getElementById("setTutorialBtn")
  .addEventListener("click", function () {
    closeSettings();
    openTutorial(false, true);
  });
document.getElementById("settingsBtn").addEventListener("click", openSettings);
document
  .getElementById("settingsClose")
  .addEventListener("click", closeSettings);
document
  .getElementById("settingsDone")
  .addEventListener("click", closeSettings);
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
document
  .getElementById("setMusicToggle")
  .addEventListener("click", function () {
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
/* 닉네임 변경은 설정 팝업에서만 한다 (랭킹 팝업은 표시만).
   토스트는 팝업 뒤에 가려지므로 버튼 글자로 완료를 알린다. */
var setNickSaveBtn = document.getElementById("setNickSave");
var setNickSaveTimer = null;
function saveSettingsNickname() {
  var result = tryApplyNickname(setNickInput.value);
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
/* 이메일 연동 팝업: 설정 위에 겹쳐 뜨고, 닫으면 설정으로 돌아간다.
   실제 인증 메일 발송은 아직 연결하지 않았다. 발송은 데이터 계층
   (DataStore.requestEmailLink)이 맡으므로 서버 연결 시 그 안쪽만 교체한다.
   입력받은 이메일은 지금 저장하지 않는다. */
var emailLinkOverlay = document.getElementById("emailLinkOverlay");
var emailLinkInput = document.getElementById("emailLinkInput");
var emailLinkAgree = document.getElementById("emailLinkAgree");
var emailLinkSendBtn = document.getElementById("emailLinkSend");
var emailLinkNotice = document.getElementById("emailLinkNotice");
function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
/* 이메일 형식이 맞고 방침·약관에 동의해야 버튼이 활성화된다 */
function syncEmailLinkSend() {
  emailLinkSendBtn.disabled = !(
    validEmail(emailLinkInput.value) && emailLinkAgree.checked
  );
}
function openEmailLink() {
  ensureAudio();
  emailLinkNotice.classList.add("hidden");
  emailLinkNotice.textContent = "";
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
  if (e.key === "Enter" && !emailLinkSendBtn.disabled) emailLinkSendBtn.click();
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
emailLinkSendBtn.addEventListener("click", function () {
  if (emailLinkSendBtn.disabled) return;
  emailLinkSendBtn.disabled = true;
  DataStore.requestEmailLink(emailLinkInput.value.trim()).then(function (res) {
    if (res && res.ok) {
      emailLinkNotice.textContent =
        "인증 메일을 보냈어요. 메일 속 링크를 눌러 연동을 마쳐주세요.";
    } else {
      /* 아직 서버 연결 전: 준비 중 안내만 표시한다 */
      emailLinkNotice.textContent =
        "아직 준비 중이에요. 지금은 게스트로 플레이하시면 되고, " +
        "기록은 이 기기에 저장돼요. 연동이 열리면 여기서 바로 이어갈 수 있어요.";
    }
    emailLinkNotice.classList.remove("hidden");
    playSound("pop");
    syncEmailLinkSend();
  });
});
/* 백그라운드로 가거나 페이지를 떠날 때 저장만 한다. 자리 비운 시간만큼의
   수익은 지급하지 않으며, 다른 지점 자동 수익은 플레이 중에만 쌓인다. */
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "hidden") {
    saveGame();
    stopMusic(); /* 백그라운드에서는 배경음악도 멈춘다 */
  } else if (G.started) {
    startMusic(); /* 돌아오면 켜짐 상태일 때만 다시 재생 */
  }
});
window.addEventListener("pagehide", saveGame);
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
  var renderer2 = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    alpha: true,
  });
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
    new THREE.MeshBasicMaterial({
      color: 0xe33e2b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  scene3.add(ring);
  var char3 = makeCharacter(ownerLook(gender));
  char3.group.traverse(function (o) {
    if (o.isMesh) o.castShadow = true;
  });
  scene3.add(char3.group);
  function render(t, active) {
    var w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    var pr = renderer2.getPixelRatio();
    if (
      canvas.width !== Math.round(w * pr) ||
      canvas.height !== Math.round(h * pr)
    ) {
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
var genderPreviewFemale = makeGenderPreview(
  document.getElementById("genderFemaleCanvas"),
  "female",
);
var genderPreviewMale = makeGenderPreview(
  document.getElementById("genderMaleCanvas"),
  "male",
);
var rankOverlay = document.getElementById("rankOverlay");
if (profile.nickname) nickInput.value = profile.nickname;
/* 닉네임 규칙: 처음 설정은 제한 없음, 변경은 주 1회만,
   전체 랭킹에 이미 있는 이름은 중복으로 막는다.
   중복 검사 자체는 데이터 계층(DataStore.checkNicknameAvailable)이
   맡아서 서버 연결 시 그 안쪽만 서버 검사로 교체하면 된다. */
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
function tryApplyNickname(raw) {
  var name = (raw || "")
    .replace(/[<>&"']/g, "")
    .trim()
    .slice(0, 12);
  if (!name)
    return { ok: false, reason: "empty", message: "닉네임을 입력해 주세요." };
  var duplicate = DataStore.checkNicknameAvailable(name, profile.nickname);
  var result = DataStore.validateNicknameChange({
    name: name,
    currentNickname: profile.nickname,
    changedAt: profile.nicknameChangedAt,
    now: Date.now(),
    taken: !duplicate.available && duplicate.reason === "duplicate",
  });
  if (!result.ok) {
    result.message =
      result.reason === "duplicate"
        ? "이미 사용 중인 닉네임이에요. 다른 이름을 입력해 주세요."
        : result.reason === "cooldown"
          ? "닉네임은 주 1회만 바꿀 수 있어요. " +
            result.daysLeft +
            "일 뒤에 다시 바꿀 수 있어요."
          : "닉네임을 입력해 주세요.";
    return result;
  }
  var isChange = !!profile.nickname && !result.isSame;
  profile.nickname = name;
  if (isChange) profile.nicknameChangedAt = Date.now();
  nickInput.value = name;
  saveProfile();
  return result;
}
function applyNickname(raw) {
  return tryApplyNickname(raw).ok;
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
function renderRank() {
  profile.bestLevel = Math.max(profile.bestLevel, G.level);
  document.getElementById("rankName").textContent = displayNickname();
  document.getElementById("rankTitle").textContent = rankTitleFor(G.level);
  document.getElementById("rankSales").textContent = fmtNum(profile.totalSales);
  document.getElementById("statShops").textContent = openedShopCount() + "개";
  document.getElementById("statBest").textContent = "Lv." + profile.bestLevel;
  document.getElementById("profileSummary").textContent =
    "서빙 " +
    fmtNum(profile.totalServed) +
    "개 · 직원 " +
    G.employees.length +
    "명";
  renderAssetBox();
}
/* 내 자산 장면 + 구매 버튼 + 단계 칩 */
var myAssetScene = null;
function renderAssetBox() {
  if (!myAssetScene)
    myAssetScene = makeAssetScene(document.getElementById("assetCanvas"));
  myAssetScene.set(profile.assetTier, profile.ownerGender);
  document.getElementById("assetTierLabel").textContent =
    Math.max(0, profile.assetTier + 1) + "/" + ASSETS.length + "단계";
  var nameEl = document.getElementById("assetName");
  nameEl.textContent =
    profile.assetTier >= 0
      ? ASSETS[profile.assetTier].name + " 앞에서 한 컷"
      : "아직 자산이 없어요. 첫 자산은 자전거예요";
  document.getElementById("assetChips").innerHTML = ASSETS.map(function (a, i) {
    var cls =
      "asset-chip" +
      (i === profile.assetTier
        ? " current"
        : i < profile.assetTier
          ? " owned"
          : "");
    return '<span class="' + cls + '">' + a.name + "</span>";
  }).join("");
  var btn = document.getElementById("assetBuyBtn");
  var next = profile.assetTier + 1;
  if (next >= ASSETS.length) {
    btn.textContent = "건물주 달성! 더 살 자산이 없어요";
    btn.disabled = true;
  } else if (!G.started) {
    btn.textContent =
      ASSETS[next].name +
      " 사기 · " +
      fmtNum(ASSETS[next].price) +
      " (가게 열고 구매)";
    btn.disabled = true;
  } else if (totalMoney() < ASSETS[next].price) {
    btn.textContent =
      ASSETS[next].name +
      " 사기 · " +
      fmtNum(ASSETS[next].price) +
      " (전체 금액 " +
      fmtNum(totalMoney()) +
      " · 부족)";
    btn.disabled = true;
  } else {
    btn.textContent =
      ASSETS[next].name +
      " 사기 · " +
      fmtNum(ASSETS[next].price) +
      " (전체 금액 " +
      fmtNum(totalMoney()) +
      ")";
    btn.disabled = false;
  }
}
/* 다음 자산 구매 (랭킹 팝업 버튼과 자산 상점이 같은 로직·상태를 공유).
   자산은 순서대로만 살 수 있고, 돈은 모든 가게 합산 전체 금액에서 차감한다. */
function buyNextAsset() {
  var next = profile.assetTier + 1;
  if (next >= ASSETS.length || !G.started) return false;
  var price = ASSETS[next].price;
  if (!deductTotalMoney(price)) {
    toast(
      "돈이 부족해요",
      ASSETS[next].name +
        "까지 " +
        fmtNum(price - totalMoney()) +
        " 더 필요해요",
    );
    playSound("deny");
    return false;
  }
  profile.assetTier = next;
  updateHUD(true);
  saveProfile();
  saveGame();
  renderRank();
  playSound("unlock");
  confettiBurst(playerPos(), 70);
  toast(ASSETS[next].name + " 구매!", "랭킹 프로필에서 자랑할 수 있어요");
  return true;
}
document.getElementById("assetBuyBtn").addEventListener("click", buyNextAsset);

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
      var opened = window.open(canvas.toDataURL("image/png"), "_blank");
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
    if (!canvas.toBlob) {
      openImageFallback();
      return;
    }
    canvas.toBlob(function (blob) {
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
            title: "HY Food Tycoon 현재 자산",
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
var assetShopPreviews =
  null; /* { renderer, canvas, scenes:[{scene,cam,stage,rowCanvas}] } */
function buildAssetShopPreviews() {
  var list = document.getElementById("assetShopList");
  list.innerHTML = "";
  var off = document.createElement("canvas");
  var renderer = new THREE.WebGLRenderer({
    canvas: off,
    antialias: true,
    preserveDrawingBuffer: true /* 행 캔버스로 복사하기 위해 필요 */,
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
      '<div class="asset-shop-name">' +
      asset.name +
      "</div>" +
      '<div class="asset-shop-price">' +
      fmtNum(asset.price) +
      "</div>" +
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
    cam.position.set(
      stage.targetX + stage.camDist * 0.3,
      stage.camY,
      stage.camDist * 0.95,
    );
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
function renderAssetShop() {
  if (!assetShopPreviews) buildAssetShopPreviews();
  var total = totalMoney();
  document.getElementById("assetShopTotal").textContent = fmtNum(total);
  document.getElementById("assetShopBreakdown").innerHTML = shopMoneyBreakdown()
    .map(function (r) {
      return (
        "<span>" +
        r.theme.name +
        (r.current ? " (플레이 중)" : "") +
        " <b>" +
        fmtNum(r.amount) +
        "</b></span>"
      );
    })
    .join("");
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
    } else if (total < asset.price) {
      pv.buyBtn.textContent =
        "돈 부족 · " + fmtNum(asset.price - total) + " 더 필요";
      pv.buyBtn.disabled = true;
    } else {
      pv.buyBtn.textContent = asset.name + " 사기";
      pv.buyBtn.disabled = false;
    }
  });
}
/* 상점 팝업이 열려 있는 동안 보이는 행만 돌려 그린다 */
function renderAssetShopPreviews(t) {
  if (!assetShopPreviews) return;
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
    var shopFit =
      w / h >= 1.25 ? 1 : Math.min(1.15, 1.25 / Math.max(w / h, 0.8));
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
function openAssetShop() {
  ensureAudio();
  renderAssetShop();
  assetShopOverlay.classList.remove("hidden");
  playSound("pop");
}
function closeAssetShop() {
  assetShopOverlay.classList.add("hidden");
}
document
  .getElementById("assetShopBtn")
  .addEventListener("click", openAssetShop);
document
  .getElementById("assetShopClose")
  .addEventListener("click", closeAssetShop);
document
  .getElementById("assetShopDone")
  .addEventListener("click", closeAssetShop);
assetShopOverlay.addEventListener("click", function (e) {
  if (e.target === assetShopOverlay) closeAssetShop();
});

/* ── 전체 랭킹 ──
   데이터는 데이터 계층(DataStore.fetchRankings)이 준다.
   지금은 가짜 데이터이고, Supabase 연결 시 store.js 안쪽만 교체한다. */
function _escHtml(s) {
  return String(s).replace(/[<>&"']/g, function (c) {
    return {
      "<": "&lt;",
      ">": "&gt;",
      "&": "&amp;",
      '"': "&quot;",
      "'": "&#39;",
    }[c];
  });
}
function _grankRowHtml(rank, entry) {
  var cls = "grank-row";
  if (entry.isMe) cls += " me";
  else if (rank === 1) cls += " gold";
  else if (rank === 2) cls += " silver";
  else if (rank === 3) cls += " bronze";
  var assetName =
    entry.assetTier >= 0 && ASSETS[entry.assetTier]
      ? ASSETS[entry.assetTier].name
      : "";
  return (
    '<div class="' +
    cls +
    '" data-nick="' +
    _escHtml(entry.nickname) +
    '">' +
    '<div class="grank-no">' +
    rank +
    "</div>" +
    '<div class="grank-nick">' +
    _escHtml(entry.nickname) +
    "</div>" +
    '<div class="grank-asset">' +
    assetName +
    "</div>" +
    '<div class="grank-shops">' +
    entry.shops +
    "곳</div>" +
    '<div class="grank-sales">' +
    fmtNum(entry.sales) +
    "</div>" +
    "</div>"
  );
}
var currentRankList = [];
function renderGlobalRank() {
  var list = DataStore.fetchRankings().map(function (e) {
    return {
      nickname: e.nickname,
      shops: e.shops,
      sales: e.sales,
      isMe: false,
      gender: e.gender === "male" ? "male" : "female",
      assetTier: typeof e.assetTier === "number" ? e.assetTier : -1,
    };
  });
  var myEntry = {
    nickname: displayNickname(),
    shops: openedShopCount(),
    sales: profile.totalSales,
    isMe: true,
    gender: profile.ownerGender,
    assetTier: profile.assetTier,
  };
  list.push(myEntry);
  list.sort(function (a, b) {
    return b.sales - a.sales;
  });
  var myRank = -1;
  for (var i = 0; i < list.length; i++) {
    if (list[i].isMe) {
      myRank = i + 1;
      break;
    }
  }
  var html = "";
  list.forEach(function (entry, idx) {
    if (!entry.isMe) html += _grankRowHtml(idx + 1, entry);
  });
  document.getElementById("grankList").innerHTML = html;
  document.getElementById("grankMyRow").innerHTML = _grankRowHtml(
    myRank,
    myEntry,
  );
  currentRankList = list;
}
/* 랭킹에서 닉네임 클릭 → 그 사장님 프로필(자산 앞 장면) 보기.
   서버 연결 후에는 프로필 한 줄(닉네임·자산 단계·성별·매출)을 받아
   같은 방식으로 장면을 로컬에서 다시 그린다. */
var otherAssetScene = null;
function openOtherProfile(entry) {
  if (!otherAssetScene)
    otherAssetScene = makeAssetScene(
      document.getElementById("otherAssetCanvas"),
    );
  otherAssetScene.set(entry.assetTier, entry.gender);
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
document
  .getElementById("profileClose")
  .addEventListener("click", closeOtherProfile);
document
  .getElementById("profileDone")
  .addEventListener("click", closeOtherProfile);
document
  .getElementById("profileOverlay")
  .addEventListener("click", function (e) {
    if (e.target === document.getElementById("profileOverlay"))
      closeOtherProfile();
  });

function _switchRankTab(tab) {
  document
    .getElementById("tabMyRecord")
    .classList.toggle("active", tab === "my");
  document
    .getElementById("tabGlobal")
    .classList.toggle("active", tab === "global");
  document
    .getElementById("panelMyRecord")
    .classList.toggle("hidden", tab !== "my");
  document
    .getElementById("panelGlobal")
    .classList.toggle("hidden", tab !== "global");
  if (tab === "global") renderGlobalRank();
}
function openRank() {
  ensureAudio();
  if (nickInput.value.trim()) {
    var nickResult = tryApplyNickname(nickInput.value);
    if (!nickResult.ok) {
      showStartNickNotice(nickResult.message);
      playSound("deny");
      nickInput.focus();
      return;
    }
    hideStartNickNotice();
  }
  renderRank();
  _switchRankTab("my");
  rankOverlay.classList.remove("hidden");
  playSound("pop");
}
function closeRank() {
  rankOverlay.classList.add("hidden");
  if (document.activeElement && document.activeElement.blur)
    document.activeElement.blur();
}
document.getElementById("rankBtn").addEventListener("click", openRank);
document.getElementById("startRankBtn").addEventListener("click", openRank);
document.getElementById("rankClose").addEventListener("click", closeRank);
document.getElementById("rankDone").addEventListener("click", closeRank);
document.getElementById("tabMyRecord").addEventListener("click", function () {
  _switchRankTab("my");
});
document.getElementById("tabGlobal").addEventListener("click", function () {
  _switchRankTab("global");
});
rankOverlay.addEventListener("click", function (e) {
  if (e.target === rankOverlay) closeRank();
});
nickInput.addEventListener("keydown", function (e) {
  if (e.key === "Enter") document.getElementById("startBtn").click();
});
document.addEventListener("keydown", function (e) {
  /* 이메일 연동 팝업이 설정 위에 겹쳐 있으면 그것부터 닫는다 */
  if (e.key === "Escape" && !emailLinkOverlay.classList.contains("hidden")) {
    closeEmailLink();
    return;
  }
  if (e.key === "Escape" && !rankOverlay.classList.contains("hidden"))
    closeRank();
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
      sub =
        "Lv." +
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
      var rate = passiveRatePerHour(theme, state);
      var pending = Math.floor(state.pendingPassive || 0);
      sub =
        "Lv." +
        state.level +
        " · " +
        menuTierInfo(theme, state.menuTier).name +
        "<br>자동 수익 시간당 " +
        fmtNum(rate) +
        (pending > 0 ? " · 쌓인 돈 +" + fmtNum(pending) : "");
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
document.getElementById("startBtn").addEventListener("click", function () {
  ensureAudio();
  if (nickInput.value.trim()) {
    var nickResult = tryApplyNickname(nickInput.value);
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
    var dt = Math.min(0.033, (now - lastT) / 1000);
    lastT = now;
    G.time += dt;

    updatePlayer(dt);
    if (G.started) {
      updateSpawning(dt);
      G.employees.forEach(function (e) {
        updateEmployee(e, dt);
      });
      updatePads(dt);
      updateGuide(dt);
      tickPassiveIncome(dt);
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
      clamp(p.x + lookX, -BOUNDS.x + marginX, BOUNDS.x - marginX),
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

    renderer.render(scene, camera);
    if (!document.getElementById("startOverlay").classList.contains("hidden")) {
      genderPreviewFemale.render(G.time, profile.ownerGender !== "male");
      genderPreviewMale.render(G.time, profile.ownerGender === "male");
    }
    if (!rankOverlay.classList.contains("hidden") && myAssetScene)
      myAssetScene.render(G.time);
    if (
      !document.getElementById("profileOverlay").classList.contains("hidden") &&
      otherAssetScene
    )
      otherAssetScene.render(G.time);
    if (!assetShopOverlay.classList.contains("hidden"))
      renderAssetShopPreviews(G.time);
  } catch (err) {
    var b = document.getElementById("errBox");
    b.style.display = "block";
    b.textContent = "오류: " + (err && err.message ? err.message : err);
    throw err;
  }
}
requestAnimationFrame(frame);
