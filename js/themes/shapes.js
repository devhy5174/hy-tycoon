/* ============================================================
   테마별 쌓는 음식 도형
   새 업종 추가 순서:
     1. themes.js → THEMES에 stackShape 값 정하기 (예: "donutBox")
     2. 아래에 makeDonut(), makeDonutSide() 함수 추가
     3. makeFood() / makeSideItem() dispatch에 case 1줄 추가
   ============================================================ */

/* THREE helpers (game.js와 동일, THREE는 전역) */
var _matCache = {};
function _mat(color, rough) {
  var k = color + "_" + (rough || 0.8);
  if (!_matCache[k])
    _matCache[k] = new THREE.MeshStandardMaterial({
      color: color,
      roughness: rough || 0.8,
      metalness: 0,
      flatShading: true,
    });
  return _matCache[k];
}
function _box(parent, w, h, d, x, y, z, color, rough) {
  var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), _mat(color, rough));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function _cyl(parent, rt, rb, h, x, y, z, color, seg) {
  var m = new THREE.Mesh(
    new THREE.CylinderGeometry(rt, rb, h, seg || 20),
    _mat(color),
  );
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function _sph(parent, r, x, y, z, color, sx, sy, sz) {
  var m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), _mat(color));
  m.position.set(x, y, z);
  m.scale.set(sx || 1, sy || 1, sz || 1);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/* ── 버거 테마 ─────────────────────────────────── */
function makeBurger(tier) {
  tier = tier || 0;
  var g = new THREE.Group();
  var bun = tier >= 6 ? 0xffc93e : tier >= 5 ? 0x8a5a3b : 0xf0a94e;
  var bunDark = tier >= 6 ? 0xe8a81e : tier >= 5 ? 0x6e4526 : 0xe89a44;
  _cyl(g, 0.235, 0.25, 0.09, 0, 0.045, 0, bunDark);
  var y = 0.09;
  function pattyLayer() {
    _cyl(g, 0.26, 0.26, 0.09, 0, y + 0.045, 0, 0x6e3b1e);
    y += 0.09;
    var cheeseSize = tier >= 2 ? 0.54 : 0.44;
    var cheese = _box(
      g,
      cheeseSize,
      0.035,
      cheeseSize,
      0,
      y + 0.02,
      0,
      0xffc93e,
    );
    cheese.rotation.y = Math.PI / 4;
    y += 0.04;
    if (tier >= 2) {
      _box(g, 0.13, 0.13, 0.05, 0.1, y - 0.08, 0.25, 0xffc93e);
      _box(g, 0.05, 0.1, 0.13, 0.26, y - 0.07, -0.06, 0xffc93e);
    }
  }
  pattyLayer();
  if (tier >= 2) {
    _cyl(g, 0.24, 0.24, 0.045, 0, y + 0.022, 0, 0xe33e2b, 18);
    y += 0.045;
  }
  if (tier >= 3) pattyLayer();
  _cyl(g, 0.285, 0.285, 0.04, 0, y + 0.02, 0, 0x58b368);
  y += 0.04;
  _sph(g, 0.26, 0, y + 0.05, 0, bun, 1, 0.68, 1);
  var topY = y + 0.22;
  if (tier >= 7) {
    _cyl(g, 0.16, 0.18, 0.09, 0, topY + 0.02, 0, 0xffd23e, 14);
    for (var ci = 0; ci < 5; ci++) {
      var ca = (ci / 5) * Math.PI * 2;
      _sph(
        g,
        0.045,
        Math.cos(ca) * 0.15,
        topY + 0.11,
        Math.sin(ca) * 0.15,
        0xffd23e,
      );
    }
    _sph(g, 0.05, 0, topY + 0.05, 0.17, 0xe33e2b);
  } else if (tier < 6) {
    _sph(g, 0.028, 0.09, topY - 0.02, 0.05, 0xfff3d6);
    _sph(g, 0.028, -0.1, topY - 0.03, -0.04, 0xfff3d6);
    _sph(g, 0.028, 0.0, topY, -0.11, 0xfff3d6);
  }
  if (tier >= 4) {
    _cyl(
      g,
      0.115,
      0.085,
      0.32,
      0.4,
      0.16,
      0.14,
      tier >= 6 ? 0xffd23e : 0xe33e2b,
      14,
    );
    _cyl(g, 0.12, 0.12, 0.045, 0.4, 0.34, 0.14, 0xffffff, 14);
    var straw = _box(g, 0.045, 0.34, 0.045, 0.46, 0.5, 0.14, 0x4aa3df);
    straw.rotation.z = -0.32;
  }
  return g;
}
function makeFries() {
  var g = new THREE.Group();
  _box(g, 0.36, 0.38, 0.2, 0, 0.19, 0, 0xe33e2b);
  _box(g, 0.38, 0.1, 0.22, 0, 0.4, 0, 0xc22e1f);
  var xs = [-0.13, -0.065, 0, 0.065, 0.13];
  for (var i = 0; i < xs.length; i++) {
    var s = _box(
      g,
      0.07,
      0.42,
      0.07,
      xs[i],
      0.55,
      i % 2 ? 0.04 : -0.04,
      0xffd23e,
    );
    s.rotation.z = (i - 2) * 0.09;
  }
  return g;
}

