버거 게임 — Claude 작업 안내
이 파일을 먼저 읽고 작업을 시작하세요.
프로젝트 개요
브라우저에서 플레이하는 3D 아이들 타이쿤 게임입니다.
캐릭터를 움직여 음식을 머리 위에 쌓아 나르고, 손님에게 서빙해 돈을 벌고,
바닥 패드를 밟아 직원 고용·메뉴 업그레이드·매장 확장 등을 해금합니다.
목표를 달성하면 새 업종 가게(테마)가 열리는 지점 시스템이 핵심입니다.
기술: 순수 HTML/CSS/JavaScript + Three.js (리액트 아님, 게임 루프는 명령형)
서버 없음. 저장은 localStorage 자동저장
모바일 플레이가 기본. 수정 후 모바일 화면 확인 필수
파일 구조
index.html — 화면 뼈대, HUD, 팝업 마크업
css/style.css — 기본 레이아웃 / css/hud.css — HUD·버튼 / css/popup.css — 팝업
js/game.js — 게임 로직 (약 4,000줄)
js/data/themes.js — THEMES 배열, themeById, menuTierInfo
js/data/balance.js — roundCost, scalingCost
js/themes/shapes.js — 테마별 음식 도형 + makeCompanionDrink
lib/three.min.js — Three.js 라이브러리. 수정하지 마세요
실행: 폴더째 VS Code로 열고 Live Server로 index.html 실행 (ES 모듈이므로 file:// 직접 열기 불가).
핵심 구조
테마 시스템 — 가장 중요
THEMES 배열에 테마 객체 하나로 가게 하나가 정의됩니다.
새 업종 추가 = 객체 하나 추가가 원칙입니다.
{
  id: "donut",
  name: "도넛 가게",
  foodName: "도넛",
  stackShape: "donut",        // shapes.js makeFood/makeSideItem dispatch 키
  menuPadIcon: "donut",       // PAD_ICON_PATHS 키
  startMoney: 50,
  signTitle / signSub / posterText,
  colors: { sky, floorTones, wall, accent, uniform, ... },
  menuTiers: [ { name, short, price }, ... ],
  menuCosts: [ ... ],         // 성장률 1.75 공식의 초반 비용표
  unlock: { type:"expansion", shop:"pizza", value:4 }, // null = 기본 개방
  stackSpacing: 0.185,        // 아이템 간 쌓기 간격 (아래 참고)
  sideItem: { cupColor, lidColor, bandColor?, strawColor }  // 컴패니언 음료
}
현재 테마: 버거(기본) → 피자(버거 확장 4차) → 도넛(피자 확장 4차)
추가 예정 순서: 스시 → 라멘
스시: sideItem { 녹차 컵 }, 스시 트레이 쌓기, 네이비/우드
라멘: sideItem { 물컵 }, 그릇 쌓기
새 테마 추가 시 수정 파일
  1. js/data/themes.js        — THEMES 객체 추가 (stackSpacing, sideItem 필수)
  2. js/themes/shapes.js      — makeXxx(tier), makeXxxSide() 추가 + dispatch 1줄
  3. game.js makeBubble       — 말풍선 아이콘 케이스 추가
  4. game.js buildKitchen     — 주방 장비 케이스 추가
  5. game.js buildSideStation — 사이드 스테이션 케이스 추가
  6. game.js applyThemeUI     — carry 아이콘 on/off
  7. game.js SHOP_ICON_SVG    — 가게 목록 아이콘
  8. game.js PAD_ICON_PATHS   — 메뉴 패드 아이콘
  9. index.html + css/hud.css — carry 아이콘 span + CSS
음식 쌓기 패턴 (stackSpacing)
스택 간격은 테마마다 다르게 설정한다. 아이템 높이보다 간격이 작아야 겹쳐 보여 탑처럼 보임.
버거: stackSpacing 0.215 / 아이템 높이 ~0.42 → 겹침 0.20 (기본값)
피자: stackSpacing 0.165 / 박스 높이 ~0.185 → 딱 맞게 쌓임
도넛: stackSpacing 0.185 / 토러스 높이 ~0.22 → 겹침 0.035
  - makeStack의 setCount에서 사용: G.theme.stackSpacing || 0.215
  - 12개 초과 자동 압축: Math.max(0.09, (baseSpacing/0.215) * 2.7 / n)
  - gainFood, serveOne의 날아가는 도착 높이도 stackSpacing 사용
  - 새 테마는 아이템 높이에 맞춰 stackSpacing 값을 직접 정의할 것
곁들임 음료 패턴 (sideItem)
탑 옆에 고정으로 붙는 컴패니언 컵. 개수 무관하게 하나만. 사장+직원 모두 적용.
  - 버거: 콜라 컵 (빨강 + 흰 뚜껑 + 파란 빨대)
  - 피자: 콜라 컵 (진빨강 + 흰 뚜껑 + 초록 빨대)
  - 도넛: 커피 컵 (크림 + 라벤더 뚜껑 + 라벤더 띠 + 핑크 빨대)
  - makeCompanionDrink(sideItem) — js/themes/shapes.js 에서 생성
  - applyShopState에서 player.companionCup 교체
  - hireEmployee에서 emp.companionCup 추가
  - 쌓이는 사이드 아이템(makeSideItem)과는 별개. 도넛 사이드는 makeDonutMilk (빨대 없음)
가게별 진행 상태(레벨, 돈, 확장, 테이블, 직원, 업그레이드)는 따로 저장
플레이 중이 아닌 열린 가게는 시간당 자동 수익이 쌓임
HUD 가게 버튼에서 가게 목록을 열어 전환
패드 (업그레이드 버튼)
바닥 패드 6개: 직원 고용, 메뉴, 매장 확장, 적재량 UP, 속도 UP, 테이블 추가
배치: 서쪽 벽 3개 + 남쪽 벽 3개, 남서쪽 모서리에 이어 붙은 L자 묶음
남쪽 3개(적재량·속도·테이블)는 한 칸 뒤로 물러나 매장 확장 가는 길 확보
확장돼도 패드끼리 멀어지지 않음 (고정 좌표)
패드 중앙에 큰 SVG 아이콘, 라벨 말풍선은 제목(굵게)+설명(기본)+가격
색상 구분: 매장 확장=보라, 테이블 추가=주황
비용: scalingCost(초기비용배열, 성장률) — 성장률은 전부 1.75로 통일됨
느려지는 idle 맛을 유지하되 후반이 지나치게 느려지지 않게 맞춘 값. 바꾸지 마세요
매장 확장과 테이블 추가는 별개: 확장은 바닥만 넓히고 테이블 상한·직원 상한 증가,
테이블은 따로 하나씩 구매. 공간 부족 시 "매장 확장이 필요해요" 표시
확장 방향: 정사각형 비율 유지하며 가로·세로 함께 커짐
캐릭터와 직원
사장: 왕관 + 빨간 옷 + 발밑 링으로 구분
직원: 같은 유니폼 + 같은 모자색으로 통일 (테마별 색상)
직원도 머리 위에 쌓아서 나름. 직원 적재량 = 사장 적재량의 절반
직원은 주방에서 한도까지 채우고 손님 여러 명에게 연속 서빙, 돈도 쌓아서 수금
카메라가 사장 캐릭터를 부드럽게 따라감
메뉴와 밸런스
메뉴 티어마다 단가 약 1.5배 상승, 레벨업마다 단가 소폭 상승
버거: 버거 → 감자튀김 세트 → 치즈버거 → 더블버거 → 프리미엄 세트 → 트러플버거 → 골드버거 → 왕관버거
피자: 마르게리타 → 페퍼로니 → 콤비네이션 → 치즈폭탄 → 트러플 피자 → 골드 피자 → 왕관 피자
도넛: 글레이즈드 → 딸기 프로스팅 → 초코 → 레인보우 → 프리미엄 → 골드 → 왕관 도넛
레벨 상한 없음
저장과 랭킹
localStorage 자동저장. 다시 열면 "이어서 하기"
초기화 버튼은 저장 데이터까지 삭제 (닉네임·랭킹 기록은 유지)
랭킹 팝업 구조 (탭 2개):
  내 기록 탭: 닉네임, 칭호, 레벨/매출/서빙 등 로컬 통계
  전체 랭킹 탭: 순위 목록 (1~3위 금/은/동, 내 행 빨간 하이라이트, 내 순위 하단 고정)
    - fetchRankings() 함수 하나가 데이터 반환 (현재 가짜 배열)
    - Supabase 연결 시 fetchRankings() 내부만 교체
    - 각 행: { nickname, shops(연 가게 수), sales(누적 매출) }
    - 내 데이터는 실제 profile.totalSales, Object.keys(SHOPS).length 사용
    - 가짜→실제 전환 시 _switchRankTab("global") 호출하면 자동 갱신
랭킹 테이블 (Supabase 설계 예정): nickname, shops_count, total_sales, updated_at
로그인은 이메일 + 표시용 닉네임 방식 권장
작업 규칙
기존 저장 데이터 호환을 깨지 마세요. 저장 구조를 바꿀 때는 마이그레이션을 넣으세요.
모바일에서 먼저 확인하세요. 카메라 추적, 말풍선 겹침, 패드 동선이 자주 깨집니다.
아이콘은 이모지가 아니라 SVG 라인 아이콘으로 넣으세요.
말풍선 디자인은 통일된 스타일(크림 배경, 진한 테두리, 제목 굵게+설명 기본)을 유지하세요.
한 번에 한 가지만 바꾸고, 바꾼 뒤 게임이 실제로 돌아가는지 확인하세요.
다음 작업 순서
스시 가게, 라멘 가게 테마 추가
로그인 + 서버 저장 + 전체 랭킹 (Supabase, 마지막 단계)
저장 구조: 게임 상태 전체를 JSON 한 덩어리로 저장하는 테이블 1개
랭킹 테이블 분리 (닉네임, 연 가게 수, 누적 매출)
로그인은 이메일 + 표시용 닉네임 방식 권장
서버를 붙이기 전에 게임 구조를 먼저 확정하는 것이 원칙
