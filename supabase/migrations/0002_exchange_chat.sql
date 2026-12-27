-- 물물교환 · 0002_exchange_chat.sql
-- ① 받고 싶은 과목/사이즈 칸 추가  ② 교환(신청·성립·완료·취소)  ③ 실시간 채팅  ④ 신고
--  ⑤ 인기(가장 많이 찾는) 물건  ⑥ 짝 찾기
--
-- 원칙
--  * 새 표(exchanges, messages, reports) 모두 RLS를 켠다.
--  * 교환 상태(exchanges.status)와 물건 상태(items.status)는
--    security definer 데이터베이스 함수로만 바꿀 수 있다. (직접 UPDATE 금지)
--  * 대화는 성립된(accepted/completed) 교환의 두 당사자만 읽을 수 있고,
--    메시지는 성립된(accepted) 교환의 두 당사자만 보낼 수 있다.

-- ---------------------------------------------------------------------------
-- 1) items: 교환 상태 + 받고 싶은 과목/사이즈
-- ---------------------------------------------------------------------------

alter table public.items
  add column status text not null default 'available',
  add column wanted_subject text,
  add column wanted_uniform_size text;

-- 기존 물건이 있으면 새 칸에 맞게 채워 넣는다. (기존 값 자체는 그대로 둔다)
update public.items
   set wanted_uniform_size = coalesce(nullif(btrim(wanted_size), ''), '상관없음')
 where wanted_category in ('교복', '체육복')
   and wanted_uniform_size is null;

update public.items
   set wanted_subject = '상관없음'
 where wanted_category = '문제집'
   and wanted_subject is null;

update public.items
   set wanted_subject = null,
       wanted_uniform_size = null
 where wanted_category not in ('문제집', '교복', '체육복');

alter table public.items drop constraint items_size_check;

-- 내가 주는 교복·체육복은 '줄 사이즈'가 있어야 한다.
alter table public.items add constraint items_size_check check (
  (
    category in ('교복', '체육복')
    and size is not null
    and char_length(size) between 1 and 20
    and size = btrim(size)
    and size !~ '[[:cntrl:]]'
  )
  or (
    category not in ('교복', '체육복')
    and size is null
  )
);

-- 받고 싶은 종류가 문제집이면 받고 싶은 과목, 교복/체육복이면 받고 싶은 사이즈가 있어야 한다.
-- (내가 주는 물건의 종류와는 상관없다. '상관없음'도 값으로 인정한다.)
alter table public.items add constraint items_wanted_detail_check check (
  (
    wanted_category = '문제집'
    and wanted_subject is not null
    and char_length(wanted_subject) between 1 and 30
    and wanted_subject = btrim(wanted_subject)
    and wanted_subject !~ '[[:cntrl:]]'
    and wanted_uniform_size is null
  )
  or (
    wanted_category in ('교복', '체육복')
    and wanted_uniform_size is not null
    and char_length(wanted_uniform_size) between 1 and 20
    and wanted_uniform_size = btrim(wanted_uniform_size)
    and wanted_uniform_size !~ '[[:cntrl:]]'
    and wanted_subject is null
  )
  or (
    wanted_category not in ('문제집', '교복', '체육복')
    and wanted_subject is null
    and wanted_uniform_size is null
  )
);

alter table public.items add constraint items_status_check check (
  status in ('available', 'reserved', 'completed')
);

-- 줄 사이즈/과목/사진 정리는 본인이 하되, status·user_id·id는 직접 바꿀 수 없다.
revoke insert, update on table public.items from authenticated;
grant insert (user_id, title, category, condition, wanted_category, size, wanted_size, subject, wanted_subject, wanted_uniform_size, photo_path)
  on table public.items to authenticated;
grant update (title, category, condition, wanted_category, size, wanted_size, subject, wanted_subject, wanted_uniform_size, photo_path)
  on table public.items to authenticated;

-- 예약 중/교환 완료 물건은 고치거나 지울 수 없고, 상태 변경은 교환 함수 안에서만 허용한다.
create or replace function public.guard_item_rows()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('reserved', 'completed') then
      raise exception '예약 중이거나 교환 완료된 물건은 삭제할 수 없어요.' using errcode = 'BX105';
    end if;
    return old;
  end if;

  if current_setting('app.exchange', true) is distinct from 'on' then
    if new.status is distinct from old.status then
      raise exception '교환 상태는 교환 기능을 통해서만 바꿀 수 있어요.' using errcode = 'BX105';
    end if;
    if old.status <> 'available' then
      raise exception '예약 중이거나 교환 완료된 물건은 고칠 수 없어요.' using errcode = 'BX105';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_item_rows() from public, anon, authenticated;

