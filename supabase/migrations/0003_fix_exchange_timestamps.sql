-- 물물교환 · 0003_fix_exchange_timestamps.sql
-- 교환 완료는 두 사람이 각각 한 번씩 누른다. 한 사람만 누른 'accepted' 상태에서도
-- requester_completed_at / owner_completed_at 한쪽이 채워질 수 있으므로 CHECK를 고친다.

alter table public.exchanges drop constraint exchanges_status_timestamps;

alter table public.exchanges add constraint exchanges_status_timestamps check (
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
);
