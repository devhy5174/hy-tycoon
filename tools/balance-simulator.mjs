/* HY Food Tycoon 경제 밸런스 시뮬레이터 (Node 실행)
   사용법: node tools/balance-simulator.mjs [--json] [--hours=12]
   실제 게임 경제 함수(js/data/balance.js)를 그대로 재사용한다.
   직접 서빙 처리량은 이동 거리·픽업/서빙 간격·손님 회전으로 추정한
   모델값이며, 코드값과 구분해 보고서에 표기한다. */
import {
  BALANCE, shopBalance, padCostFn, menuCostFn, expandCostFn,
  menuBasePrice, shopPriceFor, storeStarLevel, starAutoBonus,
  autoIncomePerMin, autoServingsPerMin,
} from "../js/data/balance.js";
import { THEMES } from "../js/data/themes.js";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const hoursArg = args.find((a) => a.startsWith("--hours="));
const HOURS = hoursArg ? parseFloat(hoursArg.split("=")[1]) : 12;
const STEP_SEC = 10;

const themeById = (id) => THEMES.find((t) => t.id === id);
const namedCount = (theme) => theme.menuTiers.length;

/* ---- 직접 플레이 처리량 모델 (추정) ---- */
function avgOrder(state) {
  const maxOrder = Math.min(6, 3 + Math.floor(state.expansion / 2) + Math.floor((state.level - 1) / 8));
  let sum = 0;
  const N = 200;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N;
    sum += Math.min(maxOrder, 1 + Math.floor(Math.pow(u, 1.3) * maxOrder));
  }
  return sum / N;
}
function playerSpeed(state) {
  return 4.3 + 3.2 * (1 - Math.exp(-state.speedLv * 0.35));
}
function employeeSpeed(state) {
  return 3.5 + Math.min(1.2, state.expansion * 0.18) + Math.min(0.8, state.speedLv * 0.08);
}
/* 한 명이 적재량만큼 나르는 사이클(초): 이동 왕복 + 픽업 + 서빙 + 수금 */
function workerServingsPerMin(cap, speed, pickupInterval, serveInterval, expansion) {
  const dist = 5.5 + expansion * 0.55; /* 주방-테이블 평균 거리 추정 */
  const cycleSec = (dist * 2) / speed + cap * (pickupInterval + serveInterval) + 4.5;
  /* 수금·복귀·대기·동선 겹침으로 실효 처리량은 이론값의 약 40% (추정) */
  return (cap / cycleSec) * 60 * 0.4;
}
function directServingsPerMin(state, activity) {
  const order = avgOrder(state);
  /* 손님 수요 상한: 테이블 회전 (스폰 2.85초 + 입장 약 3초 + 기쁨 0.85초 + 서빙) */
  const cycleSec = 11 + order * 1.6; /* 입장 동선·대기 포함 실측 보정 추정 */
  const demand = (state.unlockedCount * order * 60) / cycleSec;
  const playerCap = 5 + state.capLv * 3;
  const empCap = Math.max(1, Math.floor(playerCap * 0.5));
  const playerRate = workerServingsPerMin(
    playerCap, playerSpeed(state),
    Math.max(0.12, 0.3 - state.capLv * 0.02),
    Math.max(0.16, 0.3 - state.menuTier * 0.015),
    state.expansion,
  ) * activity;
  const empRate = state.employees * workerServingsPerMin(
    empCap, employeeSpeed(state),
    Math.max(0.08, 0.2 - state.capLv * 0.012 - state.expansion * 0.005),
    0.27, state.expansion,
  );
  return Math.min(demand, playerRate + empRate);
}
function directIncomePerMin(theme, state, activity) {
  return directServingsPerMin(state, activity) *
    shopPriceFor(theme.id, state, namedCount(theme));
}

/* ---- 시뮬레이션 상태 ---- */
function freshState(theme) {
  return {
    money: shopBalance(theme.id).startMoney, level: 1, menuTier: 0,
    expansion: 0, capLv: 0, speedLv: 0, employees: 0,
    unlockedCount: 2, pendingPassive: 0,
  };
}
const maxEmployees = (st) => BALANCE.upgradeCaps.employeeBase + st.expansion * BALANCE.upgradeCaps.employeePerExpansion;
const maxTables = (st) => BALANCE.upgradeCaps.tableBase + st.expansion * BALANCE.upgradeCaps.tablePerExpansion;

