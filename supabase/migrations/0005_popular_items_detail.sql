-- 물물교환 · 0005_popular_items_detail.sql
-- '가장 많이 찾는 물건' 순위에 받고 싶은 세부 조건(과목/사이즈)도 함께 돌려줍니다.
-- (반환 칸이 늘어나므로 함수를 지우고 다시 만든 뒤 실행 권한을 다시 줍니다.)

drop function if exists public.popular_items(integer);

create function public.popular_items(p_limit integer default 5)
returns table (
  item_id uuid,
  title text,
  category text,
  condition text,
  wanted_category text,
  wanted_subject text,
  wanted_uniform_size text,
  photo_path text,
  user_id uuid,
  nickname text,
  wanted_count bigint,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    i.id as item_id,
    i.title,
    i.category,
    i.condition,
    i.wanted_category,
    i.wanted_subject,
    i.wanted_uniform_size,
    i.photo_path,
    i.user_id,
    p.nickname,
    count(distinct w.user_id)::bigint as wanted_count,
    i.created_at
  from public.items i
  join public.profiles p on p.id = i.user_id
  join public.items w on public.wants_item(w, i)
  where i.status = 'available'
    and w.status = 'available'
  group by i.id, p.nickname
  order by wanted_count desc, i.created_at desc
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;

comment on function public.popular_items(integer) is
  '교환 가능한 물건 중 다른 학생들의 교환 가능한 물건이 받고 싶어 하는 대상으로 꼽힌 수(사람 기준) 순위.';

revoke all on function public.popular_items(integer) from public;
grant execute on function public.popular_items(integer) to anon, authenticated;
