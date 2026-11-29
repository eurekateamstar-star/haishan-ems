-- =====================================================================
-- 匯入隊員生日與身分證（在 Supabase SQL Editor 執行，資料不會經過 App 或對話）
--
-- 事前：
--   1. 已執行 migration_003_id_number.sql（members 要有 id_number 欄位）
--   2. 在 Table Editor 建好暫存表 tmp_secret，並匯入 CSV（三欄都用 text）
--      欄位：name（姓名）、birthday（生日）、id_number（身分證）
--      生日可以是民國「65.12.02」「65/12/2」或西元「1976-12-02」，都看得懂
-- 依序一段一段執行，每段看完結果再跑下一段。
-- =====================================================================

-- 【步驟 0】建立暫用的日期轉換（民國／西元都可以）
create or replace function tmp_any_date(t text) returns date language plpgsql immutable as $$
declare s text; y int; m int; d int;
begin
  s := regexp_replace(translate(coalesce(t, ''), '０１２３４５６７８９．／－　', '0123456789./- '), '\s', '', 'g');
  if s = '' then return null; end if;
  s := regexp_replace(s, '[./]', '-', 'g');
  if s !~ '^\d{2,4}-\d{1,2}-\d{1,2}$' then return null; end if;
  y := split_part(s, '-', 1)::int; m := split_part(s, '-', 2)::int; d := split_part(s, '-', 3)::int;
  if y < 1000 then y := y + 1911; end if;
  return make_date(y, m, d);
exception when others then return null;
end $$;

-- 【步驟 A】CSV 裡的名字在名單上找不到的人（應該是 0 筆，有的話先改 CSV 或名單上的名字）
select trim(t.name) as 找不到的名字
from tmp_secret t
left join members m on m.name = regexp_replace(t.name, '\s', '', 'g')
where m.id is null;

-- 【步驟 B】格式有問題的資料（應該是 0 筆）
select regexp_replace(name, '\s', '', 'g') as 姓名,
       case when coalesce(trim(birthday), '') <> '' and tmp_any_date(birthday) is null then '生日看不懂' end as 生日,
       case when coalesce(trim(id_number), '') <> '' and upper(trim(id_number)) !~ '^[A-Z][0-9]{9}$' then '身分證格式錯' end as 身分證
from tmp_secret
where (coalesce(trim(birthday), '') <> '' and tmp_any_date(birthday) is null)
   or (coalesce(trim(id_number), '') <> '' and upper(trim(id_number)) !~ '^[A-Z][0-9]{9}$');

-- 【步驟 C】寫入（空白的欄位不會蓋掉原本的資料）
update members m
set birthday   = coalesce(tmp_any_date(t.birthday), m.birthday),
    id_number  = coalesce(nullif(upper(trim(t.id_number)), ''), m.id_number),
    updated_at = now()
from tmp_secret t
where m.name = regexp_replace(t.name, '\s', '', 'g');

-- 【步驟 D】確認筆數（只看有沒有填，不顯示內容）
select count(*) as 隊員總數,
       count(birthday) as 有生日,
       count(nullif(id_number, '')) as 有身分證
from members;

-- 【步驟 E】刪掉暫存表與轉換函式（一定要做）
drop table tmp_secret;
drop function tmp_any_date(text);
