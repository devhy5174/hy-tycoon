/* ============================================================
   HY Food Tycoon 경제 밸런스 중앙 설정 (2026-12-18 재설계 1~4단계 적용)

   밸런스 숫자는 이 파일에서만 바꾼다.
   - 지점별 기본 단가 / 시작 돈 / 확장 비용 배율 / 메뉴 구매 비용표
   - 메뉴 단가 곡선(티어 배율)과 왕관 이후 무한 성장 배율
   - 패드(직원·적재량·속도·테이블·확장) 비용표와 성장률
   - 레벨 단가 보너스, 자동 수익 공식 상수
   - 자산 가격, 업그레이드 상한, 매장 완성(별) 조건

   해금 조건·자동 수익·별 시스템·자산 해금 조건·속도 MAX까지
   모두 게임 동작에 연결돼 있다. 시뮬레이터(tools/balance-simulator.mjs)도
   이 파일의 함수를 그대로 재사용한다.
   ============================================================ */

export var BALANCE = {
  /* ---- 지점별 경제 값 ----
     basePrice: 메뉴 0티어 기본 단가. 상위 티어 단가는
                menu.tierPriceMultipliers를 곱해 자동 계산된다.
     expandCostMultiplier: 매장 확장 패드 비용 배율.
                뒤 지점일수록 확장이 비싸진다 (버거 1.0 기준).
     startMoney: 새 지점을 처음 열었을 때 시작 돈.
     menuCosts: 메뉴 업그레이드 초반 비용표.
                표를 넘어서면 pads.menu.growth 배율로 계속 오른다. */
  shops: {
    burger: {
      basePrice: 10,
      expandCostMultiplier: 1.0,
      startMoney: 20,
      menuCosts: [80, 240, 900, 1900, 3900, 7800, 14900],
    },
    pizza: {
      basePrice: 16,
      expandCostMultiplier: 5.0,
      startMoney: 30,
      menuCosts: [120, 360, 1440, 3000, 6200, 12500, 23800],
    },
    donut: {
      basePrice: 21,
      expandCostMultiplier: 7.5,
      startMoney: 50,
      menuCosts: [150, 450, 1890, 3900, 8200, 16400, 31200],
    },
    sushi: {
      basePrice: 28,
      expandCostMultiplier: 9.5,
      startMoney: 70,
      menuCosts: [200, 580, 2520, 5200, 10900, 21800, 41600],
    },
    ramen: {
      basePrice: 36,
      expandCostMultiplier: 13.0,
      startMoney: 90,
      menuCosts: [260, 750, 3240, 6700, 14000, 28100, 53500],
    },
    dessert: {
      basePrice: 46,
      expandCostMultiplier: 17.5,
      startMoney: 110,
      menuCosts: [320, 920, 4140, 8600, 17900, 35900, 68300],
    },
    icecream: {
      basePrice: 58,
      expandCostMultiplier: 23.0,
      startMoney: 130,
      menuCosts: [390, 1120, 5220, 10800, 22600, 45300, 86100],
    },
    bungeoppang: {
      basePrice: 75,
      expandCostMultiplier: 28.5,
      startMoney: 150,
      menuCosts: [470, 1350, 6750, 14000, 29300, 58500, 111400],
    },
  },

  /* ---- 메뉴 단가 곡선 ----
     tierPriceMultipliers: 이름 있는 메뉴 티어별 단가 배율 (기본 단가 기준).
       티어마다 약 1.5배씩 오르는 기존 곡선을 그대로 유지한 값이다.
       버거는 티어가 8개(0~7), 나머지 지점은 7개(0~6)라서
       버거만 마지막 배율(18.6)까지 쓴다.
     infinitePriceGrowth: 왕관 메뉴 이후 무한 티어 단가 성장률 1.20.
     infiniteCostGrowth: 왕관 이후 메뉴 구매 비용 성장률 1.42.
       이름 있는 메뉴 비용표 마지막 값에서 이어져 급증·급락이 없다. */
  menu: {
    tierPriceMultipliers: [1, 1.6, 2.4, 3.6, 5.4, 8.2, 12.4, 18.6],
    infinitePriceGrowth: 1.2,
    infiniteCostGrowth: 1.42,
  },

  /* ---- 지점 해금 조건 ----
     앞 지점 확장 단계 + 메뉴 티어를 모두 달성해야 열린다.
     한 번 열린 지점은 unlockedShops에 기록돼 다시 잠기지 않는다. */
  unlocks: {
    pizza: { from: "burger", expansion: 4, menuTier: 3 },
    donut: { from: "pizza", expansion: 4, menuTier: 4 },
    sushi: { from: "donut", expansion: 5, menuTier: 4 },
    ramen: { from: "sushi", expansion: 5, menuTier: 5 },
    dessert: { from: "ramen", expansion: 6, menuTier: 5 },
    icecream: { from: "dessert", expansion: 6, menuTier: 6 },
    bungeoppang: { from: "icecream", expansion: 7, menuTier: 6 },
  },

  /* ---- 레벨 단가 보너스 ----
     실제 판매 단가 = 기본 단가
       + floor((레벨 - 1) × max(minPerLevel, 기본 단가 × rate)) */
  levelBonus: {
    rate: 0.015,
    minPerLevel: 1,
  },

  /* ---- 패드 비용 ----
     baseCosts: 초반 비용표. 표를 넘어서면 growth 배율로 무한히 오른다.
     메뉴 패드 비용표는 지점마다 달라서 shops[].menuCosts에 있다.
     확장 패드는 baseCosts에 지점별 expandCostMultiplier를 곱한다.
     초반 비용표 앞부분은 유지하고, 직원·테이블·확장은 후반 항목과
     성장률을 낮춰 스시 지점 이후 비용이 갑자기 치솟지 않게 했다. */
  pads: {
    employee: { baseCosts: [50, 150, 350, 700, 1200, 2000], growth: 1.65 },
    menu: { growth: 1.42 },
    expand: { baseCosts: [200, 600, 1600, 3300, 6800], growth: 1.75 },
    cap: { baseCosts: [50, 130, 300, 650, 1400, 3000], growth: 2.0 },
    speed: { baseCosts: [60, 150, 330, 700, 1500, 3200], growth: 2.0 },
    table: { baseCosts: [40, 110, 240, 480, 950, 1600, 2700], growth: 1.65 },
  },

  /* ---- 자동 수익 (플레이 중에만 적립, 오프라인 없음) ----
     분당 자동 서빙 수 = min(직원수 × perEmployeePerMin,
                             테이블수 × perTablePerMinCap)
     시간당 자동 수익 = 실제 판매 단가 × 분당 자동 서빙 수 × 60
                         × (1 + 매장 별 보너스)
     직원 0명이면 0. 직접 플레이 중인 매장에는 지급하지 않는다. */
  autoIncome: {
    perEmployeePerMin: 1.5,
    perTablePerMinCap: 1.2,
    offline: false,
  },

  /* ---- 자산 (자기만족·자랑용, 능력치 보너스 없음) ----
     requiredShops: 구매에 필요한 개방 지점 수 (자전거·경차는 제한 없음). */
  assets: [
    { name: "자전거", price: 1000, requiredShops: 0 },
    { name: "경차", price: 10000, requiredShops: 0 },
    { name: "외제차", price: 200000, requiredShops: 2 },
    { name: "스포츠카", price: 400000, requiredShops: 3 },
    { name: "요트", price: 800000, requiredShops: 5 },
    { name: "경비행기", price: 3000000, requiredShops: 7 },
    { name: "건물주", price: 10000000, requiredShops: 8 },
  ],

  /* ---- 업그레이드 상한 ----
     직원 최대 = employeeBase + 확장 단계 × employeePerExpansion
     테이블 최대 = tableBase + 확장 단계 × tablePerExpansion
     speedMax: 속도 업그레이드 최대 단계. MAX에서는 패드에 표시되고
       돈이 차감되지 않는다. 저장 데이터도 이 상한으로 맞춘다. */
  upgradeCaps: {
    employeeBase: 3,
    employeePerExpansion: 1,
    tableBase: 4,
    tablePerExpansion: 2,
    speedMax: 10,
  },

  /* ---- 매장 완성(별 5개) 조건 ----
     이전 단계 조건을 모두 충족해야 다음 별을 얻는다.
     autoIncomeBonus는 최고 달성 단계 기준 보너스(중복 누적 없음).
     crownMenu는 그 지점의 마지막 이름 있는 메뉴(왕관) 달성이다. */
  storeStars: [
    { star: 1, expansion: 1, autoIncomeBonus: 0 },
    { star: 2, employees: 3, autoIncomeBonus: 0.1 },
    { star: 3, expansion: 4, menuTier: 3, autoIncomeBonus: 0.15 },
    { star: 4, tables: 10, employees: 5, autoIncomeBonus: 0.25 },
    { star: 5, crownMenu: true, expansion: 7, autoIncomeBonus: 0.5 },
  ],

  /* ---- 배달 주문 (사장님만 처리하는 보너스 이벤트) ----
     requiredExpansion: 이 지점 매장 확장이 이 단계 이상이어야 등장한다.
     firstDelaySec: 조건을 채운 뒤 첫 배달까지의 대기 (기능 발견용으로 짧게).
     intervalSec: 배달원이 떠난 뒤 다음 배달까지의 간격 (약 30초마다
       자주 오되, 주문량과 보상 배율을 낮춰 전체 수익이 과하게 늘지 않게).
     timeLimitSec: 멈춘 뒤 음식을 다 건네야 하는 제한 시간.
       시간이 지나면 배달원은 그냥 떠나고 페널티는 없다.
     rewardMultiplier: 보상 = 실제 판매 단가 × 주문 개수 × 이 배율.
     orderCapRatioMin/Max: 주문 개수 비율 범위 (사장님 적재량 기준).
       주문 개수는 적재량의 이 범위 안에서 정해져 적재량을
       넘지 않으므로 한 번에 다 나를 수 있고, 부분 전달도 가능하다.
     minOrder: 주문 개수 최소값 (적재량이 작아도 이만큼은 주문한다). */
  /* ---- 스타일 상점 (마스코트 옷, 자기만족·자랑용) ----
     테마 8종 마스코트 옷 가격을 하나로 통일한다.
     좀 모아야 살 수 있는 자랑템.
     구매하면 바로 입혀지고, 마이페이지에서 입고 벗을 수 있다.
     돈은 자산과 같은 전체 금액(모든 지점 합산)에서 차감한다. */
  styles: {
    costumePrice: 50000,
  },

  /* ---- 장식 상점 (시즌 장식 세트, 자기만족용) ----
     크리스마스 장식 세트: 반짝이는 트리 + 테이블 가랜드·촛불 +
     빈 벽 리스 + 벽/지붕 전구 줄 + 캐롤 배경음악.
     매장은 그대로 두고 아이템만 붙는다.
     구매하면 바로 적용되고, 마이페이지 장식 탭에서 켜고 끌 수 있다.
     돈은 자산·마스코트 옷과 같은 전체 금액에서 차감한다. */
  decorations: {
    christmasPrice: 200000,
  },

  delivery: {
    requiredExpansion: 1,
    firstDelaySec: { min: 20, max: 30 },
    intervalSec: { min: 25, max: 35 },
    timeLimitSec: 45,
    rewardMultiplier: 1.1,
    orderCapRatioMin: 0.25,
    orderCapRatioMax: 0.4,
    minOrder: 2,
  },
};

