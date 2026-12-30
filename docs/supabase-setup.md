# HY Food Tycoon — Supabase 연결 문서

## 현재 상태 (2026-12-18 실제 연결 완료)

Supabase 프로젝트 "HY Food Tycoon"
(`https://dkqpzhfptzvtcyvoiywp.supabase.co`)에 실제로 연결했습니다.
테이블(profiles / saves / rankings), RLS 정책, 닉네임 중복 검사 RPC,
가입 시 프로필 자동 생성 트리거는 대시보드에서 실행 완료 상태입니다.

- **게스트 모드**: 가입 없이 바로 플레이합니다. 기록은 이 기기 브라우저의
  localStorage에 저장됩니다.
  - 프로필(닉네임·누적 기록·설정): `hy-burger-profile-v1`
  - 게임 진행 저장(JSON 한 덩어리): `hy-burger-save-v1`
  - 네트워크가 끊기거나 라이브러리 로드에 실패해도 게스트 플레이는 막히지 않습니다.
- **게스트 안내**: 시작 화면·설정·랭킹에서 지금은 게스트이며,
  랭킹 등록과 다른 기기 이어하기는 연동이 필요하고, 연동하지 않으면
  이 브라우저에만 저장된다고 안내합니다.
- **구글 연동 (메인)**: 시작 화면·설정·랭킹의 메인 버튼 → 방침·약관
  동의 → 현재 게스트 기록을 로컬에 확정 저장 →
  `signInWithOAuth({ provider: "google" })`로 구글 로그인 화면으로
  이동했다가 게임 주소로 돌아옵니다. 돌아오면 게스트 기록과 서버
  기록 중 더 진행된 쪽을 계정 saves/profiles/rankings에 올립니다.
  ⚠️ 대시보드에서 Google provider를 켜기 전에는 구글 버튼이 동작하지
  않으므로, 아래 구글 설정을 먼저 마치고 배포하세요.
- **이메일 연동 (보조)**: 이미 이메일로 연동한 사용자의 로그인 경로는
  유지합니다. 이메일 입력 + 방침·약관 동의 후 현재 기록을 로컬에
  확정 저장하고 매직 링크 인증 메일을 보냅니다(`signInWithOtp`).
  게스트 기록을 이어받으려면 지금 플레이 중인 같은 브라우저에서
  메일 속 링크를 열어야 합니다. 다른 브라우저나 새 창에서 열면
  게스트 기록이 이어지지 않을 수 있습니다.
- **실패 시 보존**: 로그인 실패·취소, 이메일 발송 실패, 서버 기록
  조회 실패 시 로컬 게스트 기록을 지우거나 빈 기록으로 덮지 않습니다.
  서버 조회가 실패하면 병합을 마친 것으로 치지 않고 업로드를 막은 채
  재시도합니다.
- **로그인 병합**: 로컬 프로필·게임 저장에는 `ownerUserId` 소유 표시를
  남깁니다. 표시가 없는 기존 기록은 게스트 기록으로 취급해 처음 연동할
  때만 병합합니다. 같은 계정 재로그인에서는 서버 기록과 이 기기 기록 중
  진행도가 확실히 앞선 쪽을 쓰고, 진행도가 비슷하면 `savedAt`이 더
  최신인 쪽을 씁니다(`store.js`의 `planAccountMerge`/`chooseMergeSave`).
  다른 계정 소유 로컬 기록은 새 계정에 병합·업로드하지 않고 그 계정의
  서버 기록만 불러오며, 서버 기록이 없거나 비어 있으면 새 게임으로
  시작합니다. 명시적 로그아웃 뒤에는 이 기기의 활성 기록과 화면을 새
  게스트로 분리하고 계정 기록은 서버에 남깁니다. 게스트/같은 계정
  병합에서는 마스코트 옷·장식 구매 목록을 합치고(union), 자산 단계와
  누적 기록은 큰 값을 남깁니다. 서버 조회가 실패하면 병합을 마친 것으로
  치지 않고 업로드를 막은 채 잠시 뒤 재시도합니다.