function padOptions(theme, st) {
  const opts = [];
  const add = (id, cost, apply, capped) => { if (!capped) opts.push({ id, cost, apply }); };
  add("employee", padCostFn("employee")(st.employees), () => st.employees++, st.employees >= maxEmployees(st));
  add("menu", menuCostFn(theme.id, namedCount(theme))(st.menuTier), () => st.menuTier++);
  add("expand", expandCostFn(theme.id)(st.expansion), () => st.expansion++);
  add("cap", padCostFn("cap")(st.capLv), () => st.capLv++);
  add("speed", padCostFn("speed")(st.speedLv), () => st.speedLv++, st.speedLv >= BALANCE.upgradeCaps.speedMax);
  add("table", padCostFn("table")(Math.max(0, st.unlockedCount - 2)), () => st.unlockedCount++, st.unlockedCount >= maxTables(st));
  return opts;
}

const STRATEGIES = {
  A: { name: "적극적인 직접 플레이", activity: 1.0, weights: { employee: 3, menu: 3, expand: 3, cap: 2, speed: 1, table: 3 }, switchNew: true, assetReserve: 1.2 },
  B: { name: "일반적인 캐주얼 플레이", activity: 0.62, weights: { employee: 2, menu: 2, expand: 2, cap: 1, speed: 1, table: 2 }, switchNew: true, assetReserve: 1.5, buyEverySec: 45 },
  C: { name: "직원 자동화 중심", activity: 0.8, weights: { employee: 6, menu: 2, expand: 4, cap: 3, speed: 1, table: 5 }, switchNew: true, assetReserve: 1.5 },
  D: { name: "메뉴 업그레이드 집중", activity: 0.9, weights: { employee: 1, menu: 8, expand: 2, cap: 1, speed: 0.5, table: 1 }, switchNew: true, assetReserve: 1.5 },
  E: { name: "매장 확장 집중", activity: 0.9, weights: { employee: 2, menu: 1, expand: 8, cap: 1, speed: 0.5, table: 3 }, switchNew: true, assetReserve: 1.5 },
  F: { name: "첫 매장만 집중 성장", activity: 1.0, weights: { employee: 3, menu: 3, expand: 3, cap: 2, speed: 1, table: 3 }, switchNew: false, assetReserve: 1.0 },
  G: { name: "전체 지점 균형 성장", activity: 0.85, weights: { employee: 3, menu: 3, expand: 3, cap: 2, speed: 1, table: 3 }, switchNew: true, assetReserve: 1.3, rotate: true },
};

