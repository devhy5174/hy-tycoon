HY Food Tycoon — Claude 작업 안내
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
js/data/store.js — 데이터 계층(DataStore): 저장·랭킹·계정 접근을 한 곳에 모음
js/data/supabase-config.js — Supabase URL/anon key 빈칸 (아직 import 안 함, 연결 준비 틀)
.env.example — 필요한 환경변수 목록 메모 (값 비어 있음, 브라우저는 .env를 못 읽음)
docs/supabase-setup.md — Supabase 현재 상태·연결 체크리스트·테이블/RLS SQL 전문
js/data/balance.js — 경제 밸런스 중앙 설정 (BALANCE) + 비용 계산 함수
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
  signTitle / signSub / posterText / posterSlogan / posterSub,
  colors: { sky, floorTones, wall, accent, uniform, ... },
  menuTiers: [ { name, short }, ... ],  // 단가는 balance.js 곡선으로 계산
  unlock: { type:"expansion", shop:"pizza", value:4 }, // null = 기본 개방
  stackSpacing: 0.185,        // 아이템 간 쌓기 간격 (아래 참고)
  sideItem: { cupColor, lidColor, bandColor?, strawColor }  // 컴패니언 음료
}
현재 테마: 버거(기본 개방) → 피자(버거 확장4+메뉴3) → 도넛(피자 확장4+메뉴4)
  → 스시(도넛 확장5+메뉴4) → 라멘(스시 확장5+메뉴5) → 디저트(라멘 확장6+메뉴5)
  → 아이스크림(디저트 확장6+메뉴6) → 붕어빵(아이스크림 확장7+메뉴6)
아이스크림: 민트+크림, 콘 위 스쿱 쌓기(무지개=3스쿱), 곁들임 밀크셰이크,
  직원 민트 유니폼+체리 얹은 스쿱 모자, stackSpacing 0.32
붕어빵: 앰버+딥틸, 종이봉투에 담긴 붕어빵 쌓기, 등에 티어별 크림
  (팥 버건디/슈크림 아이보리/초코 갈색/치즈 오렌지/피자 레드/골드 금빛/
  왕관 딸기 핑크) 흘러내림+뿌링클 양면, 곁들임 유자차,
  직원 앰버 줄무늬+딥틸 앞치마+붕어빵 모자, stackSpacing 0.26
해금 규칙(2026-12-18 재설계 2단계): 앞 지점 확장+메뉴 티어 조건.
  한 번 정상 해금한 지점은 저장 데이터 unlockedShops에 기록돼 다시 잠기지 않는다.
  옛 저장분은 예전 규칙(확장 4차)으로 연 지점을 마이그레이션으로 유지하고,
  DEV 임시 해제로만 들어간 지점은 기록하지 않아 잠긴 채 데이터만 보존된다.
  잠긴 지점은 가게 목록에 달성도(확장 n/m · 메뉴 n/m)와 부족한 조건 표시.
  잠긴 가게는 자동 수익도 쌓이지 않음. 저장된 현재 가게가 잠겨 있으면 버거에서 시작.