- **서버 저장**: 변경 후 6초 디바운스로 profiles/saves/rankings를 업서트하고,
  랭킹을 열 때와 백그라운드로 갈 때 즉시 저장을 시도합니다.
  데이터 초기화 시 서버 saves 행도 삭제합니다(닉네임·랭킹 기록은 유지).
- **전체 랭킹**: rankings 테이블 조회(게스트도 읽기 가능, total_sales 내림차순).
  연결 실패 시 안내 문구를 보여주고 내 행은 로컬 기록으로 표시합니다.
- **닉네임 중복 검사**: `check_nickname_available` RPC. 연결이 안 되면
  막지 않고 통과시키며, 최종 방지는 profiles 닉네임 unique 인덱스가 합니다.
- **마스코트 옷**: `profiles.owned_costumes`/`equipped_costume`에 저장하고,
  다른 사람이 랭킹 프로필에서 볼 수 있도록 공개 조회용
  `rankings.equipped_costume`에도 같은 값을 복사합니다.
- **장식 테마**: `profiles.owned_decorations`/`equipped_decoration`에 저장합니다.
  내 매장에만 보이므로 rankings에는 복사하지 않습니다.
  새 이벤트 장식을 추가하면 아래 체크 제약 id 목록에도 새 id를 넣습니다.
- **설정값**: `js/data/supabase-config.js`에 프로젝트 URL과 publishable key
  (공개용, 예전 anon key)가 들어 있습니다. 라이브러리는
  `lib/supabase.min.js`로 로컬에 포함했습니다.
  ⚠️ service_role / secret 키는 절대 게임 코드에 넣지 마세요.

## 대시보드에서 남은 설정

- [ ] **[필수] Authentication → Providers → Anonymous Sign-in 활성화**
      게스트 플레이어도 자동으로 익명 user_id를 발급받아 rankings에
      기록을 올릴 수 있으려면 이 설정이 켜져 있어야 합니다.
      (꺼져 있으면 signInAnonymously()가 실패하고 순수 게스트로 폴백됩니다.)
- [ ] Authentication → Email Templates → Magic Link or OTP 템플릿에
      `{{ .ConfirmationURL }}` 링크 넣기 (없으면 메일 속 링크를 눌러
      연동할 수 없습니다)
- [ ] Authentication → URL Configuration에 Site URL과 Redirect URLs로
      배포 주소 `https://delicate-pond-f4ec.hello-hywebstudio.workers.dev/` 등록
      (등록 전에는 매직 링크가 기본 주소로 돌아갈 수 있습니다)
- [ ] 로컬 테스트 시 Redirect URLs에 `http://localhost:포트/`도 추가
- [ ] 구글 연동: Google Cloud Console에서 OAuth 클라이언트 ID(웹 애플리케이션) 생성
      - 승인된 자바스크립트 원본: `https://delicate-pond-f4ec.hello-hywebstudio.workers.dev`
      - 승인된 리디렉션 URI: `https://dkqpzhfptzvtcyvoiywp.supabase.co/auth/v1/callback`
      - OAuth 동의 화면(앱 이름 HY Food Tycoon, 지원 이메일) 설정
- [ ] Supabase Authentication → Providers → Google 활성화 후
      위 클라이언트 ID/시크릿 등록 (시크릿은 대시보드에만, 코드·채팅 금지)
- [ ] 개인정보처리방침 시행일·보호책임자 채우기
      (문의 이메일 hello.hywebstudio@gmail.com 입력 완료,
      위탁 업체명은 Supabase로 갱신 완료)

## 연결 지점 (store.js 안쪽, 구현 완료)

