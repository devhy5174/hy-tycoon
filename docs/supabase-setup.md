# HY Food Tycoon — Supabase 연결 준비 문서

## 현재 상태 (2026-12-18 기준)

아직 실제 데이터베이스는 연결하지 않았습니다. 지금 게임은 이렇게 동작합니다.

- **게스트 모드**: 가입 없이 바로 플레이합니다. 기록은 이 기기 브라우저의
  localStorage에만 저장됩니다.
  - 프로필(닉네임·누적 기록·설정): `hy-burger-profile-v1`
  - 게임 진행 저장(JSON 한 덩어리): `hy-burger-save-v1`
- **데이터 계층 분리 완료**: 저장·랭킹·계정 접근은 전부
  `js/data/store.js`의 `DataStore`를 거칩니다. game.js는 localStorage를
  직접 만지지 않습니다. 그래서 서버를 붙일 때는 store.js 안쪽만 교체하면 됩니다.
- **이메일 연동 UI는 틀만 있음**: 시작 화면과 설정 팝업에 "이메일 연동하기"
  버튼과 이메일 입력 팝업(방침·약관 동의 체크 포함)이 있지만, 누르면
  "아직 준비 중이에요" 안내만 뜨고 입력한 이메일은 저장하지 않습니다.
- **전체 랭킹은 가짜 데이터**: `DataStore.fetchRankings()`가 하드코딩된
  배열을 돌려줍니다. 닉네임 중복 검사도 이 가짜 데이터와 비교합니다.
- **설정 값 자리만 마련됨**: `.env.example`(값 비어 있음)과
  `js/data/supabase-config.js`(값 비어 있음, 아직 import 안 함).
  실제 키는 어디에도 들어 있지 않습니다.

## 실제 연결 시 교체 지점 (store.js 안쪽)

| 지금 (게스트) | 연결 후 (Supabase) |
|---|---|
| `getAccountState()` → 항상 guest | `supabase.auth.getSession()` 결과로 판정 |
| `requestEmailLink(email)` → 준비 중 응답 | `supabase.auth.signInWithOtp({ email, options: { emailRedirectTo } })` |
| `loadProfileData()` / `saveProfileData()` → localStorage | `profiles` 테이블 한 줄 조회 / 업서트 |
| `loadSaveRaw()` / `saveSaveData()` / `clearSaveData()` → localStorage | `saves` 테이블 `save_data`(jsonb) 조회 / 업서트 / 삭제 |
| `fetchRankings()` → 가짜 배열 | `rankings` 테이블 조회 (total_sales 내림차순) |
| `checkNicknameAvailable()` → 가짜 데이터 비교 | `check_nickname_available` RPC 호출 (아래 SQL 참고) |

주의: 서버 호출은 비동기입니다. 연결할 때는 store.js 함수들을 `async`로 바꾸고
game.js 호출부에 `await`를 붙이는 작업이 함께 필요합니다.
게스트 기록을 연동 계정으로 옮길 때는 localStorage의 프로필/저장 JSON을
그대로 서버에 업서트하면 됩니다 (저장 형식이 이미 JSON 한 덩어리라 변환 불필요).

## 연결 순서 체크리스트

- [ ] Supabase 프로젝트 만들기 (이미 만든 프로젝트가 있으면 대시보드에서 다시 깨우기)
- [ ] 대시보드 → Settings → API에서 Project URL과 anon public 키 복사
      → `js/data/supabase-config.js` 빈칸과 `.env`(로컬 메모용)에 채우기
      (⚠️ service_role 키는 절대 게임 코드에 넣지 않기)
- [ ] 대시보드 → Authentication → Providers에서 Email 켜기
      (이메일 링크 방식이면 비밀번호 없이 인증 메일 링크로 로그인)
- [ ] 대시보드 → Authentication → URL Configuration에
      Site URL과 Redirect URLs로 게임 주소 등록 (로컬 테스트 주소 포함)
- [ ] 아래 SQL을 대시보드 → SQL Editor에 붙여넣고 실행 (테이블 + RLS 정책)
- [ ] index.html에 Supabase JS 라이브러리 추가
      (`https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2`)
- [ ] store.js 안쪽을 위 교체 지점 표대로 서버 호출로 교체 + 비동기 전환
- [ ] 게스트 기록 → 연동 계정으로 옮기는 흐름 테스트
- [ ] 닉네임 중복·주 1회 변경 규칙이 서버에서도 지켜지는지 테스트
- [ ] 개인정보처리방침의 위탁 업체명을 "클라우드 서비스 제공업체"에서
      실제 업체명(Supabase)으로 갱신하고 시행일·문의 이메일 채우기
- [ ] 배포 전 `js/game.js`의 `DEV_UNLOCK_ALL`을 `false`로 되돌렸는지 확인

---

## 테이블 생성 SQL

아래 SQL 전체를 Supabase 대시보드 → SQL Editor에 붙여넣고 실행하면 됩니다.
한 번만 실행하세요. (이미 만든 테이블이 있으면 오류가 나니, 그럴 땐
해당 블록만 건너뛰세요.)

```sql
-- ============================================================
-- HY Food Tycoon 테이블 생성 SQL
-- profiles : 회원 프로필 (닉네임·성별·자산 단계)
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
  nickname_changed_at timestamptz,             -- 닉네임 주 1회 변경 제한용
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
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
-- 자산 장면은 nickname/asset_tier/owner_gender만으로
-- 보는 사람 기기에서 다시 그립니다 (사진 파일 저장 안 함).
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
  updated_at timestamptz not null default now()
);

-- 랭킹 조회는 누적 매출 내림차순이라 인덱스를 걸어 둡니다.
create index rankings_total_sales_idx
  on public.rankings (total_sales desc);

create trigger rankings_set_updated_at
  before update on public.rankings
  for each row execute function public.set_updated_at();
```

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

// 이메일 인증 메일 보내기 (requestEmailLink 교체)
await supabase.auth.signInWithOtp({
  email: email,
  options: { emailRedirectTo: SUPABASE_CONFIG.redirectUrl || location.origin },
});

// 현재 로그인 상태 (getAccountState 교체)
var session = (await supabase.auth.getSession()).data.session;

// 내 프로필 조회/업서트 (loadProfileData/saveProfileData 교체)
var profile = await supabase.from("profiles")
  .select("*").eq("id", session.user.id).single();
await supabase.from("profiles").upsert({ id: session.user.id, nickname: name });

// 게임 저장 조회/업서트 (loadSaveRaw/saveSaveData 교체)
var save = await supabase.from("saves")
  .select("save_data").eq("user_id", session.user.id).single();
await supabase.from("saves")
  .upsert({ user_id: session.user.id, save_data: saveJson });

// 전체 랭킹 조회 (fetchRankings 교체)
// 게임 쪽 행 모양 { nickname, shops, sales, gender, assetTier } 로 변환해서 반환
var rows = await supabase.from("rankings")
  .select("nickname, shops_opened, total_sales, owner_gender, asset_tier")
  .order("total_sales", { ascending: false })
  .limit(100);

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
