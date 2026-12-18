/* 기존 저장 데이터 호환 테스트 (Node 실행)
   사용법: node tools/save-compat-test.mjs
   game.js에서 정규화·마이그레이션 함수 원문을 추출해 실제로 실행한다. */
import { readFileSync } from "node:fs";
import { BALANCE, padCostFn, menuCostFn, expandCostFn } from "../js/data/balance.js";
import { THEMES } from "../js/data/themes.js";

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
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const factory = new Function(
  "BALANCE", "THEMES", "clamp",
  extract("validSaveInt") + extract("normalizeShopState") +
  extract("legacyToBurgerState") + extract("migrateUnlockedShops") +
  "return { normalizeShopState, legacyToBurgerState, migrateUnlockedShops };",
);
const { normalizeShopState, legacyToBurgerState, migrateUnlockedShops } =
  factory(BALANCE, THEMES, clamp);

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("  통과:", name); }
  else { failed++; console.log("  실패:", name); }
}
const base = {
  money: 123456, level: 27, menuTier: 5, expansion: 4, capLv: 3,
  speedLv: 15, employees: 6, unlockedCount: 11,
  padPaid: { employee: 100, menu: 999999, expand: 0, cap: 0, speed: 500, table: 0 },
  pendingPassive: 777.5,
};
console.log("[신규·기존 세이브 정규화]");
const norm = normalizeShopState(base);
check("돈·레벨·메뉴·확장 보존", norm.money === 123456 && norm.level === 27 && norm.menuTier === 5 && norm.expansion === 4);
check("직원·테이블 보존", norm.employees === 6 && norm.unlockedCount === 11);
check("속도 상한 10으로 일치", norm.speedLv === 10);
check("부분 결제 보존", norm.padPaid.employee === 100 && norm.padPaid.menu === 999999);
check("자동 수익 적립분 보존", norm.pendingPassive === 777.5);
check("깨진 데이터는 null", normalizeShopState({ money: "x" }) === null && normalizeShopState(null) === null);
check("신규 게임 기본 상태", (() => {
  const fresh = normalizeShopState({ money: 20, level: 1, menuTier: 0, expansion: 0, capLv: 0, speedLv: 0, employees: 0, unlockedCount: 2, padPaid: {}, pendingPassive: 0 });
  return fresh.money === 20 && fresh.level === 1 && fresh.unlockedCount === 2;
})());

console.log("[부분 결제 초과 환불 규칙]");
/* applyShopState의 규칙 재현: 비용이 줄면 차액 환불, capped면 전액 환불.
   중복 환불 방지: 환불 후 pad.paid가 비용-1 또는 0이 돼 다시 환불되지 않는다. */
function refundOnce(paid, cost) {
  if (cost === null) return { refund: paid, paidAfter: 0 };
  if (paid >= cost) return { refund: paid - (cost - 1), paidAfter: cost - 1 };
  return { refund: 0, paidAfter: paid };
}
const r1 = refundOnce(999999, menuCostFn("burger", 8)(5));
check("메뉴 부분 결제 초과분 환불", r1.refund > 0 && r1.paidAfter === menuCostFn("burger", 8)(5) - 1);
check("환불 중복 없음", refundOnce(r1.paidAfter, menuCostFn("burger", 8)(5)).refund === 0);
const r2 = refundOnce(500, null);
check("MAX 패드 부분 결제 전액 환불", r2.refund === 500 && r2.paidAfter === 0);
check("MAX 환불 중복 없음", refundOnce(r2.paidAfter, null).refund === 0);

console.log("[해금 마이그레이션]");
const oldSave = {
  burger: { ...base, expansion: 4 },
  pizza: { ...base, expansion: 4 },
  donut: { ...base, expansion: 1 },
};
const migrated = migrateUnlockedShops(oldSave, undefined);
check("예전 규칙으로 연 피자·도넛 유지", migrated.pizza === true && migrated.donut === true);
check("조건 못 채운 스시는 잠김 유지", !migrated.sushi);
const devSave = { burger: { ...base, expansion: 1 }, pizza: { ...base, expansion: 9 } };
const devMigrated = migrateUnlockedShops(devSave, undefined);
check("DEV로만 들어간 지점은 기록 안 됨", !devMigrated.pizza);
const recorded = migrateUnlockedShops({}, { burger: true, pizza: true, sushi: true });
check("기록된 해금은 그대로 유지", recorded.pizza && recorded.sushi);
const legacy = legacyToBurgerState({ version: 3, ...base });
check("v3 저장분 버거로 이어받기", legacy && legacy.money === 123456 && legacy.expansion === 4);

console.log("[비용 함수 무결성]");
check("직원 비용표", padCostFn("employee")(0) === 50 && padCostFn("employee")(5) === 2000);
check("확장 비용 배율", expandCostFn("bungeoppang")(0) > expandCostFn("burger")(0));
const crownCost = menuCostFn("pizza", 7)(5);
const afterCrown = menuCostFn("pizza", 7)(6);
const after2 = menuCostFn("pizza", 7)(7);
check("왕관 이후 비용 급증·급락 없음", afterCrown > crownCost && after2 > afterCrown &&
  after2 / afterCrown > 1.4 && after2 / afterCrown < 1.7);

console.log(`\n결과: ${passed}개 통과, ${failed}개 실패`);
process.exit(failed ? 1 : 0);