/* 지점 경제 값 조회. 없는 id면 버거 값으로 폴백한다. */
export function shopBalance(shopId) {
  return BALANCE.shops[shopId] || BALANCE.shops.burger;
}

/* 메뉴 기본 단가 (레벨 보너스 제외).
   namedTierCount: 그 지점의 이름 있는 메뉴 개수 (버거 8, 나머지 7).
   왕관 이후 티어는 마지막 이름 있는 메뉴 단가에
   infinitePriceGrowth를 거듭제곱해 이어진다. */
export function menuBasePrice(shopId, tier, namedTierCount) {
  var shop = shopBalance(shopId);
  var mult = BALANCE.menu.tierPriceMultipliers;
  if (tier < namedTierCount) {
    return Math.round(shop.basePrice * mult[tier]);
  }
  var lastPrice = Math.round(shop.basePrice * mult[namedTierCount - 1]);
  var over = tier - (namedTierCount - 1);
  return Math.round(lastPrice * Math.pow(BALANCE.menu.infinitePriceGrowth, over));
}

/* 비용 반올림: 금액 구간마다 보기 좋은 단위로 맞춘다 */
export function roundCost(v) {
  if (v < 100) return Math.round(v / 5) * 5;
  if (v < 1000) return Math.round(v / 10) * 10;
  if (v < 10000) return Math.round(v / 50) * 50;
  return Math.round(v / 100) * 100;
}