| 기능 | 구현 |
|---|---|
| `init()` / `getAccountState()` | 세션 복원 + `onAuthStateChange`로 계정 상태 유지 |
| `requestEmailLink(email)` | `supabase.auth.signInWithOtp({ email, options: { emailRedirectTo, shouldCreateUser: true } })` |
| `signInWithGoogle()` | `supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo, queryParams: { prompt: "select_account" } } })` |
| `signOut()` | 현재 계정 동기화 시도 후 `supabase.auth.signOut()`, 활성 로컬을 새 게스트로 분리 |
| `planAccountMerge()` | 로컬 소유자와 로그인 계정을 비교해 게스트 첫 연동/같은 계정 병합/다른 계정 서버 전용을 판정 |
| `saveProfileData()` / `saveSaveData()` | 소유 표시를 남겨 로컬 저장 + 소유자가 현재 계정일 때만 디바운스 서버 업서트 (profiles/saves/rankings) |
| `fetchServerData()` | 로그인 병합용 profiles/saves/rankings 조회 |
| `clearSaveData()` | 로컬 + 서버 saves 행 삭제 (프로필·랭킹 유지) |
| `fetchRankings()` | rankings 테이블 조회 (total_sales 내림차순, `equipped_costume` 포함) |
| `checkNicknameAvailable()` | `check_nickname_available` RPC 호출 |

검증: `node tools/supabase-test.mjs` (가짜 클라이언트로 게스트→랭킹→구글
연동, 서버/게스트 진행도 선택, 실패 시 보존, 계정별 분리, 매핑·차단 확인).
실제 구글 계정 브라우저 테스트는 재배포 후 별도로 확인해야 합니다.
실제 프로젝트 rankings 조회와 닉네임 RPC도 publishable key로 응답을 확인했습니다.

---

## 테이블 생성 SQL

아래 SQL 전체를 Supabase 대시보드 → SQL Editor에 붙여넣고 실행하면 됩니다.
한 번만 실행하세요. (이미 만든 테이블이 있으면 오류가 나니, 그럴 땐
해당 블록만 건너뛰세요.)