drop trigger if exists items_guard on public.items;
create trigger items_guard
before update or delete on public.items
for each row execute function public.guard_item_rows();

-- ---------------------------------------------------------------------------
-- 2) exchanges: 교환 (한쪽이 신청 → 둘 다 동의하면 성립 → 둘 다 완료하면 완료)
-- ---------------------------------------------------------------------------

create table public.exchanges (
  id uuid primary key default gen_random_uuid(),
  item_a uuid not null references public.items (id) on delete cascade,
  item_b uuid not null references public.items (id) on delete cascade,
  requester_id uuid not null references public.profiles (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending',
  requester_agreed_at timestamptz not null default now(),
  owner_agreed_at timestamptz,
  requester_completed_at timestamptz,
  owner_completed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint exchanges_status_check check (
    status in ('pending', 'accepted', 'completed', 'cancelled')
  ),
  constraint exchanges_distinct_items check (item_a <> item_b),
  constraint exchanges_distinct_users check (requester_id <> owner_id),
  constraint exchanges_status_timestamps check (
    (
      status = 'pending'
      and owner_agreed_at is null
      and requester_completed_at is null
      and owner_completed_at is null
      and completed_at is null
      and cancelled_at is null
    )
    or (
      status = 'accepted'
      and owner_agreed_at is not null
      and requester_completed_at is null
      and owner_completed_at is null
      and completed_at is null
      and cancelled_at is null
    )
    or (
      status = 'completed'
      and owner_agreed_at is not null
      and requester_completed_at is not null
      and owner_completed_at is not null
      and completed_at is not null
      and cancelled_at is null
    )
    or (
      status = 'cancelled'
      and completed_at is null
      and cancelled_at is not null
    )
  )
);

comment on table public.exchanges is '물건 교환 기록. 상태 변경은 public.request_exchange/agree_exchange/cancel_exchange/complete_exchange 함수로만 가능.';
comment on column public.exchanges.item_a is '교환을 신청한 사람(requester)의 물건';
comment on column public.exchanges.item_b is '교환을 받은 사람(owner)의 물건';

create index exchanges_requester_idx on public.exchanges (requester_id);
create index exchanges_owner_idx on public.exchanges (owner_id);
create index exchanges_item_a_idx on public.exchanges (item_a);
create index exchanges_item_b_idx on public.exchanges (item_b);

-- 같은 두 물건으로 진행 중(pending/accepted)인 교환은 하나만.
create unique index exchanges_active_pair_idx
  on public.exchanges (item_a, item_b)
  where status in ('pending', 'accepted');

create trigger exchanges_set_updated_at
before update on public.exchanges
for each row execute function public.set_updated_at();

alter table public.exchanges enable row level security;

revoke all on table public.exchanges from public, anon, authenticated;
grant select on table public.exchanges to authenticated;

create policy "exchanges_select_participants"
on public.exchanges for select
to authenticated
using (auth.uid() in (requester_id, owner_id));

-- ---------------------------------------------------------------------------
-- 3) messages: 성립된 교환의 두 당사자만 쓰는 실시간 채팅
-- ---------------------------------------------------------------------------

create table public.messages (
  id bigint generated always as identity primary key,
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'text',
  body text not null,
  created_at timestamptz not null default now(),

  constraint messages_kind_check check (kind in ('text', 'place')),
  constraint messages_body_check check (
    (kind = 'place' and body in ('도서관 앞', '급식실 앞'))
    or (
      kind = 'text'
      and char_length(body) between 1 and 500
      and body = btrim(body)
      and body !~ '[[:cntrl:]]'
    )
  )
);

create index messages_exchange_created_idx on public.messages (exchange_id, created_at, id);

comment on table public.messages is '교환 채팅 메시지. 대화는 성립(accepted)·완료(completed)된 교환의 두 당사자만 읽을 수 있다.';

alter table public.messages enable row level security;

revoke all on table public.messages from public, anon, authenticated;
grant select, insert on table public.messages to authenticated;
grant usage, select on sequence public.messages_id_seq to authenticated;

create policy "messages_select_participants"
on public.messages for select
to authenticated
using (
  exists (
    select 1
    from public.exchanges e
    where e.id = messages.exchange_id
      and auth.uid() in (e.requester_id, e.owner_id)
      and e.status in ('accepted', 'completed')
  )
);

