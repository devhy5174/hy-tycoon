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
  signTitle / signSub / posterText / posterSlogan / posterSub,
  colors: { sky, floorTones, wall, accent, uniform, ... },
  menuTiers: [ { name, short, price }, ... ],
  menuCosts: [ ... ],         // 성장률 1.75 공식의 초반 비용표
  unlock: { type:"expansion", shop:"pizza", value:4 }, // null = 기본 개방
  stackSpacing: 0.185,        // 아이템 간 쌓기 간격 (아래 참고)
  sideItem: { cupColor, lidColor, bandColor?, strawColor }  // 컴패니언 음료
}
현재 테마: 버거(기본 개방) → 피자(버거 확장 4차) → 도넛(피자 확장 4차)
  → 스시(도넛 확장 4차) → 라멘(스시 확장 4차) → 디저트 카페(라멘 확장 4차)
해금 규칙: isThemeUnlocked는 조건 달성 여부로만 판정한다.
  진행 데이터(SHOPS)가 있어도 조건 미달성이면 잠긴 상태로 두고 데이터는 보존,
  조건 달성 시 그대로 이어서 플레이. 잠긴 가게는 자동 수익도 쌓이지 않음.
  저장된 현재 가게가 잠겨 있으면 로드 시 버거 가게에서 시작한다.
  (테스트용 unlock:null 개방은 2026-12-17 종료, 원래 조건으로 복원됨)
⚠️ 임시 해제 중 (2026-12-18~): 포스터 테마별 확인을 위해 전 지점이 열려 있다.
  스위치는 js/game.js 상단의 `var DEV_UNLOCK_ALL = true;` 한 줄이다.
  다시 잠그려면 true를 false로 바꾸면 된다. 원래 해금 조건 데이터와
  isThemeUnlocked 판정 로직은 지우지 않고 플래그로 우회만 한 상태다.
  배포·스토어 등록 전에는 반드시 false로 되돌릴 것.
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
플레이 중이 아닌 열린 가게는 시간당 자동 수익이 쌓임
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
비용: scalingCost(초기비용배열, 성장률) — 성장률은 전부 1.75로 통일됨
느려지는 idle 맛을 유지하되 후반이 지나치게 느려지지 않게 맞춘 값. 바꾸지 마세요
매장 확장과 테이블 추가는 별개: 확장은 바닥만 넓히고 테이블 상한·직원 상한 증가,
테이블은 따로 하나씩 구매. 공간 부족 시 "매장 확장이 필요해요" 표시
확장 방향: 정사각형 비율 유지하며 가로·세로 함께 커짐
캐릭터와 직원
디자인: 둥글고 통통한 몸매, 큰 머리, 점 눈, 볼터치, 짧은 팔 (makeCharacter role 옵션)
사장(일할 때): 남색 배색 흰 티셔츠 + HY TYCOON 로고 + 빨간 허리 앞치마, 발밑 링 + 금별
  시작 화면에서 여자/남자 선택 (profile.ownerGender 저장, 기존 세이브 기본 여자)
  여자 = 귀 뒤에서 어깨를 넘어 가슴 앞으로 내려오는 양갈래 땋은 머리, 남자 = 짧은 머리
직원: 흰 줄무늬 반팔 셔츠 + 가슴 포켓 음식 아이콘 + 허리 앞치마 리본 (공통 디자인)
  색만 테마별 (STAFF_STYLE: 버거 레드, 피자 초록, 도넛 라벤더, 스시 네이비,
  라멘 차콜 줄무늬+레드 앞치마, 디저트 로즈 핑크)
  헤어·장식(음식 모형 나열 페이지와 동일): 도넛=옆머리+기울인 도넛 모자(스프링클),
  스시=흰 머리띠(하치마키, 분홍 emblem·뒤 매듭), 라멘=빨간 머리띠(흰 emblem·뒤 매듭),
  디저트=옆머리+로즈핑크 리본. 버거·피자는 기존 캡 유지
직원은 양팔로 쟁반을 받쳐 들고 쟁반 위에 쌓아서 나름 (holdTray 팔 자세 고정,
  걸을 때만 살짝 들썩임). 사장만 머리 위에 쌓음. 직원 적재량 = 사장 적재량의 절반
직원은 주방에서 한도까지 채우고 손님 여러 명에게 연속 서빙, 돈도 쌓아서 수금
손님 기다림 말풍선: 앉은 뒤(또는 마지막 서빙 뒤) 8초 이상 못 받으면
  곤란하고 화난 이모티콘 표정만(😤🙄😑💢⏳) 크게 2.5초 ↔ 주문 말풍선 3초 번갈아 표시. 순수 연출, 인내심
  페널티 없음. 서빙되면 즉시 주문 말풍선으로 돌아가고 타이머 리셋
카메라가 사장 캐릭터를 부드럽게 따라감
카메라 줌: 모바일 핀치(두 손가락)/PC 휠로 기본 시야의 0.6~2.2배, 더블 탭하면
  기본으로 복귀. 확장 줌아웃 위에 배율로 곱해지며(userZoom), 팝업이 열려 있으면 무시.
  한 손가락은 조이스틱 이동, 줌 중에는 조이스틱 입력 무시
