-- =====================================================================
-- 005：零用金從 Google 試算表同步到新系統
--
-- 試算表的 Apps Script 用「同步金鑰」呼叫 sync_fund_sheet()，
-- 把某一年（一個分頁）的收支整年換成試算表上的內容。
-- 同步金鑰只存雜湊值；這把鑰匙只能改「自己分隊的零用金」，動不到其他資料。
--
-- 用法（在 Supabase SQL Editor 以管理者身分執行）：
--   1. 執行這整份檔案（只要一次）
--   2. select set_fund_sync_key('海山');   ← 結果會顯示一組新的同步金鑰，只顯示這一次
--      把它貼到試算表 Apps Script 的「指令碼屬性」FUND_SYNC_KEY，不要貼到其他地方
--   想換金鑰就再執行一次第 2 步，舊的金鑰立刻失效。
-- =====================================================================

create table if not exists fund_sync_keys (
  squad_id   smallint primary key references squads(id) on delete cascade,
  key_hash   text not null,
  updated_at timestamptz not null default now()
);
alter table fund_sync_keys enable row level security;   -- 不開任何 policy：網站讀寫不到
revoke all on fund_sync_keys from anon, authenticated;

-- 產生（或更換）某分隊的同步金鑰；只有資料庫管理者能執行
create or replace function public.set_fund_sync_key(p_squad text)
returns text language plpgsql security definer set search_path = public as $$
declare sq smallint; k text;
begin
  select id into sq from squads where name = p_squad;
  if sq is null then raise exception '找不到分隊：%', p_squad; end if;
  k := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into fund_sync_keys (squad_id, key_hash) values (sq, encode(sha256(convert_to(k, 'UTF8')), 'hex'))
  on conflict (squad_id) do update set key_hash = excluded.key_hash, updated_at = now();
  return k;
end $$;
revoke all on function public.set_fund_sync_key(text) from public, anon, authenticated;

-- 試算表同步：p_rows = [{date:'2026-11-05', item:'…', income:0, expense:2831, note:'…'}, …]
-- 把 p_year 那一年的零用金整年換成 p_rows（收入、支出都是 0 的列會略過，例如「年度結餘」那一列）
create or replace function public.sync_fund_sheet(p_key text, p_year int, p_rows jsonb, p_opening bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  sq smallint; n int; bad int; before_bal bigint; total bigint;
  y0 date; y1 date;
begin
  select squad_id into sq from fund_sync_keys
   where key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if sq is null then return jsonb_build_object('ok', false, 'message', '同步金鑰不對，請重新設定'); end if;
  if p_year is null or p_year < 2000 or p_year > 2100 then
    return jsonb_build_object('ok', false, 'message', '年份不對：' || coalesce(p_year::text, '空白'));
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 2000 then
    return jsonb_build_object('ok', false, 'message', '資料格式不對');
  end if;
  y0 := make_date(p_year, 1, 1); y1 := make_date(p_year, 12, 31);

  -- 先檢查：日期要在這一年、項目不能空白、金額不能是負的；有錯就整批不寫
  select count(*) into bad from jsonb_array_elements(p_rows) e
   where (coalesce((e->>'income')::numeric, 0) > 0 or coalesce((e->>'expense')::numeric, 0) > 0)
     and (e->>'date' !~ '^\d{4}-\d{2}-\d{2}$'
          or (e->>'date')::date not between y0 and y1
          or coalesce(btrim(e->>'item'), '') = ''
          or coalesce((e->>'income')::numeric, 0) < 0 or coalesce((e->>'expense')::numeric, 0) < 0);
  if bad > 0 then
    return jsonb_build_object('ok', false, 'message', bad || ' 列的日期、項目或金額不對（日期要在 ' || p_year || ' 年），這次沒有同步');
  end if;

  delete from fund_entries where squad_id = sq and date between y0 and y1;
  -- created_at 依試算表的列順序遞增，同一天的幾筆才會照試算表的順序顯示
  insert into fund_entries (squad_id, date, item, income, expense, note, created_at)
  select sq, (e->>'date')::date, btrim(e->>'item'),
         round(coalesce((e->>'income')::numeric, 0))::int, round(coalesce((e->>'expense')::numeric, 0))::int,
         nullif(btrim(coalesce(e->>'note', '')), ''), now() + i * interval '1 millisecond'
    from jsonb_array_elements(p_rows) with ordinality as t(e, i)
   where coalesce((e->>'income')::numeric, 0) > 0 or coalesce((e->>'expense')::numeric, 0) > 0
   order by (e->>'date')::date, i;
  get diagnostics n = row_count;

  select coalesce(sum(income - expense), 0) into before_bal from fund_entries where squad_id = sq and date < y0;
  select coalesce(sum(income - expense), 0) into total from fund_entries where squad_id = sq;
  return jsonb_build_object('ok', true, 'count', n, 'balance', total, 'opening', before_bal,
    'opening_ok', p_opening is null or p_opening = before_bal);
end $$;
revoke all on function public.sync_fund_sheet(text, int, jsonb, bigint) from public;
grant execute on function public.sync_fund_sheet(text, int, jsonb, bigint) to anon, authenticated;