```sql
-- ============================================================
-- HY Food Tycoon 테이블 생성 SQL
-- profiles : 회원 프로필 (닉네임·성별·자산 단계·마스코트 옷·장식 테마)
-- saves    : 게임 진행 저장 (JSON 한 덩어리)
-- rankings : 전체 랭킹 표시용 (누구나 읽기 가능)
-- ============================================================

-- updated_at을 자동으로 갱신하는 공통 함수
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------
-- profiles: 회원 한 명 = 한 줄
-- id는 Supabase Auth의 사용자 id(auth.users.id)와 같은 값을 씁니다.
-- ------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,                                  -- 표시용 이메일 (auth에도 있음)
  nickname text,                               -- 표시용 닉네임 (가입 직후엔 비어 있을 수 있음)
  -- 닉네임 중복 검사용 정규화 컬럼: 공백 제거 + 소문자.
  -- 게임 쪽 normalizeNickname()과 같은 규칙입니다.
  -- "버거 요정"과 "버거요정"은 같은 이름으로 취급됩니다.
  nickname_normalized text generated always as
    (lower(regexp_replace(coalesce(nickname, ''), '\s+', '', 'g'))) stored,
  owner_gender text check (owner_gender in ('female', 'male')),
  asset_tier integer not null default -1
    check (asset_tier between -1 and 6),       -- -1=자산 없음, 0~6=자산 단계
  -- 구매한 마스코트 옷 id 목록. 게임의 profile.ownedCostumes와 같은 값입니다.
  -- saves JSON이 아니라 profiles 컬럼에 두면 기기가 바뀌어도 옷장이 이어지고,
  -- 아래 제약으로 정해진 8종 id만 저장할 수 있습니다.
  owned_costumes text[] not null default '{}'::text[]
    check (
      owned_costumes <@ array[
        'burger', 'pizza', 'donut', 'sushi',
        'ramen', 'dessert', 'icecream', 'bungeoppang'
      ]::text[]
      and cardinality(owned_costumes) <= 8
    ),
  -- 착용 중인 마스코트 옷 id. null이면 안 입은 기본 모습입니다.
  -- 게임의 profile.equippedCostume 빈 문자열("")은 서버에 null로 저장합니다.
  equipped_costume text
    check (equipped_costume in (
      'burger', 'pizza', 'donut', 'sushi',
      'ramen', 'dessert', 'icecream', 'bungeoppang'
    )),
  -- 구매한 장식 테마 id 목록. 게임의 profile.ownedDecorations와 같은 값입니다.
  -- 새 이벤트 장식을 추가하면 이 체크 제약의 id 목록에도 새 id를 넣습니다.
  owned_decorations text[] not null default '{}'::text[]
    check (
      owned_decorations <@ array['christmas']::text[]
      and cardinality(owned_decorations) <= 16
    ),
  -- 적용 중인 장식 테마 id. null이면 장식 없음입니다.
  -- 게임의 profile.equippedDecoration 빈 문자열("")은 서버에 null로 저장합니다.
  equipped_decoration text
    check (equipped_decoration in ('christmas')),
  nickname_changed_at timestamptz,             -- 닉네임 주 1회 변경 제한용
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 착용 중인 옷은 반드시 구매 목록 안에 있어야 합니다.
  check (
    equipped_costume is null
    or equipped_costume = any (owned_costumes)
  ),
  -- 적용 중인 장식은 반드시 구매 목록 안에 있어야 합니다.
  check (
    equipped_decoration is null
    or equipped_decoration = any (owned_decorations)
  )
);

-- 정규화된 닉네임은 중복 불가 (빈 닉네임끼리는 겹쳐도 되게 부분 인덱스)
create unique index profiles_nickname_normalized_unique
  on public.profiles (nickname_normalized)
  where nickname_normalized <> '';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- saves: 게임 진행 저장. 회원 한 명 = 한 줄.
-- save_data에 지금 localStorage에 넣는 JSON을 그대로 담습니다.
-- 테마가 늘어도 테이블을 고칠 필요가 없습니다.
-- ------------------------------------------------------------
create table public.saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  save_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create trigger saves_set_updated_at
  before update on public.saves
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- rankings: 전체 랭킹에 보여줄 값만 모아 둔 테이블.
-- 누구나 읽을 수 있게 열어 두므로, 이메일 같은 개인정보는 넣지 않습니다.
-- 자산 장면은 nickname/asset_tier/owner_gender/equipped_costume만으로
-- 보는 사람 기기에서 다시 그립니다 (사진 파일 저장 안 함).
-- profiles는 본인만 읽을 수 있으므로, 다른 사람에게 보여줄 착용 상태는
-- 공개 조회가 가능한 rankings에도 같은 값으로 복사해 둡니다.
-- ------------------------------------------------------------
create table public.rankings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  total_sales bigint not null default 0 check (total_sales >= 0),
  best_level integer not null default 1 check (best_level >= 1),
  shops_opened integer not null default 1 check (shops_opened >= 0),
  asset_tier integer not null default -1
    check (asset_tier between -1 and 6),
  owner_gender text check (owner_gender in ('female', 'male')),
  -- 랭킹 프로필 장면 재현용 착용 마스코트 옷 id. null이면 기본 모습입니다.
  -- profiles.equipped_costume을 바꿀 때 이 값도 같은 값으로 업서트합니다.
  equipped_costume text
    check (equipped_costume in (
      'burger', 'pizza', 'donut', 'sushi',
      'ramen', 'dessert', 'icecream', 'bungeoppang'
    )),
  updated_at timestamptz not null default now()
);

-- 랭킹 조회는 누적 매출 내림차순이라 인덱스를 걸어 둡니다.
create index rankings_total_sales_idx
  on public.rankings (total_sales desc);

create trigger rankings_set_updated_at
  before update on public.rankings
  for each row execute function public.set_updated_at();
```

## 이미 테이블을 만든 경우: 마스코트 옷·장식 테마 컬럼 추가 SQL

