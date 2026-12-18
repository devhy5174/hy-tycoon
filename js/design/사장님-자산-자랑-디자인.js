/* ============================================================
   [참고용 파일] 게임에서 직접 로드되지 않습니다.
   실제 자산 자랑 장면은 js/game.js 안에 이미 반영돼 있고,
   이 파일은 그 디자인 코드만 따로 모아 둔 사본입니다.
   디자인을 고칠 때는 이 파일과 game.js 양쪽을 같이 고치거나,
   고친 뒤 game.js 쪽에 다시 반영해 주세요.
   ============================================================ */
/* ============================================================
   사장님 자산 자랑 — 디자인 코드만 모은 파일
   ------------------------------------------------------------
   HY Food Tycoon에서 번 돈으로 사는 자기만족 자산을,
   랭킹 프로필 배경 장면(자산 앞에 사장님이 서 있는 무대)으로
   보여주는 디자인 코드입니다. 구매·저장 같은 게임 로직은
   들어 있지 않고, 장면을 그리는 코드만 모아 두었습니다.
   구분: 자산 상점 미리보기는 캐릭터 없이 자산 모형만 보여주고,
   랭킹 장면(내 기록·다른 사람 프로필)은 사장님 캐릭터를 포함합니다.

   자산 7단계 · 가격표
     0 자전거    1,000원
     1 경차      10,000원
     2 외제차    200,000원
     3 스포츠카  400,000원   (이 단계부터 사장님 선글라스)
     4 요트      800,000원   (럭셔리 요트 + 물결 무대)
     5 경비행기  3,000,000원
     6 건물주    10,000,000원 (이 단계는 사장님 왕관)
   단계 -1은 "자산 없음"으로, 무대와 사장님만 그려집니다.

   사용법
     var scene = makeAssetScene(canvasElement);
     scene.set(assetTier, gender);   // gender: "female" | "male"
     // 매 프레임(또는 requestAnimationFrame에서):
     scene.render(timeInSeconds);
   단계나 성별이 바뀔 때만 set()을 다시 부르면 됩니다.
   다른 사람 프로필도 단계 번호와 성별만 받아 같은 장면을
   로컬에서 다시 그릴 수 있습니다.

   활용법 --------------------------------------------------
   · 새 자산 단계 추가:
     1) 아래 ASSETS 표에 { name, price, bg, ground } 한 줄 추가
     2) buildAsset(tier)에 그 단계 번호의 모형 그리는 코드 추가
     3) 필요하면 makeAssetScene()의 카메라 거리(dist)와
        선글라스·왕관 조건(tier >= 3, tier >= 6) 조정
     단계 번호는 저장 데이터(profile.assetTier)에 그대로
     들어가므로, 중간에 단계를 끼워 넣으면 기존 유저의
     자산이 밀립니다. 새 단계는 맨 뒤에 붙이는 게 안전해요.
   · 가격·배경색 바꾸기:
     ASSETS 표의 price(가격), bg(배경 그라디언트 위/아래 색),
     ground(무대 바닥 색)만 고치면 됩니다. 단, 실제 구매
     가격 판정은 game.js 쪽 로직이 하므로 그쪽 표도 같이
     맞춰 주세요.
   · 다른 프로젝트에 붙여 넣기:
     Three.js(THREE 전역)만 있으면 됩니다. 헬퍼(mat, box,
     cyl, sph, shinyMat)는 이 파일 아래에 같이 들어 있어요.
     단, iconTexture()는 게임 본체의 drawPadIcon()과
     hexCss()를 쓰므로, 다른 프로젝트에서는 그 두 함수를
     같이 가져오거나 아이콘 텍스처 부분을 빼고 쓰세요.
   · 랭킹 프로필 장면 재현:
     랭킹 목록에서 닉네임을 누르면 그 사람 프로필을 받아
     scene.set(그 사람 자산 단계, 그 사람 성별)만 부르면
     자산 앞에 캐릭터가 서 있는 장면이 그대로 그려집니다.
   · 서버 연동 시:
     데이터베이스에는 프로필 한 줄(닉네임, 자산 단계 번호,
     성별, 누적 매출 같은 숫자)만 저장하면 됩니다. 3D
     모형 자체는 저장하지 않고, 받은 단계·성별 값으로
     브라우저가 이 코드로 장면을 다시 그립니다. 그래서
     테마나 자산이 늘어도 저장 데이터는 거의 안 늘어요.

   포함된 함수
     ASSETS            단계별 이름·가격·배경색·바닥색 표
     tubeBetween()     두 점을 잇는 막대 (자전거 프레임 등)
     wheel()           바퀴 하나
     buildCar()        경차/외제차/스포츠카 차체
     buildAsset(tier)  단계별 자산 모형 하나를 만들어 반환
     sparkTexture()    반짝이 스파클 텍스처
     gradientTexture() 배경 그라디언트 텍스처
     makeAssetScene()  캔버스 + 전용 씬. 배경 무대, 자산 배치,
                       사장님 배치(선글라스·왕관 조건 포함),
                       반짝이, 카메라까지 장면 전체를 담당
     makeCharacter()   사장님 캐릭터 생성 (자산 장면이 사용)
                       + addBraids(), addWaistApron(),
                         logoTexture(), stripeTexture(),
                         iconTexture(), texPlane()

   필요한 것
     - THREE (Three.js) 전역 객체
     - 아래에 같이 넣어 둔 헬퍼: mat(), box(), cyl(), sph(),
       shinyMat()
       (게임 본체 js/game.js의 헬퍼와 같은 이름·같은 동작이라,
        본체에 붙여 넣을 때는 헬퍼 부분을 빼고 써도 됩니다.
        shapes.js 쪽 이름으로 쓰면 _mat, _box, _cyl, _sph에
        해당하는 것들입니다.)
   ============================================================ */

