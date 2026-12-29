-- 대신교환 · 0008_likes_and_done_items.sql
-- ① 좋아요  ② 목록 순서: 교환 가능 → 예약 중 → 교환 완료

-- 1) 좋아요. 누가 무엇을 좋아하는지는 본인만 볼 수 있다.
--    user_id 를 profiles 가 아니라 auth.users 에 연결해야 items ↔ profiles 관계가 하나로 유지된다.
create table public.likes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create index likes_item_id_idx on public.likes (item_id);

alter table public.likes enable row level security;
revoke all on table public.likes from public, anon, authenticated;
grant select, delete on table public.likes to authenticated;
grant insert (item_id) on table public.likes to authenticated;

create policy likes_select_own on public.likes
  for select to authenticated using (user_id = (select auth.uid()));
create policy likes_insert_own on public.likes
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy likes_delete_own on public.likes
  for delete to authenticated using (user_id = (select auth.uid()));

-- 2) 목록에서 쓰는 순서 값
alter table public.items add column list_rank smallint
  generated always as (case status when 'available' then 0 when 'reserved' then 1 else 2 end) stored;
create index items_list_rank_idx on public.items (list_rank, created_at desc);