/* 초반 비용표 이후로는 성장률 공식으로 무한히 이어진다 */
export function scalingCost(baseCosts, growth) {
  return function (level) {
    if (level < baseCosts.length) return baseCosts[level];
    var last = baseCosts[baseCosts.length - 1];
    return roundCost(last * Math.pow(growth, level - baseCosts.length + 1));
  };
}

/* 일반 패드(직원·적재량·속도·테이블) 비용 함수 */
export function padCostFn(padId) {
  var pad = BALANCE.pads[padId];
  return scalingCost(pad.baseCosts, pad.growth);
}

/* 메뉴 업그레이드 패드 비용 함수 (지점별 비용표 사용).
   구매 인덱스 level은 현재 메뉴 티어와 같다 (level 티어에서 다음 티어로).
   이름 있는 메뉴까지는 비용표를 쓰고, 왕관 이후는 비용표 마지막 값에서
   infiniteCostGrowth(1.42)로 이어진다. 버거는 이름 메뉴가 8개라 비용표
   7개가 왕관 구매까지, 나머지는 7개 중 마지막 값이 왕관 다음 구매의
   기준값이 돼 연결 지점에서 비용이 떨어지거나 급증하지 않는다. */
export function menuCostFn(shopId, namedTierCount) {
  var costs = shopBalance(shopId).menuCosts;
  var named = namedTierCount || 7;
  return function (level) {
    if (level < costs.length) return costs[level];
    var anchorLevel = costs.length - 1;
    var over = level - anchorLevel;
    return roundCost(
      costs[anchorLevel] * Math.pow(BALANCE.menu.infiniteCostGrowth, over),
    );
  };
}