위 테이블 생성 SQL을 마스코트 옷·장식 테마가 생기기 전에 이미 실행했다면, 테이블을
다시 만들지 말고 아래 SQL만 추가로 실행하세요. 새로 만드는 경우에는 위
생성 SQL에 이미 포함돼 있으므로 이 블록은 건너뛰면 됩니다.

```sql
-- profiles: 구매 목록(owned_costumes)과 착용 상태(equipped_costume)
alter table public.profiles
  add column if not exists owned_costumes text[] not null default '{}'::text[];

alter table public.profiles
  add column if not exists equipped_costume text;

-- rankings: 다른 사람이 랭킹 프로필에서 볼 착용 상태
alter table public.rankings
  add column if not exists equipped_costume text;

-- profiles: 장식 테마 구매 목록(owned_decorations)과 적용 상태(equipped_decoration)
-- 장식은 내 매장에만 보이므로 rankings에는 복사하지 않습니다.
alter table public.profiles
  add column if not exists owned_decorations text[] not null default '{}'::text[];

alter table public.profiles
  add column if not exists equipped_decoration text;

-- 정해진 마스코트 옷 8종 id만 저장되게 제약을 겁니다.
-- 이미 같은 이름의 제약이 있으면 건너뜁니다.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_owned_costumes_check'
  ) then
    alter table public.profiles
      add constraint profiles_owned_costumes_check
      check (
        owned_costumes <@ array[
          'burger', 'pizza', 'donut', 'sushi',
          'ramen', 'dessert', 'icecream', 'bungeoppang'
        ]::text[]
        and cardinality(owned_costumes) <= 8
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_equipped_costume_check'
  ) then
    alter table public.profiles
      add constraint profiles_equipped_costume_check
      check (equipped_costume in (
        'burger', 'pizza', 'donut', 'sushi',
        'ramen', 'dessert', 'icecream', 'bungeoppang'
      ));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_equipped_costume_owned_check'
  ) then
    alter table public.profiles
      add constraint profiles_equipped_costume_owned_check
      check (
        equipped_costume is null
        or equipped_costume = any (owned_costumes)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_owned_decorations_check'
  ) then
    alter table public.profiles
      add constraint profiles_owned_decorations_check
      check (
        owned_decorations <@ array['christmas']::text[]
        and cardinality(owned_decorations) <= 16
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_equipped_decoration_check'
  ) then
    alter table public.profiles
      add constraint profiles_equipped_decoration_check
      check (equipped_decoration in ('christmas'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_equipped_decoration_owned_check'
  ) then
    alter table public.profiles
      add constraint profiles_equipped_decoration_owned_check
      check (
        equipped_decoration is null
        or equipped_decoration = any (owned_decorations)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'rankings_equipped_costume_check'
  ) then
    alter table public.rankings
      add constraint rankings_equipped_costume_check
      check (equipped_costume in (
        'burger', 'pizza', 'donut', 'sushi',
        'ramen', 'dessert', 'icecream', 'bungeoppang'
      ));
  end if;
end;
$$;
```

구매 목록은 `saves.save_data` JSON에 넣지 않고
`profiles.owned_costumes text[]`에 저장하는 방식을 기준으로 합니다.
마스코트 옷은 게임 진행분보다 사장님 프로필에 속하고, 착용 상태와 함께
검증·동기화하기 쉽기 때문입니다. 공개 랭킹에는 구매 목록 전체를
노출하지 않고, 장면 재현에 필요한 `equipped_costume`만 복사합니다.
장식 테마도 같은 이유로 `profiles.owned_decorations text[]` +
`equipped_decoration`에 저장하되, 내 매장에만 보이므로 공개 랭킹에는
복사하지 않습니다.

## RLS(행 단위 보안) 정책 SQL

anon key는 공개 키이므로, 데이터 보호는 아래 정책으로 합니다.
원칙: **본인 데이터만 읽기/쓰기, 랭킹만 누구나 읽기.**

