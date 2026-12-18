/* 접속 인트로 로직 테스트 (Node 실행)
   사용법: node tools/intro-test.mjs
   최소 표시 시간·로딩 대기·탭 건너뛰기, 버거 쌓기 반복,
   타이핑 문구를 검증한다. */
import {
  INTRO_BURGER_COUNT,
  INTRO_CYCLE_SECONDS,
  INTRO_MIN_SECONDS,
  introBurgerState,
  introCycleTime,
  introShouldFinish,
  introTypingText,
} from "../js/design/intro.js";

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("  통과:", name); }
  else { failed++; console.log("  실패:", name); }
}

console.log("[종료 조건]");
check("최소 표시 시간 2초", INTRO_MIN_SECONDS === 2);
check("2초 전에는 로딩이 끝나도 유지", !introShouldFinish(1.9, true, false));
check("2초 지나도 로딩 중이면 유지", !introShouldFinish(3, false, false));
check("2초 + 로딩 완료면 종료", introShouldFinish(2, true, false));
check("탭 건너뛰기는 즉시 종료", introShouldFinish(0.1, false, true));

console.log("[버거 쌓기]");
check("버거 8개", INTRO_BURGER_COUNT === 8);
check("처음에는 첫 버거도 안 보임", !introBurgerState(0, 0).visible);
check("첫 버거 낙하 중", (() => {
  const s = introBurgerState(0.2, 0);
  return s.visible && s.progress > 0 && s.progress < 1 && !s.landed;
})());
check("2초 시점에는 8개 모두 착지", (() => {
  for (let i = 0; i < INTRO_BURGER_COUNT; i++)
    if (!introBurgerState(2, i).landed) return false;
  return true;
})());
check("착지 직후 팝 배율", (() => {
  const s = introBurgerState(0.12 + 0.22 + 0.09, 0);
  return s.landed && s.scaleXZ > 1 && s.scaleY < 1;
})());
check("사이클 끝에는 버거만 줄어듦", (() => {
  const s = introBurgerState(INTRO_CYCLE_SECONDS - 0.1, 7);
  return s.visible && s.scaleXZ < 0.5 && s.scaleXZ > 0;
})());
check("다음 사이클에서 처음부터 다시 쌓임", (() => {
  const t = INTRO_CYCLE_SECONDS + 0.2;
  return introBurgerState(t, 0).visible && !introBurgerState(t, 7).visible;
})());
check("사이클 시간은 주기 안에서 반복",
  Math.abs(introCycleTime(INTRO_CYCLE_SECONDS + 0.5) - 0.5) < 1e-9);

console.log("[타이핑]");
check("첫 글자부터 찍힘", introTypingText(0) === "가");
check("글자가 한 자씩 늘어남",
  introTypingText(0.3).length > introTypingText(0.1).length);
check("2초 시점에는 전체 문구 + 점",
  introTypingText(2) === "가게 들어가는 중...");
check("타이핑도 계속 반복됨", introTypingText(2.6) === "가");
check("긴 로딩에서도 문구가 이어짐",
  introTypingText(2.6 * 5 + 2) === "가게 들어가는 중...");

console.log(`\n인트로 테스트: ${passed}개 통과, ${failed}개 실패`);
if (failed > 0) process.exit(1);
