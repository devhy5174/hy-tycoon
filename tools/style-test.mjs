/* 스타일 상점(마스코트 옷)·마이페이지 단위 테스트 (Node 실행)
   사용법: node tools/style-test.mjs
   - balance.js 마스코트 옷 가격 통일 검증
   - game.js에서 마스코트 옷 모델 생성 함수를 추출해 Three.js로 8종 실제 생성
   - 구매·착용·벗기·저장 정규화 규칙 시뮬레이션 (기존 세이브 호환 포함) */
import { readFileSync } from "node:fs";
import { BALANCE } from "../js/data/balance.js";

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("  통과:", name); }
  else { failed++; console.log("  실패:", name); }
}

console.log("[가격 통일]");
check("마스코트 옷 가격 50,000원 통일", BALANCE.styles.costumePrice === 50000);
check("자산 가격 재설정 (외제차 20만·스포츠카 40만)",
  BALANCE.assets[2].price === 200000 && BALANCE.assets[3].price === 400000);

console.log("[마스코트 옷 모델 생성 (테마 8종)]");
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
  get: (t, k) => (k === "measureText" ? () => ({ width: 10 }) : () => {}),
  set: () => true,
});
const documentStub = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub }),
};
const factory = new Function(
  "THREE", "document",
  "var matCache = {}; var _logoTex = null; var _stripeTexCache = {}; var _iconTexCache = {}; var _costumeMatCache = {}; var _sparkTex = null;\n" +
    extractVar("SKIN") + "\n" + extractVar("STAFF_STYLE") + "\n" +
    extractVar("COSTUME_STYLES") + "\n" + extractVar("COSTUME_SPARKLE_SPOTS") + "\n" +
    "var COSTUME_IDS = Object.keys(COSTUME_STYLES);\n" +
    ["clamp", "rr", "mat", "box", "cyl", "sph", "shinyMat", "hexCss",
     "drawPadIcon", "logoTexture", "stripeTexture", "iconTexture", "texPlane",
     "addWaistApron", "addBraids", "costumeStyle", "costumeMat", "cMesh", "cSph", "cBox", "cCyl", "cTorus", "cCapsule", "sparkTexture", "addCostumeSparkles", "animateCostumeSparkles", "addCostume", "makeCharacter"]
      .map(extract).join("\n") +
    "\nreturn { COSTUME_IDS, COSTUME_STYLES, costumeStyle, makeCharacter, animateCostumeSparkles };",
);
const { COSTUME_IDS, COSTUME_STYLES, costumeStyle, makeCharacter, animateCostumeSparkles } =
  factory(globalThis.THREE, documentStub);
check("마스코트 옷 8종", COSTUME_IDS.length === 8);
for (const id of COSTUME_IDS) {
  const c = makeCharacter({
    role: "owner", gender: "female", hair: 0x4a2c18, skin: 0xffd9b3,
    pants: 0x3a4a6b, shoes: 0xffffff, costume: id,
  });
  let meshes = 0;
  c.group.traverse((o) => { if (o.isMesh) meshes++; });
  check(`${COSTUME_STYLES[id].name} 모델 생성 (메시 ${meshes}개)`, meshes > 30);
  check(`${COSTUME_STYLES[id].name} 앞 반짝이 7개`, c.costumeSparks.length === 7 &&
    c.costumeSparks.every((sp) => sp.isSprite && sp.position.z > 0.3 && sp.userData.costumeSparkle));
}
const plain = makeCharacter({
  role: "owner", gender: "female", hair: 0x4a2c18, skin: 0xffd9b3,
  pants: 0x3a4a6b, shoes: 0xffffff, costume: "",
});
let plainMeshes = 0;
plain.group.traverse((o) => { if (o.isMesh) plainMeshes++; });
check(`기본 모습 모델 생성 (메시 ${plainMeshes}개)`, plainMeshes > 25);
check("기본 모습은 반짝이 없음", plain.costumeSparks.length === 0);
const sparkChar = makeCharacter({ role: "owner", gender: "female", skin: 0xffd9b3, costume: "burger" });
animateCostumeSparkles(sparkChar.costumeSparks, 1.25);
check("반짝이 애니메이션 적용", sparkChar.costumeSparks.every((sp) =>
  sp.material.opacity >= 0.52 && sp.material.opacity <= 0.95 && sp.scale.x > 0));
