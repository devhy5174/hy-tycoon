/* 장식 상점(시즌 장식 테마) 단위 테스트 (Node 실행)
   사용법: node tools/decor-test.mjs
   - balance.js 장식 가격·자산 가격 재설정 검증
   - game.js DECORATION_THEMES 데이터 객체 구조 검증
   - 크리스마스 세트 모델(트리·리스·전구·테이블 촛불) 실제 생성과
     반짝이/촛불 애니메이션 등록 검증
   - 구매·적용·해제·저장 정규화 규칙 시뮬레이션 (기존 세이브 호환 포함) */
import { readFileSync } from "node:fs";
import { BALANCE } from "../js/data/balance.js";

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("  통과:", name); }
  else { failed++; console.log("  실패:", name); }
}

console.log("[가격]");
check("크리스마스 장식 세트 200,000원", BALANCE.decorations.christmasPrice === 200000);
check("외제차 200,000원", BALANCE.assets[2].price === 200000);
check("스포츠카 400,000원", BALANCE.assets[3].price === 400000);
check("다른 자산 가격 유지",
  BALANCE.assets[0].price === 1000 && BALANCE.assets[1].price === 10000 &&
  BALANCE.assets[4].price === 800000 && BALANCE.assets[5].price === 3000000 &&
  BALANCE.assets[6].price === 10000000);

console.log("[장식 테마 데이터 객체]");
globalThis.self = globalThis;
eval(readFileSync(new URL("../lib/three.min.js", import.meta.url), "utf8"));
const src = readFileSync(new URL("../js/game.js", import.meta.url), "utf8");
function extract(name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(name + " 없음");
  let depth = 0, i = src.indexOf("{", start);
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(name + " 파싱 실패");
}
function extractVar(name) {
  const start = src.indexOf(`var ${name} =`);
  if (start < 0) throw new Error(name + " 없음");
  let depth = 0, i = src.indexOf("{", start), began = false;
  for (; i < src.length; i++) {
    if (src[i] === "{" || src[i] === "[") { depth++; began = true; }
    else if ((src[i] === "}" || src[i] === "]") && --depth === 0 && began)
      return src.slice(start, i + 1) + ";";
  }
  throw new Error(name + " 파싱 실패");
}
const ctxStub = new Proxy({}, {
  get: (t, k) => {
    if (k === "measureText") return () => ({ width: 10 });
    if (k === "createRadialGradient" || k === "createLinearGradient")
      return () => ({ addColorStop: () => {} });
    return () => {};
  },
  set: () => true,
});
const documentStub = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub }),
};
const factory = new Function(
  "THREE", "document", "BALANCE",
  "var matCache = {}; var _decorMatCache = {}; var _sparkTex = null;\n" +
    "var profile = { ownedDecorations: [], equippedDecoration: \"\" };\n" +
    "var decorAnim = null; var decorGroup = null;\n" +
    "var decorWallGroup = null; var decorWallBuiltExp = null;\n" +
    "var decorLightMix = 0; var _softGlowTex = null;\n" +
    "var _decorSkyDay = new THREE.Color(0x9fd8ef);\n" +
    "var _decorSkyEvening = new THREE.Color(0x1e3d33);\n" +
    "var BASE_W = 13.4, BASE_D = 10.6, SQUARE_STEP = 1.35;\n" +
    "var STORE_NW = { x: -6.7, z: -5.3 };\n" +
    "var G = { tables: [], expansion: 0 }; var worldGroup = new THREE.Group();\n" +
    extractVar("BULB_COLORS") + "\n" +
    ["clamp", "mat", "box", "cyl", "sph", "tubeBetween", "sparkTexture",
     "softGlowTexture", "storeSizeAt",
     "newDecorAnim", "decorOn", "decorMat", "dMesh", "dSph", "addDecorGlow",
     "addBulb", "addBulbString", "makeChristmasTree", "makeWreath",
     "makeTableCenterpiece", "layoutChristmasBulbStrings",
     "buildChristmasStoreDecor",
     "applyDecorationVisibility", "refreshTableDecor", "buildStoreDecoration",
     "animateDecoration", "updateDecorationLighting",
     "decorationTheme", "equippedDecorationTheme",
     "buildChristmasPreview"]
      .map(extract).join("\n") + "\n" +
    extractVar("DECORATION_THEMES") + "\n" +
    "var DECORATION_IDS = Object.keys(DECORATION_THEMES);\n" +
    "return { DECORATION_THEMES, DECORATION_IDS, decorationTheme,\n" +
    "  equippedDecorationTheme, buildStoreDecoration, animateDecoration,\n" +
    "  newDecorAnim, profile, getAnim: () => decorAnim,\n" +
    "  getGroup: () => decorGroup, G, worldGroup,\n" +
    "  getWallGroup: () => decorWallGroup, layoutChristmasBulbStrings,\n" +
    "  updateDecorationLighting, getLightMix: () => decorLightMix };",
);
const D = factory(globalThis.THREE, documentStub, BALANCE);
check("장식 테마 1종 (christmas)", D.DECORATION_IDS.length === 1 &&
  D.DECORATION_IDS[0] === "christmas");