/* ── 피자 테마 ─────────────────────────────────── */
var PIZZA_BOX_COLORS = [
  0xf7e8c9, 0xf3d9b0, 0xeec27f, 0xffd23e, 0x8a5a3b, 0xffc93e, 0xfff3c4,
];
var PIZZA_LID_COLORS = [
  0xfff6e0, 0xfbe9c8, 0xf7d894, 0xffe066, 0xa06a42, 0xffd23e, 0xffe9a8,
];
function makePizzaBox(tier) {
  tier = Math.min(tier || 0, PIZZA_BOX_COLORS.length - 1);
  var g = new THREE.Group();
  var boxColor = PIZZA_BOX_COLORS[tier];
  var lidColor = PIZZA_LID_COLORS[tier];

  /* 박스 몸통 + 뚜껑 (뚜껑이 살짝 밝고 넓어서 구분됨) */
  _box(g, 0.66, 0.11, 0.66, 0, 0.055, 0, boxColor);
  _box(g, 0.7, 0.05, 0.7, 0, 0.135, 0, lidColor);

  /* 박스 옆면 빨간 띠 — 쌓였을 때 층이 구분됨 */
  _box(g, 0.665, 0.035, 0.665, 0, 0.045, 0, tier >= 4 ? 0xffd23e : 0xc22e1f);

  /* 뚜껑 위 피자 그림 (인쇄된 로고 느낌) */
  _cyl(g, 0.24, 0.24, 0.02, 0, 0.17, 0, 0xe8a94e, 24); /* 크러스트 */
  _cyl(
    g,
    0.195,
    0.195,
    0.022,
    0,
    0.172,
    0,
    tier >= 5 ? 0xffc93e : 0xffd23e,
    24,
  ); /* 치즈 */

  /* 페퍼로니 (티어 1부터, 티어마다 늘어남) */
  if (tier >= 1) {
    var spots = [
      [-0.09, -0.06],
      [0.08, 0.05],
      [0.0, -0.12],
      [-0.05, 0.11],
      [0.12, -0.08],
      [-0.13, 0.02],
      [0.05, 0.13],
    ];
    var n = Math.min(spots.length, 2 + tier);
    for (var i = 0; i < n; i++)
      _cyl(
        g,
        0.042,
        0.042,
        0.026,
        spots[i][0],
        0.178,
        spots[i][1],
        0xc22e1f,
        12,
      );
  }

  /* 바질 (티어 2부터) */
  if (tier >= 2) {
    _sph(g, 0.038, 0.1, 0.185, -0.02, 0x3e9e5f, 1, 0.35, 0.7);
    _sph(g, 0.038, -0.12, 0.185, 0.06, 0x3e9e5f, 1, 0.35, 0.7);
    if (tier >= 3) _sph(g, 0.038, 0.02, 0.185, 0.1, 0x3e9e5f, 1, 0.35, 0.7);
  }

  /* 치즈 흘러내림 (티어 3부터) — 뚜껑 가장자리로 살짝 */
  if (tier >= 3) {
    _sph(g, 0.04, 0.23, 0.155, 0.1, 0xffd23e, 1, 1.4, 1);
    _sph(g, 0.035, -0.2, 0.155, -0.14, 0xffd23e, 1, 1.4, 1);
  }

  /* 왕관 (티어 6) */
  if (tier >= 6) {
    _cyl(g, 0.15, 0.17, 0.09, 0, 0.24, 0, 0xffd23e, 14);
    for (var ci = 0; ci < 5; ci++) {
      var ca = (ci / 5) * Math.PI * 2;
      _sph(g, 0.042, Math.cos(ca) * 0.14, 0.32, Math.sin(ca) * 0.14, 0xffd23e);
    }
    _sph(g, 0.048, 0, 0.24, 0.16, 0xe33e2b);
  }
  return g;
}

function makeSoda() {
  var g = new THREE.Group();
  /* 컵 몸통 (위 넓고 아래 좁게) */
  _cyl(g, 0.17, 0.125, 0.44, 0, 0.22, 0, 0xc22e1f, 18);
  /* 흰 띠 — 컵 곡면을 따라 감기게 원기둥으로 */
  _cyl(g, 0.158, 0.145, 0.12, 0, 0.26, 0, 0xffffff, 18);
  /* 띠 위 빨간 동그라미 로고 */
  var logo = _cyl(g, 0.045, 0.045, 0.02, 0, 0.26, 0.148, 0xc22e1f, 16);
  logo.rotation.x = Math.PI / 2;
  /* 뚜껑 */
  _cyl(g, 0.175, 0.175, 0.05, 0, 0.465, 0, 0xf5f5f5, 18);
  _cyl(g, 0.12, 0.14, 0.03, 0, 0.5, 0, 0xffffff, 18);
  /* 빨대 — 얇은 원기둥, 줄무늬 느낌으로 끝만 초록 */
  var straw = _cyl(g, 0.022, 0.022, 0.38, 0.06, 0.66, 0, 0xffffff, 10);
  straw.rotation.z = -0.22;
  var strawTip = _cyl(g, 0.023, 0.023, 0.1, 0.1, 0.82, 0, 0x3e9e5f, 10);
  strawTip.rotation.z = -0.22;
  return g;
}

/* ── 도넛 테마 ─────────────────────────────────── */
/* 티어별 프로스팅 색: 크림 글레이즈 → 딸기 → 초코 → 레인보우 → 라벤더 → 골드 → 왕관 */
var DONUT_FROST_COLORS = [
  0xfff3c4, 0xff9eb5, 0x5a3317, 0xff6b8a, 0xc77dff, 0xffc93e, 0xffd23e,
];
var DONUT_DOUGH_COLORS = [
  0xf2b96e, 0xf2b96e, 0xe8a95c, 0xf2b96e, 0xf2b96e, 0xf5b81e, 0xf5b81e,
];
var DONUT_SPRINKLE_COLORS = [
  0xe33e2b, 0x58b368, 0x4aa3df, 0xffd23e, 0xff6b8a, 0xffffff,
];

function makeDonut(tier) {
  tier = Math.min(tier || 0, DONUT_FROST_COLORS.length - 1);
  var g = new THREE.Group();

  /* 도넛 본체 — 두껍고 통통한 토러스 (외경 0.74, 튜브 반경 0.11) */
  var dough = new THREE.Mesh(
    new THREE.TorusGeometry(0.26, 0.11, 14, 36),
    _mat(DONUT_DOUGH_COLORS[tier], 0.8),
  );
  dough.rotation.x = Math.PI / 2;
  dough.castShadow = true;
  g.add(dough);

  /* 프로스팅 — 반죽 윗면을 덮고 가장자리가 살짝 흘러내리게
     회전 후 높이 방향은 로컬 z라서 scale.z로 눌러야 납작해짐 */
  var frost = new THREE.Mesh(
    new THREE.TorusGeometry(0.255, 0.098, 12, 36),
    _mat(DONUT_FROST_COLORS[tier], 0.35),
  );
  frost.rotation.x = Math.PI / 2;
  frost.scale.z = 0.55; /* 높이만 납작하게 */
  frost.position.y = 0.075; /* 반죽 윗면에 올라앉음 */
  frost.castShadow = true;
  g.add(frost);

  /* 프로스팅 흘러내림 — 가장자리에 작은 방울 몇 개 */
  for (var d = 0; d < 6; d++) {
    var da = (d / 6) * Math.PI * 2 + tier * 0.4;
    var drip = _sph(
      g,
      0.035,
      Math.cos(da) * 0.345,
      0.045,
      Math.sin(da) * 0.345,
      DONUT_FROST_COLORS[tier],
    );
    drip.scale.y = 1.5;
  }

  /* 스프링클 (티어 1부터) — 프로스팅 윗면 위에 얹히게 */
  if (tier >= 1) {
    var n = Math.min(6 + tier * 2, 14);
    for (var i = 0; i < n; i++) {
      var sa = (i / n) * Math.PI * 2 + (i % 2) * 0.18;
      var sr = 0.21 + (i % 3) * 0.035;
      var sc = DONUT_SPRINKLE_COLORS[i % DONUT_SPRINKLE_COLORS.length];
      var sp = _box(
        g,
        0.055,
        0.018,
        0.018,
        Math.cos(sa) * sr,
        0.128,
        Math.sin(sa) * sr,
        sc,
      );
      sp.rotation.y = sa + (i % 4) * 0.5;
    }
  }

  /* 왕관 (티어 6) */
  if (tier >= 6) {
    _cyl(g, 0.1, 0.12, 0.08, 0, 0.19, 0, 0xffd23e, 10);
    for (var ci = 0; ci < 4; ci++) {
      var ca = (ci / 4) * Math.PI * 2;
      _sph(g, 0.045, Math.cos(ca) * 0.11, 0.25, Math.sin(ca) * 0.11, 0xffd23e);
    }
    _sph(g, 0.045, 0, 0.19, 0.12, 0xe33e2b);
  }

  /* g.position.y = tube radius → 도넛 바닥이 y=0에 닿음 */
  g.position.y = 0.11;
  return g;
}