function simulate(key) {
  const strat = STRATEGIES[key];
  const shops = { burger: freshState(THEMES[0]) };
  const unlocked = { burger: true };
  let current = "burger";
  let assetTier = -1;
  const events = { unlock: { burger: 0 }, asset: {}, star5: {}, first: {} };
  const snapshots = {};
  const totalSec = HOURS * 3600;
  let rotateTimer = 0;

  const totalMoney = () => Object.values(shops).reduce(
    (a, st) => a + Math.floor(st.money) + Math.floor(st.pendingPassive), 0);
  const openedCount = () => THEMES.filter((t) => unlocked[t.id] && shops[t.id]).length;

  function checkUnlocks(tMin) {
    for (const theme of THEMES) {
      if (unlocked[theme.id]) continue;
      const u = BALANCE.unlocks[theme.id];
      if (!u || !unlocked[u.from]) continue;
      const st = shops[u.from];
      if (st && st.expansion >= u.expansion && st.menuTier >= u.menuTier) {
        unlocked[theme.id] = true;
        events.unlock[theme.id] = tMin;
        if (!shops[theme.id]) shops[theme.id] = freshState(theme);
        if (strat.switchNew) current = theme.id;
      }
    }
  }
  function checkStars(tMin) {
    for (const theme of THEMES) {
      const st = shops[theme.id];
      if (st && !events.star5[theme.id] &&
          storeStarLevel(st, namedCount(theme)) >= 5)
        events.star5[theme.id] = tMin;
    }
  }
  function tryBuyAsset(tMin) {
    const next = assetTier + 1;
    if (next >= BALANCE.assets.length) return;
    const asset = BALANCE.assets[next];
    if (openedCount() < (asset.requiredShops || 0)) return;
    if (totalMoney() < asset.price * strat.assetReserve) return;
    /* 합산 차감: 현재 매장부터 */
    let remain = asset.price;
    const order = [current, ...Object.keys(shops).filter((id) => id !== current)];
    for (const id of order) {
      const st = shops[id];
      const fromPending = Math.min(Math.floor(st.pendingPassive), remain);
      st.pendingPassive -= fromPending; remain -= fromPending;
      const fromMoney = Math.min(Math.floor(st.money), remain);
      st.money -= fromMoney; remain -= fromMoney;
      if (remain <= 0) break;
    }
    if (remain > 0) return;
    assetTier = next;
    events.asset[asset.name] = tMin;
  }
  function buyPads(theme, st, tMin) {
    /* 해금 조건에 필요한 패드는 가중치 보너스 */
    const nextTheme = THEMES.find((t) => !unlocked[t.id] && BALANCE.unlocks[t.id]?.from === theme.id);
    const u = nextTheme ? BALANCE.unlocks[nextTheme.id] : null;
    const maxBuys = strat.buyEverySec ? 3 : 2; /* 10초당 구매 상한 (이동·결제 시간) */
    for (let guard = 0; guard < maxBuys; guard++) {
      const opts = padOptions(theme, st).filter((o) => st.money >= o.cost);
      if (!opts.length) break;
      const scored = opts.map((o) => {
        let score = (strat.weights[o.id] || 1) / Math.log10(o.cost + 10);
        if (u && o.id === "expand" && st.expansion < u.expansion) score += 2;
        if (u && o.id === "menu" && st.menuTier < u.menuTier) score += 2;
        /* 별 5개 완성 목표 */
        const star = storeStarLevel(st, namedCount(theme));
        if (star < 5) {
          if (o.id === "expand" && st.expansion < 7) score += 0.8;
          if (o.id === "menu" && st.menuTier < namedCount(theme) - 1) score += 0.8;
          if (o.id === "employee" && st.employees < 5) score += 0.5;
          if (o.id === "table" && st.unlockedCount < 10) score += 0.5;
        }
        return { o, score };
      }).sort((a, b) => b.score - a.score);
      const pick = scored[0].o;
      st.money -= pick.cost;
      pick.apply();
      st.level++;
      if (!events.first[pick.id] && theme.id === "burger") events.first[pick.id] = tMin;
      checkUnlocks(tMin);
      if (strat.switchNew && current !== theme.id) break; /* 새 지점으로 이동 */
    }
  }

  for (let t = 0; t <= totalSec; t += STEP_SEC) {
    const tMin = t / 60;
    for (const mark of [10, 30, 60, 180, 360, 720]) {
      if (Math.abs(tMin - mark) < STEP_SEC / 60 && !snapshots[mark]) {
        const cur = shops[current];
        snapshots[mark] = {
          current, opened: openedCount(),
          totalMoney: totalMoney(),
          directPerMin: Math.round(directIncomePerMin(themeById(current), cur, strat.activity)),
          autoPerMin: Math.round(THEMES.reduce((a, th) =>
            th.id === current || !shops[th.id] || !unlocked[th.id] ? a
              : a + autoIncomePerMin(th.id, shops[th.id], namedCount(th)), 0)),
          assetTier,
          stars: THEMES.map((th) => shops[th.id] ? storeStarLevel(shops[th.id], namedCount(th)) : 0),
        };
      }
    }
    /* 수입 적립 */
    const curTheme = themeById(current);
    const cur = shops[current];
    cur.money += directIncomePerMin(curTheme, cur, strat.activity) * (STEP_SEC / 60);
    for (const theme of THEMES) {
      if (theme.id === current || !shops[theme.id] || !unlocked[theme.id]) continue;
      shops[theme.id].pendingPassive +=
        autoIncomePerMin(theme.id, shops[theme.id], namedCount(theme)) * (STEP_SEC / 60);
    }
    /* 구매 */
    const buyDue = !strat.buyEverySec || t % strat.buyEverySec < STEP_SEC;
    if (buyDue) {
      buyPads(curTheme, cur, tMin);
      /* 균형 전략: 가끔 다른 매장도 직접 운영하며 키운다 */
      if (strat.rotate) {
        rotateTimer += STEP_SEC;
        if (rotateTimer >= 300) {
          rotateTimer = 0;
          const candidates = THEMES.filter((th) => unlocked[th.id] && shops[th.id]);
          const weakest = candidates.sort((a, b) =>
            storeStarLevel(shops[a.id], namedCount(a)) - storeStarLevel(shops[b.id], namedCount(b)))[0];
          if (weakest) {
            const st = shops[weakest.id];
            st.money += Math.floor(st.pendingPassive); st.pendingPassive = 0;
            current = weakest.id;
          }
        }
      }
      tryBuyAsset(tMin);
    }
    checkUnlocks(tMin);
    checkStars(tMin);
  }
  const allStar5 = THEMES.every((th) => events.star5[th.id] !== undefined)
    ? Math.max(...THEMES.map((th) => events.star5[th.id])) : null;
  return { key, name: strat.name, events, snapshots, allStar5, assetTier, finalTotal: totalMoney() };
}

