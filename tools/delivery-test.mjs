/* 배달 주문 단위 테스트 (Node 실행)
   사용법: node tools/delivery-test.mjs
   - balance.js 순수 계산(주문 개수·보상·간격) 검증
   - game.js에서 배달원 모델 생성 함수를 추출해 Three.js로 실제 생성
   - 등장 조건·부분 전달·시간 초과 규칙 시뮬레이션 */
import { readFileSync } from "node:fs";
import {
  BALANCE,
  deliveryDelaySec,
  deliveryOrderCount,
  deliveryReward,
} from "../js/data/balance.js";

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("  통과:", name); }
  else { failed++; console.log("  실패:", name); }
}

console.log("[주문 개수: 적재량의 25~40%, 최소 2]");
for (const cap of [5, 8, 11, 14, 20, 32]) {
  let ok = true;
  for (let i = 0; i <= 20; i++) {
    const n = deliveryOrderCount(cap, i / 20);
    if (n < 2 || n > Math.max(2, Math.ceil(cap * 0.4))) ok = false;
  }
  check(`적재량 ${cap} → 주문 2~${Math.max(2, Math.ceil(cap * 0.4))}개`, ok);
}
check("적재량 5, 난수 0 → 2개", deliveryOrderCount(5, 0) === 2);
check("적재량 5, 난수 최대 → 2개", deliveryOrderCount(5, 0.999) === 2);
check("적재량 20, 난수 0 → 5개(25%)", deliveryOrderCount(20, 0) === 5);
check("적재량 20, 난수 최대 → 8개(40%)", deliveryOrderCount(20, 0.999) === 8);
check("적재량 23 → 주문 6~10개", deliveryOrderCount(23, 0) === 6 && deliveryOrderCount(23, 0.999) === 10);

console.log("[보상·간격·제한 시간]");
check("보상 = 단가×개수×1.1", deliveryReward(100, 8) === 880);
check("보상 반올림", deliveryReward(33, 5) === 182);
check("첫 등장 20~30초", deliveryDelaySec(true, 0) === 20 && deliveryDelaySec(true, 1) === 30);
check("이후 간격 25~35초", deliveryDelaySec(false, 0) === 25 && deliveryDelaySec(false, 1) === 35);
check("제한 시간 45초", BALANCE.delivery.timeLimitSec === 45);
check("확장 1차부터 등장", BALANCE.delivery.requiredExpansion === 1);

console.log("[보상 돈 묶음 분할 합계 보존]");
for (const total of [75, 248, 1200, 99999]) {
  const price = 100;
  const n = Math.max(3, Math.min(8, Math.round(total / Math.max(1, price))));
  const each = Math.floor(total / n);
  let sum = 0;
  for (let j = 0; j < n; j++) sum += j === n - 1 ? total - each * (n - 1) : each;
  check(`총 ${total} → 묶음 ${n}개 합계 일치`, sum === total);
}

console.log("[규칙 시뮬레이션: 등장 조건·부분 전달·시간 초과]");
function simulate(expansion, handOffs) {
  /* updateDelivery 규칙 재현: 확장 미달이면 등장 없음,
     부분 전달로 remaining이 줄고, 45초 안에 못 채우면 페널티 없이 종료 */
  if (expansion < BALANCE.delivery.requiredExpansion) return "no-spawn";
  let remaining = deliveryOrderCount(8, 0.5); /* 3개 */
  let timeLeft = BALANCE.delivery.timeLimitSec;
  for (const h of handOffs) {
    timeLeft -= h.afterSec;
    if (timeLeft <= 0) return "timeout";
    remaining -= Math.min(h.count, remaining);
    if (remaining <= 0) return "complete";
  }
  return "waiting";
}
check("확장 0차에서는 등장 안 함", simulate(0, []) === "no-spawn");
check("부분 전달 1+2로 완료", simulate(1, [{ afterSec: 5, count: 1 }, { afterSec: 10, count: 2 }]) === "complete");
check("45초 초과 시 시간 초과 종료", simulate(1, [{ afterSec: 46, count: 3 }]) === "timeout");
check("일부만 건네고 시간 초과", simulate(2, [{ afterSec: 20, count: 1 }, { afterSec: 30, count: 2 }]) === "timeout");

console.log("[배달원 모델 생성 (남녀)]");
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
const ctxStub = new Proxy({}, {
  get: (t, k) => (k === "measureText" ? () => ({ width: 10 }) : () => {}),
  set: () => true,
});
const documentStub = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub }),
};
const factory = new Function(
  "THREE", "document",
  "var matCache = {}; var _logoTex = null; var _doorTex = null;\n" +
    ["clamp", "rr", "mat", "box", "cyl", "sph", "shinyMat", "logoTexture",
     "texPlane", "tubeBetween", "deliveryDoorTexture", "buildDeliveryRider"]
      .map(extract).join("\n") +
    "\nreturn { buildDeliveryRider, deliveryDoorTexture };",
);
const { buildDeliveryRider, deliveryDoorTexture } = factory(globalThis.THREE, documentStub);
for (const gender of ["female", "male"]) {
  const m = buildDeliveryRider(gender);
  let meshes = 0;
  m.group.traverse((o) => { if (o.isMesh) meshes++; });
  check(`${gender} 모델 생성 (메시 ${meshes}개, 바퀴 2, 머리 그룹)`,
    meshes > 40 && m.wheels.length === 2 && !!m.head);
  check(`${gender} 스카프 꼬리 ${gender === "female" ? "있음" : "없음"}`,
    gender === "female" ? !!m.scarfTail : m.scarfTail === null);
}
check("배달 출입구 간판 텍스처 생성", !!deliveryDoorTexture());

console.log(`\n결과: ${passed}개 통과, ${failed}개 실패`);
process.exit(failed ? 1 : 0);
