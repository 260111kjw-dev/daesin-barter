-- 물물교환 · 0004_my_matches_and_message_insert.sql
-- 1) 내 물건과 짝이 맞는(서로 교환 가능한) 다른 사람 물건 id를 한 번에 돌려주는 함수
-- 2) messages INSERT 권한을 필요한 칸으로만 제한 (id·created_at·남의 이름 조작 방지)

create or replace function public.my_match_ids()
returns setof uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct b.id
  from public.items a
  join public.items b
    on b.user_id <> a.user_id
   and b.status = 'available'
   and public.wants_item(b, a)
   and public.wants_item(a, b)
  where a.user_id = auth.uid()
    and a.status = 'available';
$$;

comment on function public.my_match_ids() is '로그인한 학생의 교환 가능한 물건과 서로 짝이 맞는 다른 학생의 물건 id 목록.';

revoke all on function public.my_match_ids() from public, anon;
grant execute on function public.my_match_ids() to authenticated;

revoke insert on table public.messages from authenticated;
grant insert (exchange_id, sender_id, kind, body) on table public.messages to authenticated;
