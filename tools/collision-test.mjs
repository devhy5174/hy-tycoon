/* 캐릭터 충돌 단위 테스트 (Node 실행)
   사용법: node tools/collision-test.mjs
   game.js에서 moveChar/resolveCollisions/clampToBounds 원문을 추출해
   벽·카운터·테이블·입구 통로·확장 후 경계를 실제로 검증한다. */
import { readFileSync } from "node:fs";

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
const lerpAngle = (a, b) => b;
/* 확장 4차쯤의 경계: 동쪽·남쪽만 넓어지고 서쪽·북쪽은 고정 */
const BOUNDS = { xMin: -6.05, x: 11.45, zMin: -4.55, zMax: 9.65 };
const ENTRANCE = { x: 3.9, z: 10.3 };
let tableObstacles = [];
const factory = new Function(
  "clamp", "lerpAngle", "BOUNDS", "ENTRANCE", "getObstacles",
  "var tableObstacles = getObstacles();" +
  extract("moveChar") + extract("clampToBounds") + extract("resolveCollisions") +
  "return { moveChar, resolveCollisions, setObstacles: function (o) { tableObstacles = o; } };",
);
const { moveChar, resolveCollisions, setObstacles } =
  factory(clamp, lerpAngle, BOUNDS, ENTRANCE, () => tableObstacles);

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("  통과:", name); }
  else { failed++; console.log("  실패:", name); }
}
const near = (a, b) => Math.abs(a - b) < 0.001;

console.log("[벽·바닥 가장자리]");
setObstacles([]);
let p = { x: -20, z: 0 };
resolveCollisions(p, 0.36, 0);
check("확장 후에도 서쪽 벽(xMin 고정)을 못 넘음", near(p.x, -6.05));
p = { x: 20, z: 0 };
resolveCollisions(p, 0.36, 0);
check("동쪽 가장자리에서 막힘", near(p.x, BOUNDS.x));
p = { x: 8, z: -20 };
resolveCollisions(p, 0.36, 0);
check("북쪽 벽 앞에서 막힘", near(p.z, BOUNDS.zMin));
p = { x: -3, z: BOUNDS.zMax + 0.2 };
resolveCollisions(p, 0.36, BOUNDS.zMax - 0.1);
check("입구 밖 남쪽 경계는 못 넘음", near(p.z, BOUNDS.zMax) && near(p.x, -3));
p = { x: ENTRANCE.x + 2, z: BOUNDS.zMax + 1 };
resolveCollisions(p, 0.36, BOUNDS.zMax + 0.8);
check("입구 통로 밖 옆걸음은 통로 안에서 막힘(순간이동 없음)",
  near(p.x, ENTRANCE.x + 0.7) && near(p.z, BOUNDS.zMax + 1));
p = { x: ENTRANCE.x, z: BOUNDS.zMax + 9 };
resolveCollisions(p, 0.36, BOUNDS.zMax + 1);
check("입구 통로 끝에서 막힘", near(p.z, BOUNDS.zMax + 2.35));

console.log("[주방 카운터·사이드 스테이션]");
p = { x: -3, z: -4.4 };
resolveCollisions(p, 0.36, -3);
check("카운터 앞에서는 홀 쪽으로 밀려남", near(p.z, -3.32));
p = { x: 2.1, z: -4.4 };
resolveCollisions(p, 0.36, -4.4);
check("동쪽 끝으로 돌아 카운터 뒤에 못 들어감", near(p.x, 2.34) && near(p.z, -4.4));
p = { x: 0.95, z: -4.4 };
resolveCollisions(p, 0.36, -3);
check("사이드 스테이션도 통과 못 함", near(p.z, -3.32));

console.log("[테이블 등 원형 장애물]");
setObstacles([{ x: 2.3, z: -2.7, r: 0.72 }]);
p = { x: 2.3, z: -2.0 };
resolveCollisions(p, 0.36, -1);
check("테이블 가장자리에서 밀려남", near(p.z, -2.7 + 1.08));
p = { x: 2.3, z: -2.7 };
resolveCollisions(p, 0.36, -2);
check("테이블 중심에 겹쳐도 빼내짐", near(p.z, -2.7 + 1.08));
p = { x: -6.2, z: 7.85 };
setObstacles([{ x: -4.95, z: 7.85, r: 0.78 }]);
resolveCollisions(p, 0.36, 7.85);
check("배달원에 밀려도 서쪽 벽을 넘지 않음", p.x >= BOUNDS.xMin - 0.001);

console.log("[NPC 이동(moveChar)]");
function makeChar(x, z) {
  return { group: { position: { x, z } }, facing: 0, moving: false, speedNow: 0 };
}
function walk(c, tx, tz, speed, arrive, maxFrames) {
  for (let i = 0; i < maxFrames; i++) {
    if (moveChar(c, tx, tz, speed, 1 / 60, arrive)) return i + 1;
  }
  return 0;
}
setObstacles([]);
let c = makeChar(0, 0);
check("서쪽 벽 쪽 목표도 벽 앞에서 멈춤",
  walk(c, -20, 0, 4, 0.14, 600) === 0 || c.group.position.x >= BOUNDS.xMin - 0.001);