function makeDonutMilk() {
  /* 우유 팩 사이드 — 분홍 빨대와 도넛 로고 */
  var g = new THREE.Group();
  _box(g, 0.22, 0.32, 0.22, 0, 0.16, 0, 0xfafafa); /* 팩 몸통 */
  _box(g, 0.22, 0.09, 0.12, 0, 0.365, 0, 0xf3e8ff); /* 윗면 접힘 (연라벤더) */
  _box(g, 0.225, 0.06, 0.225, 0, 0.1, 0, 0xc77dff); /* 라벤더 띠 */
  /* 앞면 도넛 로고 */
  var logo = new THREE.Mesh(
    new THREE.TorusGeometry(0.045, 0.02, 8, 20),
    _mat(0xff9eb5, 0.4),
  );
  logo.position.set(0, 0.22, 0.115);
  g.add(logo);
  /* 분홍 빨대 */
  var straw = _cyl(g, 0.016, 0.016, 0.24, 0.05, 0.48, 0, 0xff6b8a, 8);
  straw.rotation.z = -0.18;
  return g;
}

/* ── 컴패니언 음료 (탑 옆에 고정, 테마별 sideItem 데이터로 정의) ────── */
export function makeCompanionDrink(sideItem) {
  var g = new THREE.Group();
  /* 컵 몸통 */
  _cyl(g, 0.135, 0.105, 0.36, 0, 0.18, 0, sideItem.cupColor, 14);
  /* 뚜껑 */
  _cyl(g, 0.14, 0.14, 0.04, 0, 0.38, 0, sideItem.lidColor || 0xffffff, 14);
  /* 브랜드 띠 (선택) */
  if (sideItem.bandColor) {
    _box(g, 0.3, 0.1, 0.005, 0, 0.21, 0.136, sideItem.bandColor);
  }
  /* 빨대 (noStraw: true 이면 생략) */
  if (!sideItem.noStraw) {
    var straw = _box(
      g,
      0.04,
      0.32,
      0.04,
      0.05,
      0.55,
      0,
      sideItem.strawColor || 0x4aa3df,
    );
    straw.rotation.z = -0.22;
  }
  return g;
}

/* ── 새 테마는 여기 위에 함수 추가, 아래 dispatch에 1줄 추가 ── */

export function makeFood(theme, tier) {
  if (theme.stackShape === "pizzaBox") return makePizzaBox(tier);
  if (theme.stackShape === "donut") return makeDonut(tier);
  if (theme.stackShape === "sushiTray") return makeSushiTray(tier);
  if (theme.stackShape === "ramenBowl") return makeRamenBowl(tier);
  if (theme.stackShape === "cakePlate") return makeCakePlate(tier);
  if (theme.stackShape === "iceCreamCone") return makeIceCreamCone(tier);
  if (theme.stackShape === "bungeoppang") return makeBungeoppang(tier);
  return makeBurger(tier);
}
export function makeSideItem(theme) {
  if (theme.stackShape === "pizzaBox") return makeSoda();
  if (theme.stackShape === "donut") return makeDonutMilk();
  if (theme.stackShape === "sushiTray") return makeGreenTea();
  if (theme.stackShape === "ramenBowl") return makeWaterCup();
  if (theme.stackShape === "cakePlate") return makeCoffee();
  if (theme.stackShape === "iceCreamCone") return makeMilkshake();
  if (theme.stackShape === "bungeoppang") return makeYujaTea();
  return makeFries();
}
/* ── 스시 테마 ─────────────────────────────────── */
/* 티어: 연어 → 참치 → 새우 → 장어 → 성게(군함) → 골드(후토마끼) → 왕관 */
var SUSHI_TOPPING_COLORS = [
  0xff9e7a /* 연어 */, 0xe33e5a /* 참치 */, 0xffb3a0 /* 새우 */,
  0x8a5a3b /* 장어 */, 0xffa62b /* 성게 */, 0xffc93e /* 골드 */,
  0xffd23e /* 왕관 */,
];
var SUSHI_TRAY_COLORS = [
  0xc9a06a, 0xc9a06a, 0xb98d54, 0xa87c46, 0x8a5a3b, 0xffc93e, 0xfff3c4,
];

