-- 물물교환 · 0006_offers_unread_plan_note.sql
-- ① 한 줄 설명  ② 먼저 제안하기와 거절 기록  ③ 약속 버튼(시간+장소)
-- ④ 새 소식(안 읽음)  ⑤ 종류별로 가장 많이 찾는 물건

-- 1) 한 줄 설명 (선택, 60자까지, 전화번호 금지)
alter table public.items add column note text;
alter table public.items add constraint items_note_check check (
  note is null
  or (
    char_length(note) between 1 and 60
    and note = btrim(note)
    and note !~ '[[:cntrl:]]'
    and note !~ '(^|[^0-9])0[0-9]{1,2}[-. ]?[0-9]{3,4}[-. ]?[0-9]{4}([^0-9]|$)'
  )
);
grant insert (note), update (note) on table public.items to authenticated;

-- 2) 제안(offer)과 거절 기록
alter table public.exchanges
  add column kind text not null default 'match',
  add column declined boolean not null default false;
alter table public.exchanges add constraint exchanges_kind_check check (kind in ('match', 'offer'));
alter table public.exchanges add constraint exchanges_declined_check check (not declined or status = 'cancelled');
comment on column public.exchanges.kind is 'match: 서로 원하는 짝, offer: 짝이 맞지 않아도 먼저 보낸 제안';
comment on column public.exchanges.declined is '받은 사람이 대기 중 신청을 직접 거절했는지';

create or replace function public.request_exchange(p_my_item uuid, p_target_item uuid)
returns public.exchanges
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_mine public.items%rowtype;
  v_target public.items%rowtype;
  v_ex public.exchanges%rowtype;
  v_kind text;
begin
  if v_uid is null then
    raise exception '로그인이 필요해요.' using errcode = '28000';
  end if;
  if p_my_item is null or p_target_item is null or p_my_item = p_target_item then
    raise exception '내 물건끼리는 교환할 수 없어요.' using errcode = 'BX102';
  end if;

  perform 1 from public.items where id in (p_my_item, p_target_item) order by id for update;
  select * into v_mine from public.items where id = p_my_item;
  select * into v_target from public.items where id = p_target_item;

  if v_mine.id is null or v_target.id is null then
    raise exception '물건을 찾을 수 없어요.' using errcode = 'BX103';
  end if;
  if v_mine.user_id <> v_uid then
    raise exception '내 물건으로만 교환을 신청할 수 있어요.' using errcode = 'BX103';
  end if;
  if v_target.user_id = v_uid then
    raise exception '내 물건끼리는 교환할 수 없어요.' using errcode = 'BX102';
  end if;
  if v_mine.status <> 'available' or v_target.status <> 'available' then
    raise exception '이미 예약 중이거나 교환 완료된 물건이에요. 다른 물건을 골라 주세요.' using errcode = 'BX101';
  end if;

  select * into v_ex
    from public.exchanges
   where status = 'pending'
     and (
       (item_a = p_my_item and item_b = p_target_item)
       or (item_a = p_target_item and item_b = p_my_item)
     )
   order by created_at desc
   limit 1;

  if found then
    if v_ex.requester_id = v_uid then
      return v_ex;
    end if;
    return public._accept_exchange(v_ex.id, v_uid);
  end if;

  -- 상대가 직접 거절한 같은 물건 조합으로는 다시 신청할 수 없다.
  if exists (
    select 1 from public.exchanges
     where requester_id = v_uid
       and item_a = p_my_item
       and item_b = p_target_item
       and declined
  ) then
    raise exception '상대방이 거절한 조합이에요. 다른 물건으로 제안해 보세요.' using errcode = 'BX107';
  end if;

  -- 여러 사람에게 마구 보내지 못하게 대답을 기다리는 신청 수를 제한한다.
  if (select count(*) from public.exchanges where requester_id = v_uid and status = 'pending') >= 10 then
    raise exception '대답을 기다리는 신청이 10개예요. 답을 받은 뒤에 다시 보내 주세요.' using errcode = 'BX108';
  end if;

  v_kind := case
    when public.wants_item(v_mine, v_target) and public.wants_item(v_target, v_mine) then 'match'
    else 'offer'
  end;

  insert into public.exchanges (item_a, item_b, requester_id, owner_id, status, requester_agreed_at, kind)
  values (p_my_item, p_target_item, v_uid, v_target.user_id, 'pending', now(), v_kind)
  returning * into v_ex;
  return v_ex;