check("서쪽 벽을 통과하지 않음", c.group.position.x >= BOUNDS.xMin - 0.001);
setObstacles([{ x: 2, z: 0, r: 0.72 }]);
c = makeChar(0, 0);
const frames = walk(c, 4.5, 0, 3, 0.2, 900);
check("테이블 정면에 막혀도 돌아서 도착", frames > 0);
setObstacles([{ x: 2.3, z: -2.7, r: 0.72 }]);
c = makeChar(ENTRANCE.x, BOUNDS.zMax + 1.85);
const enterFrames = walk(c, ENTRANCE.x, -3.75, 3.5, 0.14, 900)
  && walk(c, 2.3, -3.75, 3.5, 0.14, 900);
check("손님이 입구에서 자리까지 도착", enterFrames > 0);
check("자리에서 테이블에 겹치지 않음",
  Math.hypot(c.group.position.x - 2.3, c.group.position.z + 2.7) >= 1.05);
setObstacles([]);
c = makeChar(-3, -1);
walk(c, -3, -10, 4, 0.14, 600);
check("직원·손님이 카운터를 통과하지 않음", c.group.position.z >= -3.35);

console.log("[직원 입구 진입 — 확장 전 매장]");
/* 확장 전: 남쪽이 가까워 입구에서 주방으로 대각선 이동하면 통로 경계와
   입구 기둥 사이에 끼던 문제(직원 idx 0·5·6·10·11에서 재현)의 회귀 테스트.
   실제 게임은 통로 가운데를 먼저 경유하지만, 대각선으로 바로 가도
   끼지 않아야 한다. */
{
  const BOUNDS0 = { xMin: -6.05, x: 6.05, zMin: -4.55, zMax: 4.65 };
  const ENTRANCE0 = { x: 3.9, z: 5.9 };
  const obstacles0 = [
    { x: ENTRANCE0.x - 1.25, z: 5.15, r: 0.16 }, /* 입구 기둥 */
    { x: ENTRANCE0.x + 1.25, z: 5.15, r: 0.16 },
    { x: -6.08, z: -3.15, r: 0.36 }, /* 화분 */
    { x: 6.1, z: -4.5, r: 0.36 },
    { x: 2.3, z: -2.7, r: 0.72 }, /* 초기 테이블 4개 */
    { x: 5.4, z: -2.7, r: 0.72 },
    { x: 2.3, z: 0.5, r: 0.72 },
    { x: 5.4, z: 0.5, r: 0.72 },
  ];
  const factory0 = new Function(
    "clamp", "lerpAngle", "BOUNDS", "ENTRANCE", "getObstacles",
    "var tableObstacles = getObstacles();" +
    extract("moveChar") + extract("clampToBounds") + extract("resolveCollisions") +
    "return { moveChar };",
  );
  const world0 = factory0(clamp, lerpAngle, BOUNDS0, ENTRANCE0, () => obstacles0);
  let allArrived = true;
  for (let idx = 0; idx < 12; idx++) {
    const pickup = {
      x: -4.7 + (idx % 5) * 1.15,
      z: -2.85 + Math.floor(idx / 5) * 0.95,
    };
    /* 고용 직후 위치(입구 밖)에서 주방 대기 자리까지, 게임의 enter 경유
       방식(통로 가운데 먼저) 그대로 이동시킨다. */
    const emp = makeChar(ENTRANCE0.x, ENTRANCE0.z + 0.6);
    let arrived = false;
    for (let f = 0; f < 60 * 15 && !arrived; f++) {
      const entering = emp.group.position.z > BOUNDS0.zMax - 0.35;
      const tx = entering ? ENTRANCE0.x : pickup.x;
      const tz = entering ? BOUNDS0.zMax - 0.55 : pickup.z;
      if (world0.moveChar(emp, tx, tz, 3.5, 1 / 60, 0.2) && !entering)
        arrived = true;
    }
    if (!arrived) allArrived = false;
    /* 대각선으로 바로 가도 기둥에 끼지 않는지 함께 본다 */
    const direct = makeChar(ENTRANCE0.x, ENTRANCE0.z + 0.6);
    let directArrived = false;
    for (let f = 0; f < 60 * 15 && !directArrived; f++)
      directArrived = world0.moveChar(direct, pickup.x, pickup.z, 3.5, 1 / 60, 0.2);
    if (!directArrived) allArrived = false;
  }
  check("확장 전 매장에서도 직원 12명 전원 입구로 들어와 주방 도착", allArrived);
}

console.log(`\n결과: ${passed}개 통과, ${failed}개 실패`);
if (failed) process.exit(1);