create policy "messages_insert_participants"
on public.messages for insert
to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1
    from public.exchanges e
    where e.id = messages.exchange_id
      and auth.uid() in (e.requester_id, e.owner_id)
      and e.status = 'accepted'
  )
);

-- ---------------------------------------------------------------------------
-- 4) reports: 채팅 신고 (넣기는 함수로만, 읽기는 내가 한 신고만)
-- ---------------------------------------------------------------------------

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  exchange_id uuid not null references public.exchanges (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reported_user_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null,
  detail text,
  created_at timestamptz not null default now(),

  constraint reports_reason_check check (
    reason in ('전화번호·개인정보를 물어봐요', '불쾌한 말을 해요', '약속을 지키지 않아요', '기타')
  ),
  constraint reports_detail_check check (
    detail is null
    or (
      char_length(detail) between 1 and 200
      and detail = btrim(detail)
      and detail !~ '[[:cntrl:]]'
    )
  ),
  constraint reports_not_self check (reporter_id <> reported_user_id)
);

comment on table public.reports is '교환 채팅 신고. 넣기는 public.report_exchange 함수로만 가능.';

create index reports_exchange_idx on public.reports (exchange_id);
create index reports_reporter_idx on public.reports (reporter_id);

alter table public.reports enable row level security;

revoke all on table public.reports from public, anon, authenticated;
grant select on table public.reports to authenticated;

create policy "reports_select_own"
on public.reports for select
to authenticated
using (reporter_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 5) 짝 찾기 · 가장 많이 찾는 물건 (읽기 전용 함수)
-- ---------------------------------------------------------------------------

-- w(찾는 사람의 물건)가 i(후보 물건)를 받고 싶어 하는지.
--  * '아무거나'는 모든 종류와 맞는다.
--  * 문제집끼리는 받고 싶은 과목이 '상관없음'이거나 후보의 과목과 같아야 한다.
--  * 교복/체육복끼리는 받고 싶은 사이즈가 '상관없음'이거나 후보의 사이즈와 같아야 한다.
--  * 자기 물건끼리는 맞지 않는다.
create or replace function public.wants_item(w public.items, i public.items)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    w.user_id <> i.user_id
    and (w.wanted_category = '아무거나' or w.wanted_category = i.category)
    and (
      w.wanted_category <> '문제집'
      or coalesce(w.wanted_subject, '상관없음') = '상관없음'
      or lower(btrim(w.wanted_subject)) = lower(btrim(coalesce(i.subject, '')))
    )
    and (
      w.wanted_category not in ('교복', '체육복')
      or coalesce(w.wanted_uniform_size, '상관없음') = '상관없음'
      or lower(btrim(w.wanted_uniform_size)) = lower(btrim(coalesce(i.size, '')))
    );
$$;

-- 짝 찾기: A가 B를 원하고 B도 A를 원하는, 교환 가능한(available) 다른 사람의 물건 id 목록.
create or replace function public.find_match_ids(p_item_id uuid)
returns setof uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select b.id
  from public.items a
  join public.items b
    on b.id <> a.id
   and b.status = 'available'
   and public.wants_item(b, a)
   and public.wants_item(a, b)
  where a.id = p_item_id
    and a.status = 'available'
  order by b.created_at desc;
$$;

-- 가장 많이 찾는 물건: 교환 가능한 물건 중, 다른 학생들의 '교환 가능한 물건'이
-- 몇 명에게나 받고 싶은 대상으로 꼽히는지 센다. (같은 학생이 여러 물건으로 원해도 1명)
create or replace function public.popular_items(p_limit integer default 5)
returns table (
  item_id uuid,
  title text,
  category text,
  condition text,
  wanted_category text,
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

-- ---------------------------------------------------------------------------
-- 6) 교환 상태 변경 함수 (security definer)
--    규칙: 물건 행을 id 순서로 먼저 잠그고, 그다음 교환 행을 잠근다.
-- ---------------------------------------------------------------------------

-- 내부 도우미: 교환을 성립(accepted)시킨다. 호출하는 쪽이 두 물건을 이미 잠근 상태여야 한다.
create or replace function public._accept_exchange(p_exchange_id uuid, p_actor uuid)
returns public.exchanges
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ex public.exchanges%rowtype;
  v_a public.items%rowtype;
  v_b public.items%rowtype;