/* ------------------------------------------------------------ 헬퍼
   아래 다섯 개(mat, box, cyl, sph, shinyMat)는 모형을 만드는
   기본 도구입니다. 게임 본체 js/game.js의 헬퍼와 같은 동작이라
   본체에 붙여 넣을 때는 이 부분을 빼도 됩니다. */
/* 재질 캐시: 같은 색·거칠기 재질을 재사용해 메모리를 아낍니다. */
var matCache = {};
/* mat(색, 거칠기) → 무광 재질 반환. rough 기본값 0.8. */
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
/* box(부모, 너비, 높이, 깊이, x, y, z, 색) → 상자를 만들어 부모에 붙이고 반환. */
function box(parent, w, h, d, x, y, z, color, rough) {
  var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, rough));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
/* cyl(부모, 윗반지름, 아랫반지름, 높이, x, y, z, 색, 면수) → 원기둥 반환. */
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
/* sph(부모, 반지름, x, y, z, 색, x배율, y배율, z배율) → 구 반환.
   배율로 납작하게/길게 눌러 타원 모양을 만들 때 씁니다. */
function sph(parent, r, x, y, z, color, sx, sy, sz) {
  var m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat(color));
  m.position.set(x, y, z);
  m.scale.set(sx || 1, sy || 1, sz || 1);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/* ------------------------------------------------------------ 캐릭터 (사장님) */
/* 피부색 후보 4종. 캐릭터 만들 때 골라 씁니다. */
var SKIN = [0xffd9b3, 0xf2c094, 0xc98a5e, 0x8a5a3b];
/* 테마별 직원 유니폼 색표: 줄무늬·앞치마·모자 색과 포켓 아이콘 종류.
   직원 옷 디자인은 공통이고 색만 이 표로 갈립니다. */
