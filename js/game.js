import { THEMES, themeById, menuTierInfo } from "./data/themes.js";
import { roundCost, scalingCost } from "./data/balance.js";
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
function isThemeUnlocked(theme) {
  if (!theme.unlock) return true;
  if (SHOPS[theme.id]) return true; /* 한 번 연 가게는 계속 열려 있다 */
  var u = theme.unlock;
  if (u.type === "expansion") {
    var base =
      u.shop === G.themeId
        ? G.expansion
        : SHOPS[u.shop]
          ? SHOPS[u.shop].expansion
          : 0;
    return base >= u.value;
  }
  return false;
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
  muted: false,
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
function placeCamera() {
  camera.position.set(camTarget.x + 16, 17, camTarget.z + 16);
  camera.lookAt(camTarget.x, 0, camTarget.z);
}
function resize() {
  var w = window.innerWidth,
    h = window.innerHeight,
    aspect = w / h;
  renderer.setSize(w, h);
  var halfH =
    (aspect < 0.62 ? 8.6 : aspect < 0.95 ? 7.6 : aspect < 1.45 ? 6.9 : 6.3) +
    Math.min(G.zoomExp, 6) * 0.34;
  camera.left = -halfH * aspect;
  camera.right = halfH * aspect;
  camera.top = halfH;
  camera.bottom = -halfH;
  camera.updateProjectionMatrix();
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
  donut: "M12 3a9 9 0 1 0 0 18A9 9 0 0 0 12 3z M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  sushi: "M7 15a5 3 0 0 1 10 0H7z M7 15h10v1.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 16.5V15z M9 10c0-1.8 1.3-3 3-3s3 1.2 3 3",
  ramen: "M5 13h14 M5 13c0 3.5 3.1 6 7 6s7-2.5 7-6 M8 10c0-1.5 1-2.5 2-2.5 M12 10c0-1.5 1-2.5 2-2.5",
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
    tex.needsUpdate = true;
  }
  bubbleRedraws.push(function () {
    if (lastBubble) draw(lastBubble[0], lastBubble[1]);
  });
  return { sprite: sp, draw: draw };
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
/* 머리 위 적재 스택 */
function makeStack(parent, max) {
  var group = new THREE.Group();
  parent.add(group);
  var items = [],
    pops = [];
  function addItem(i) {
    var holder = new THREE.Group();
    var food = makeFood(G.theme, G.menuTier);
    holder.add(food);
    var side = makeSideItem(G.theme);
    side.visible = false;
    holder.add(side);
    holder.position.y = 1.98 + i * (G.theme.stackSpacing || 0.215);
    holder.rotation.y = i * 0.4;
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
    ensure: function (n) {
      while (items.length < n) addItem(items.length);
    },
    setCount: function (n, popIndex) {
      this.ensure(n);
      this.count = n;
      /* 많이 쌓일수록 간격을 좁혀 탑이 화면 밖으로 나가지 않게 */
      var baseSpacing = G.theme.stackSpacing || 0.215;
      var spacing = n > 12 ? Math.max(0.09, (baseSpacing / 0.215) * 2.7 / n) : baseSpacing;
      for (var i = 0; i < items.length; i++) {
        items[i].holder.position.y = 1.98 + i * spacing;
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
      group.rotation.z = moving
        ? Math.sin(phase) * 0.055
        : Math.sin(G.time * 1.6) * 0.012;
      group.rotation.x = moving ? Math.cos(phase * 0.5) * 0.03 : 0;
      for (var i = 0; i < items.length; i++) {
        if (pops[i] > 0) {
          pops[i] = Math.max(0, pops[i] - dt * 5);
          var s = 1 + Math.sin(pops[i] * Math.PI) * 0.28;
          items[i].holder.scale.set(
            s,
            2 - s > 0.6 ? 1 - (s - 1) * 0.6 : 0.6,
            s,
          );
        } else items[i].holder.scale.set(1, 1, 1);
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
var SKIN = [0xffd9b3, 0xf2c094, 0xc98a5e, 0x8a5a3b];
function makeCharacter(opt) {
  opt = opt || {};
  var g = new THREE.Group(),
    rig = new THREE.Group();
  g.add(rig);
  var skin = opt.skin || SKIN[0],
    shirt = opt.shirt || 0x4aa3df,
    pants = opt.pants || 0x3a4a6b;
  function limb(x, y, color, w, len) {
    var pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    rig.add(pivot);
    box(pivot, w, len, w + 0.02, 0, -len / 2 + 0.04, 0, color);
    return pivot;
  }
  var legL = limb(-0.15, 0.56, pants, 0.19, 0.54),
    legR = limb(0.15, 0.56, pants, 0.19, 0.54);
  box(legL, 0.2, 0.1, 0.32, 0, -0.52, 0.06, opt.shoes || 0x333333);
  box(legR, 0.2, 0.1, 0.32, 0, -0.52, 0.06, opt.shoes || 0x333333);
  cyl(rig, 0.3, 0.37, 0.64, 0, 0.88, 0, shirt);
  if (opt.apron !== undefined && opt.apron !== null) {
    box(rig, 0.48, 0.56, 0.07, 0, 0.84, 0.3, opt.apron);
    box(rig, 0.48, 0.09, 0.08, 0, 1.1, 0.3, opt.apron);
  }
  var armL = limb(-0.4, 1.12, shirt, 0.16, 0.5),
    armR = limb(0.4, 1.12, shirt, 0.16, 0.5);
  sph(armL, 0.1, 0, -0.5, 0, skin);
  sph(armR, 0.1, 0, -0.5, 0, skin);
  armL.rotation.z = 0.14;
  armR.rotation.z = -0.14;
  sph(rig, 0.33, 0, 1.52, 0, skin);
  sph(rig, 0.045, -0.12, 1.56, 0.3, 0x2b2b2b);
  sph(rig, 0.045, 0.12, 1.56, 0.3, 0x2b2b2b);
  sph(rig, 0.07, -0.21, 1.44, 0.26, 0xffb3a0, 1, 0.7, 0.5);
  sph(rig, 0.07, 0.21, 1.44, 0.26, 0xffb3a0, 1, 0.7, 0.5);
  var hair = opt.hair || 0x5a3a22;
  if (opt.hat === "cap") {
    cyl(rig, 0.35, 0.36, 0.17, 0, 1.76, 0, opt.hatColor || 0xe33e2b);
    box(rig, 0.4, 0.05, 0.3, 0, 1.7, 0.38, opt.hatColor || 0xe33e2b);
    sph(rig, 0.34, 0, 1.6, -0.07, hair, 1, 0.72, 1);
    if (opt.bun) sph(rig, 0.15, 0, 1.78, -0.3, hair);
  } else if (opt.hat === "crown") {
    /* 사장 전용 왕관 */
    sph(rig, 0.34, 0, 1.6, -0.07, hair, 1, 0.72, 1);
    if (opt.bun) sph(rig, 0.15, 0, 1.78, -0.3, hair);
    cyl(rig, 0.27, 0.3, 0.2, 0, 1.86, 0, 0xffd23e, 16);
    for (var ci = 0; ci < 5; ci++) {
      var ca = (ci / 5) * Math.PI * 2;
      sph(rig, 0.065, Math.cos(ca) * 0.26, 2.02, Math.sin(ca) * 0.26, 0xffd23e);
    }
    sph(rig, 0.075, 0, 1.86, 0.29, 0xe33e2b);
    sph(rig, 0.055, -0.2, 1.86, 0.21, 0x4aa3df);
    sph(rig, 0.055, 0.2, 1.86, 0.21, 0x58b368);
  } else if (opt.hat === "chef") {
    cyl(rig, 0.34, 0.34, 0.16, 0, 1.76, 0, 0xffffff);
    sph(rig, 0.34, 0, 1.95, 0, 0xffffff, 1, 0.75, 1);
    sph(rig, 0.2, -0.18, 1.9, 0.1, 0xffffff);
    sph(rig, 0.2, 0.18, 1.9, -0.08, 0xffffff);
  } else {
    sph(rig, 0.35, 0, 1.62, -0.05, hair, 1, 0.78, 1);
    if (opt.bun) sph(rig, 0.16, 0, 1.86, -0.22, hair);
    if (opt.longHair) box(rig, 0.5, 0.55, 0.16, 0, 1.3, -0.28, hair);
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
  };
}
function animateChar(c, dt) {
  if (c.moving) c.phase += dt * (4.5 + c.speedNow * 1.6);
  var s = c.moving ? Math.sin(c.phase) : 0;
  var amp = c.moving ? 0.75 : 0.05;
  c.armL.rotation.x =
    s * amp + (c.moving ? 0 : Math.sin(G.time * 1.8 + c.phase) * 0.05);
  c.armR.rotation.x =
    -s * amp + (c.moving ? 0 : Math.cos(G.time * 1.8 + c.phase) * 0.05);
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

function posterTexture() {
  var cv = document.createElement("canvas");
  cv.width = 384;
  cv.height = 320;
  var ctx = cv.getContext("2d");
  ctx.fillStyle = "#ffd23e";
  rr(ctx, 4, 4, 376, 312, 26);
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#3a2417";
  rr(ctx, 10, 10, 364, 300, 22);
  ctx.stroke();
  if (G.theme.stackShape === "cakePlate") {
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
  ctx.fillStyle = hexCss(G.theme.colors.accent);
  ctx.textAlign = "center";
  ctx.font = "58px Jua, 'Apple SD Gothic Neo', sans-serif";
  ctx.fillText(G.theme.posterText, 192, 282);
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
  envRefs.wallTrim = box(
    worldGroup,
    13.4,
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
  envRefs.wallWestTrim = box(
    worldGroup,
    0.32,
    0.55,
    10.6,
    -6.72,
    2.85,
    0,
    C.wallTrim,
  );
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
  sign.position.set(-1.3, 2.42, -5.16);
  worldGroup.add(sign);
  /* 메뉴판 */
  menuMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.58), wallDecal(null, menuTexture())
  );
  menuMesh.position.set(3.4, 1.85, -5.16);
  worldGroup.add(menuMesh);
  var menu2 = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.58), wallDecal(null, posterTexture())
  );
  menu2.position.set(5.6, 1.85, -5.16);
  worldGroup.add(menu2);
  /* 왼쪽 벽 창문 */
  for (var wI = 0; wI < 2; wI++) {
    var win = box(
      worldGroup,
      0.1,
      1.3,
      1.9,
      -6.55,
      1.8,
      -2.4 + wI * 3.6,
      0xbfe8f7,
      0.25,
    );
    box(worldGroup, 0.12, 0.1, 2.0, -6.55, 2.48, -2.4 + wI * 3.6, 0xffffff);
    box(worldGroup, 0.12, 0.1, 2.0, -6.55, 1.12, -2.4 + wI * 3.6, 0xffffff);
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
    box(k, 2.5, 0.09, 0.5, -5.05, 1.95, -5.0, 0x5a4a3a);
    cyl(k, 0.1, 0.1, 0.38, -5.7, 2.17, -5.0, 0x2e2e2e, 10);
    cyl(k, 0.11, 0.11, 0.06, -5.7, 2.38, -5.0, 0xe33e2b, 10); /* 빨간 뚜껑 */
    for (var i = 0; i < 2; i++) {
      var rg = new THREE.Group();
      cyl(rg, 0.09, 0.09, 0.26, 0, 0, 0, 0xc9a06a, 10);
      cyl(rg, 0.095, 0.095, 0.03, 0, 0.145, 0, 0x8a5a3b, 10);
      rg.position.set(-5.3 + i * 0.5, 2.1, -5.0);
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
  /* 선반 + 재료 */
  box(k, 2.5, 0.09, 0.5, -5.05, 1.92, -5.0, 0xb5774a);
  var jarColors = [0xe33e2b, 0xffd23e, 0x58b368, 0xf0a94e];
  for (var j = 0; j < 4; j++) {
    cyl(k, 0.16, 0.16, 0.42, -5.95 + j * 0.62, 2.18, -5.0, jarColors[j], 12);
    cyl(k, 0.17, 0.17, 0.07, -5.95 + j * 0.62, 2.42, -5.0, 0x8a5a3b, 12);
  }
  /* 요리사 */
  cook = makeCharacter({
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
/* 사장: 빨간 옷 + 노란 앞치마 + 왕관으로 직원 유니폼과 한눈에 구분 */
var playerChar = makeCharacter({
  shirt: 0xe33e2b,
  apron: 0xffd23e,
  hat: "crown",
  hair: 0xe8833a,
  bun: true,
  skin: 0xffd9b3,
  pants: 0x3a2417,
  shoes: 0x333333,
});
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
  stack: makeStack(playerChar.group, 12),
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
        c.facing = 0; /* 테이블(남쪽) 바라보기 */
        cust.bubble.draw(cust.remaining, false);
        cust.bubble.sprite.visible = true;
        cust.table.ring.visible = true;
      }
    }
  } else if (cust.state === "wait") {
    cust.waitT += dt;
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
  var uni = G.theme.colors.uniform;
  var c = makeCharacter({
    shirt: uni.shirt,
    apron: uni.apron,
    hat: "cap",
    hatColor: uni.hat,
    hair: look.hair,
    bun: look.bun,
    longHair: look.longHair,
    skin: look.skin,
    pants: 0x3a4a6b,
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
    stack: makeStack(c.group, Math.max(8, employeeCap())),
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
  /* 테마별 컴패니언 음료 */
  if (G.theme.sideItem) {
    emp.companionCup = makeCompanionDrink(G.theme.sideItem);
    emp.companionCup.position.set(0.52, 1.88, 0.1);
    c.group.add(emp.companionCup);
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
    /* 주방에서 적재 한도까지 머리 위에 쌓은 뒤 출발한다 */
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
  if (!audioCtx || G.muted) return;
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
  if (!audioCtx || G.muted) return;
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
  cust.bubble.draw(Math.max(cust.remaining, 0), cust.remaining <= 0);
  var from = new THREE.Vector3(fromPos.x, 2.0 + idx * (G.theme.stackSpacing || 0.215), fromPos.z);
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
  var to = new THREE.Vector3(fromPos.x, 2.0 + idx * (G.theme.stackSpacing || 0.215), fromPos.z);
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
      !SHOPS[t.id] &&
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
      new THREE.MeshBasicMaterial({ map: posterTexture(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    );
    poster.position.set(east - 1.15, 1.85, -5.16);
    worldGroup.add(poster);
  }
  if (level >= 3 && level % 2 === 1) {
    var posterW = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.58),
      new THREE.MeshBasicMaterial({ map: posterTexture(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    );
    posterW.rotation.y = Math.PI / 2;
    posterW.position.set(-6.56, 1.85, south - 1.15);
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
          !SHOPS[THEMES[i].id] &&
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

stage.addEventListener("pointerdown", function (e) {
  ensureAudio();
  if (!G.started || joy.active) return;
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
  if (!joy.active || e.pointerId !== joy.id) return;
  var wasTap = performance.now() - joy.startT < 260 && joy.moved < 12;
  joy.active = false;
  joy.dx = 0;
  joy.dy = 0;
  joyBase.style.display = "none";
  joyKnob.style.display = "none";
  if (wasTap && G.started) {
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
  } else if (player.tapTarget) {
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

/* ============================================================ 프로필/랭킹 기록 (로컬 전용) */
/* 닉네임과 누적 기록은 게임 진행 저장과 따로 보관한다.
   가게를 초기화해도 랭킹 기록은 남고, 온라인 랭킹은 서버가 생기면 여기에 연결한다. */
var PROFILE_KEY = "hy-burger-profile-v1";
var profile = { nickname: "", bestLevel: 1, totalSales: 0, totalServed: 0 };
function saveProfile() {
  profile.bestLevel = Math.max(profile.bestLevel, G.level);
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch (e) {
    /* 저장 공간이 막힌 환경에서는 조용히 넘어간다 */
  }
}
function loadProfile() {
  var raw = null;
  try {
    raw = window.localStorage.getItem(PROFILE_KEY);
  } catch (e) {
    return;
  }
  if (!raw) return;
  var data = null;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    data = null;
  }
  if (!data || typeof data !== "object") return;
  if (typeof data.nickname === "string")
    profile.nickname = data.nickname.replace(/[<>&"']/g, "").slice(0, 12);
  ["bestLevel", "totalSales", "totalServed"].forEach(function (k) {
    if (typeof data[k] === "number" && isFinite(data[k]) && data[k] >= 0)
      profile[k] = Math.floor(data[k]);
  });
  if (profile.bestLevel < 1) profile.bestLevel = 1;
}
function displayNickname() {
  return profile.nickname || "버거사장";
}
function rankTitleFor(level) {
  var food = G.theme.foodName;
  var shopCount = Object.keys(SHOPS).length;
  if (shopCount >= 2 && level >= 20) return "프랜차이즈 대표";
  if (level >= 80) return "전설의 " + food + " 사장";
  if (level >= 50) return food + " 제국의 주인";
  if (level >= 35) return "지역 명물 맛집";
  if (level >= 20) return food + " 장인";
  if (level >= 10) return "줄 서는 가게";
  if (level >= 5) return "동네 맛집 사장";
  return "새내기 사장";
}

/* ============================================================ 자동저장 */
/* v4: 가게별 진행 상태를 테마 id로 구분해 JSON 한 덩어리로 저장한다.
   테마가 늘어도 저장 구조는 그대로다.
   v1~v3 저장분은 버거 가게 진행 상황으로 이어받는다. */
var SAVE_KEY = "hy-burger-save-v1";
var SAVE_VERSION = 4;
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
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(collectSaveData()));
  } catch (e) {
    /* 저장 공간이 막힌 환경에서는 조용히 넘어간다 */
  }
}
function clearSave() {
  saveResetting = true; /* 초기화 후 새로고침 때 옛 상태가 다시 저장되지 않게 */
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch (e) {}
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
  var raw = null;
  try {
    raw = window.localStorage.getItem(SAVE_KEY);
  } catch (e) {
    return null;
  }
  if (!raw) return null;
  var data = null;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    data = null;
  }
  if (!data || typeof data !== "object") {
    try {
      window.localStorage.removeItem(SAVE_KEY);
    } catch (e) {}
    return null;
  }
  if (data.version === 1 || data.version === 2 || data.version === 3) {
    var burger = legacyToBurgerState(data);
    if (!burger) {
      try {
        window.localStorage.removeItem(SAVE_KEY);
      } catch (e) {}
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
      try {
        window.localStorage.removeItem(SAVE_KEY);
      } catch (e) {}
      return null;
    }
    var current =
      typeof data.currentShop === "string" && shops[data.currentShop]
        ? data.currentShop
        : Object.keys(shops)[0];
    return { currentShop: current, shops: shops };
  }
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch (e) {}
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
  document.getElementById("startTitleFood").textContent = theme.foodName;
  document.getElementById("step1Text").textContent =
    "주방에 가면 " + theme.foodName + "가 머리 위에 쌓여요";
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
  player.stack = makeStack(playerChar.group, Math.max(12, G.carryCap));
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
  /* 랭킹 기록이 없던 기존 저장분은 현재 레벨/보유 돈부터 기록을 시작한다 */
  var curState = SHOPS[savedData.currentShop];
  if (profile.totalSales === 0) profile.totalSales = curState.money;
  applyShopState(themeById(savedData.currentShop), curState);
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
var soundBtn = document.getElementById("soundBtn");
function soundIcon() {
  soundBtn.innerHTML = G.muted
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none"/><path d="m16 9 5 6M21 9l-5 6"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.4 5.6a9 9 0 0 1 0 12.8"/></svg>';
}
soundIcon();
soundBtn.addEventListener("click", function () {
  G.muted = !G.muted;
  soundIcon();
  if (!G.muted) {
    ensureAudio();
    playSound("pop");
  }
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
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "hidden") saveGame();
});
window.addEventListener("pagehide", saveGame);
window.addEventListener("beforeunload", saveGame);
/* 닉네임 / 랭킹 팝업 */
var nickInput = document.getElementById("nickInput");
var rankOverlay = document.getElementById("rankOverlay");
var rankNickInput = document.getElementById("rankNickInput");
if (profile.nickname) nickInput.value = profile.nickname;
function applyNickname(raw) {
  var name = (raw || "")
    .replace(/[<>&"']/g, "")
    .trim()
    .slice(0, 12);
  if (!name) return false;
  profile.nickname = name;
  nickInput.value = name;
  rankNickInput.value = name;
  saveProfile();
  return true;
}
function renderRank() {
  profile.bestLevel = Math.max(profile.bestLevel, G.level);
  document.getElementById("rankName").textContent = displayNickname();
  document.getElementById("rankTitle").textContent = rankTitleFor(G.level);
  document.getElementById("rankSales").textContent = fmtNum(profile.totalSales);
  document.getElementById("statShops").textContent = Object.keys(SHOPS).length + "개";
  document.getElementById("statBest").textContent = "Lv." + profile.bestLevel;
  document.getElementById("profileSummary").textContent =
    "서빙 " + fmtNum(profile.totalServed) + "개 · 직원 " + G.employees.length + "명";
  rankNickInput.value = profile.nickname;
}
/* ── 전체 랭킹 (가짜 데이터 — Supabase 연결 후 여기만 교체) ── */
function fetchRankings() {
  /* TODO: return await supabase.from('rankings').select(...).order('sales', { ascending: false }) */
  return [
    { nickname:"치즈버거왕",  shops:5, sales:142000 },
    { nickname:"피자여제",    shops:4, sales:98000  },
    { nickname:"도넛장인",    shops:3, sales:75000  },
    { nickname:"스시명인",    shops:4, sales:61000  },
    { nickname:"라멘킹",      shops:3, sales:48000  },
    { nickname:"버거요정",    shops:2, sales:38000  },
    { nickname:"맛집사장님",  shops:2, sales:29000  },
    { nickname:"푸드마스터",  shops:3, sales:22000  },
    { nickname:"새벽의식신",  shops:1, sales:17000  },
    { nickname:"새내기사장",  shops:1, sales:11000  },
  ];
}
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
  return '<div class="' + cls + '">' +
    '<div class="grank-no">' + rank + '</div>' +
    '<div class="grank-nick">' + _escHtml(entry.nickname) + '</div>' +
    '<div class="grank-shops">' + entry.shops + '곳</div>' +
    '<div class="grank-sales">' + fmtNum(entry.sales) + '</div>' +
    '</div>';
}
function renderGlobalRank() {
  var list = fetchRankings().map(function(e) { return { nickname:e.nickname, shops:e.shops, sales:e.sales, isMe:false }; });
  var myEntry = { nickname:displayNickname(), shops:Object.keys(SHOPS).length, sales:profile.totalSales, isMe:true };
  list.push(myEntry);
  list.sort(function(a, b) { return b.sales - a.sales; });
  var myRank = -1;
  for (var i = 0; i < list.length; i++) { if (list[i].isMe) { myRank = i + 1; break; } }
  var html = "";
  list.forEach(function(entry, idx) { if (!entry.isMe) html += _grankRowHtml(idx + 1, entry); });
  document.getElementById("grankList").innerHTML = html;
  document.getElementById("grankMyRow").innerHTML = _grankRowHtml(myRank, myEntry);
}

function _switchRankTab(tab) {
  document.getElementById("tabMyRecord").classList.toggle("active", tab === "my");
  document.getElementById("tabGlobal").classList.toggle("active",   tab === "global");
  document.getElementById("panelMyRecord").classList.toggle("hidden", tab !== "my");
  document.getElementById("panelGlobal").classList.toggle("hidden",   tab !== "global");
  if (tab === "global") renderGlobalRank();
}
function openRank() {
  ensureAudio();
  if (nickInput.value.trim()) applyNickname(nickInput.value);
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
document.getElementById("tabMyRecord").addEventListener("click", function() { _switchRankTab("my"); });
document.getElementById("tabGlobal").addEventListener("click",   function() { _switchRankTab("global"); });
rankOverlay.addEventListener("click", function (e) {
  if (e.target === rankOverlay) closeRank();
});
/* 닉네임 편집 버튼 — 클릭 시 입력창 토글 */
document.getElementById("rankNickEditBtn").addEventListener("click", function () {
  var box = document.getElementById("rankNickEditBox");
  box.classList.toggle("hidden");
  if (!box.classList.contains("hidden")) rankNickInput.focus();
});
document.getElementById("rankNickSave").addEventListener("click", function () {
  if (applyNickname(rankNickInput.value)) {
    document.getElementById("rankNickEditBox").classList.add("hidden");
    renderRank();
    toast("닉네임이 바뀌었어요", displayNickname() + " 사장님");
    playSound("happy");
  } else {
    toast("닉네임을 입력해 주세요");
    playSound("deny");
    rankNickInput.focus();
  }
});
rankNickInput.addEventListener("keydown", function (e) {
  if (e.key === "Enter") document.getElementById("rankNickSave").click();
});
nickInput.addEventListener("keydown", function (e) {
  if (e.key === "Enter") document.getElementById("startBtn").click();
});
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape" && !rankOverlay.classList.contains("hidden"))
    closeRank();
  if (e.key === "Escape" && !shopOverlay.classList.contains("hidden"))
    closeShop();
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
      sub = unlockDesc(theme);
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

document.getElementById("startBtn").addEventListener("click", function () {
  ensureAudio();
  if (!applyNickname(nickInput.value) && !profile.nickname) {
    profile.nickname = "버거사장";
    nickInput.value = profile.nickname;
    saveProfile();
  }
  G.started = true;
  document.getElementById("startOverlay").classList.add("hidden");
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
    placeCamera();

    renderer.render(scene, camera);
  } catch (err) {
    var b = document.getElementById("errBox");
    b.style.display = "block";
    b.textContent = "오류: " + (err && err.message ? err.message : err);
    throw err;
  }
}
requestAnimationFrame(frame);