begin
  select * into v_ex from public.exchanges where id = p_exchange_id for update;
  if not found then
    raise exception '교환을 찾을 수 없어요.' using errcode = 'BX103';
  end if;
  if p_actor is null or p_actor not in (v_ex.requester_id, v_ex.owner_id) then
    raise exception '이 교환은 당사자만 볼 수 있어요.' using errcode = 'BX103';
  end if;
  if v_ex.status = 'accepted' or v_ex.status = 'completed' then
    return v_ex;
  end if;
  if v_ex.status <> 'pending' then
    raise exception '취소된 교환은 다시 성립시킬 수 없어요.' using errcode = 'BX104';
  end if;
  -- 신청한 사람은 이미 동의한 상태다. 받은 사람(owner)이 동의해야 성립한다.
  if p_actor <> v_ex.owner_id then
    return v_ex;
  end if;
  if v_ex.owner_agreed_at is not null then
    return v_ex;
  end if;

  select * into v_a from public.items where id = v_ex.item_a;
  select * into v_b from public.items where id = v_ex.item_b;
  if v_a.status <> 'available' or v_b.status <> 'available' then
    raise exception '이미 예약 중이거나 교환 완료된 물건이 있어 교환을 성립시킬 수 없어요.' using errcode = 'BX101';
  end if;

  perform set_config('app.exchange', 'on', true);

  update public.exchanges
     set status = 'accepted',
         owner_agreed_at = now()
   where id = v_ex.id
  returning * into v_ex;

  update public.items
     set status = 'reserved'
   where id in (v_ex.item_a, v_ex.item_b);

  -- 이 두 물건이 걸린 다른 대기 중 교환은 자동으로 취소한다.
  update public.exchanges
     set status = 'cancelled',
         cancelled_at = now(),
         cancelled_by = p_actor
   where status = 'pending'
     and id <> v_ex.id
     and (
       item_a in (v_ex.item_a, v_ex.item_b)
       or item_b in (v_ex.item_a, v_ex.item_b)
     );

  return v_ex;
end;
$$;

-- 교환 신청(내 물건 → 상대 물건). 상대가 이미 나에게 신청해 둔 교환이 있으면
-- 이 호출로 바로 성립한다. (두 사람 모두 '교환할래요'를 누른 셈)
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
    -- 내가 먼저 신청해 둔 교환을 다시 누른 경우: 그대로 대기 상태를 돌려준다.
    if v_ex.requester_id = v_uid then
      return v_ex;
    end if;
    -- 상대가 먼저 신청해 둔 교환: 내가 동의하는 것이므로 성립시킨다.
    return public._accept_exchange(v_ex.id, v_uid);
  end if;

  insert into public.exchanges (item_a, item_b, requester_id, owner_id, status, requester_agreed_at)
  values (p_my_item, p_target_item, v_uid, v_target.user_id, 'pending', now())
  returning * into v_ex;

  return v_ex;
end;
$$;

-- 교환 화면에서 받은 사람(owner)이 '교환할래요'를 누를 때.
create or replace function public.agree_exchange(p_exchange_id uuid)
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

  select * into v_ex from public.exchanges where id = p_exchange_id;
  if not found then
    raise exception '교환을 찾을 수 없어요.' using errcode = 'BX103';
  end if;
  if v_uid not in (v_ex.requester_id, v_ex.owner_id) then
    raise exception '이 교환은 당사자만 볼 수 있어요.' using errcode = 'BX103';
  end if;

  if v_ex.status = 'pending' and v_uid = v_ex.owner_id then
    perform 1 from public.items where id in (v_ex.item_a, v_ex.item_b) order by id for update;
  end if;

  return public._accept_exchange(p_exchange_id, v_uid);
end;
$$;

-- 약속 취소: 대기 중이거나 성립된 교환을 취소하고, 물건을 다시 교환 가능으로 돌린다.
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
         cancelled_by = v_uid
   where id = v_ex.id
  returning * into v_ex;

  return v_ex;
end;
$$;