function makeSushiTray(tier) {
  tier = Math.min(tier || 0, SUSHI_TOPPING_COLORS.length - 1);
  var g = new THREE.Group();
  var trayColor = SUSHI_TRAY_COLORS[tier];
  var topColor = SUSHI_TOPPING_COLORS[tier];

  /* 나무 트레이 — 얇은 판 + 가장자리 턱 */
  _box(g, 0.68, 0.05, 0.48, 0, 0.025, 0, trayColor);
  _box(g, 0.68, 0.07, 0.04, 0, 0.05, 0.22, trayColor);
  _box(g, 0.68, 0.07, 0.04, 0, 0.05, -0.22, trayColor);
  _box(g, 0.04, 0.07, 0.48, 0.32, 0.05, 0, trayColor);
  _box(g, 0.04, 0.07, 0.48, -0.32, 0.05, 0, trayColor);

  var spots = [
    [-0.2, -0.11],
    [0, -0.11],
    [0.2, -0.11],
    [-0.2, 0.11],
    [0, 0.11],
    [0.2, 0.11],
  ];

  if (tier === 5) {
    /* 골드 = 후토마끼 — 김으로 감싼 굵은 롤 단면이 보이게 */
    for (var f = 0; f < spots.length; f++) {
      var fx = spots[f][0],
        fz = spots[f][1];
      /* 김 외피 (원기둥) */
      _cyl(g, 0.105, 0.105, 0.1, fx, 0.1, fz, 0x1e2b26, 20);
      /* 단면 밥 */
      _cyl(g, 0.092, 0.092, 0.104, fx, 0.102, fz, 0xffffff, 20);
      /* 속재료 — 가운데 골드 + 색색 점 */
      _cyl(g, 0.04, 0.04, 0.108, fx, 0.104, fz, 0xffc93e, 14);
      _sph(g, 0.028, fx - 0.05, 0.15, fz + 0.03, 0xe33e5a, 1, 0.5, 1);
      _sph(g, 0.028, fx + 0.05, 0.15, fz - 0.03, 0x58b368, 1, 0.5, 1);
      _sph(g, 0.024, fx + 0.02, 0.15, fz + 0.055, 0xff9e7a, 1, 0.5, 1);
    }
  } else if (tier === 4) {
    /* 성게 = 군함 — 김으로 감싼 밥 위에 성게 듬뿍 */
    for (var u = 0; u < spots.length; u++) {
      var ux = spots[u][0],
        uz = spots[u][1];
      /* 김으로 감싼 밥 (타원 기둥) */
      var body = _cyl(g, 0.085, 0.085, 0.11, ux, 0.105, uz, 0x1e2b26, 18);
      body.scale.x = 1.35;
      /* 윗면 밥 */
      var top = _cyl(g, 0.078, 0.078, 0.02, ux, 0.155, uz, 0xffffff, 18);
      top.scale.x = 1.35;
      /* 성게 — 주황 덩어리 세 개를 봉긋하게 */
      _sph(g, 0.045, ux - 0.045, 0.185, uz, 0xffa62b, 1.2, 0.75, 1);
      _sph(g, 0.05, ux + 0.01, 0.195, uz + 0.02, 0xffb84d, 1.2, 0.8, 1);
      _sph(g, 0.042, ux + 0.055, 0.182, uz - 0.025, 0xf28c1e, 1.2, 0.7, 1);
    }
  } else {
    /* 일반 초밥 6개 — 밥 위에 네타 */
    for (var i = 0; i < spots.length; i++) {
      var sx = spots[i][0],
        sz = spots[i][1];
      _sph(g, 0.085, sx, 0.09, sz, 0xffffff, 1.25, 0.62, 0.85);
      _sph(g, 0.09, sx, 0.125, sz, topColor, 1.3, 0.42, 0.9);
      if (tier === 0) {
        _box(g, 0.02, 0.012, 0.13, sx - 0.04, 0.16, sz, 0xffe3d3);
        _box(g, 0.02, 0.012, 0.13, sx + 0.03, 0.16, sz, 0xffe3d3);
      } else if (tier >= 2 && i % 2 === 0) {
        _box(g, 0.05, 0.09, 0.15, sx, 0.1, sz, 0x1e2b26); /* 김 띠 */
      }
    }
  }

  /* 와사비 + 생강 — 트레이 구석 */
  _sph(g, 0.04, 0.27, 0.08, -0.16, 0x7ac74f, 1, 0.7, 1);
  _sph(g, 0.045, -0.27, 0.075, 0.16, 0xffc9d6, 1.2, 0.5, 1);

  /* 왕관 (티어 6) */
  if (tier >= 6) {
    _cyl(g, 0.13, 0.15, 0.08, 0, 0.22, 0, 0xffd23e, 12);
    for (var ci = 0; ci < 5; ci++) {
      var ca = (ci / 5) * Math.PI * 2;
      _sph(g, 0.04, Math.cos(ca) * 0.12, 0.29, Math.sin(ca) * 0.12, 0xffd23e);
    }
    _sph(g, 0.045, 0, 0.22, 0.14, 0xe33e2b);
  }
  return g;
}

function makeGreenTea() {
  var g = new THREE.Group();
  _cyl(g, 0.13, 0.1, 0.26, 0, 0.13, 0, 0x2e4a3f, 16); /* 컵 (짙은 초록) */
  _cyl(g, 0.115, 0.115, 0.02, 0, 0.255, 0, 0x9fd66e, 16); /* 차 표면 */
  _cyl(g, 0.132, 0.12, 0.05, 0, 0.2, 0, 0xf5f0e0, 16); /* 흰 띠 */
  /* 김 — 반투명 구 두 개 */
  var s1 = _sph(g, 0.035, -0.03, 0.34, 0, 0xffffff, 1, 1.4, 1);
  var s2 = _sph(g, 0.028, 0.04, 0.42, 0.02, 0xffffff, 1, 1.4, 1);
  s1.material = s1.material.clone();
  s1.material.transparent = true;
  s1.material.opacity = 0.45;
  s2.material = s2.material.clone();
  s2.material.transparent = true;
  s2.material.opacity = 0.35;
  return g;
}

/* ── 라멘 테마 ─────────────────────────────────── */
/* 티어: 쇼유(튀김) → 미소(옥수수·버터) → 돈코츠(돈까스) → 매운(고추)
   → 트러플(버섯) → 골드(골드어묵) → 왕관 */
var RAMEN_SOUP_COLORS = [
  0x8a5a2b, 0xd9a441, 0xf3e5c3, 0xc22e1f, 0x6b4a2f, 0xffc93e, 0xffd23e,
];
var RAMEN_BOWL_COLORS = [
  0x2e4a6b, 0x2e4a6b, 0xc22e1f, 0x1e2b26, 0x3b2f4a, 0xffc93e, 0xfff3c4,
];