배경음악: 파일 없이 WebAudio 코드로 생성. 기본 곡은 A 상큼 카페(104BPM,
  우쿨렐레 아르페지오+셰이커)와 B 통통 팝(112BPM, 피아노 스탭+킥/스냅)이며
  테마별 변주로 재생 (THEME_MUSIC: 버거=A, 피자=B, 도넛=A 달콤 변주 100BPM,
  스시=A 차분한 변주 88BPM·타악기 약하게, 라멘=B 빠른 변주 120BPM,
  디저트=A 반짝이는 변주 108BPM). 지점 전환 시 약 1.2초 크로스페이드
  (setMusicTheme). 로우패스+컴프레서+낮은 볼륨으로 고음 자극 억제.
  HUD 음표 버튼으로 켜고 끄며 효과음(스피커 버튼)과 별개로
  profile.musicOn/profile.sfxOn에 저장. 백그라운드에서는 멈춤
게임 설명 팝업(#tutorialOverlay): 처음 시작 버튼을 누르면 한 번 뜨고
  profile.tutorialSeen에 저장되어 다시 뜨지 않는다. 설명을 닫으면 게임 시작.
  설정의 "게임 설명 다시 보기"(#setTutorialBtn)로 언제든 다시 볼 수 있으며
  닫으면 설정 팝업으로 돌아간다. 항목은 움직이기·음식 받기·서빙·돈 모으기·
  패드·지점 해금(확장 4차)·자산 자랑·줌 8가지, 아이콘+한 줄 설명.
설정 팝업: 오른쪽 아래 톱니 버튼(#settingsBtn) → 설정 팝업(#settingsOverlay).
  항목은 계정(게스트 표시 + 이메일 연동하기 버튼), 게임 설명 다시 보기, 배경음악/효과음 토글(HUD 버튼과 같은 profile.musicOn/sfxOn 공유,
  setMusicOn/setSfxOn 공통 로직), 진동 토글(profile.vibrateOn, 기본 켜짐,
  사장님 서빙·해금 시 navigator.vibrate 짧게, 미지원 기기는 무시),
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
메뉴 티어마다 단가 약 1.5배 상승, 레벨업마다 단가 소폭 상승
버거: 버거 → 감자튀김 세트 → 치즈버거 → 더블버거 → 프리미엄 세트 → 트러플버거 → 골드버거 → 왕관버거
피자: 마르게리타 → 페퍼로니 → 콤비네이션 → 치즈폭탄 → 트러플 피자 → 골드 피자 → 왕관 피자
도넛: 글레이즈드 → 딸기 프로스팅 → 초코 → 레인보우 → 프리미엄 → 골드 → 왕관 도넛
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
랭킹 팝업 구조 (탭 2개):
  내 기록 탭: 닉네임(표시만, 변경은 설정 팝업에서만), 칭호, 현재 자산 장면(프로필 헤더 바로 아래, 자산 이름·단계 표기,
    모바일 반응형 비율), 레벨/매출/서빙 등 로컬 통계. 패널 안에서만 스크롤
  전체 랭킹 탭: 순위 목록 (1~3위 금/은/동, 내 행 빨간 하이라이트, 내 순위 하단 고정)
    - DataStore.fetchRankings()가 데이터 반환 (현재 가짜 배열)
    - Supabase 연결 시 store.js의 fetchRankings 안쪽만 교체
    - 각 행: { nickname, shops(연 가게 수), sales(누적 매출), gender, assetTier }
  자산 자랑: 자산 구매 (자전거 1천 → 경차 1만 → 외제차 5만 →
    스포츠카 20만 → 요트 80만 → 경비행기 300만 → 건물주 1천만)
    초반 수입 기준으로 첫 자산은 금방, 건물주는 장기 목표로 맞춘 가격
    HUD 상점 버튼 → 자산 상점 팝업에서 7단계 리스트(돌아가는 3D 미리보기)로 구매.
    랭킹 내 기록의 구매 버튼도 같은 buyNextAsset() 로직을 공유한다.
    자산은 순서대로만 구매 가능. 돈은 모든 가게 합산 전체 금액(totalMoney) 기준이며,
    차감은 지금 가게 돈부터, 부족하면 다른 가게(돈 → 쌓인 자동 수익) 순.
    profile.assetTier에 단계 번호만 저장, 장면은 makeAssetScene이 로컬에서 그림.
    상점 미리보기는 buildAssetStage 무대를 렌더러 하나로 공유해 행 캔버스에 복사
    자산 디자인은 음식 모형 나열 페이지와 동일: 곡면 차체+금색 스포크 휠,
    럭셔리 요트, 해 질 녘 그라디언트 배경, 빛 번짐+금가루+별 스파클,
    3/4 카메라 각도. 상점 미리보기는 캐릭터 없이, 랭킹 장면은 캐릭터 포함.
    내 기록 자산 장면 아래 "사진 저장" 버튼 → 현재 장면을 PNG로 저장
    (모바일 파일 공유 시트 우선, 그 외 다운로드, 막히면 새 탭으로 이미지 열기)
    전체 랭킹에서 닉네임 클릭 → 그 사람 자산 앞 장면 프로필 표시
    서버 연결 시 프로필 한 줄(닉네임·자산 단계·성별·매출)만 받아 재현하면 됨
    - 내 데이터는 실제 profile.totalSales, Object.keys(SHOPS).length 사용
    - 가짜→실제 전환 시 _switchRankTab("global") 호출하면 자동 갱신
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