-- 교환 완료: 두 사람 모두 누르면 완료로 바꾸고 물건도 교환 완료로 남긴다.
create or replace function public.complete_exchange(p_exchange_id uuid)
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
  if v_ex.status = 'completed' then
    return v_ex;
  end if;
  if v_ex.status <> 'accepted' then
    raise exception '성립된 교환만 완료할 수 있어요.' using errcode = 'BX104';
  end if;

  if v_uid = v_ex.requester_id then
    v_ex.requester_completed_at := coalesce(v_ex.requester_completed_at, now());
  else
    v_ex.owner_completed_at := coalesce(v_ex.owner_completed_at, now());
  end if;

  if v_ex.requester_completed_at is not null and v_ex.owner_completed_at is not null then
    perform 1 from public.items where id in (v_ex.item_a, v_ex.item_b) order by id for update;
    perform set_config('app.exchange', 'on', true);
    update public.items
       set status = 'completed'
     where id in (v_ex.item_a, v_ex.item_b)
       and status = 'reserved';
    v_ex.status := 'completed';
    v_ex.completed_at := now();
  end if;

  update public.exchanges
     set status = v_ex.status,
         requester_completed_at = v_ex.requester_completed_at,
         owner_completed_at = v_ex.owner_completed_at,
         completed_at = v_ex.completed_at
   where id = v_ex.id
  returning * into v_ex;

  return v_ex;
end;
$$;

-- 신고: 성립/완료된 교환의 당사자만, 상대방을 신고할 수 있다.
create or replace function public.report_exchange(p_exchange_id uuid, p_reason text, p_detail text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ex public.exchanges%rowtype;
  v_reported uuid;
  v_detail text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception '로그인이 필요해요.' using errcode = '28000';
  end if;

  select * into v_ex from public.exchanges where id = p_exchange_id;
  if not found then
    raise exception '교환을 찾을 수 없어요.' using errcode = 'BX103';
  end if;
  if v_uid not in (v_ex.requester_id, v_ex.owner_id) then
    raise exception '이 교환은 당사자만 볼 수 있어요.' using errcode = 'BX103';
  end if;
  if v_ex.status not in ('accepted', 'completed') then
    raise exception '성립된 교환에서만 신고할 수 있어요.' using errcode = 'BX104';
  end if;
  if p_reason is null or p_reason not in (
    '전화번호·개인정보를 물어봐요', '불쾌한 말을 해요', '약속을 지키지 않아요', '기타'
  ) then
    raise exception '신고 사유를 골라 주세요.' using errcode = 'BX106';
  end if;

  v_detail := nullif(btrim(coalesce(p_detail, '')), '');
  if v_detail is not null and char_length(v_detail) > 200 then
    raise exception '신고 내용은 200자 이하로 적어 주세요.' using errcode = 'BX106';
  end if;
  if v_detail is not null and v_detail ~ '[[:cntrl:]]' then
    raise exception '신고 내용에 쓸 수 없는 글자가 있어요.' using errcode = 'BX106';
  end if;

  v_reported := case when v_uid = v_ex.requester_id then v_ex.owner_id else v_ex.requester_id end;

  insert into public.reports (exchange_id, reporter_id, reported_user_id, reason, detail)
  values (p_exchange_id, v_uid, v_reported, p_reason, v_detail)
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7) 함수 권한
-- ---------------------------------------------------------------------------

revoke all on function public.wants_item(public.items, public.items) from public, anon, authenticated;
grant execute on function public.wants_item(public.items, public.items) to anon, authenticated;

revoke all on function public.find_match_ids(uuid) from public, anon;
grant execute on function public.find_match_ids(uuid) to anon, authenticated;

revoke all on function public.popular_items(integer) from public, anon;
grant execute on function public.popular_items(integer) to anon, authenticated;

revoke all on function public._accept_exchange(uuid, uuid) from public, anon, authenticated;

revoke all on function public.request_exchange(uuid, uuid) from public, anon;
grant execute on function public.request_exchange(uuid, uuid) to authenticated;

revoke all on function public.agree_exchange(uuid) from public, anon;
grant execute on function public.agree_exchange(uuid) to authenticated;

revoke all on function public.cancel_exchange(uuid) from public, anon;
grant execute on function public.cancel_exchange(uuid) to authenticated;

revoke all on function public.complete_exchange(uuid) from public, anon;
grant execute on function public.complete_exchange(uuid) to authenticated;

revoke all on function public.report_exchange(uuid, text, text) from public, anon;
grant execute on function public.report_exchange(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8) 실시간(Realtime): messages, exchanges 변경을 RLS가 허용된 사람에게만 보낸다.
-- ---------------------------------------------------------------------------

alter table public.messages replica identity full;
alter table public.exchanges replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'exchanges'
  ) then
    alter publication supabase_realtime add table public.exchanges;
  end if;
end;
$$;
