-- 대신교환 · 0007_consumer_polish.sql
-- ① 종류에 '기타' 추가  ② 약속에 날짜 추가  ③ 거절·약속 취소도 새 소식으로 알림

-- 1) 종류: '기타'
alter table public.items drop constraint items_category_check;
alter table public.items add constraint items_category_check check (
  category in ('생활용품', '필기구', '학용품', '문제집', '교복', '체육복', '기타')
);
alter table public.items drop constraint items_wanted_category_check;
alter table public.items add constraint items_wanted_category_check check (
  wanted_category in ('생활용품', '필기구', '학용품', '문제집', '교복', '체육복', '기타', '아무거나')
);

-- 2) 약속: '12월 29일(화) 점심시간에 도서관 앞에서 만나요' (예전 문장도 그대로 인정)
alter table public.messages drop constraint messages_body_check;
alter table public.messages add constraint messages_body_check check (
  (
    kind = 'place'
    and (
      body in ('도서관 앞', '급식실 앞')
      or body ~ '^([0-9]{1,2}월 [0-9]{1,2}일\([일월화수목금토]\) )?(점심시간|저녁시간|종례 후)에 (도서관|급식실|교실) 앞에서 만나요$'
    )
  )
  or (
    kind = 'text'
    and char_length(body) between 1 and 500
    and body = btrim(body)
    and body !~ '[[:cntrl:]]'
  )
);

-- 3) 새 소식: 상대가 약속을 취소했거나, 내 신청이 거절·자동 취소됐을 때도 알린다.
create or replace function public.my_unread_exchanges()
returns table (exchange_id uuid, reason text)
language sql
stable
security invoker
set search_path = ''
as $$
  select x.id, x.reason
  from (
    select
      e.id,
      case
        when e.status = 'cancelled'
             and e.cancelled_by is distinct from (select auth.uid())
             and (e.owner_agreed_at is not null or e.requester_id = (select auth.uid()))
             and e.cancelled_at > coalesce(r.read_at, '-infinity'::timestamptz)
          then 'cancelled'
        when e.status = 'pending' and e.owner_id = (select auth.uid()) and r.read_at is null
          then 'request'
        when e.status in ('accepted', 'completed') and exists (
          select 1 from public.messages m
           where m.exchange_id = e.id
             and m.sender_id <> (select auth.uid())
             and m.created_at > coalesce(r.read_at, '-infinity'::timestamptz)
        ) then 'message'
        when e.status = 'accepted' and e.requester_id = (select auth.uid())
             and e.owner_agreed_at > coalesce(r.read_at, '-infinity'::timestamptz)
          then 'accepted'
        when e.status in ('accepted', 'completed')
             and (case when e.requester_id = (select auth.uid())
                       then e.owner_completed_at else e.requester_completed_at end)
                 > coalesce(r.read_at, '-infinity'::timestamptz)
          then 'completed'
      end as reason
    from public.exchanges e
    left join public.exchange_reads r
      on r.exchange_id = e.id and r.user_id = (select auth.uid())
    where (select auth.uid()) in (e.requester_id, e.owner_id)
  ) x
  where x.reason is not null;
$$;