```sql
-- ============================================================
-- RLS 켜기 (켜지 않으면 anon key로 전부 읽고 쓸 수 있어 위험합니다)
-- ============================================================
alter table public.profiles enable row level security;
alter table public.saves enable row level security;
alter table public.rankings enable row level security;

-- ------------------------------------------------------------
-- profiles: 본인 줄만 조회/생성/수정 가능
-- (auth.uid() = 로그인한 사용자의 id)
-- ------------------------------------------------------------
create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ------------------------------------------------------------
-- saves: 본인 저장분만 조회/생성/수정/삭제 가능
-- ------------------------------------------------------------
create policy "saves_select_own"
  on public.saves for select
  using (auth.uid() = user_id);

create policy "saves_insert_own"
  on public.saves for insert
  with check (auth.uid() = user_id);

create policy "saves_update_own"
  on public.saves for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "saves_delete_own"
  on public.saves for delete
  using (auth.uid() = user_id);

-- ------------------------------------------------------------
-- rankings: 읽기는 누구나(게스트 포함), 쓰기는 본인 줄만
-- ------------------------------------------------------------
create policy "rankings_select_all"
  on public.rankings for select
  using (true);

create policy "rankings_insert_own"
  on public.rankings for insert
  with check (auth.uid() = user_id);

create policy "rankings_update_own"
  on public.rankings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
```

## 닉네임 중복 검사

profiles는 본인 줄만 읽을 수 있어서, 다른 사람이 쓰는 닉네임인지
클라이언트에서 직접 조회할 수 없습니다. 그래서 "사용 가능한지만" 알려주는
함수(RPC)를 따로 만듭니다. 이메일 등 다른 정보는 노출되지 않습니다.

```sql
-- ============================================================
-- 닉네임 사용 가능 여부만 돌려주는 함수
-- 게임에서: supabase.rpc('check_nickname_available', { p_nickname: '버거요정' })
-- 결과: true = 사용 가능, false = 이미 사용 중
-- ============================================================
create or replace function public.check_nickname_available(p_nickname text)
returns boolean
language sql
security definer            -- RLS를 우회해 검사만 수행 (결과는 true/false뿐)
set search_path = public
as $$
  select not exists (
    select 1
    from public.profiles
    where nickname_normalized =
      lower(regexp_replace(coalesce(p_nickname, ''), '\s+', '', 'g'))
      and nickname_normalized <> ''
      -- 자기 자신은 중복으로 치지 않음 (로그인 상태일 때)
      and id is distinct from auth.uid()
  );
$$;

-- 게스트(비로그인)도 시작 화면에서 중복 검사를 할 수 있게 실행 권한 부여
grant execute on function public.check_nickname_available(text)
  to anon, authenticated;
```

참고: 최종 중복 방지는 위의 unique 인덱스가 합니다. 검사 시점에는 비어
있었더라도 저장 순간 다른 사람이 먼저 차지하면 unique 오류가 나므로,
클라이언트에서는 저장 실패 시 "이미 사용 중인 닉네임이에요"로 안내하면 됩니다.

## (선택) 가입 시 프로필 자동 생성

이메일 인증이 끝나 계정이 만들어질 때 profiles 빈 줄을 자동으로 만들려면
아래 트리거를 추가하세요. 닉네임은 이후 게임에서 설정합니다.

```sql
-- ============================================================
-- auth.users에 새 계정이 생기면 profiles 빈 줄 자동 생성
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

## 클라이언트 코드 예시 (연결할 때 참고)

store.js 안쪽을 교체할 때 쓰는 모양입니다. 지금은 넣지 마세요.

```js
// 클라이언트 생성 (supabase-config.js 값 사용)
var supabase = window.supabase.createClient(
  SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);

// 매직 링크 인증 메일 보내기 (requestEmailLink)
await supabase.auth.signInWithOtp({
  email: email,
  options: {
    emailRedirectTo: SUPABASE_CONFIG.redirectUrl || location.origin,
    shouldCreateUser: true,
  },
});


// 현재 로그인 상태 (getAccountState 교체)
var session = (await supabase.auth.getSession()).data.session;

