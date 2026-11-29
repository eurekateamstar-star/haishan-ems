-- =====================================================================
-- 匯入隊員生日與身分證（在 Supabase SQL Editor 執行，資料不會經過 App 或對話）
--
-- 事前：
--   1. 已執行 migration_003_id_number.sql（members 要有 id_number 欄位）
--   2. 在 Table Editor 建好暫存表 tmp_secret，並匯入 CSV
--      欄位：name（姓名）、birthday（YYYY-MM-DD，例如 1990-01-31）、id_number（身分證）
-- 依序一段一段執行，每段看完結果再跑下一段。
-- =====================================================================

-- 【步驟 A】先檢查：CSV 裡的名字在名單上找不到的人（應該是 0 筆）
select t.name as 找不到的名字
from tmp_secret t
left join members m on m.name = trim(t.name)
where m.id is null;

-- 【步驟 B】檢查格式有問題的資料（應該是 0 筆）
select name, birthday, id_number,
       case when coalesce(trim(birthday), '') <> '' and trim(birthday) !~ '^\d{4}-\d{2}-\d{2}$' then '生日格式錯' end as 生日,
       case when coalesce(trim(id_number), '') <> '' and upper(trim(id_number)) !~ '^[A-Z][0-9]{9}$' then '身分證格式錯' end as 身分證
from tmp_secret
where (coalesce(trim(birthday), '') <> '' and trim(birthday) !~ '^\d{4}-\d{2}-\d{2}$')
   or (coalesce(trim(id_number), '') <> '' and upper(trim(id_number)) !~ '^[A-Z][0-9]{9}$');

-- 【步驟 C】寫入（空白的欄位不會蓋掉原本的資料）
update members m
set birthday  = coalesce(nullif(trim(t.birthday), '')::date, m.birthday),
    id_number = coalesce(nullif(upper(trim(t.id_number)), ''), m.id_number),
    updated_at = now()
from tmp_secret t
where m.name = trim(t.name);

-- 【步驟 D】確認筆數（只看有沒有填，不顯示內容）
select count(*) as 隊員總數,
       count(birthday) as 有生日,
       count(nullif(id_number, '')) as 有身分證
from members;

-- 【步驟 E】刪掉暫存表（一定要做）
drop table tmp_secret;