check("없는 마스코트 옷 id는 null", costumeStyle("hair") === null && costumeStyle("") === null);
console.log("[나열 페이지 디자인 수치]");
const expectedStyles = {
  burger: [0xf2b96e, 0xf2b96e, 0x7ac74f, 0xd92b1f],
  pizza: [0xffd23e, 0xe8a94e, 0xffd23e, 0xc22e1f],
  donut: [0xf2b96e, 0xff9eb5, 0xff9eb5, 0xff6b8a],
  sushi: [0xffffff, 0xff9e7a, 0xffffff, 0x1e2b26],
  ramen: [0x2e4a6b, 0xf7d774, 0xffffff, 0xc22e1f],
  dessert: [0xffc9d6, 0xfff0f3, 0xffc9d6, 0xe33e5a],
  icecream: [0xd99a4e, 0x9fe8d4, 0x9fe8d4, 0xff6b8a],
  bungeoppang: [0xe0a458, 0xe0a458, 0xb97a34, 0x17616b],
};
for (const id of COSTUME_IDS) {
  const st = COSTUME_STYLES[id], ex = expectedStyles[id];
  check(`${st.name} 몸통/후드/링/신발 색`, st.main === ex[0] && st.hood === ex[1] && st.ring === ex[2] && st.shoe === ex[3] && st.pants === st.main);
  const c = makeCharacter({ role: "owner", gender: "female", skin: 0xffd9b3, costume: id });
  let smooth = 0, flat = 0, hood = false, ring = false;
  c.group.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material && o.material.flatShading) flat++;
    else smooth++;
    if (o.geometry && o.geometry.type === "SphereGeometry" && Math.abs(o.geometry.parameters.radius - 0.47) < 1e-9) hood = true;
    if (o.geometry && o.geometry.type === "TorusGeometry" && Math.abs(o.geometry.parameters.radius - 0.345) < 1e-9 && Math.abs(o.geometry.parameters.tube - 0.095) < 1e-9) ring = true;
  });
  check(`${st.name} 후드 r0.47·얼굴 링 R0.345/tube0.095`, hood && ring);
  check(`${st.name} 매끈한 재질(flatShading 없음)`, flat === 0 && smooth > 30);
}

console.log("[구매·착용·벗기 규칙 시뮬레이션]");
/* buyCostume/equipCostume 규칙 재현: 전체 금액 차감, 구매 즉시 착용,
   보유한 옷만 착용 가능, 벗으면 기본 모습 */
function simulate() {
  const profile = { ownedCostumes: [], equippedCostume: "" };
  let money = 125000;
  const price = BALANCE.styles.costumePrice;
  function buy(id) {
    if (!costumeStyle(id)) return false;
    if (profile.ownedCostumes.includes(id)) { profile.equippedCostume = id; return true; }
    if (money < price) return false;
    money -= price;
    profile.ownedCostumes.push(id);
    profile.equippedCostume = id;
    return true;
  }
  function equip(id) {
    if (id && !profile.ownedCostumes.includes(id)) return false;
    profile.equippedCostume = id || "";
    return true;
  }
  const log = [];
  log.push(buy("burger") && profile.equippedCostume === "burger" && money === 75000);
  log.push(buy("donut") && profile.equippedCostume === "donut" && money === 25000);
  log.push(buy("sushi") === false && money === 25000); /* 돈 부족 */
  log.push(equip("burger") && profile.equippedCostume === "burger");
  log.push(equip("pizza") === false); /* 안 산 옷은 못 입음 */
  log.push(equip("") && profile.equippedCostume === ""); /* 벗기 */
  log.push(buy("burger") && money === 25000); /* 보유 옷 재구매 시 차감 없음 */
  return log;
}
simulate().forEach((ok, i) => check(`규칙 ${i + 1}`, ok));

console.log("[저장 정규화·기존 세이브 호환]");
/* loadProfile 정규화 재현 */
function normalize(data) {
  const profile = { ownedCostumes: [], equippedCostume: "" };
  if (Array.isArray(data.ownedCostumes)) {
    profile.ownedCostumes = data.ownedCostumes.filter(
      (id, i, arr) => costumeStyle(id) && arr.indexOf(id) === i);
  }
  if (costumeStyle(data.equippedCostume) &&
      profile.ownedCostumes.indexOf(data.equippedCostume) >= 0)
    profile.equippedCostume = data.equippedCostume;
  return profile;
}
const oldSave = normalize({ nickname: "버거사장", assetTier: 2 });
check("옛 세이브(필드 없음) → 기본 모습", oldSave.ownedCostumes.length === 0 && oldSave.equippedCostume === "");
const good = normalize({ ownedCostumes: ["burger", "donut"], equippedCostume: "donut" });
check("정상 저장 복원", good.ownedCostumes.length === 2 && good.equippedCostume === "donut");
const bad = normalize({ ownedCostumes: ["burger", "burger", "없는옷", 42], equippedCostume: "pizza" });
check("중복·깨진 id 제거, 안 산 옷 착용 해제",
  bad.ownedCostumes.length === 1 && bad.equippedCostume === "");

console.log(`\n결과: ${passed}개 통과, ${failed}개 실패`);
process.exit(failed ? 1 : 0);