/* 매장 확장 패드 비용 함수 (지점별 확장 비용 배율 적용) */
export function expandCostFn(shopId) {
  var base = scalingCost(BALANCE.pads.expand.baseCosts, BALANCE.pads.expand.growth);
  var multiplier = shopBalance(shopId).expandCostMultiplier;
  return function (level) {
    return roundCost(base(level) * multiplier);
  };
}

/* ---- 순수 경제 계산 (게임·시뮬레이터 공용) ----
   state 형태: { level, menuTier, expansion, employees, unlockedCount }
   employees/unlockedCount는 개수 숫자다. */

/* 실제 판매 단가 (기본 단가 + 레벨 보너스) */
export function shopPriceFor(shopId, state, namedTierCount) {
  var base = menuBasePrice(shopId, state.menuTier, namedTierCount);
  return (
    base +
    Math.floor(
      (state.level - 1) *
        Math.max(BALANCE.levelBonus.minPerLevel, base * BALANCE.levelBonus.rate),
    )
  );
}

/* 매장 별 단계 (0~5). 이전 단계 조건을 모두 충족해야 다음 별. */
export function storeStarLevel(state, namedTierCount) {
  var crownTier = (namedTierCount || 7) - 1;
  var checks = [
    state.expansion >= BALANCE.storeStars[0].expansion,
    state.employees >= BALANCE.storeStars[1].employees,
    state.expansion >= BALANCE.storeStars[2].expansion &&
      state.menuTier >= BALANCE.storeStars[2].menuTier,
    state.unlockedCount >= BALANCE.storeStars[3].tables &&
      state.employees >= BALANCE.storeStars[3].employees,
    state.menuTier >= crownTier &&
      state.expansion >= BALANCE.storeStars[4].expansion,
  ];
  var star = 0;
  for (var i = 0; i < checks.length; i++) {
    if (!checks[i]) break;
    star = i + 1;
  }
  return star;
}