function makeRamenBowl(tier) {
  tier = Math.min(tier || 0, RAMEN_SOUP_COLORS.length - 1);
  var g = new THREE.Group();
  var bowlColor = RAMEN_BOWL_COLORS[tier];
  var soupColor = RAMEN_SOUP_COLORS[tier];

  /* 그릇 */
  _cyl(g, 0.16, 0.13, 0.05, 0, 0.025, 0, bowlColor, 20);
  _cyl(g, 0.34, 0.17, 0.2, 0, 0.15, 0, bowlColor, 24);
  _cyl(g, 0.345, 0.345, 0.025, 0, 0.245, 0, 0xffffff, 24);

  /* 국물 + 면 */
  _cyl(g, 0.3, 0.3, 0.02, 0, 0.24, 0, soupColor, 24);
  _sph(g, 0.17, -0.05, 0.255, 0.03, 0xf7d774, 1.15, 0.32, 1);
  var strand = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.018, 8, 24),
    _mat(0xfbe38e, 0.6),
  );
  strand.rotation.x = Math.PI / 2;
  strand.position.set(-0.05, 0.285, 0.03);
  g.add(strand);

  /* 반숙 달걀 + 파 (공통) */
  _sph(g, 0.07, 0.15, 0.27, 0.14, 0xffffff, 1, 0.75, 1);
  _sph(g, 0.038, 0.15, 0.305, 0.14, 0xffa62b, 1, 0.6, 1);
  for (var i = 0; i < 4; i++) {
    var pa = (i / 4) * Math.PI * 2 + 0.5;
    _cyl(
      g,
      0.02,
      0.02,
      0.015,
      Math.cos(pa) * 0.2,
      0.258,
      Math.sin(pa) * 0.2,
      0x58b368,
      8,
    );
  }

  /* ── 티어별 토핑 ── */
  if (tier === 0) {
    /* 쇼유: 새우튀김 두 개 비스듬히 */
    for (var t = 0; t < 2; t++) {
      var tempura = new THREE.Group();
      var body = _sph(tempura, 0.055, 0, 0, 0, 0xf2b96e, 1, 1, 2.6);
      _sph(tempura, 0.045, 0, 0.02, 0.1, 0xf7c98a, 1, 0.8, 1.6);
      var tail = _box(tempura, 0.07, 0.015, 0.09, 0, 0.01, -0.17, 0xff8c5a);
      tail.rotation.x = 0.4;
      tempura.position.set(0.13 - t * 0.09, 0.32, -0.12 + t * 0.05);
      tempura.rotation.set(-0.5, 0.4 - t * 0.3, 0.15);
      g.add(tempura);
    }
  } else if (tier === 1) {
    /* 미소: 옥수수 + 버터 */
    for (var c = 0; c < 7; c++) {
      var ca2 = (c / 7) * Math.PI * 2;
      _sph(
        g,
        0.028,
        0.14 + Math.cos(ca2) * 0.06,
        0.265,
        -0.1 + Math.sin(ca2) * 0.06,
        0xffd23e,
        1,
        0.7,
        1,
      );
    }
    var butter = _box(g, 0.09, 0.035, 0.09, -0.14, 0.28, -0.12, 0xfff3c4);
    butter.rotation.y = 0.4;
  } else if (tier === 2) {
    /* 돈코츠: 돈까스 한 장 통째로 */
    var katsu = _sph(g, 0.19, 0.05, 0.3, -0.05, 0xd99a4e, 1.25, 0.32, 0.95);
    katsu.rotation.y = 0.35;
    /* 돈까스 단면 — 자른 면 세 줄 */
    for (var k = 0; k < 3; k++) {
      var cut = _box(
        g,
        0.02,
        0.045,
        0.24,
        -0.02 + k * 0.09,
        0.315,
        -0.05,
        0xf3d9b0,
      );
      cut.rotation.y = 0.35;
    }
  } else if (tier === 3) {
    /* 매운: 고추 + 고추기름 */
    for (var p = 0; p < 3; p++) {
      var chili = _sph(
        g,
        0.03,
        0.1 - p * 0.1,
        0.27,
        -0.14 + p * 0.04,
        0xe33e2b,
        1,
        0.8,
        2.2,
      );
      chili.rotation.y = p * 0.7;
      _cyl(
        g,
        0.012,
        0.012,
        0.04,
        0.1 - p * 0.1,
        0.3,
        -0.2 + p * 0.04,
        0x58b368,
        6,
      );
    }
    _sph(g, 0.05, -0.1, 0.252, 0.12, 0xe33e2b, 1, 0.25, 1);
    _sph(g, 0.04, 0.16, 0.252, 0.05, 0xe33e2b, 1, 0.25, 1);
  } else if (tier === 4) {
    /* 트러플: 버섯 슬라이스 세 장 */
    for (var m = 0; m < 3; m++) {
      var mx = 0.12 - m * 0.11,
        mz = -0.12 + (m % 2) * 0.07;
      _cyl(g, 0.075, 0.075, 0.022, mx, 0.272, mz, 0xf5f0e0, 16); /* 버섯 단면 */
      var cap = _sph(g, 0.075, mx, 0.282, mz, 0x6b4a2f, 1, 0.35, 1); /* 갓 */
    }
    /* 트러플 가루 점 */
    for (var s = 0; s < 6; s++) {
      var sa = (s / 6) * Math.PI * 2;
      _sph(
        g,
        0.014,
        Math.cos(sa) * 0.15,
        0.262,
        Math.sin(sa) * 0.15,
        0x3b2f2f,
        1,
        0.5,
        1,
      );
    }
  } else if (tier === 5) {
    /* 골드: 골드어묵 꼬치 두 개 */
    for (var f = 0; f < 2; f++) {
      var skewer = new THREE.Group();
      _cyl(skewer, 0.012, 0.012, 0.42, 0, 0, 0, 0xc9a06a, 6);
      for (var a = 0; a < 3; a++) {
        _sph(
          skewer,
          0.055,
          0,
          -0.1 + a * 0.11,
          0,
          a === 1 ? 0xffd23e : 0xffc93e,
          1,
          1.15,
          1,
        );
      }
      skewer.position.set(0.14 - f * 0.12, 0.42, -0.1 + f * 0.04);
      skewer.rotation.z = 0.45 - f * 0.25;
      skewer.rotation.x = -0.2;
      g.add(skewer);
    }
    /* 금가루 */
    for (var gd = 0; gd < 8; gd++) {
      var ga = (gd / 8) * Math.PI * 2;
      _sph(
        g,
        0.013,
        Math.cos(ga) * 0.17,
        0.26,
        Math.sin(ga) * 0.17,
        0xffe066,
        1,
        0.4,
        1,
      );
    }
  }

  /* 김 (공통) */
  var nori = _box(g, 0.16, 0.2, 0.015, -0.22, 0.34, -0.14, 0x1e2b26);
  nori.rotation.z = 0.25;
  nori.rotation.y = 0.5;

  /* 왕관 (티어 6) */
  if (tier >= 6) {
    _cyl(g, 0.13, 0.15, 0.08, 0, 0.36, 0, 0xffd23e, 12);
    for (var ci = 0; ci < 5; ci++) {
      var ca3 = (ci / 5) * Math.PI * 2;
      _sph(g, 0.04, Math.cos(ca3) * 0.12, 0.43, Math.sin(ca3) * 0.12, 0xffd23e);
    }
    _sph(g, 0.045, 0, 0.36, 0.14, 0xe33e2b);
  }
  return g;
}

function makeWaterCup() {
  /* 물컵 사이드 */
  var g = new THREE.Group();
  _cyl(g, 0.12, 0.095, 0.24, 0, 0.12, 0, 0xd6ecff, 16); /* 컵 (연한 하늘) */
  _cyl(g, 0.105, 0.105, 0.02, 0, 0.225, 0, 0x9fd4ff, 16); /* 물 표면 */
  _cyl(g, 0.122, 0.11, 0.045, 0, 0.17, 0, 0xffffff, 16); /* 흰 띠 */
  /* 얼음 두 개 */
  var ice1 = _box(g, 0.055, 0.04, 0.055, -0.035, 0.24, 0.02, 0xffffff);
  ice1.rotation.y = 0.5;
  var ice2 = _box(g, 0.045, 0.035, 0.045, 0.04, 0.235, -0.03, 0xeaf6ff);
  ice2.rotation.y = -0.4;
  return g;
}