var STAFF_STYLE = {
  burger:  { stripe: 0xe33e2b, apron: 0xe33e2b, hat: 0x35507a, icon: "burger" },
  pizza:   { stripe: 0x3e9e5f, apron: 0x3e9e5f, hat: 0xc22e1f, icon: "pizza" },
  donut:   { stripe: 0xa855f7, apron: 0xc77dff, hat: 0x7c3aed, icon: "donut" },
  sushi:   { stripe: 0x2e4a6b, apron: 0x2e4a6b, hat: 0x1e2b40, icon: "sushi" },
  ramen:   { stripe: 0x2e2e2e, apron: 0xc22e1f, hat: 0x1e1e1e, icon: "ramen" },
  dessert: { stripe: 0xe85d75, apron: 0xf06a8a, hat: 0xe85d75, icon: "cake" },
};
/* shinyMat(색, 거칠기, 금속감) → 반짝이는 재질 반환.
   차체·요트·금색 장식처럼 고급져 보여야 하는 곳에 씁니다. */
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
/* logoTexture() → 사장님 티셔츠 로고(HY TYCOON + 왕관) 텍스처 반환.
   캔버스에 그려서 한 번만 만들고 재사용합니다. */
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
/* stripeTexture(줄무늬 색) → 흰 바탕 세로 줄무늬 텍스처 반환 (직원 셔츠용). */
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
/* iconTexture(아이콘 이름, 색) → 음식 아이콘 텍스처 반환.
   주의: 게임 본체의 drawPadIcon()과 hexCss()가 필요합니다. */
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
/* texPlane(부모, 너비, 높이, x, y, z, 텍스처, y회전) → 로고·아이콘을
   옷 표면에 붙이는 얇은 판 반환. polygonOffset으로 옷 면과 겹쳐
   지지직거리는 현상(z-fighting)을 막습니다. */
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
/* addWaistApron(캐릭터 그룹, 색): 허리 앞치마와 앞 리본 매듭을 붙입니다.
   사장님은 빨강, 직원은 테마 색으로 씁니다. */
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
/* addBraids(캐릭터 그룹, 머리색): 여자 사장님 양갈래 땋은 머리.
   귀 뒤에서 시작해 어깨를 넘어 가슴 앞으로 내려오고,
   끝에는 분홍 머리끈이 달립니다. */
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
/* makeCharacter(옵션) → 캐릭터 하나를 만들어 반환.
   옵션: role("owner" 사장님 / "staff" 직원 / "customer" 손님),
         gender("female"|"male", 사장님용), themeId(직원 테마),
         sunglasses(선글라스), crown(왕관), skin, hair 등.
   반환값: { group, rig, armL, armR, legL, legR, ... }
   둥글고 통통한 몸매, 큰 머리, 점 눈, 볼터치 디자인입니다. */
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
    pivot.rotation.z = side * 0.16;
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
    texPlane(rig, 0.15, 0.15, -0.19, 1.0, 0.385, iconTexture(staff.icon, staff.stripe));
    /* 등판 큰 아이콘 */
    texPlane(rig, 0.42, 0.42, 0, 1.02, -0.385, iconTexture(staff.icon, staff.stripe), Math.PI);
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
  } else if (opt.longHair) {
    box(rig, 0.54, 0.6, 0.17, 0, 1.28, -0.29, hair);
    if (opt.bun) sph(rig, 0.16, 0, 1.88, -0.22, hair);
  } else if (opt.bun) {
    sph(rig, 0.16, 0, 1.88, -0.22, hair);
  } else {
    /* 짧은 머리 앞머리 */
    sph(rig, 0.15, -0.17, 1.79, 0.17, hair, 1.25, 0.55, 0.9);
    sph(rig, 0.15, 0.17, 1.79, 0.17, hair, 1.25, 0.55, 0.9);
    sph(rig, 0.14, 0, 1.82, 0.18, hair, 1.3, 0.5, 0.9);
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
  };
}

/* ============================================================ 사장님 자산 자랑 */
/* 번 돈으로 사는 자기만족 자산. 랭킹 프로필 배경 장면으로 보여준다.
   저장되는 건 자산 단계 번호(profile.assetTier)뿐이라 서버에 붙여도 가볍다.
   다른 사람 프로필도 단계·성별만 받아 이 장면을 로컬에서 다시 그린다. */
/* 자산 단계표. price는 가격(원), bg는 배경 그라디언트 [위, 아래] 색,
   ground는 무대 바닥 색입니다. 단계 번호가 곧 저장값이므로
   순서를 바꾸거나 중간에 끼워 넣지 마세요. */
var ASSETS = [
  { name: "자전거", price: 1000, bg: ["#8fd4ff", "#ffe9c9"], ground: 0x9fd66e },
  { name: "경차", price: 10000, bg: ["#ffc98a", "#fff0d6"], ground: 0xe6d3ae },
  { name: "외제차", price: 200000, bg: ["#a8b8ff", "#ffe3ec"], ground: 0xc3c9e6 },
  { name: "스포츠카", price: 400000, bg: ["#ff9e7a", "#ffe0c2"], ground: 0xe0b3a4 },
  { name: "요트", price: 800000, bg: ["#7ec8f7", "#ffe9c9"], ground: 0x3f9fd8 },
  { name: "경비행기", price: 3000000, bg: ["#8fd8ff", "#fff3d6"], ground: 0xd3dee6 },
  { name: "건물주", price: 10000000, bg: ["#ffb86e", "#fff0c2"], ground: 0xe6d3ae },
];
/* tubeBetween(부모, 시작점 xyz, 끝점 xyz, 굵기, 색) → 두 점을 잇는
   막대 반환. 자전거 프레임, 요트 난간, 비행기 지지대 등에 씁니다. */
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
/* wheel(부모, x, y, z, 반지름, 허브 색) → 타이어+금색 허브 바퀴 반환. */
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
/* buildCar(차체 색, 스포츠카 여부) → 자동차 모형 반환.
   sport가 true면 낮고 넓은 차체에 스포일러가 붙습니다.
   경차는 이걸 작게 줄여서 씁니다. */