/* 최고 별 단계 기준 자동 수익 보너스 (중복 누적 없음) */
export function starAutoBonus(star) {
  if (!star || star < 1) return 0;
  return BALANCE.storeStars[Math.min(star, 5) - 1].autoIncomeBonus;
}

/* 분당 자동 서빙 수. 직원 0명이면 0. */
export function autoServingsPerMin(state) {
  if (!state || !state.employees) return 0;
  return Math.min(
    state.employees * BALANCE.autoIncome.perEmployeePerMin,
    state.unlockedCount * BALANCE.autoIncome.perTablePerMinCap,
  );
}

/* 분당 자동 수익 (별 보너스 포함, 소수 유지 — 적립은 누적 후 내림) */
export function autoIncomePerMin(shopId, state, namedTierCount) {
  if (!state) return 0;
  var servings = autoServingsPerMin(state);
  if (servings <= 0) return 0;
  var bonus = starAutoBonus(storeStarLevel(state, namedTierCount));
  return shopPriceFor(shopId, state, namedTierCount) * servings * (1 + bonus);
}

export function autoIncomePerHour(shopId, state, namedTierCount) {
  return autoIncomePerMin(shopId, state, namedTierCount) * 60;
}

/* ---- 배달 주문 순수 계산 (게임·단위 테스트 공용) ----
   rand는 0 이상 1 미만 난수 (테스트에서 고정값을 넣을 수 있게 분리). */

/* 다음 배달까지 대기 시간(초). first=true면 첫 등장용 짧은 간격. */
export function deliveryDelaySec(first, rand) {
  var range = first
    ? BALANCE.delivery.firstDelaySec
    : BALANCE.delivery.intervalSec;
  var r = typeof rand === "number" ? rand : Math.random();
  return range.min + r * (range.max - range.min);
}

/* 주문 개수: 사장님 적재량의 orderCapRatioMin~Max 사이, 최소 minOrder.
   적재량을 넘지 않아 한 번에 다 나를 수 있다. */
export function deliveryOrderCount(carryCap, rand) {
  var cap = Math.max(1, Math.floor(carryCap) || 1);
  var r = typeof rand === "number" ? rand : Math.random();
  var ratio =
    BALANCE.delivery.orderCapRatioMin +
    r * (BALANCE.delivery.orderCapRatioMax - BALANCE.delivery.orderCapRatioMin);
  var n = Math.ceil(cap * ratio);
  return Math.max(Math.min(BALANCE.delivery.minOrder, cap), Math.min(cap, n));
}

/* 배달 보상 총액: 실제 판매 단가 × 개수 × 보상 배율 (반올림). */
export function deliveryReward(price, count) {
  return Math.round(price * count * BALANCE.delivery.rewardMultiplier);
}