/* ── 디저트 카페 테마 ───────────────────────────── */
/* 티어: 딸기 → 초코 → 치즈 → 말차 → 무지개 → 골드 → 왕관
   stackSpacing: 0.21 */
var CAKE_CREAM_COLORS = [
  0xfff0f3, 0x6b4226, 0xfff3c4, 0xa8d5a2, 0xffc9d6, 0xffc93e, 0xfff3c4,
];
var CAKE_TOPPING_COLORS = [
  0xe33e5a, 0x3b2412, 0xffa62b, 0x58b368, 0xff6b8a, 0xffffff, 0xe33e2b,
];
var CAKE_PLATE_COLORS = [
  0xffffff, 0xffffff, 0xfff8e7, 0xf0f7ea, 0xffeef5, 0xffc93e, 0xfff3c4,
];
var CAKE_SAUCE_COLORS = [
  0xff9eb5, 0x8a5a3b, 0xffc93e, 0x7ac74f, 0xc77dff, 0xffd23e, 0xff9eb5,
];
var MACARON_COLORS = [
  0xffc9d6, 0xd9b38c, 0xffe9a8, 0xcdeac0, 0xd6c9ff, 0xfff3c4, 0xffc9d6,
];

/* 부채꼴 조각 — 자른 단면까지 채워지는 버전.
   extraAngle: 층 단면이 본체 단면과 겹쳐 지지직거리지 않게 살짝 넓힘 */
function _cakeSector(g, radius, height, y, color, roughness, extraAngle) {
  var angle = Math.PI / 3.2 + (extraAngle || 0);
  var shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.absarc(0, 0, radius, -angle / 2, angle / 2, false);
  shape.lineTo(0, 0);
  var geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 20,
  });
  var mesh = new THREE.Mesh(geo, _mat(color, roughness));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y - height / 2;
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}

function makeCakePlate(tier) {
  tier = Math.min(tier || 0, CAKE_CREAM_COLORS.length - 1);
  var g = new THREE.Group();
  var creamColor = CAKE_CREAM_COLORS[tier];
  var topColor = CAKE_TOPPING_COLORS[tier];
  var sauceColor = CAKE_SAUCE_COLORS[tier];

  /* 접시 — 살짝 작게 */
  _cyl(g, 0.34, 0.28, 0.035, 0, 0.018, 0, CAKE_PLATE_COLORS[tier], 26);
  var rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.325, 0.018, 8, 32),
    _mat(CAKE_PLATE_COLORS[tier], 0.4),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.035;
  g.add(rim);

  /* 조각 케이크 본체 — 살짝 크게 */
  _cakeSector(g, 0.31, 0.2, 0.135, creamColor, 0.55);

  /* 케이크 층 — 가운데 크림 띠 (무지개 티어는 생략) */
  if (tier !== 4) {
    _cakeSector(g, 0.314, 0.035, 0.135, 0xffffff, 0.5, 0.03);
  }

  /* 무지개 티어 — 층마다 다른 색 */
  if (tier === 4) {
    var rainbow = [0xff9eb5, 0xffd23e, 0xa8d5a2, 0x9fd4ff];
    for (var r = 0; r < rainbow.length; r++) {
      _cakeSector(g, 0.316, 0.04, 0.075 + r * 0.042, rainbow[r], 0.5, 0.045);
    }
  }

  /* 토핑 + 크림 방울 */
  _sph(g, 0.055, 0.18, 0.26, 0, topColor, 1, 0.85, 1);
  if (tier === 0) _cyl(g, 0.02, 0.035, 0.03, 0.18, 0.315, 0, 0x58b368, 8);
  _sph(g, 0.04, 0.05, 0.25, 0.1, 0xffffff, 1, 0.7, 1);
  _sph(g, 0.035, 0.05, 0.245, -0.1, 0xffffff, 1, 0.7, 1);

  /* ── 접시 플레이팅 ── */
  /* 소스 점 곡선 — 케이크 앞쪽 빈자리를 따라 */
  for (var s = 0; s < 5; s++) {
    var sa = -0.9 + s * 0.45;
    _sph(
      g,
      0.028 - s * 0.003,
      Math.cos(sa) * 0.26,
      0.042,
      Math.sin(sa) * 0.26,
      sauceColor,
      1,
      0.35,
      1,
    );
  }
  /* 마카롱 한 개 — 왼쪽 빈자리 */
  var mac = new THREE.Group();
  _cyl(mac, 0.055, 0.055, 0.022, 0, 0.011, 0, MACARON_COLORS[tier], 16);
  _cyl(mac, 0.05, 0.05, 0.014, 0, 0.029, 0, 0xffffff, 16);
  _cyl(mac, 0.055, 0.055, 0.022, 0, 0.047, 0, MACARON_COLORS[tier], 16);
  mac.position.set(-0.19, 0.035, -0.13);
  mac.rotation.y = 0.4;
  g.add(mac);
  /* 체리 올린 크림 방울 — 오른쪽 빈자리 */
  _sph(g, 0.045, -0.05, 0.06, 0.22, 0xffffff, 1, 0.75, 1);
  _sph(g, 0.032, -0.05, 0.105, 0.22, 0xe33e2b, 1, 0.9, 1);
  /* 베리 몇 개 */
  _sph(g, 0.03, -0.16, 0.055, 0.14, 0xe33e5a);
  _sph(g, 0.026, -0.1, 0.05, 0.18, 0x7c3aed);
  _sph(g, 0.026, 0.12, 0.05, -0.2, 0xe33e5a);
  _sph(g, 0.022, 0.18, 0.048, -0.15, 0x7c3aed);
  /* 민트 잎 */
  var mint = _sph(g, 0.035, -0.13, 0.05, -0.05, 0x58b368, 1.4, 0.3, 0.8);
  mint.rotation.y = 0.6;
  /* 슈가파우더 점 */
  for (var p = 0; p < 6; p++) {
    var pa = (p / 6) * Math.PI * 2 + 0.3;
    _sph(
      g,
      0.011,
      Math.cos(pa) * 0.29,
      0.04,
      Math.sin(pa) * 0.29,
      0xffffff,
      1,
      0.4,
      1,
    );
  }

  /* 포크 — 접시 앞쪽 가장자리 */
  var fork = _box(g, 0.03, 0.012, 0.22, 0.02, 0.045, 0.28, 0xc0c8d0);
  fork.rotation.y = Math.PI / 2 - 0.15;

  /* 왕관 (티어 6) */
  if (tier >= 6) {
    _cyl(g, 0.12, 0.14, 0.08, 0.05, 0.32, 0, 0xffd23e, 12);
    for (var ci = 0; ci < 5; ci++) {
      var ca = (ci / 5) * Math.PI * 2;
      _sph(
        g,
        0.038,
        0.05 + Math.cos(ca) * 0.11,
        0.39,
        Math.sin(ca) * 0.11,
        0xffd23e,
      );
    }
    _sph(g, 0.042, 0.05, 0.32, 0.13, 0xe33e2b);
  }
  return g;
}