const theme = D.DECORATION_THEMES.christmas;
check("테마 객체 필드 (id·이름·설명·가격·배경)",
  theme.id === "christmas" && !!theme.name && !!theme.desc &&
  theme.price === 200000 && Array.isArray(theme.bg));
check("저녁 조명 테마 (evening)", theme.evening === true);
check("캐롤 음악 테마 연결 (musicTheme)", theme.musicTheme === "christmas");
check("테마 빌더 3종 (buildStore·buildTable·buildPreview)",
  typeof theme.buildStore === "function" &&
  typeof theme.buildTable === "function" &&
  typeof theme.buildPreview === "function");
check("없는 장식 id는 null",
  D.decorationTheme("halloween") === null && D.decorationTheme("") === null);

console.log("[크리스마스 세트 모델 생성]");
D.profile.ownedDecorations = ["christmas"];
D.profile.equippedDecoration = "christmas";
check("적용 중 테마 조회", D.equippedDecorationTheme() === theme);
D.buildStoreDecoration();
let meshes = 0, sprites = 0;
D.getGroup().traverse((o) => { if (o.isMesh) meshes++; if (o.isSprite) sprites++; });
check(`매장 세트 생성 (메시 ${meshes}개)`, meshes > 150);
check(`빛 번짐 스프라이트 (${sprites}개)`, sprites > 40);
const anim = D.getAnim();
check(`전구 점멸 등록 (${anim.bulbs.length}개)`, anim.bulbs.length > 50);
check(`글로우 맥동 등록 (${anim.glows.length}개)`, anim.glows.length > 40);

/* 테이블 장식: 화병 교체 + 촛불 등록 */
const tableGroup = new globalThis.THREE.Group();
const vase = new globalThis.THREE.Mesh(new globalThis.THREE.BoxGeometry(1, 1, 1));
tableGroup.add(vase);
D.G.tables.push({
  group: tableGroup, unlocked: true, vaseParts: [vase], decorCenterpiece: null,
});
D.buildStoreDecoration();
const t = D.G.tables[0];
check("테이블 장식 생성", !!t.decorCenterpiece);
check("테이블 장식 중앙 배치",
  t.decorCenterpiece.position.x === 0 && t.decorCenterpiece.position.z === 0);
check("촛불 둥근 후광 (큰 소프트 글로우)",
  D.getAnim().flames[0].glow.scale.x >= 1.1);
check("화병 숨김 (장식으로 교체)", vase.visible === false);
check(`촛불 흔들림 등록 (${D.getAnim().flames.length}개)`, D.getAnim().flames.length === 1);

