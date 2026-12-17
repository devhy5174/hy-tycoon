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
  return makeBurger(tier);
}
export function makeSideItem(theme) {
  if (theme.stackShape === "pizzaBox") return makeSoda();
  if (theme.stackShape === "donut") return makeDonutMilk();
  if (theme.stackShape === "sushiTray") return makeGreenTea();
  if (theme.stackShape === "ramenBowl") return makeWaterCup();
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
  _cyl(g, 0.13, 0.1, 0.26, 0, 0.13, 0, 0x2e4a3f, 16);    /* 컵 (짙은 초록) */
  _cyl(g, 0.115, 0.115, 0.02, 0, 0.255, 0, 0x9fd66e, 16); /* 차 표면 */
  _cyl(g, 0.132, 0.12, 0.05, 0, 0.2, 0, 0xf5f0e0, 16);    /* 흰 띠 */
  /* 김 — 반투명 구 두 개 */
  var s1 = _sph(g, 0.035, -0.03, 0.34, 0, 0xffffff, 1, 1.4, 1);
  var s2 = _sph(g, 0.028,  0.04, 0.42, 0.02, 0xffffff, 1, 1.4, 1);
  s1.material = s1.material.clone(); s1.material.transparent = true; s1.material.opacity = 0.45;
  s2.material = s2.material.clone(); s2.material.transparent = true; s2.material.opacity = 0.35;
  return g;
}

/* ── 라멘 테마 ─────────────────────────────────── */
/* 티어: 쇼유 → 미소 → 돈코츠 → 매운라멘 → 트러플 → 골드 → 왕관 */
var RAMEN_SOUP_COLORS = [
  0x8a5a2b /* 쇼유 (간장) */, 0xd9a441 /* 미소 (된장) */,
  0xf3e5c3 /* 돈코츠 (뽀얀 국물) */, 0xc22e1f /* 매운라멘 */,
  0x6b4a2f /* 트러플 */, 0xffc93e /* 골드 */, 0xffd23e /* 왕관 */,
];
var RAMEN_BOWL_COLORS = [
  0x2e4a6b, 0x2e4a6b, 0xc22e1f, 0x1e2b26, 0x3b2f4a, 0xffc93e, 0xfff3c4,
];