지점 임시 해제는 기본 꺼짐(2026-12-18 밸런스 재설계 1단계).
  개발 환경(localhost/file://)에서 ?devUnlock=1 을 붙였을 때만 전 지점이
  열리고, 배포 주소에서는 동작하지 않는다. 원래 해금 조건 데이터와
  isThemeUnlocked 판정 로직은 그대로 있다.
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
  - 사장은 머리 위, 직원은 앞쪽 쟁반 위에 쌓는다 (makeStack opts.tray)
    쟁반 탑은 8개부터 간격 압축, 음식 크기 0.9배, 흔들림 작게
  - 12개 초과 자동 압축(사장): Math.max(0.09, (baseSpacing/0.215) * 2.7 / n)
  - gainFood, serveOne의 날아가는 도착/출발점은 stack.anchorWorld(idx) 사용
    (쟁반은 바라보는 방향까지 반영)
  - 새 테마는 아이템 높이에 맞춰 stackSpacing 값을 직접 정의할 것
곁들임 음료 패턴 (sideItem)
고정으로 붙는 컴패니언 컵. 개수 무관하게 하나만. 사장+직원 모두 적용.
사장은 머리 위 탑 옆, 직원은 쟁반 뒤쪽 모서리 위에 올려둔다.
  - 버거: 콜라 컵 (빨강 + 흰 뚜껑 + 파란 빨대)
  - 피자: 콜라 컵 (진빨강 + 흰 뚜껑 + 초록 빨대)
  - 도넛: 커피 컵 (크림 + 라벤더 뚜껑 + 라벤더 띠 + 핑크 빨대)
  - makeCompanionDrink(sideItem) — js/themes/shapes.js 에서 생성
  - applyShopState에서 player.companionCup 교체
  - hireEmployee에서 emp.companionCup 추가
  - 쌓이는 사이드 아이템(makeSideItem)과는 별개. 도넛 사이드는 makeDonutMilk (빨대 없음)
가게별 진행 상태(레벨, 돈, 확장, 테이블, 직원, 업그레이드)는 따로 저장
플레이 중이 아닌 열린 가게는 자동 수익이 쌓임: 분당 자동 서빙 수 =
  min(직원×1.5, 테이블×1.2), 분당 수익 = 단가 × 서빙 수 × (1+별 보너스).
  직원 0명이면 0, 현재 매장 중복 지급 없음. 적립은 물리 dt와 분리된
  실제 경과 시간 기준(저사양 손실 방지), 백그라운드 시간 제외.
  가게 목록에 별 단계·예상 분당 자동 수익·누적 금액 표시.
오프라인 수익 없음: 게임을 꺼두거나 백그라운드로 보내도 자리 비운 시간만큼
돈이 지급되지 않음. 다른 지점 자동 수익은 플레이 중에만 쌓임.
백그라운드 전환·페이지 종료 시에는 저장만 함.
HUD 가게 버튼에서 가게 목록을 열어 전환
패드 (업그레이드 버튼)
바닥 패드 6개: 직원 고용, 메뉴, 매장 확장, 적재량 UP, 속도 UP, 테이블 추가
배치: 서쪽 벽 3개 + 남쪽 벽 3개, 남서쪽 모서리에 이어 붙은 L자 묶음
남쪽 3개(적재량·속도·테이블)는 한 칸 뒤로 물러나 매장 확장 가는 길 확보
확장돼도 패드끼리 멀어지지 않음 (고정 좌표)
패드 중앙에 큰 SVG 아이콘, 라벨 말풍선은 제목(굵게)+설명(기본)+가격
색상 구분: 매장 확장=보라, 테이블 추가=주황
비용: js/data/balance.js의 BALANCE에서 중앙 관리 (패드 비용표·성장률 2.0,
지점별 기본 단가·확장 비용 배율·메뉴 비용표·자산 가격·해금·별 조건 등).
밸런스 숫자는 balance.js에서만 바꿀 것. 확장 비용은 지점별 배율
(버거 1.0 → 붕어빵 44.0)이 곱해진다. 속도 패드는 10단계 MAX 표시·차감 없음.
매장 확장과 테이블 추가는 별개: 확장은 바닥만 넓히고 테이블 상한·직원 상한 증가,
테이블은 따로 하나씩 구매. 공간 부족 시 "매장 확장이 필요해요" 표시
확장 방향: 정사각형 비율 유지하며 가로·세로 함께 커짐
주방 뒤쪽 알코브: 요리사가 카운터와 벽 사이에 끼지 않게 주방·사이드
  스테이션 뒤 바닥만 북쪽으로 한 줄(0.75) 넓히고 그 구간 뒤쪽 벽을
  뒤로 물렸다(KITCHEN_ALCOVE_* 상수, buildEnvironment). 홀·테이블·
  패드 좌표와 확장 방향은 그대로. 간판·선반·요리사·크리스마스
  전구 줄/리스는 알코브 벽 기준으로 배치한다.
캐릭터와 직원
디자인: 둥글고 통통한 몸매, 큰 머리, 점 눈, 볼터치, 짧은 팔 (makeCharacter role 옵션)
사장(일할 때): 남색 배색 흰 티셔츠 + HY TYCOON 로고 + 빨간 허리 앞치마, 발밑 링 + 금별
  시작 화면에서 여자/남자 선택 (profile.ownerGender 저장, 기존 세이브 기본 여자)
  여자 = 귀 뒤에서 어깨를 넘어 가슴 앞으로 내려오는 양갈래 땋은 머리, 남자 = 짧은 머리
직원: 흰 줄무늬 반팔 셔츠 + 가슴 포켓 음식 아이콘 + 허리 앞치마 리본 (공통 디자인)
  색만 테마별 (STAFF_STYLE: 버거 레드, 피자 초록, 도넛 라벤더, 스시 네이비,
  라멘 차콜 줄무늬+레드 앞치마, 디저트 로즈 핑크)
  헤어·장식(음식 모형 나열 페이지와 동일): 도넛=옆머리+기울인 딸기 도넛 모자(딸기 프로스팅·스프링클·딸기 한 알),
  스시=흰 머리띠(하치마키, 분홍 emblem·뒤 매듭), 라멘=빨간 머리띠(흰 emblem·뒤 매듭),
  디저트=옆머리+로즈핑크 리본, 아이스크림=옆머리+체리 얹은 민트 스쿱 모자,
  붕어빵=크림+뿌링클 얹힌 붕어빵 모자. 버거·피자는 기존 캡 유지.
  앞치마 앞면에도 테마 음식 아이콘 배지(흰색)가 붙는다
직원은 양팔로 쟁반을 받쳐 들고 쟁반 위에 쌓아서 나름 (holdTray 팔 자세 고정,
  걸을 때만 살짝 들썩임). 사장만 머리 위에 쌓음. 직원 적재량 = 사장 적재량의 절반
직원은 주방에서 한도까지 채우고 손님 여러 명에게 연속 서빙, 돈도 쌓아서 수금
손님 기다림 말풍선: 앉은 뒤(또는 마지막 서빙 뒤) 8초 이상 못 받으면
  곤란하고 화난 이모티콘 표정만(😤🙄😑💢⏳) 크게 2.5초 ↔ 주문 말풍선 3초 번갈아 표시. 순수 연출, 인내심
  페널티 없음. 서빙되면 즉시 주문 말풍선으로 돌아가고 타이머 리셋
배달 주문: 매장 확장 1차 이상 지점에 배달원이 서쪽 벽 남쪽 배달 출입구로
  스쿠터 타고 들어와 패드 왼쪽 빈 공간(남쪽 패드 행 아래, DELIVERY_STOP
  x=-4.95 z=7.85)에 멈춤. 출입구 간판·매트도 같은 z의 서쪽 벽에 있고,
  확장 전에는 그 자리에 벽이 없어 숨겼다가 1차 확장 애니메이션 막바지에
  나타남(setStoreSize). 확장 단계가 늘어도 패드 묶음 기준이라 위치 고정.
  남녀 랜덤(여자=핑크 헬멧+포니테일+
  스카프, 남자=민트 헬멧+동그란 안경, 둘 다 민트 스쿠터+배달 박스 양쪽 왕관
  HY TYCOON 로고, 헬멧 귀 덮개+캡 챙, 하얀 줄 없음 — 음식 모형 나열 최종본과 동일).
  주문 개수는 사장 적재량의 60~100%(최소 3), 사장만 부분 전달 가능(알바생 무관),
  제한 시간 45초, 보상 단가×개수×1.5배가 돈 더미로 떨어져 수집. 시간 초과 시
  페널티 없이 퇴장. 간격 첫 등장 30~50초, 이후 90~150초. 숫자는
  balance.js BALANCE.delivery에서 관리. 말풍선은 손님 주문과 동일 스타일+
  "배달" 배지+남은 시간 게이지, 기다림 표정도 동일 규칙. 팝업 열림 시 타이머 정지.
  도착 토스트는 "배달원 도착했어요!". 기다리는 배달원이 화면 밖에 있으면
  왼쪽 중앙 높이쯤(화면 높이 38~62%)에 방향 배지가 배달원 높이를 따라
  움직이며 실제 위치를 가리키고, 화면 안에 들어오거나 팝업이 열리면 숨음
카메라가 사장 캐릭터를 부드럽게 따라감
카메라 줌: 모바일 핀치(두 손가락)/PC 휠로 기본 시야의 0.6~2.2배, 더블 탭하면
  기본으로 복귀. 확장 줌아웃 위에 배율로 곱해지며(userZoom), 팝업이 열려 있으면 무시.
  한 손가락은 조이스틱 이동, 줌 중에는 조이스틱 입력 무시
배경음악: 파일 없이 WebAudio 코드로 생성. 기본 곡은 A 상큼 카페(104BPM,
  우쿨렐레 아르페지오+셰이커)와 B 통통 팝(112BPM, 피아노 스탭+킥/스냅)이며
  테마별 변주로 재생 (THEME_MUSIC: 버거=A, 피자=B, 도넛=A 달콤 변주 100BPM,
  스시=A 차분한 변주 88BPM·타악기 약하게, 라멘=B 빠른 변주 120BPM,
  디저트=A 반짝이는 변주 108BPM, 아이스크림=A 밝은 변주 112BPM·반짝이,
  붕어빵=A 따뜻한 변주 96BPM). 지점 전환 시 약 1.2초 크로스페이드
  (setMusicTheme). 로우패스+컴프레서+낮은 볼륨으로 고음 자극 억제.
  크리스마스 장식 적용 중에는 지점 곡 대신 B 버전 "포근한 크리스마스" 캐롤 합성곡(F-Dm-Bb-C 8마디·108BPM·썰매 방울·글로켄슈필)
  (THEME_MUSIC.christmas, DECORATION_THEMES.christmas.musicTheme)으로
  크로스페이드되고, 해제하면 원래 지점 곡으로 복귀한다
  (effectiveMusicThemeId/setMusicTheme, 음악 토글 꺼짐이면 시작 안 함).
  HUD 음표 버튼으로 켜고 끄며 효과음(스피커 버튼)과 별개로
  profile.musicOn/profile.sfxOn에 저장. 백그라운드에서는 멈춤
게임 설명 팝업(#tutorialOverlay): 처음 시작 버튼을 누르면 한 번 뜨고
  profile.tutorialSeen에 저장되어 다시 뜨지 않는다. 설명을 닫으면 게임 시작.
  설정의 "게임 설명 다시 보기"(#setTutorialBtn)로 언제든 다시 볼 수 있으며
  닫으면 설정 팝업으로 돌아간다. 항목은 움직이기·음식 받기·서빙·돈 모으기·
  패드·지점 해금(확장 4차)·자산 자랑·배달 주문·줌 9가지, 아이콘+한 줄 설명.
설정 팝업: 오른쪽 아래 톱니 버튼(#settingsBtn) → 설정 팝업(#settingsOverlay).
  항목은 계정(게스트 표시 + 이메일 연동하기 버튼), 게임 설명 다시 보기, 배경음악/효과음 토글(HUD 버튼과 같은 profile.musicOn/sfxOn 공유,
  setMusicOn/setSfxOn 공통 로직), 진동 토글(profile.vibrateOn, 기본 켜짐,
  사장님 서빙·해금 시 navigator.vibrate 짧게, 미지원 기기는 무시),
  그림자 토글(profile.shadowOn, 기본 켜짐, "버벅거리면 꺼보세요" 안내 —
  끄면 메인 렌더러 shadowMap.enabled와 sun.castShadow를 끄고 장면 재질
  needsUpdate로 재컴파일, 켜면 복원. loadProfile 직후 applyShadowSetting으로
  저장값 반영),
  닉네임 변경(설정에서만, 주 1회 제한 — profile.nicknameChangedAt에 마지막
  변경 시각 저장, 다음 변경 가능 날짜를 설정에 표시. 처음 설정은 제한 없음.
  전체 랭킹에 있는 이름은 중복으로 차단하고 "이미 사용 중인 닉네임이에요"
  안내. 중복 검사는 DataStore.checkNicknameAvailable이 맡아 서버 연결 시
  그 안쪽만 서버 검사로 교체. 시작 화면 닉네임 입력에도 중복 검사 적용),
  데이터 초기화(기존 초기화 확인 팝업 연동),
  개인정보처리방침·이용약관 버튼(누르면 같은 팝업 안에서 문서 전문이
  스크롤로 보이고 "설정으로 돌아가기"로 목록 복귀, ESC도 목록 복귀 먼저.
  전문은 index.html의 #privacyDoc/#termsDoc에 있고, 시행일·문의 이메일은
  "추후 공지", 보호책임자는 "HY STUDIO 운영자", 위탁 업체는 "클라우드
  서비스 제공업체"로 표시 중 — 실제 방침 페이지 URL이 생기면 버튼 동작을
  그 주소 열기로 교체하고 빈칸 표시도 실제 값으로 갱신할 것),
  버전 1.0.0, 제작 HY STUDIO 표기.
  목록/문서 영역만 스크롤되고 제목·닫기(또는 돌아가기) 버튼은 고정
메뉴와 밸런스
메뉴 티어마다 단가 약 1.5배 상승, 왕관 이후 단가 1.20배/비용 1.55배.
레벨 보너스: 레벨마다 기본 단가의 1.5%(최소 1).
지점 기본 단가: 버거 10, 피자 16, 도넛 21, 스시 28, 라멘 36, 디저트 46,
아이스크림 58, 붕어빵 75. 상위 티어 단가는 tierPriceMultipliers로 계산.
매장 별 5개: 1성 확장1, 2성 직원3+, 3성 확장4+메뉴3, 4성 테이블10+직원5+,
5성 왕관+확장7 (순차 충족). 자동 수익 보너스 +0/+10/+15/+25/+50%(중복 없음).
5성은 황금 간판+왕관+축하 연출, 가게 목록에 별 표시.
자산 해금 조건: 외제차 2호점, 스포츠카 3호점, 요트 5호점, 경비행기 7호점,
건물주 8호점 개방. 달성률·조건을 랭킹/상점에 표시, 보너스 없음.
칭호는 레벨 칭호와 프랜차이즈 직함을 함께 표시한다.
밸런스 검증: node tools/balance-simulator.mjs (전략 A~G),
세이브 호환: node tools/save-compat-test.mjs,
개발 측정: 로컬 주소에 ?devMetrics=1 (분당 서빙·수집·대기·회전율·구매 간격).
버거: 버거 → 감자튀김 세트 → 치즈버거 → 더블버거 → 프리미엄 세트 → 트러플버거 → 골드버거 → 왕관버거
피자: 마르게리타 → 페퍼로니 → 콤비네이션 → 치즈폭탄 → 트러플 피자 → 골드 피자 → 왕관 피자
도넛: 글레이즈드 → 딸기 프로스팅 → 초코 → 레인보우 → 프리미엄 → 골드 → 왕관 도넛
아이스크림: 바닐라 → 딸기 → 초코 → 민트초코 → 무지개(3스쿱) → 골드 → 왕관 콘
붕어빵: 팥 → 슈크림 → 초코 → 치즈 → 피자 → 골드 → 왕관 붕어빵
레벨 상한 없음
저장과 랭킹
데이터 계층: 저장·랭킹·계정 접근은 전부 js/data/store.js의 DataStore를 거친다.
  game.js는 localStorage를 직접 만지지 않는다 (검증·마이그레이션만 game.js 담당).
  지금 구현은 localStorage + 가짜 랭킹이며, 실제 데이터베이스는 아직 연결 안 함.
  Supabase 연결 시 교체할 곳은 store.js 안쪽뿐이다:
    getAccountState → supabase.auth.getSession()
    requestEmailLink → supabase.auth.signInWithOtp({ email }) (인증 메일 발송)
    loadProfileData/saveProfileData → profiles 테이블 한 줄 조회/업서트
    loadSaveRaw/saveSaveData/clearSaveData → saves 테이블 JSON 한 덩어리 조회/업서트/삭제
    fetchRankings → rankings 테이블 조회 (sales 내림차순)
    checkNicknameAvailable → profiles 닉네임 중복 조회 (정규화 기준 unique)
  서버 호출은 비동기라 그때는 store.js 함수를 async로 바꾸고 호출부에 await를 붙인다.
Supabase 준비 상태 (2026-12-18, 실제 연결 전 — 틀만 마련):
  .env.example(값 비어 있음, .env는 .gitignore 등록)과
  js/data/supabase-config.js(URL/anon key 빈칸, 아직 import 안 해 게임 동작 무영향),
  docs/supabase-setup.md(현재 상태·연결 순서 체크리스트·profiles/saves/rankings
  테이블 SQL·RLS 정책·닉네임 중복 검사 RPC·클라이언트 코드 예시)를 만들어 둠.
  실제 키는 어디에도 들어 있지 않다. 연결할 때는 supabase-config.js에
  Project URL과 anon public 키를 채우고(⚠️ service_role 키는 절대 넣지 말 것),
  docs의 SQL을 Supabase SQL Editor에서 실행한 뒤 store.js 안쪽을 교체한다.
  anon key는 공개용이며 데이터 보호는 RLS 정책으로 한다.
로그인 구조 (미리 만들어 둔 틀, 실제 연결 전):
  처음에는 게스트로 바로 플레이한다. 시작 화면에서 가입으로 막지 않는다.
  시작 화면 하단과 설정 팝업 계정 행에 게스트 안내 + "이메일 연동하기" 버튼.
  누르면 이메일 연동 팝업(#emailLinkOverlay)이 시작 화면/설정 위에 겹쳐 뜬다:
  이메일 입력 + 개인정보처리방침·이용약관 동의 체크(둘 다 충족해야
  "인증 메일 보내기" 활성화, 방침·약관 전문은 설정 문서로 연결).
  지금은 누르면 "아직 준비 중이에요" 안내만 뜨고, 입력한 이메일은 저장하지 않는다.
  연동 완료 시 계정 행은 이메일 표시 + "연동 완료" 비활성 버튼으로 바뀐다
  (syncAccountRow가 DataStore.getAccountState() 값만 보고 그린다).
localStorage 자동저장. 다시 열면 "이어서 하기"
초기화 버튼은 저장 데이터까지 삭제 (닉네임·랭킹 기록은 유지)
랭킹 팝업은 전체 랭킹만, 내 기록은 마이페이지(HUD 사람 아이콘 버튼)로 분리:
  마이페이지: 닉네임(표시만, 변경은 설정 팝업에서만), 칭호, 현재 자산 장면(프로필 헤더 바로 아래, 자산 이름·단계 표기,
    모바일 반응형 비율), 레벨/매출/서빙 등 로컬 통계, 스타일/장식 탭(마스코트 옷 입기/벗기,
    장식 테마 적용/해제). 패널 안에서만 스크롤
  전체 랭킹: 순위 목록 (1~3위 금/은/동, 내 행 빨간 하이라이트, 내 순위 하단 고정)
    - DataStore.fetchRankings()가 데이터 반환 (현재 가짜 배열)
    - Supabase 연결 시 store.js의 fetchRankings 안쪽만 교체
    - 각 행: { nickname, shops(연 가게 수), sales(누적 매출), gender, assetTier, costume }
  자산 자랑: 자산 구매 (자전거 1천 → 경차 1만 → 외제차 20만 →
    스포츠카 40만 → 요트 80만 → 경비행기 300만 → 건물주 1천만)
    초반 수입 기준으로 첫 자산은 금방, 건물주는 장기 목표로 맞춘 가격
    HUD 상점 버튼 → 상점 팝업 자산 탭에서 7단계 리스트(돌아가는 3D 미리보기)로 구매.
    마이페이지의 구매 버튼도 같은 buyNextAsset() 로직을 공유한다.
    자산은 순서대로만 구매 가능. 돈은 모든 가게 합산 전체 금액(totalMoney) 기준이며,
    차감은 지금 가게 돈부터, 부족하면 다른 가게(돈 → 쌓인 자동 수익) 순.
    profile.assetTier에 단계 번호만 저장, 장면은 makeAssetScene이 로컬에서 그림.
    상점 미리보기는 buildAssetStage 무대를 렌더러 하나로 공유해 행 캔버스에 복사
    자산 디자인은 음식 모형 나열 페이지와 동일: 곡면 차체+금색 스포크 휠,
    럭셔리 요트, 해 질 녘 그라디언트 배경, 빛 번짐+금가루+별 스파클,
    3/4 카메라 각도. 상점 미리보기는 캐릭터 없이, 마이페이지·프로필 장면은 캐릭터 포함(마스코트 옷 착용 반영).
    마이페이지 자산 장면 아래 "사진 저장" 버튼 → 현재 장면을 PNG로 저장
    (모바일 파일 공유 시트 우선, 그 외 다운로드, 막히면 새 탭으로 이미지 열기)
    저장할 때만 크림 매트 프레임+안쪽 금선+아래 띠(왼쪽 HY FOOD TYCOON 로고,
    그 아래 © HY STUDIO, 오른쪽 닉네임)를 합성 — 화면(마이페이지)에는 프레임 안 보임.
    합성은 composeFramedAssetPhoto() 캔버스 합성, 가로 1200px 기준.
    전체 랭킹에서 닉네임 클릭 → 그 사람 자산 앞 장면 프로필 표시
    서버 연결 시 프로필 한 줄(닉네임·자산 단계·성별·매출·마스코트 옷 id)만 받아 재현하면 됨
    - 내 데이터는 실제 profile.totalSales, Object.keys(SHOPS).length 사용
    - 가짜→실제 전환 시 renderGlobalRank() 호출하면 자동 갱신
스타일 상점 (마스코트 옷):
  상점 팝업 스타일 탭에 테마 8종 마스코트 옷(버거·피자·도넛·스시·라멘·디저트·
  아이스크림·붕어빵). 우주복처럼 머리부터 몸통까지 입고 얼굴만 동그랗게 나온다.
  헤어스타일은 상점에 넣지 않는다 (사용자 정정).
  가격 통일: 각 50,000원 (balance.js BALANCE.styles.costumePrice).
  돈은 자산과 같은 전체 금액에서 차감, 구매하면 바로 입혀진다.
  착용 상태는 게임 속 사장님·마이페이지 자산 장면·사진 저장·전체 랭킹 내 프로필에 반영.
  마이페이지 옷장에서 구매한 옷 입기/벗기(기본 모습으로 되돌리기).
  저장: profile.ownedCostumes(id 배열) + profile.equippedCostume(id 또는 "").
  옛 세이브는 필드가 없어 기본 모습으로 시작한다 (호환 유지).
  모델: COSTUME_STYLES + addCostume() in js/game.js, makeCharacter opt.costume.
  디자인은 음식 모형 나열 페이지 스타일 탭 수치를 그대로 이식한다:
  후드 r=0.47, 얼굴 링 R=0.345/tube=0.095, 달걀형 몸통 r=0.375,
  앞 지퍼+금별, 테마별 앞 장식 개수·위치·hex 동일.
  착용 시 나열 페이지처럼 캐릭터 앞쪽에 금색 별 반짝이 7개가 뜬다
  (addCostumeSparkles/animateCostumeSparkles, sparkTexture 재사용).
  게임 속 사장님·상점 미리보기·마이페이지 자산 장면·사진 저장에 반영되고
  기본 모습일 때는 없다.
  재질은 텍스처 없는 단색 MeshStandard(roughness 0.42~0.55,
  metalness 0.02, flatShading 없음)의 매끈한 피규어 질감 — 게임 기본
  mat()의 flatShading을 마스코트 옷에 쓰지 말 것 (costumeMat/cSph 등 사용).
  단위 테스트: node tools/style-test.mjs
장식 상점 (시즌 장식 테마):
  상점 팝업 장식 탭 + 마이페이지 장식 탭. 장식 테마 하나 = 데이터 객체 하나
  (DECORATION_THEMES in js/game.js: id·name·desc·price·bg·evening·
  musicTheme·buildStore·buildTable·buildPreview). 새 이벤트 장식은 객체 하나 추가 + balance.js
  BALANCE.decorations 가격 상수 + supabase-setup.md 체크 제약 id 추가.
  자세한 추가 방법은 DECORATION_THEMES 위 한국어 주석 참고.
  첫 테마 크리스마스 장식 세트 200,000원 (BALANCE.decorations.christmasPrice):
  매장은 그대로 두고 아이템만 붙인다 — 북동쪽 빈 모서리 반짝이는 트리,
  테이블 위 가랜드·오너먼트·흔들리는 촛불(기존 화병과 교체),
  빈 벽 리스 3개, 뒤쪽·서쪽 벽 지붕 처마 전구 줄. 전구 줄은 현재 벽
  길이 끝까지 달고 확장 애니메이션에 맞춰 다시 단다
  (layoutChristmasBulbStrings). 테이블 장식은 테이블 중앙.
  전구는 알을 크게(r=0.075) + 둥근 후광(softGlowTexture)+별 반짝이,
  촛불은 둥근 후광이 은은하게 번지고 주변 반짝이 + 불꽃 흔들림.
  evening 테마 적용 중에는 전체 조명을 낮춘 저녁 분위기
  (updateDecorationLighting, 해제 시 평소 조명 복귀).
  디자인은 음식 모형 나열 페이지 장식 탭과 동일하게 맞춘다.
  돈은 전체 금액에서 차감, 구매하면 바로 적용, 마이페이지 장식 탭에서
  켜고 끄기. 저장: profile.ownedDecorations(id 배열) +
  profile.equippedDecoration(id 또는 ""). 옛 세이브 호환 유지.
  단위 테스트: node tools/decor-test.mjs
랭킹 테이블 (Supabase 설계 예정): nickname, shops_count, total_sales, updated_at
로그인은 이메일 + 표시용 닉네임 방식 (게스트 먼저, 시작 화면/설정에서 이메일 연동)
작업 규칙
기존 저장 데이터 호환을 깨지 마세요. 저장 구조를 바꿀 때는 마이그레이션을 넣으세요.
모바일에서 먼저 확인하세요. 카메라 추적, 말풍선 겹침, 패드 동선이 자주 깨집니다.
아이콘은 이모지가 아니라 SVG 라인 아이콘으로 넣으세요.
말풍선 디자인은 통일된 스타일(크림 배경, 진한 테두리, 제목 굵게+설명 기본)을 유지하세요.
한 번에 한 가지만 바꾸고, 바꾼 뒤 게임이 실제로 돌아가는지 확인하세요.
다음 작업 순서
로그인 + 서버 저장 + 전체 랭킹 (Supabase, 마지막 단계)
  구조(게스트 플레이, 시작 화면/설정 이메일 연동 팝업, 데이터 계층)는 미리 만들어 둠.
  연결할 때는 store.js 안쪽 교체 + 비동기 전환만 하면 된다
저장 구조: 게임 상태 전체를 JSON 한 덩어리로 저장하는 테이블 1개
랭킹 테이블 분리 (닉네임, 연 가게 수, 누적 매출)
로그인은 이메일 + 표시용 닉네임 방식 권장
서버를 붙이기 전에 게임 구조를 먼저 확정하는 것이 원칙