function buildCar(color, sport) {
  var g = new THREE.Group();
  var body = box(g, 3.6, sport ? 0.5 : 0.62, 1.55, 0, sport ? 0.52 : 0.62, 0, color);
  body.material = shinyMat(color, 0.18, 0.75);
  sph(g, 0.78, -1.8, sport ? 0.52 : 0.62, 0, color, 0.55, sport ? 0.42 : 0.52, 1).material =
    shinyMat(color, 0.18, 0.75);
  sph(g, 0.78, 1.8, sport ? 0.52 : 0.62, 0, color, 0.55, sport ? 0.42 : 0.52, 1).material =
    shinyMat(color, 0.18, 0.75);
  var cabin = box(g, sport ? 1.7 : 1.9, sport ? 0.42 : 0.58, 1.38, sport ? 0.25 : -0.1, sport ? 0.95 : 1.18, 0, 0x22304a);
  cabin.material = shinyMat(0x4a6a96, 0.2, 0.5);
  box(g, sport ? 1.85 : 2.05, 0.09, 1.45, sport ? 0.25 : -0.1, sport ? 1.18 : 1.5, 0, color).material =
    shinyMat(color, 0.18, 0.75);
  /* 둥근 지붕 곡면 + 옆면 하이라이트 — 상자처럼 각져 보이지 않게 */
  sph(g, 0.95, sport ? 0.25 : -0.1, sport ? 1.12 : 1.44, 0, color, 1.05, 0.28, 0.72).material =
    shinyMat(color, 0.2, 0.6);
  [-0.79, 0.79].forEach(function (z) {
    box(g, 2.9, 0.1, 0.03, 0, sport ? 0.68 : 0.82, z, 0xffffff).material =
      shinyMat(0xffffff, 0.3, 0.3);
  });
  /* 금색 라인 + 헤드라이트 */
  box(g, 3.62, 0.07, 1.57, 0, sport ? 0.42 : 0.5, 0, 0xffd23e).material =
    shinyMat(0xffd23e, 0.25, 0.85);
  [-0.5, 0.5].forEach(function (z) {
    sph(g, 0.13, -1.92, sport ? 0.58 : 0.7, z, 0xfff3b8, 0.5, 0.8, 1);
    sph(g, 0.1, 1.92, sport ? 0.58 : 0.7, z, 0xe33e2b, 0.5, 0.8, 1);
  });
  if (sport) {
    box(g, 0.5, 0.07, 1.6, 1.85, 1.05, 0, 0x22222a);
    box(g, 0.08, 0.3, 0.08, 1.72, 0.88, -0.6, 0x22222a);
    box(g, 0.08, 0.3, 0.08, 1.72, 0.88, 0.6, 0x22222a);
  }
  wheel(g, -1.25, 0.38, 0.78, 0.38);
  wheel(g, 1.25, 0.38, 0.78, 0.38);
  wheel(g, -1.25, 0.38, -0.78, 0.38);
  wheel(g, 1.25, 0.38, -0.78, 0.38);
  return g;
}
/* buildAsset(단계 번호 0~6) → 그 단계 자산 모형 하나를 만들어 반환.
   자전거/경차/외제차/스포츠카/요트/경비행기/건물주 순입니다.
   새 단계를 추가하려면 여기에 else if 분기를 늘리세요. */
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
    /* 현창: 선체 표면(z=0.8)보다 바깥(z=0.82~0.85)에 띄워서
       면이 겹쳐 지지직거리는 현상(z-fighting)을 막습니다.
       금색 테두리 링도 같은 이유로 살짝 앞에 둡니다. */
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
    /* 유리 띠: 상부 구조물보다 살짝 넓게 만들어 표면 겹침 방지 */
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
/* sparkTexture() → 별 모양 반짝이 텍스처 반환 (한 번만 만들어 재사용). */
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
/* gradientTexture(위 색, 아래 색) → 배경 그라디언트 텍스처 반환. */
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
/* makeAssetScene(캔버스) → 자산 자랑 장면 객체 반환.
   반환값: { set(단계, 성별), render(시간초) }
   set()은 단계·성별이 바뀔 때만 부르면 되고, render()는
   매 프레임 불러 반짝이와 무대 흔들림을 그립니다.
   디자인 조건: 스포츠카(3단계)부터 사장님 선글라스,
   건물주(6단계)는 왕관, 반짝이는 단계가 오를수록 많아집니다. */
