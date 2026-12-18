# HY 푸드 타이쿤 (HY Food Tycoon)

브라우저에서 플레이하는 3D 아이들 타이쿤 게임.
캐릭터를 움직여 음식을 쌓아 나르고, 손님에게 서빙해 돈을 벌고, 패드를 밟아 가게를 키워나가요.

## 플레이

VS Code + Live Server로 `index.html` 실행 (ES 모듈 사용으로 `file://` 직접 열기 불가)

## 테마 (가게)

| 순서 | 가게 | 해금 조건 |
|---|---|---|
| 1 | 버거 | 기본 개방 |
| 2 | 피자 | 버거 확장 4차 + 메뉴 3티어 |
| 3 | 도넛 | 피자 확장 4차 + 메뉴 4티어 |
| 4 | 스시 | 도넛 확장 5차 + 메뉴 4티어 |
| 5 | 라멘 | 스시 확장 5차 + 메뉴 5티어 |
| 6 | 디저트 카페 | 라멘 확장 6차 + 메뉴 5티어 |
| 7 | 아이스크림 | 디저트 확장 6차 + 메뉴 6티어 |
| 8 | 붕어빵 | 아이스크림 확장 7차 + 메뉴 6티어 |

## 파일 구조

```
index.html              화면 뼈대 + HUD + 팝업
css/
  style.css             기본 레이아웃
  hud.css               HUD, 버튼, 조이스틱
  popup.css             랭킹, 가게 목록 팝업
js/
  game.js               게임 루프 + 월드 구성 전체
  data/
    themes.js           테마 데이터 (THEMES 배열)
    balance.js          경제 밸런스 중앙 설정 (BALANCE) + 비용 계산
  themes/
    shapes.js           테마별 음식 도형 + 컴패니언 음료
tools/
  balance-simulator.mjs 경제 시뮬레이터 (Node, 전략 A~G 검증)
  save-compat-test.mjs  기존 세이브 호환 테스트 (Node)
lib/
  three.min.js          Three.js (수정 금지)
```

## 새 테마 추가 방법

1. `js/data/themes.js` — THEMES 배열에 객체 추가
2. `js/themes/shapes.js` — 도형 함수 추가 + dispatch 1줄
3. `js/game.js` — makeBubble, buildKitchen, buildSideStation, applyThemeUI, 아이콘 추가
4. `index.html` + `css/hud.css` — 운반 아이콘

## 기술

- 순수 HTML/CSS/JavaScript + Three.js
- 서버 없음, localStorage 자동저장
- ES 모듈 (`type="module"`)