function makeRamenBowl(tier) {
  tier = Math.min(tier || 0, RAMEN_SOUP_COLORS.length - 1);
  var g = new THREE.Group();
  var bowlColor = RAMEN_BOWL_COLORS[tier];
  var soupColor = RAMEN_SOUP_COLORS[tier];

  /* 그릇 — 아래 좁고 위 넓게, 굽(받침) 포함 */
  _cyl(g, 0.16, 0.13, 0.05, 0, 0.025, 0, bowlColor, 20); /* 굽 */
  _cyl(g, 0.34, 0.17, 0.2, 0, 0.15, 0, bowlColor, 24); /* 그릇 몸통 */
  _cyl(g, 0.345, 0.345, 0.025, 0, 0.245, 0, 0xffffff, 24); /* 흰 테두리 */

  /* 국물 표면 */
  _cyl(g, 0.3, 0.3, 0.02, 0, 0.24, 0, soupColor, 24);

  /* 면 — 국물 위에 살짝 솟은 노란 덩어리 */
  var noodle = _sph(g, 0.17, -0.05, 0.255, 0.03, 0xf7d774, 1.15, 0.32, 1);
  /* 면 가닥 느낌 — 얇은 토러스 두 개 */
  var strand1 = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.018, 8, 24),
    _mat(0xfbe38e, 0.6),
  );
  strand1.rotation.x = Math.PI / 2;
  strand1.position.set(-0.05, 0.285, 0.03);
  g.add(strand1);
  var strand2 = new THREE.Mesh(
    new THREE.TorusGeometry(0.07, 0.016, 8, 20),
    _mat(0xfbe38e, 0.6),
  );
  strand2.rotation.x = Math.PI / 2;
  strand2.position.set(-0.02, 0.3, 0.06);
  g.add(strand2);

  /* 차슈 — 동그란 고기 두 점 */
  _cyl(g, 0.085, 0.085, 0.025, 0.16, 0.26, -0.1, 0xb56a4a, 16);
  _cyl(g, 0.06, 0.06, 0.028, 0.16, 0.262, -0.1, 0xd99a72, 14);

  /* 반숙 달걀 — 흰자 + 노른자 */
  var egg = _sph(g, 0.07, 0.14, 0.27, 0.13, 0xffffff, 1, 0.75, 1);
  _sph(g, 0.038, 0.14, 0.305, 0.13, 0xffa62b, 1, 0.6, 1);

  /* 파 송송 */
  for (var i = 0; i < 5; i++) {
    var pa = (i / 5) * Math.PI * 2 + 0.5;
    _cyl(
      g,
      0.02,
      0.02,
      0.015,
      Math.cos(pa) * 0.19,
      0.258,
      Math.sin(pa) * 0.19,
      0x58b368,
      8,
    );
  }

  /* 김 — 그릇 가장자리에 세운 검은 판 */
  var nori = _box(g, 0.16, 0.2, 0.015, -0.22, 0.34, -0.14, 0x1e2b26);
  nori.rotation.z = 0.25;
  nori.rotation.y = 0.5;

  /* 매운 티어부터 고추기름 방울 */
  if (tier >= 3) {
    _sph(g, 0.035, 0.05, 0.252, -0.18, 0xe33e2b, 1, 0.3, 1);
    _sph(g, 0.028, -0.16, 0.252, 0.14, 0xe33e2b, 1, 0.3, 1);
  }

  /* 왕관 (티어 6) */
  if (tier >= 6) {
    _cyl(g, 0.13, 0.15, 0.08, 0, 0.36, 0, 0xffd23e, 12);
    for (var ci = 0; ci < 5; ci++) {
      var ca = (ci / 5) * Math.PI * 2;
      _sph(g, 0.04, Math.cos(ca) * 0.12, 0.43, Math.sin(ca) * 0.12, 0xffd23e);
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
/* 티어: 딸기 → 초코 → 치즈 → 말차 → 무지개 → 골드 → 왕관 */
var CAKE_CREAM_COLORS = [
  0xfff0f3 /* 딸기 (연핑크 크림) */, 0x6b4226 /* 초코 */, 0xfff3c4 /* 치즈 */,
  0xa8d5a2 /* 말차 */, 0xffc9d6 /* 무지개 */, 0xffc93e /* 골드 */,
  0xfff3c4 /* 왕관 */,
];
var CAKE_TOPPING_COLORS = [
  0xe33e5a /* 딸기 */, 0x3b2412 /* 초코볼 */, 0xffa62b /* 오렌지 */,
  0x58b368 /* 말차 가루 */, 0xff6b8a /* 체리 */, 0xffffff /* 진주 */,
  0xe33e2b /* 루비 */,
];
var CAKE_PLATE_COLORS = [
  0xffffff, 0xffffff, 0xfff8e7, 0xf0f7ea, 0xffeef5, 0xffc93e, 0xfff3c4,
];

function makeCakePlate(tier) {
  tier = Math.min(tier || 0, CAKE_CREAM_COLORS.length - 1);
  var g = new THREE.Group();
  var creamColor = CAKE_CREAM_COLORS[tier];
  var topColor = CAKE_TOPPING_COLORS[tier];

  /* 접시 — 얇은 원판 + 테두리 */
  _cyl(g, 0.36, 0.3, 0.035, 0, 0.018, 0, CAKE_PLATE_COLORS[tier], 26);
  var rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.345, 0.018, 8, 32),
    _mat(CAKE_PLATE_COLORS[tier], 0.4),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.035;
  g.add(rim);

  /* 조각 케이크 — 부채꼴 기둥 (원기둥 일부) */
  var slice = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.3, 0.2, 20, 1, false, 0, Math.PI / 3.2),
    _mat(creamColor, 0.55),
  );
  slice.position.y = 0.135;
  slice.rotation.y = -Math.PI / 6.4;
  slice.castShadow = true;
  g.add(slice);

  /* 케이크 층 — 가운데 크림 띠 */
  var layer = new THREE.Mesh(
    new THREE.CylinderGeometry(
      0.302,
      0.302,
      0.035,
      20,
      1,
      false,
      0,
      Math.PI / 3.2,
    ),
    _mat(0xffffff, 0.5),
  );
  layer.position.y = 0.135;
  layer.rotation.y = -Math.PI / 6.4;
  g.add(layer);

  /* 무지개 티어 — 층마다 다른 색 */
  if (tier === 4) {
    var rainbow = [0xff9eb5, 0xffd23e, 0xa8d5a2, 0x9fd4ff];
    for (var r = 0; r < rainbow.length; r++) {
      var band = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.303,
          0.303,
          0.04,
          20,
          1,
          false,
          0,
          Math.PI / 3.2,
        ),
        _mat(rainbow[r], 0.5),
      );
      band.position.y = 0.075 + r * 0.042;
      band.rotation.y = -Math.PI / 6.4;
      g.add(band);
    }
  }

  /* 토핑 — 조각 넓은 쪽 위에 동그랗게 */
  _sph(g, 0.055, 0.17, 0.26, 0, topColor, 1, 0.85, 1);
  if (tier === 0) {
    /* 딸기 꼭지 */
    _cyl(g, 0.02, 0.035, 0.03, 0.17, 0.315, 0, 0x58b368, 8);
  }
  /* 크림 방울 두 개 */
  _sph(g, 0.04, 0.05, 0.25, 0.1, 0xffffff, 1, 0.7, 1);
  _sph(g, 0.035, 0.05, 0.245, -0.1, 0xffffff, 1, 0.7, 1);

  /* 접시 위 포크 */
  var fork = _box(g, 0.03, 0.012, 0.22, -0.22, 0.045, 0.12, 0xc0c8d0);
  fork.rotation.y = 0.5;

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
  _cyl(g, 0.13, 0.1, 0.16, 0, 0.08, 0, 0xffffff, 18); /* 컵 */
  _cyl(g, 0.115, 0.115, 0.015, 0, 0.155, 0, 0x8a5a3b, 18); /* 커피 표면 */
  _sph(g, 0.04, 0, 0.165, 0, 0xf3e0c8, 1, 0.25, 1); /* 라떼아트 하트 자리 */
  /* 손잡이 */
  var handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.016, 8, 20, Math.PI),
    _mat(0xffffff, 0.4),
  );
  handle.position.set(0.13, 0.085, 0);
  handle.rotation.z = -Math.PI / 2;
  g.add(handle);
  /* 받침 접시 */
  _cyl(g, 0.17, 0.13, 0.02, 0, 0.01, 0, 0xffeef5, 20);
  return g;
}