// 내 프로필 조회/업서트 (loadProfileData/saveProfileData 교체)
// owned_costumes/equipped_costume은 게임 쪽 ownedCostumes/equippedCostume과,
// owned_decorations/equipped_decoration은 ownedDecorations/equippedDecoration과
// 같은 값이다. 안 입은/적용 안 한 상태("")는 서버에 null로 저장한다.
var profileResult = await supabase.from("profiles")
  .select("*").eq("id", session.user.id).single();
// profileResult.data의 owned_costumes/equipped_costume,
// owned_decorations/equipped_decoration을 게임 프로필의
// ownedCostumes/equippedCostume, ownedDecorations/equippedDecoration으로
// 변환해 사용한다.
// 아래 localProfile은 saveProfileData(profile)로 넘어온 게임 프로필이다.
await supabase.from("profiles").upsert({
  id: session.user.id,
  nickname: localProfile.nickname,
  owner_gender: localProfile.ownerGender,
  asset_tier: localProfile.assetTier,
  owned_costumes: localProfile.ownedCostumes || [],
  equipped_costume: localProfile.equippedCostume || null,
  owned_decorations: localProfile.ownedDecorations || [],
  equipped_decoration: localProfile.equippedDecoration || null,
});

// 랭킹 행 업서트 (프로필 저장 시 함께 호출)
// profiles는 본인만 읽을 수 있어, 다른 사람이 볼 착용 상태는
// 공개 조회용 rankings에도 같은 값으로 복사한다.
await supabase.from("rankings").upsert({
  user_id: session.user.id,
  nickname: localProfile.nickname,
  total_sales: localProfile.totalSales,
  best_level: localProfile.bestLevel,
  shops_opened: openedShopCount,
  asset_tier: localProfile.assetTier,
  owner_gender: localProfile.ownerGender,
  equipped_costume: localProfile.equippedCostume || null,
});

// 게임 저장 조회/업서트 (loadSaveRaw/saveSaveData 교체)
var save = await supabase.from("saves")
  .select("save_data").eq("user_id", session.user.id).single();
await supabase.from("saves")
  .upsert({ user_id: session.user.id, save_data: saveJson });

// 전체 랭킹 조회 (fetchRankings 교체)
// 게임 쪽 행 모양
// { nickname, shops, sales, gender, assetTier, costume } 로 변환해서 반환한다.
// costume에 equipped_costume을 넣어 주면 닉네임을 눌렀을 때
// 그 사장님의 자산 장면이 마스코트 옷 입은 모습으로 다시 그려진다.
var rankingResult = await supabase.from("rankings")
  .select(
    "nickname, shops_opened, total_sales, owner_gender, " +
    "asset_tier, equipped_costume")
  .order("total_sales", { ascending: false })
  .limit(100);
var rows = (rankingResult.data || []).map(function (row) {
  return {
    nickname: row.nickname,
    shops: row.shops_opened,
    sales: row.total_sales,
    gender: row.owner_gender,
    assetTier: row.asset_tier,
    costume: row.equipped_costume || "",
  };
});

// 닉네임 중복 검사 (checkNicknameAvailable 교체)
var available = await supabase
  .rpc("check_nickname_available", { p_nickname: name });
```

## 주의 사항

- **service_role 키는 절대 게임 코드에 넣지 마세요.** RLS를 우회하는
  관리자 키라, 노출되면 누구나 모든 데이터를 읽고 지울 수 있습니다.
- anon key는 공개해도 되는 키이지만, **RLS 정책을 켜는 것이 전제**입니다.
  위 정책 SQL을 실행하기 전에는 실제 데이터를 넣지 마세요.
- 랭킹 수치는 클라이언트가 올리는 값이라 조작이 가능합니다. 처음에는
  가볍게 시작하고, 문제가 되면 서버 검증(Edge Function 등)을 추가하세요.
- 무료 프로젝트는 일정 기간 활동이 없으면 일시중지될 수 있습니다.
  대시보드에서 다시 깨울 수 있고, 데이터는 유지됩니다.