function makeAssetScene(canvas) {
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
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
  var stageGroup = null;
  var sparks = [];
  var curFraming = null;
  var curTier = -99,
    curGender = "";
  function set(tier, gender) {
    if (tier === curTier && gender === curGender && stageGroup) return;
    curTier = tier;
    curGender = gender;
    if (stageGroup) {
      scene2.remove(stageGroup);
      stageGroup.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
      });
    }
    sparks = [];
    stageGroup = new THREE.Group();
    scene2.add(stageGroup);
    var info = ASSETS[Math.max(0, tier)];
    scene2.background = gradientTexture(info.bg[0], info.bg[1]);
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
      asset.position.set(tier >= 6 ? 0.7 : 0.55, 0, -0.55);
      if (tier === 0) asset.position.y = 0.02;
      stageGroup.add(asset);
    }
    /* 자산 앞에 서 있는 사장님 */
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
    /* 단계별 프레이밍: 모바일에서도 사장님 얼굴·옷과 자산 형태가
       또렷하게 읽히도록 카메라를 가깝게 잡는다. 무대 바닥 원판은
       화면 밖으로 살짝 나가도 되지만 자산 양쪽 끝과 사장님 머리·발은
       잘리지 않는 선에서 맞췄다. 건물주(6)는 왕관까지 들어오게 lookY를
       높였다. 상점 미리보기(캐릭터 없음)는 게임 본체에서 한 단계 더
       가깝게 잡는다. */
    var framing = [
      { dist: 6.4, camY: 2.0, lookY: 0.95, targetX: -0.25 }, /* 자전거 */
      { dist: 6.3, camY: 2.0, lookY: 0.95, targetX: -0.25 }, /* 경차 */
      { dist: 6.5, camY: 2.0, lookY: 0.95, targetX: -0.1 },  /* 외제차 */
      { dist: 6.5, camY: 2.0, lookY: 0.95, targetX: -0.1 },  /* 스포츠카 */
      { dist: 7.7, camY: 2.3, lookY: 1.1, targetX: 0.25 },   /* 요트 */
      { dist: 7.5, camY: 2.4, lookY: 1.15, targetX: 0.2 },   /* 경비행기 */
      { dist: 10.1, camY: 4.1, lookY: 2.7, targetX: 0.25 },  /* 건물주 */
    ];
    var fr = tier < 0
      ? { dist: 5.2, camY: 1.9, lookY: 0.95, targetX: -1.7 }
      : framing[Math.min(tier, framing.length - 1)];
    curFraming = fr;
    cam.position.set(fr.targetX + fr.dist * 0.3, fr.camY, fr.dist * 0.95);
    cam.lookAt(fr.targetX, fr.lookY, 0);
  }
  function render(t) {
    var w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    sparks.forEach(function (sp) {
      sp.position.y = sp.userData.baseY + Math.sin(t * 2.2 + sp.userData.ph) * 0.12;
      var tw = 0.65 + Math.abs(Math.sin(t * 2.6 + sp.userData.ph)) * 0.55;
      sp.material.opacity = tw;
      sp.material.rotation = Math.sin(t * 1.8 + sp.userData.ph) * 0.5;
    });
    if (stageGroup && curFraming) {
      /* 비율이 8:5보다 좁아질 때만 조금 뒤로 빼 양쪽 끝이 잘리지 않게 */
      var aspect = w / h;
      var fitScale = aspect >= 1.55 ? 1 : Math.min(1.18, 1.55 / Math.max(aspect, 0.8));
      cam.position.set(curFraming.targetX + curFraming.dist * fitScale * 0.3,
        curFraming.camY, curFraming.dist * fitScale * 0.95);
      cam.lookAt(curFraming.targetX, curFraming.lookY, 0);
      stageGroup.rotation.y = Math.sin(t * 0.35) * 0.07;
    }
    renderer.render(scene2, cam);
  }
  return { set: set, render: render };
}

