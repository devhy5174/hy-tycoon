/* ============================================================
   접속 인트로 타이밍·타이핑·버거 쌓기 순수 로직
   실제 3D 장면은 game.js가 그리고, 여기서는 시간에 따른
   상태만 계산한다 (tools/intro-test.mjs에서 단위 검증).
   ============================================================ */

/* 인트로 최소 표시 시간(초). 로딩이 먼저 끝나도 이만큼은 보여준다. */
export var INTRO_MIN_SECONDS = 2;
/* 머리 위에 쌓이는 버거 개수 */
export var INTRO_BURGER_COUNT = 8;
/* 로딩이 길어지면 이 주기로 버거 탑을 다시 쌓는다.
   캐릭터 걷기와 타이핑은 이 주기와 무관하게 계속 이어지고,
   사이클 끝에는 버거만 줄어들며 사라졌다가 처음부터 다시 쌓인다. */
export var INTRO_CYCLE_SECONDS = 3.4;
/* 사이클 끝에서 버거 탑이 줄어들며 사라지는 시간(초) */
var BURGER_SHRINK_SECONDS = 0.3;
/* 버거 하나가 날아오기 시작하는 간격과 떨어지는 시간(초) */
var BURGER_START_AT = 0.12;
var BURGER_INTERVAL = 0.21;
var BURGER_DROP_SECONDS = 0.22;
var BURGER_POP_SECONDS = 0.18;

var TYPING_BASE = "가게 들어가는 중";
var TYPING_CYCLE_SECONDS = 2.6;
var TYPING_CHAR_SECONDS = 0.09;
var TYPING_DOTS_AT = 0.95;
var TYPING_DOT_SECONDS = 0.35;

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/* 현재 쌓기 사이클 안에서의 시간(초) */
export function introCycleTime(elapsed) {
  var t = elapsed % INTRO_CYCLE_SECONDS;
  return t < 0 ? t + INTRO_CYCLE_SECONDS : t;
}

/* index번째 버거의 상태.
   visible: 화면에 보이는지, progress: 낙하 진행도(0~1),
   landed: 착지했는지, scaleXZ/scaleY: 착지 팝 배율 */
export function introBurgerState(elapsed, index) {
  var t = introCycleTime(elapsed);
  var startAt = BURGER_START_AT + index * BURGER_INTERVAL;
  if (t < startAt)
    return {
      visible: false,
      progress: 0,
      landed: false,
      scaleXZ: 1,
      scaleY: 1,
    };
  var progress = clamp01((t - startAt) / BURGER_DROP_SECONDS);
  var landed = progress >= 1;
  var scaleXZ = 1;
  var scaleY = 1;
  if (landed) {
    var popT = clamp01(
      (t - startAt - BURGER_DROP_SECONDS) / BURGER_POP_SECONDS,
    );
    if (popT < 1) {
      var pop = Math.sin(popT * Math.PI);
      scaleXZ = 1 + pop * 0.16;
      scaleY = 1 - pop * 0.1;
    }
  }
  /* 사이클 끝: 버거만 줄어들며 사라진다. 캐릭터·타이핑은 그대로라
     화면 전체가 새로고침되는 느낌이 나지 않는다. */
  var shrinkAt = INTRO_CYCLE_SECONDS - BURGER_SHRINK_SECONDS;
  if (t > shrinkAt) {
    var shrink = clamp01((INTRO_CYCLE_SECONDS - t) / BURGER_SHRINK_SECONDS);
    shrink = shrink * shrink * (3 - 2 * shrink); /* smoothstep */
    scaleXZ *= shrink;
    scaleY *= shrink;
    if (shrink <= 0.01)
      return {
        visible: false,
        progress: 1,
        landed: true,
        scaleXZ: 0,
        scaleY: 0,
      };
  }
  return {
    visible: true,
    progress: progress,
    landed: landed,
    scaleXZ: scaleXZ,
    scaleY: scaleY,
  };
}

/* "가게 들어가는 중..." 타이핑 문구.
   글자가 한 자씩 찍히고, 점이 하나씩 붙은 뒤 처음부터 반복한다. */
export function introTypingText(elapsed) {
  var t = elapsed % TYPING_CYCLE_SECONDS;
  if (t < 0) t += TYPING_CYCLE_SECONDS;
  var chars = Math.min(
    TYPING_BASE.length,
    Math.floor(t / TYPING_CHAR_SECONDS) + 1,
  );
  var text = TYPING_BASE.slice(0, chars);
  if (chars >= TYPING_BASE.length && t >= TYPING_DOTS_AT) {
    var dots =
      1 +
      Math.min(
        2,
        Math.floor((t - TYPING_DOTS_AT) / TYPING_DOT_SECONDS),
      );
    for (var i = 0; i < dots; i++) text += ".";
  }
  return text;
}

/* 인트로를 끝내도 되는지: 탭 건너뛰기면 즉시,
   아니면 최소 표시 시간과 로딩 완료를 모두 기다린다. */
export function introShouldFinish(elapsed, loadingDone, skipped) {
  if (skipped) return true;
  return elapsed >= INTRO_MIN_SECONDS && !!loadingDone;
}