/* 애니메이션: 전구 emissive와 촛불이 시간에 따라 변한다 */
const bulbMat = D.getAnim().bulbs[0].mat;
D.animateDecoration(D.getAnim(), 0.3);
const e1 = bulbMat.emissiveIntensity;
const flameRot1 = D.getAnim().flames[0].group.rotation.z;
D.animateDecoration(D.getAnim(), 1.7);
check("전구 반짝임 (emissive 변화)", bulbMat.emissiveIntensity !== e1);
check("촛불 흔들림 (회전 변화)",
  D.getAnim().flames[0].group.rotation.z !== flameRot1);

/* 해제하면 세트와 테이블 장식이 사라지고 화병이 돌아온다 */
D.profile.equippedDecoration = "";
D.buildStoreDecoration();
check("해제 시 매장 세트 없음", D.getGroup() === null);
check("해제 시 테이블 장식 없음", t.decorCenterpiece === null);
check("해제 시 화병 복귀", vase.visible === true);

/* 벽 전구 줄: 현재 벽 길이 끝까지 + 확장하면 따라 늘어난다 */
function wallBulbExtent() {
  let maxX = -Infinity, maxZ = -Infinity, maxR = 0, n = 0;
  D.getWallGroup().traverse((o) => {
    if (o.isMesh && o.material && o.material.emissive && o.material.emissive.getHex() !== 0) {
      n++;
      maxX = Math.max(maxX, o.position.x);
      maxZ = Math.max(maxZ, o.position.z);
      if (o.geometry.parameters) maxR = Math.max(maxR, o.geometry.parameters.radius || 0);
    }
  });
  return { maxX, maxZ, maxR, n };
}
D.profile.equippedDecoration = "christmas";
D.G.expansion = 0;
D.buildStoreDecoration();
let ext = wallBulbExtent();
check(`전구 줄 뒤쪽 벽 동쪽 끝까지 (x=${ext.maxX.toFixed(2)})`, ext.maxX > 6.2);
check(`전구 줄 서쪽 벽 남쪽 끝까지 (z=${ext.maxZ.toFixed(2)})`, ext.maxZ > 4.8);
check(`전구 알 크게 (r=${ext.maxR})`, ext.maxR >= 0.075);
D.layoutChristmasBulbStrings(4, true);
ext = wallBulbExtent();
check(`확장 4차 전구 줄 동쪽 끝까지 (x=${ext.maxX.toFixed(2)})`, ext.maxX > 11.5);
check(`확장 4차 전구 줄 남쪽 끝까지 (z=${ext.maxZ.toFixed(2)})`, ext.maxZ > 12.9);
const wallBulbs = D.getAnim().bulbs.filter((b) => b.owner === "wall").length;
check(`벽 전구 점멸 등록 (${wallBulbs}개)`, wallBulbs === ext.n);
D.layoutChristmasBulbStrings(4, true);
check("전구 줄 재배치 시 중복 등록 없음",
  D.getAnim().bulbs.filter((b) => b.owner === "wall").length === wallBulbs);

/* 저녁 조명 전환: 적용 시 켜지고 해제하면 평소로 복귀 */
D.updateDecorationLighting(1);
check("장식 적용 시 저녁 조명 (mix=1)", D.getLightMix() === 1);
D.profile.equippedDecoration = "";
D.updateDecorationLighting(1);
check("장식 해제 시 평소 조명 복귀 (mix=0)", D.getLightMix() === 0);

/* 상점 미리보기 무대 생성 */
const previewAnim = D.newDecorAnim();
const preview = theme.buildPreview(new globalThis.THREE.Group(), previewAnim);
let pMeshes = 0;
preview.traverse((o) => { if (o.isMesh) pMeshes++; });
check(`미리보기 무대 생성 (메시 ${pMeshes}개)`, pMeshes > 80);
check("미리보기 촛불 등록", previewAnim.flames.length === 1);

