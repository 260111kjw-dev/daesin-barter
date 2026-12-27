-- 물물교환 · 대전대신고 학생 물물교환
-- 0001_init.sql — 표, 트리거, RLS 정책, 사진 저장소 버킷
--
-- 원칙
--  * 비밀번호(또는 비밀번호 해시)는 이 스키마의 어떤 표에도 저장하지 않는다.
--    로그인/비밀번호는 Supabase Auth(auth.users)가 전담한다.
--  * 모든 표(profiles, items)와 사진 저장소(storage.objects)에 RLS를 켠다.
--  * 읽기는 누구나(로그인 없이) 가능하고, 쓰기·수정·삭제는 본인 것만 가능하다.

-- ---------------------------------------------------------------------------
-- 공통: updated_at 자동 갱신
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- profiles: 별명만 보관 (아이디/이메일/비밀번호 없음)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_nickname_format check (
    char_length(nickname) between 2 and 12
    and nickname = btrim(nickname)
    and nickname !~ '[[:cntrl:]]'
  )
);

comment on table public.profiles is '학생 별명. 비밀번호·학번·실명은 저장하지 않는다.';
comment on column public.profiles.nickname is '2~12자, 앞뒤 공백/제어문자 불가';

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- items: 올린 물건
-- ---------------------------------------------------------------------------
create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null,
  category text not null,
  condition text not null,
  wanted_category text not null,
  size text,
  wanted_size text,
  subject text,
  photo_path text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint items_title_format check (
    char_length(title) between 1 and 50
    and title = btrim(title)
    and title !~ '[[:cntrl:]]'
  ),
  constraint items_category_check check (
    category in ('생활용품', '필기구', '학용품', '문제집', '교복', '체육복')
  ),
  constraint items_condition_check check (
    condition in ('새것', '거의 새것', '사용감 적음', '사용감 많음')
  ),
  constraint items_wanted_category_check check (
    wanted_category in ('생활용품', '필기구', '학용품', '문제집', '교복', '체육복', '아무거나')
  ),
  -- 교복·체육복은 줄 사이즈와 받고 싶은 사이즈가 반드시 있어야 하고,
  -- 다른 종류에서는 사이즈 칸이 비어 있어야 한다.
  constraint items_size_check check (
    (
      category in ('교복', '체육복')
      and size is not null
      and char_length(size) between 1 and 20
      and size = btrim(size)
      and size !~ '[[:cntrl:]]'
      and wanted_size is not null
      and char_length(wanted_size) between 1 and 20
      and wanted_size = btrim(wanted_size)
      and wanted_size !~ '[[:cntrl:]]'
    )
    or (
      category not in ('교복', '체육복')
      and size is null
      and wanted_size is null
    )
  ),
  -- 문제집은 과목이 반드시 있어야 하고, 다른 종류에서는 비어 있어야 한다.
  constraint items_subject_check check (
    (
      category = '문제집'
      and subject is not null
      and char_length(subject) between 1 and 30
      and subject = btrim(subject)
      and subject !~ '[[:cntrl:]]'
    )
    or (
      category <> '문제집'
      and subject is null
    )
  ),
  -- 사진은 반드시 본인 폴더(=<user_id>/파일명) 안의 이미지 파일이어야 한다.
  constraint items_photo_path_check check (
    photo_path ~ ('^' || user_id::text || '/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$')
  )
);

comment on table public.items is '물물교환에 올라온 물건. 사진 경로는 <user_id>/<uuid>.jpg 형식.';
comment on column public.items.size is '교복·체육복일 때 줄 사이즈';
comment on column public.items.wanted_size is '교복·체육복일 때 받고 싶은 사이즈';
comment on column public.items.subject is '문제집일 때 과목';

create index items_created_at_idx on public.items (created_at desc);
create index items_category_created_at_idx on public.items (category, created_at desc);
create index items_user_id_created_at_idx on public.items (user_id, created_at desc);

create trigger items_set_updated_at
before update on public.items
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 가입 시 프로필 자동 생성 (별명은 signUp의 options.data.nickname)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nickname text;
begin
  v_nickname := btrim(coalesce(new.raw_user_meta_data ->> 'nickname', ''));

  -- 형식이 맞지 않으면(2~12자, 제어문자 없음) 안전한 기본 별명으로 대체한다.
  if v_nickname !~ '^[^[:cntrl:]]{2,12}$' then
    v_nickname := '학생' || substr(replace(new.id::text, '-', ''), 1, 4);
  end if;

  insert into public.profiles (id, nickname)
  values (new.id, v_nickname)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 권한 (defense in depth: RLS에 더해 표 권한도 최소화)
-- ---------------------------------------------------------------------------
revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.items from public, anon, authenticated;

grant select on table public.profiles to anon, authenticated;
grant insert, update on table public.profiles to authenticated;

grant select on table public.items to anon, authenticated;
grant insert, update, delete on table public.items to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: profiles
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;

create policy "profiles_select_everyone"
on public.profiles for select
to anon, authenticated
using (true);

create policy "profiles_insert_own"
on public.profiles for insert
to authenticated
with check (auth.uid() = id);

create policy "profiles_update_own"
on public.profiles for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

-- 삭제 정책은 두지 않는다. (계정 삭제 시 auth.users → profiles → items 순서로 cascade)

-- ---------------------------------------------------------------------------
-- RLS: items
-- ---------------------------------------------------------------------------
alter table public.items enable row level security;

create policy "items_select_everyone"
on public.items for select
to anon, authenticated
using (true);

create policy "items_insert_own"
on public.items for insert
to authenticated
with check (auth.uid() = user_id);

create policy "items_update_own"
on public.items for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "items_delete_own"
on public.items for delete
to authenticated
using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 사진 저장소: item-photos 버킷 + storage.objects RLS
--   경로 규칙: <auth.uid()>/<uuid>.jpg
--   읽기: 누구나 (목록은 로그인 없이 공개)
--   쓰기·수정·삭제: 본인 폴더만
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'item-photos',
  'item-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "item_photos_select_everyone"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'item-photos');

create policy "item_photos_insert_own"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'item-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "item_photos_update_own"
on storage.objects for update
to authenticated
using (
  bucket_id = 'item-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'item-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "item_photos_delete_own"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'item-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
