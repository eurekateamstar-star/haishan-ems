-- =====================================================================
-- 004：衛福部 EMT 受訓紀錄（由爬蟲寫入，App 只讀）
-- 使用方式：Supabase → SQL Editor → 貼上 → Run（只要執行一次）
--
-- 權限：
--   * 隊員只讀得到自己的；分隊幹部讀得到自己分隊的
--   * App 不能寫入；只有爬蟲用 service_role 金鑰寫入（service_role 不受 RLS 限制）
-- =====================================================================

create table if not exists mohw_records (
  member_id     uuid primary key references members(id) on delete cascade,
  squad_id      smallint not null references squads(id),
  basic_info    jsonb not null default '{}',   -- 姓名、資格、服務狀態、服務單位、累計時數、必修時數、系統有效期間、證書有效期間、說明
  training_data jsonb not null default '[]',   -- 受訓紀錄（每筆一個物件）
  extend_data   jsonb not null default '[]',   -- 展延紀錄
  status        text  not null default 'ok',   -- ok / not_found / error
  message       text,
  fetched_at    timestamptz not null default now()
);
create index if not exists mohw_records_squad_idx on mohw_records (squad_id);

alter table mohw_records enable row level security;
drop policy if exists mohw_read on mohw_records;
create policy mohw_read on mohw_records for select to authenticated
  using (member_id = my_member_id() or can_admin_squad(squad_id));

revoke all on mohw_records from anon, authenticated;
grant select on mohw_records to authenticated;

-- 同步程式（service_role 金鑰）需要的權限：只讀隊員名單、讀寫 mohw_records
grant select on members to service_role;
grant select, insert, update on mohw_records to service_role;