/* ---- 부가 분석 ---- */
function menuPayback() {
  const rows = [];
  for (const theme of THEMES) {
    const costs = menuCostFn(theme.id, namedCount(theme));
    const tiers = [];
    for (let tier = 0; tier <= namedCount(theme) + 2; tier++) {
      const price = menuBasePrice(theme.id, tier, namedCount(theme));
      const nextPrice = menuBasePrice(theme.id, tier + 1, namedCount(theme));
      tiers.push({
        tier, price, costToNext: costs(tier),
        paybackServings: Math.round(costs(tier) / Math.max(1, nextPrice - price)),
      });
    }
    rows.push({ shop: theme.id, tiers });
  }
  return rows;
}
function efficiency() {
  /* 중반 상태(확장4·테이블8·직원4·메뉴3·레벨25 버거)에서 한계 효율 */
  const theme = THEMES[0];
  const base = { money: 0, level: 25, menuTier: 3, expansion: 4, capLv: 2, speedLv: 2, employees: 4, unlockedCount: 8, pendingPassive: 0 };
  const baseDirect = directIncomePerMin(theme, base, 1);
  const baseAuto = autoIncomePerMin(theme.id, base, namedCount(theme));
  const variants = {
    employee: { ...base, employees: 5 },
    table: { ...base, unlockedCount: 9 },
    menu: { ...base, menuTier: 4 },
    cap: { ...base, capLv: 3 },
  };
  const out = {};
  for (const [id, st] of Object.entries(variants)) {
    const cost = padOptions(theme, base).find((o) => o.id === id)?.cost;
    out[id] = {
      cost,
      directGainPerMin: Math.round(directIncomePerMin(theme, st, 1) - baseDirect),
      autoGainPerMin: Math.round((autoIncomePerMin(theme.id, st, namedCount(theme)) - baseAuto) * 10) / 10,
    };
  }
  return { baseDirectPerMin: Math.round(baseDirect), baseAutoPerMin: Math.round(baseAuto), autoRatio: Math.round((baseAuto / baseDirect) * 1000) / 10, variants: out };
}
function precisionCheck() {
  const price300 = menuBasePrice("bungeoppang", 300, 7);
  const cost300 = menuCostFn("bungeoppang", 7)(300);
  return {
    tier300Price: price300, tier300Cost: cost300,
    finite: Number.isFinite(price300) && Number.isFinite(cost300),
    belowSafeInteger: price300 < Number.MAX_SAFE_INTEGER && cost300 < Number.MAX_SAFE_INTEGER,
  };
}

const results = Object.keys(STRATEGIES).map(simulate);
const report = {
  hours: HOURS,
  strategies: results,
  menuPayback: menuPayback(),
  efficiency: efficiency(),
  precision: precisionCheck(),
};
if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const fmtT = (m) => { if (m === undefined || m === null) return "미달성"; const r = Math.round(m); return r < 60 ? `${r}분` : `${Math.floor(r / 60)}시간 ${r % 60}분`; };
  for (const r of results) {
    console.log(`\n[${r.key}] ${r.name}`);
    console.log("  첫 구매(분):", JSON.stringify(r.events.first));
    console.log("  해금:", THEMES.map((t) => `${t.name} ${fmtT(r.events.unlock[t.id])}`).join(" · "));
    console.log("  자산:", BALANCE.assets.map((a) => `${a.name} ${fmtT(r.events.asset[a.name])}`).join(" · "));
    console.log("  별5 완성:", THEMES.map((t) => `${t.name} ${fmtT(r.events.star5[t.id])}`).join(" · "), "| 전체 완성:", fmtT(r.allStar5));
    for (const mark of [10, 30, 60, 180, 360, 720]) {
      const s = r.snapshots[mark];
      if (s) console.log(`  ${mark}분: 현재 ${s.current} · 개방 ${s.opened}개 · 총금액 ${s.totalMoney.toLocaleString()} · 직접 분당 ${s.directPerMin.toLocaleString()} · 자동 분당 ${s.autoPerMin.toLocaleString()} · 별 [${s.stars.join(",")}]`);
    }
  }
  console.log("\n효율(중반 버거):", JSON.stringify(report.efficiency));
  console.log("정밀도:", JSON.stringify(report.precision));
  console.log("\n메뉴 본전 서빙 횟수 (티어별):");
  for (const row of report.menuPayback)
    console.log(" ", row.shop, row.tiers.map((t) => `${t.tier}:${t.paybackServings}`).join(" "));
}