end;
$$;

create or replace function public.cancel_exchange(p_exchange_id uuid)
returns public.exchanges
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ex public.exchanges%rowtype;
begin
  if v_uid is null then
    raise exception '로그인이 필요해요.' using errcode = '28000';
  end if;
  select * into v_ex from public.exchanges where id = p_exchange_id for update;
  if not found then
    raise exception '교환을 찾을 수 없어요.' using errcode = 'BX103';
  end if;
  if v_uid not in (v_ex.requester_id, v_ex.owner_id) then
    raise exception '이 교환은 당사자만 볼 수 있어요.' using errcode = 'BX103';
  end if;
  if v_ex.status not in ('pending', 'accepted') then
    raise exception '이미 끝난 교환은 취소할 수 없어요.' using errcode = 'BX104';
  end if;

  if v_ex.status = 'accepted' then
    perform 1 from public.items where id in (v_ex.item_a, v_ex.item_b) order by id for update;
    perform set_config('app.exchange', 'on', true);
    update public.items
       set status = 'available'
     where id in (v_ex.item_a, v_ex.item_b)
       and status = 'reserved';
  end if;

  update public.exchanges
     set status = 'cancelled',
         cancelled_at = now(),
         cancelled_by = v_uid,
         declined = (v_ex.status = 'pending' and v_uid = v_ex.owner_id)
   where id = v_ex.id
  returning * into v_ex;
  return v_ex;
end;
$$;

-- 3) 약속 버튼: 정해진 시간과 장소로만 만든 문장을 허용 (예전 장소 카드도 그대로 인정)
alter table public.messages drop constraint messages_body_check;
alter table public.messages add constraint messages_body_check check (
  (
    kind = 'place'
    and (
      body in ('도서관 앞', '급식실 앞')
      or body ~ '^(점심시간|저녁시간|종례 후)에 (도서관|급식실|교실) 앞에서 만나요$'
    )
  )
  or (
    kind = 'text'
    and char_length(body) between 1 and 500
    and body = btrim(body)
    and body !~ '[[:cntrl:]]'
  )
);

-- 4) 새 소식: 교환마다 내가 마지막으로 본 시각
create table public.exchange_reads (
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (exchange_id, user_id)
);
comment on table public.exchange_reads is '교환 화면을 마지막으로 본 시각. 쓰기는 public.mark_exchange_read 함수로만 가능.';
create index exchange_reads_user_idx on public.exchange_reads (user_id);
alter table public.exchange_reads enable row level security;
revoke all on table public.exchange_reads from public, anon, authenticated;
grant select on table public.exchange_reads to authenticated;
create policy "exchange_reads_select_own"
on public.exchange_reads for select
to authenticated
using (user_id = (select auth.uid()));

create function public.mark_exchange_read(p_exchange_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '로그인이 필요해요.' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.exchanges
     where id = p_exchange_id and v_uid in (requester_id, owner_id)
  ) then
    raise exception '이 교환은 당사자만 볼 수 있어요.' using errcode = 'BX103';
  end if;
  insert into public.exchange_reads (exchange_id, user_id, read_at)
  values (p_exchange_id, v_uid, now())
  on conflict (exchange_id, user_id) do update set read_at = excluded.read_at;
end;
$$;

-- 새 소식이 있는 교환 목록 (security invoker라서 RLS가 당사자 것만 보여 준다)
create function public.my_unread_exchanges()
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

-- 5) 종류별로 가장 많이 찾는 물건: 받고 싶은 종류로 고른 학생 수 ('아무거나'는 제외)
create function public.popular_categories()
returns table (category text, wanted_count bigint, available_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    w.wanted_category,
    count(distinct w.user_id)::bigint,
    (select count(*) from public.items i
      where i.category = w.wanted_category and i.status = 'available')::bigint
  from public.items w
  where w.status <> 'completed'
    and w.wanted_category <> '아무거나'
  group by w.wanted_category
  order by 2 desc, 3 asc, 1;
$$;

revoke all on function public.mark_exchange_read(uuid) from public, anon;
grant execute on function public.mark_exchange_read(uuid) to authenticated;
revoke all on function public.my_unread_exchanges() from public, anon;
grant execute on function public.my_unread_exchanges() to authenticated;
revoke all on function public.popular_categories() from public;
grant execute on function public.popular_categories() to anon, authenticated;