function makeCoffee() {
  /* 커피 컵 사이드 — 라떼아트 느낌 */
  var g = new THREE.Group();
  _cyl(g, 0.13, 0.1, 0.16, 0, 0.08, 0, 0xffffff, 18);
  _cyl(g, 0.115, 0.115, 0.015, 0, 0.155, 0, 0x8a5a3b, 18);
  _sph(g, 0.04, 0, 0.165, 0, 0xf3e0c8, 1, 0.25, 1);
  var handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.016, 8, 20, Math.PI),
    _mat(0xffffff, 0.4),
  );
  handle.position.set(0.13, 0.085, 0);
  handle.rotation.z = -Math.PI / 2;
  g.add(handle);
  _cyl(g, 0.17, 0.13, 0.02, 0, 0.01, 0, 0xffeef5, 20);
  return g;
}

/* ── 아이스크림 테마 ─────────────────────────────── */
/* 티어: 바닐라 → 딸기 → 초코 → 민트초코 → 무지개(3스쿱) → 골드 → 왕관
   stackSpacing: 0.32 (콘 높이 ~0.36 + 스쿱이라 겹쳐 쌓임) */
var ICE_SCOOP_COLORS = [
  0xfff3d6, 0xff9eb5, 0x6b4226, 0x9fe8c9, 0xff9eb5, 0xffc93e, 0xfff3c4,
];
var ICE_SPRINKLE_COLORS = [
  0xe33e2b, 0x58b368, 0x4aa3df, 0xffd23e, 0xff6b8a, 0xa855f7,
];

function _iceScoop(g, r, y, color, tier, seed) {
  _sph(g, r, 0, y, 0, color, 1, 0.88, 1);
  /* 스쿱 아래 흘러내림 방울 */
  for (var d = 0; d < 5; d++) {
    var da = (d / 5) * Math.PI * 2 + seed;
    var drip = _sph(g, r * 0.2, Math.cos(da) * r * 0.88, y - r * 0.62,
      Math.sin(da) * r * 0.88, color);
    drip.scale.y = 1.5;
  }
  /* 스프링클 (티어 1부터) */
  if (tier >= 1) {
    for (var i = 0; i < 9; i++) {
      var sa = (i / 9) * Math.PI * 2 + seed + i * 0.35;
      var sr = r * (0.35 + (i % 3) * 0.24);
      var sp = _box(g, 0.05, 0.016, 0.016, Math.cos(sa) * sr,
        y + r * 0.8 - (i % 3) * 0.035, Math.sin(sa) * sr,
        ICE_SPRINKLE_COLORS[i % ICE_SPRINKLE_COLORS.length]);
      sp.rotation.y = sa + i * 0.6;
    }
  }
}

function makeIceCreamCone(tier) {
  tier = Math.min(tier || 0, ICE_SCOOP_COLORS.length - 1);
  var g = new THREE.Group();
  /* 와플 콘 */
  _cyl(g, 0.19, 0.035, 0.36, 0, 0.18, 0, tier >= 5 ? 0xe8a81e : 0xd99a4e, 18);
  var rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.032, 10, 26),
    _mat(tier >= 5 ? 0xffc93e : 0xe8b96e, 0.6));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.36;
  rim.castShadow = true;
  g.add(rim);
  /* 콘 격자 무늬 — 비스듬한 띠 두 개 */
  [0.14, 0.24].forEach(function (y, i) {
    var band = new THREE.Mesh(new THREE.TorusGeometry(0.19 - (0.36 - y) * 0.42, 0.014, 8, 24),
      _mat(0xb5774a, 0.7));
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    g.add(band);
  });

  if (tier === 4) {
    /* 무지개 = 3스쿱 */
    _iceScoop(g, 0.205, 0.46, 0xff9eb5, tier, 0.2);
    _iceScoop(g, 0.185, 0.68, 0xffd23e, tier, 1.1);
    _iceScoop(g, 0.16, 0.88, 0x9fe8c9, tier, 2.0);
  } else {
    _iceScoop(g, 0.215, 0.48, ICE_SCOOP_COLORS[tier], tier, tier * 0.7);
  }
  /* 민트초코 칩 */
  if (tier === 3) {
    for (var c = 0; c < 8; c++) {
      var ca = (c / 8) * Math.PI * 2 + 0.4;
      _sph(g, 0.026, Math.cos(ca) * 0.15, 0.6 - (c % 2) * 0.09,
        Math.sin(ca) * 0.15, 0x3b2412, 1, 0.6, 1);
    }
  }
  /* 체리 (딸기·왕관) */
  if (tier === 1 || tier >= 6) {
    var topY = tier >= 6 ? 0.7 : 0.68;
    _sph(g, 0.055, 0.05, topY, 0.03, 0xe33e2b);
    var stem = _cyl(g, 0.01, 0.01, 0.11, 0.08, topY + 0.07, 0.03, 0x58b368, 6);
    stem.rotation.z = -0.4;
  }
  /* 왕관 (티어 6) */
  if (tier >= 6) {
    _cyl(g, 0.11, 0.13, 0.08, -0.04, 0.74, -0.02, 0xffd23e, 12);
    for (var ci = 0; ci < 5; ci++) {
      var cca = (ci / 5) * Math.PI * 2;
      _sph(g, 0.038, -0.04 + Math.cos(cca) * 0.1, 0.81, -0.02 + Math.sin(cca) * 0.1, 0xffd23e);
    }
    _sph(g, 0.042, -0.04, 0.74, 0.1, 0xe33e2b);
  }
  return g;
}

function makeMilkshake() {
  /* 밀크셰이크 사이드 — 분홍 셰이크 + 휘핑크림 + 체리 */
  var g = new THREE.Group();
  _cyl(g, 0.135, 0.1, 0.34, 0, 0.17, 0, 0xffc9d6, 16);
  _cyl(g, 0.14, 0.125, 0.07, 0, 0.12, 0, 0xffffff, 16); /* 흰 띠 */
  _sph(g, 0.13, 0, 0.37, 0, 0xffffff, 1, 0.65, 1); /* 휘핑크림 */
  _sph(g, 0.09, 0.02, 0.44, 0, 0xffffff, 1, 0.7, 1);
  _sph(g, 0.045, 0.03, 0.52, 0.02, 0xe33e2b); /* 체리 */
  var straw = _cyl(g, 0.018, 0.018, 0.34, -0.07, 0.5, 0, 0xff6b8a, 8);
  straw.rotation.z = 0.25;
  return g;
}