console.log("[크리스마스 캐롤 배경음악]");
const musicFactory = new Function(
  "equippedDecorationTheme",
  extractVar("MUSIC_BASE_SONGS") + "\n" +
  extractVar("THEME_MUSIC") + "\n" +
  "var musicThemeId = \"burger\";\n" +
  extract("effectiveMusicThemeId") + "\n" +
  "return { MUSIC_BASE_SONGS, THEME_MUSIC, effectiveMusicThemeId };",
);
const carolOn = musicFactory(() => theme);
check("캐롤 B 곡 데이터 (포근한 크리스마스·8마디·108BPM)",
  carolOn.MUSIC_BASE_SONGS.carol.chords.length === 8 &&
  carolOn.MUSIC_BASE_SONGS.carol.chords[0].root === 41 &&
  carolOn.MUSIC_BASE_SONGS.carol.chords[1].root === 50 &&
  carolOn.MUSIC_BASE_SONGS.carol.melody.length === 35 &&
  carolOn.MUSIC_BASE_SONGS.carol.melody[0].join(",") === "0,0,69,4" &&
  carolOn.THEME_MUSIC.christmas.base === "carol" &&
  carolOn.THEME_MUSIC.christmas.bpm === 108 &&
  carolOn.THEME_MUSIC.christmas.swing === 0.1 &&
  carolOn.THEME_MUSIC.christmas.bars === 8 &&
  carolOn.THEME_MUSIC.christmas.bells === true);
check("캐롤 B 편곡 (썰매 방울·글로켄슈필)",
  src.includes("function musicSleighBell") &&
  src.includes("function musicGlock") &&
  src.includes("musicSleighBell(bus, time, 0.034"));
check("장식 적용 중에는 지점과 상관없이 캐롤",
  carolOn.effectiveMusicThemeId("pizza") === "christmas");
const carolOff = musicFactory(() => null);
check("장식 해제 시 원래 지점 음악 복귀",
  carolOff.effectiveMusicThemeId("pizza") === "pizza");
check("장식 적용/구매 시 음악 전환 호출",
  (src.match(/setMusicTheme\(G\.themeId\)/g) || []).length >= 2);

console.log("[구매·적용·저장 정규화 시뮬레이션]");
/* game.js loadProfile의 장식 정규화 규칙과 같은 로직 */
function normalizeDecor(data) {
  const profile = { ownedDecorations: [], equippedDecoration: "" };
  if (Array.isArray(data.ownedDecorations)) {
    profile.ownedDecorations = data.ownedDecorations.filter((id, i, arr) =>
      D.decorationTheme(id) && arr.indexOf(id) === i);
  }
  if (D.decorationTheme(data.equippedDecoration) &&
      profile.ownedDecorations.indexOf(data.equippedDecoration) >= 0)
    profile.equippedDecoration = data.equippedDecoration;
  return profile;
}
const oldSave = normalizeDecor({});
check("옛 세이브 (필드 없음) → 장식 없음",
  oldSave.ownedDecorations.length === 0 && oldSave.equippedDecoration === "");
const good = normalizeDecor({
  ownedDecorations: ["christmas"], equippedDecoration: "christmas",
});
check("구매·적용 상태 복원",
  good.ownedDecorations[0] === "christmas" && good.equippedDecoration === "christmas");
const broken = normalizeDecor({
  ownedDecorations: ["christmas", "christmas", "halloween", 42],
  equippedDecoration: "halloween",
});
check("깨진 id·중복 정리, 안 산 장식 적용 불가",
  broken.ownedDecorations.length === 1 && broken.equippedDecoration === "");
let money = 250000;
const buy = (price) => {
  if (money < price) return false;
  money -= price;
  return true;
};
check("전체 금액 차감 구매", buy(theme.price) && money === 50000);
check("돈 부족 시 구매 불가", !buy(theme.price) && money === 50000);

console.log(`\n결과: ${passed}개 통과, ${failed}개 실패`);
if (failed) process.exit(1);