/* ── 붕어빵 테마 ─────────────────────────────────── */
/* 티어: 팥 → 슈크림 → 초코 → 치즈 → 피자 → 골드 → 왕관
   종이봉투에 담긴 붕어빵, 등에 티어별 크림 + 뿌링클 (양면)
   stackSpacing: 0.26 */
var BUNGEO_CREAM_COLORS = [
  0x7a2e3a /* 팥 버건디 */, 0xfff3d6 /* 슈크림 아이보리 */,
  0x4a2912 /* 초코 */, 0xff8c42 /* 치즈 오렌지 */,
  0xc22e1f /* 피자 토마토 레드 */, 0xffc93e /* 골드 */,
  0xff9eb5 /* 왕관 딸기 핑크 */,
];
var BUNGEO_BODY_COLORS = [
  0xe8a94e, 0xf2b96e, 0xd99a4e, 0xf2b96e, 0xe8a94e, 0xf5b81e, 0xf5b81e,
];

function makeBungeoppang(tier) {
  tier = Math.min(tier || 0, BUNGEO_CREAM_COLORS.length - 1);
  var g = new THREE.Group();
  var cream = BUNGEO_CREAM_COLORS[tier];
  var body = BUNGEO_BODY_COLORS[tier];

  /* 종이봉투 */
  _box(g, 0.46, 0.34, 0.18, 0, 0.17, 0, 0xf7e8c9);
  _box(g, 0.48, 0.07, 0.2, 0, 0.335, 0, tier >= 5 ? 0xffc93e : 0x14555a); /* 접힌 입구 띠 */
  [1, -1].forEach(function (side) {
    var logo = _cyl(g, 0.075, 0.075, 0.016, 0, 0.17, side * 0.095, 0xc96a1e, 18);
    logo.rotation.x = Math.PI / 2;
    _sph(g, 0.03, 0, 0.17, side * 0.105, 0xfff3d6, 1.3, 0.8, 0.4);
  });

  /* 붕어빵 몸통 — 납작하고 둥글게, 봉투 위로 머리가 나옴 */
  var fish = new THREE.Group();
  fish.position.set(0, 0.52, 0);
  fish.rotation.z = -0.08;
  g.add(fish);
  _sph(fish, 0.21, 0.02, 0, 0, body, 1.35, 0.88, 0.42);
  /* 꼬리 */
  var tail = _box(fish, 0.16, 0.24, 0.07, -0.32, 0.02, 0, body);
  tail.rotation.z = 0.5;
  var tail2 = _box(fish, 0.16, 0.24, 0.07, -0.32, -0.06, 0, body);
  tail2.rotation.z = -0.35;
  /* 등지느러미 */
  var fin = _sph(fish, 0.09, -0.05, 0.17, 0, body, 1.6, 0.55, 0.35);
  fin.rotation.z = 0.25;

  /* 양면: 크림 + 흘러내림 + 뿌링클 + 눈 + 비늘 줄 */
  [1, -1].forEach(function (side) {
    var z = side * 0.082;
    /* 등에 얹힌 크림 — 몸통 윗면을 덮는 납작한 덩어리 */
    _sph(fish, 0.185, 0.02, 0.07, z, cream, 1.3, 0.72, 0.32);
    /* 크림 흘러내림 방울 */
    [[-0.16, -0.03], [0.0, -0.07], [0.16, -0.02]].forEach(function (p) {
      var drip = _sph(fish, 0.038, p[0], p[1], z + side * 0.01, cream, 1, 1.5, 0.5);
    });
    /* 알록달록 뿌링클 */
    for (var i = 0; i < 10; i++) {
      var sx = -0.17 + (i % 5) * 0.085;
      var sy = 0.13 - Math.floor(i / 5) * 0.09 + (i % 2) * 0.02;
      var sp = _box(fish, 0.05, 0.015, 0.015, sx, sy, z + side * 0.045,
        ICE_SPRINKLE_COLORS[(i + tier) % ICE_SPRINKLE_COLORS.length]);
      sp.rotation.z = i * 0.7;
    }
    /* 눈 + 입 */
    _sph(fish, 0.028, 0.2, 0.04, z + side * 0.02, 0x3a2417, 1, 1, 0.5);
    _sph(fish, 0.032, 0.27, -0.05, z + side * 0.015, 0xb5774a, 0.8, 0.6, 0.4);
    /* 비늘 줄 두 개 */
    [-0.08, 0.06].forEach(function (x) {
      var arc = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.011, 6, 18, Math.PI),
        _mat(0xc9823e, 0.7));
      arc.position.set(x, -0.04, z + side * 0.03);
      arc.rotation.z = Math.PI;
      if (side < 0) arc.rotation.y = Math.PI;
      fish.add(arc);
    });
  });

  /* 왕관 (티어 6) */
  if (tier >= 6) {
    _cyl(g, 0.1, 0.12, 0.08, 0.08, 0.78, 0, 0xffd23e, 12);
    for (var ci = 0; ci < 5; ci++) {
      var ca = (ci / 5) * Math.PI * 2;
      _sph(g, 0.038, 0.08 + Math.cos(ca) * 0.095, 0.85, Math.sin(ca) * 0.095, 0xffd23e);
    }
    _sph(g, 0.042, 0.08, 0.78, 0.11, 0xe33e2b);
  }
  return g;
}

function makeYujaTea() {
  /* 유자차 사이드 — 노란 차 + 유자 조각 + 김 */
  var g = new THREE.Group();
  _cyl(g, 0.13, 0.1, 0.26, 0, 0.13, 0, 0x14555a, 16); /* 컵 (딥틸) */
  _cyl(g, 0.115, 0.115, 0.02, 0, 0.255, 0, 0xf2c14e, 16); /* 차 표면 */
  _cyl(g, 0.132, 0.12, 0.05, 0, 0.19, 0, 0xfff3c4, 16); /* 크림 띠 */
  var slice = _cyl(g, 0.05, 0.05, 0.018, 0.07, 0.28, 0.05, 0xffd23e, 14);
  slice.rotation.x = 0.5;
  _sph(g, 0.028, -0.04, 0.27, -0.03, 0xffe9a8, 1, 0.6, 1); /* 유자 건더기 */
  var s1 = _sph(g, 0.033, -0.03, 0.36, 0, 0xffffff, 1, 1.4, 1);
  var s2 = _sph(g, 0.026, 0.04, 0.44, 0.02, 0xffffff, 1, 1.4, 1);
  s1.material = s1.material.clone();
  s1.material.transparent = true;
  s1.material.opacity = 0.45;
  s2.material = s2.material.clone();
  s2.material.transparent = true;
  s2.material.opacity = 0.35;
  return g;
}
