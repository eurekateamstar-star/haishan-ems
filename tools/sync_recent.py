#!/usr/bin/env python3
"""
把舊平台最近幾個月的資料，補進新系統（不動更早的資料）。

  python3 -I tools/sync_recent.py <海山資料匯出.json> <輸出.sql> [起始日=2026-11-01] [切換日=2027-01-01] [分隊名稱=海山]

舊平台用到「切換日」前一天，所以：
- 起始日 ～ 切換日前一天：新系統這段期間的排班、公差會議（含報名）、協勤（含案件）、零用金先刪掉，
  再用舊平台的資料整段重建，兩邊會一模一樣。
- 切換日（含）以後：舊平台先排好的班、先開好的公差會議與報名、零用金，只補新系統還沒有的，
  新系統已經有的（例如切換後有人在新系統登記的）都不會被刪、也不會重複。
- 隊員：用「分隊 + 姓名」比對，新的就新增，已存在就更新時數、獎章等資料（不動 LINE 綁定與系統管理員）。

產生的 SQL 貼到 Supabase SQL Editor 執行，整份在同一個交易裡：成功就全部寫入，失敗就全部不寫。
同一份匯出檔重複執行，結果一樣。
"""
import json, re, sys, uuid, datetime
from collections import Counter

src, out_path = sys.argv[1], sys.argv[2]
START = sys.argv[3] if len(sys.argv) > 3 else '2026-11-01'
CUT = sys.argv[4] if len(sys.argv) > 4 else '2027-01-01'
SQUAD = sys.argv[5] if len(sys.argv) > 5 else '海山'
data = json.load(open(src, encoding='utf-8'))

SENSITIVE = {'password', 'id_no', 'email', 'uid', 'pushSubscription', 'id'}
MEMBER_COLS = {'姓名', 'birthday', 'duty_group', 'duty_title', 'join_date', 'emt_level', 'emt_expiry',
               'honor_expiry', 'duty_count', 'is_admin', 'is_suspended'}
NAME_ALIAS = {'林宛宣': '林宛萱'}
stats = Counter()
months = Counter()
warnings = []


def q(v):
    if v is None:
        return 'null'
    return "'" + str(v).replace("'", "''") + "'"


def qj(v):
    return q(json.dumps(v, ensure_ascii=False)) + '::jsonb'


def norm_date(v):
    if v is None:
        return None
    s = str(v).strip()
    if not s or s in ('無', '----/--/--'):
        return None
    m = re.match(r'^(\d{2,4})[/\-.年](\d{1,2})[/\-.月](\d{1,2})', s)
    if not m:
        return None
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if y < 1911:
        y += 1911
    try:
        return datetime.date(y, mo, d).isoformat()
    except ValueError:
        return None


def norm_time(v):
    if v is None:
        return None
    m = re.match(r'^(\d{1,2})[:：]?(\d{2})$', str(v).strip())
    if not m:
        return None
    h, mi = int(m.group(1)), int(m.group(2))
    if h > 24 or mi > 59:
        return None
    return f'{h:02d}:{mi:02d}'


def num(v, default=0):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return default


def medal_key(k):
    k = k[len('medal_'):]
    k = re.sub(r'[\s\-]+', '', k)
    return re.sub(r'\d+H$', '', k)


def in_sync(d):
    return d is not None and d >= START


def before_cut(d):
    return d < CUT


squad_sql = f"(select id from squads where name = {q(SQUAD)})"
member_ref = lambda name: f"(select id from members where squad_id = {squad_sql} and name = {q(name)})"

lines = [
    f'-- 由 tools/sync_recent.py 產生：{SQUAD}分隊 {START} 起的資料同步（{CUT} 前整段重建，之後只補缺的）',
    'begin;',
    'create temp table _task_map (old_id text primary key, new_id uuid) on commit drop;',
    f"delete from shifts where squad_id = {squad_sql} and date >= {q(START)} and date < {q(CUT)};",
    f"delete from tasks where squad_id = {squad_sql} and date >= {q(START)} and date < {q(CUT)};",
    f"delete from assistance_records where squad_id = {squad_sql} and date >= {q(START)} and date < {q(CUT)};",
    f"delete from fund_entries where squad_id = {squad_sql} and date >= {q(START)} and date < {q(CUT)};",
]

# ------------------------------ 隊員 ------------------------------
member_names = set()
for order, m in enumerate(data.get('members', [])):
    name = (m.get('姓名') or '').strip()
    if not name:
        continue
    member_names.add(name)
    medals, hist, extra = {}, {}, {}
    for k, v in m.items():
        if k.startswith('medal_'):
            key = medal_key(k)
            if v not in (None, '', '無') and not medals.get(key):
                medals[key] = str(v).strip()
        elif re.fullmatch(r'hist_\d+', k):
            if v not in (None, ''):
                try:
                    hist[k[5:]] = float(v)
                except ValueError:
                    pass
        elif k not in SENSITIVE and k not in MEMBER_COLS:
            extra[k] = v
    role = 'squad_admin' if m.get('is_admin') is True else 'member'
    lines.append(
        'insert into members (squad_id, name, birthday, duty_group, duty_title, role, is_suspended, join_date, '
        'emt_level, emt_expiry, honor_expiry, duty_count, medals, historic_hours, sort_order, extra) values ('
        f"{squad_sql}, {q(name)}, {q(norm_date(m.get('birthday')))}, {q(m.get('duty_group'))}, {q(m.get('duty_title') or '隊員')}, "
        f"{q(role)}, {'true' if m.get('is_suspended') is True else 'false'}, {q(norm_date(m.get('join_date')))}, "
        f"{q(m.get('emt_level'))}, {q(norm_date(m.get('emt_expiry')))}, {q(norm_date(m.get('honor_expiry')))}, "
        f"{num(m.get('duty_count'))}, {qj(medals)}, {qj(hist)}, {order + 1}, {qj(extra)}) "
        'on conflict (squad_id, name) do update set birthday = coalesce(excluded.birthday, members.birthday), '
        'duty_group = excluded.duty_group, duty_title = excluded.duty_title, '
        "role = case when members.role = 'super_admin' then members.role else excluded.role end, "
        'is_suspended = excluded.is_suspended, join_date = excluded.join_date, emt_level = excluded.emt_level, '
        'emt_expiry = excluded.emt_expiry, honor_expiry = excluded.honor_expiry, duty_count = excluded.duty_count, '
        'medals = excluded.medals, historic_hours = excluded.historic_hours, '
        'extra = members.extra || excluded.extra;')
    stats['隊員'] += 1


def known_member(name, what):
    if name in member_names:
        return True
    warnings.append(f'{what}：找不到隊員「{name}」，略過')
    stats['略過'] += 1
    return False


# ------------------------------ 排班 ------------------------------
for s in data.get('shifts', []):
    name, d = NAME_ALIAS.get(s.get('name'), s.get('name')), norm_date(s.get('date'))
    if not in_sync(d) or not known_member(name, f'排班 {s.get("date")}'):
        continue
    st, en = q(str(s.get('start', ''))), q(str(s.get('end', '')))
    sel = f"select {squad_sql}, {member_ref(name)}, {q(d)}::date, {st}, {en}"
    if before_cut(d):
        lines.append(f"insert into shifts (squad_id, member_id, date, start_hour, end_hour) {sel};")
    else:
        lines.append(f"insert into shifts (squad_id, member_id, date, start_hour, end_hour) {sel} "
                     f"where not exists (select 1 from shifts where squad_id = {squad_sql} and member_id = {member_ref(name)} "
                     f"and date = {q(d)} and start_hour = {st});")
    stats['排班'] += 1
    months[('排班', d[:7])] += 1

# ------------------------------ 公差 / 會議 ------------------------------
TASK_KNOWN = {'id', 'title', 'date', 'startTime', 'endTime', 'location', 'note', 'quota', 'category',
              'priceAdult', 'priceChild', 'creator', 'timestamp'}
synced_tasks = set()
for coll, kind in (('official_tasks', 'duty'), ('meeting_tasks', 'meeting')):
    for t in data.get(coll, []):
        d = norm_date(t.get('date'))
        if not in_sync(d):
            continue
        title = t.get('title') or '未命名'
        extra = {k: v for k, v in t.items() if k not in TASK_KNOWN}
        creator = t.get('creator')
        new_id = str(uuid.uuid4())
        same = f"squad_id = {squad_sql} and kind = {q(kind)} and title = {q(title)} and date = {q(d)}"
        vals = (f"select {q(new_id)}::uuid, {squad_sql}, {q(kind)}, {q(t.get('category'))}, {q(title)}, {q(d)}::date, "
                f"{q(t.get('startTime'))}, {q(t.get('endTime'))}, {q(t.get('location'))}, {q(t.get('note'))}, "
                f"{num(t.get('quota'))}, {num(t.get('priceAdult'))}, {num(t.get('priceChild'))}, "
                f"{member_ref(creator) if creator in member_names else 'null'}, {qj(extra)}")
        lines.append('insert into tasks (id, squad_id, kind, category, title, date, start_time, end_time, location, note, '
                     f'quota, price_adult, price_child, created_by, extra) {vals} where not exists (select 1 from tasks where {same});')
        lines.append(f"insert into _task_map values ({q(t['id'])}, (select id from tasks where {same} order by created_at limit 1));")
        synced_tasks.add(t['id'])
        stats['公差會議'] += 1
        months[('公差會議', d[:7])] += 1

# ------------------------------ 報名 ------------------------------
REG_KNOWN = {'id', 'taskId', 'userName', 'type', 'status', 'diet', 'plusAdult', 'plusChild', 'breakdown',
             'finalPrice', 'timestamp'}
for r in data.get('registrations', []):
    if r.get('taskId') not in synced_tasks:
        continue
    name = NAME_ALIAS.get(r.get('userName'), r.get('userName'))
    if not known_member(name, '報名'):
        continue
    extra = {k: v for k, v in r.items() if k not in REG_KNOWN}
    lines.append(
        'insert into registrations (task_id, member_id, status, diet, plus_adult, plus_child, breakdown, final_price, extra) '
        f"select (select new_id from _task_map where old_id = {q(r['taskId'])}), {member_ref(name)}, {q(r.get('status') or '出席')}, "
        f"{q(r.get('diet'))}, {num(r.get('plusAdult'))}, {num(r.get('plusChild'))}, "
        f"{qj(r['breakdown']) if r.get('breakdown') is not None else 'null'}, "
        f"{num(r['finalPrice']) if r.get('finalPrice') not in (None, '') else 'null'}, {qj(extra)} "
        'on conflict (task_id, member_id) do nothing;')
    stats['報名'] += 1

# ------------------------------ 協勤與案件 ------------------------------
for r in data.get('assistance_records', []):
    name, d = NAME_ALIAS.get(r.get('userName'), r.get('userName')), norm_date(r.get('date'))
    if not in_sync(d):
        continue
    ss, se = norm_time(r.get('shiftStart')), norm_time(r.get('shiftEnd'))
    if not ss or not se:
        warnings.append(f'協勤 {name} {r.get("date")}：時段無法辨識，略過')
        stats['略過'] += 1
        continue
    if not known_member(name, f'協勤 {r.get("date")}'):
        continue
    cases = r.get('cases') or []
    if not cases and r.get('caseType'):
        cases = [{'caseStart': r.get('caseStart'), 'caseEnd': r.get('caseEnd'), 'district': r.get('district'),
                  'address': r.get('address'), 'caseType': r.get('caseType'), 'description': r.get('description'),
                  'rescuedCount': r.get('rescuedCount')}]
    rid = str(uuid.uuid4())
    rtype = '急救護-救護勤務' if cases else (r.get('recordType') or '待命協勤')
    created = None
    ts = r.get('timestamp')
    if isinstance(ts, str):
        m = re.match(r'^(\d{4})[/\-](\d{1,2})[/\-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?', ts)
        if m:
            created = f'{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d} {int(m.group(4)):02d}:{m.group(5)}:{m.group(6) or "00"}+08'
    sel = (f"select {q(rid)}::uuid, {squad_sql}, {member_ref(name)}, {q(d)}::date, {q(ss)}::time, {q(se)}::time, {q(rtype)}, "
           f"{q(created) + '::timestamptz' if created else 'now()'}")
    cond = '' if before_cut(d) else (
        f" where not exists (select 1 from assistance_records where squad_id = {squad_sql} and member_id = {member_ref(name)} "
        f"and date = {q(d)} and shift_start = {q(ss)}::time)")
    lines.append(f'insert into assistance_records (id, squad_id, member_id, date, shift_start, shift_end, record_type, created_at) {sel}{cond};')
    for i, c in enumerate(cases):
        lines.append(
            'insert into assistance_cases (record_id, seq, case_start, case_end, district, address, case_type, description, rescued_count) '
            f"select {q(rid)}::uuid, {i + 1}, {q(norm_time(c.get('caseStart')))}::time, {q(norm_time(c.get('caseEnd')))}::time, "
            f"{q(c.get('district'))}, {q(c.get('address'))}, {q(c.get('caseType'))}, {q(c.get('description'))}, "
            f"{num(c.get('rescuedCount'))} where exists (select 1 from assistance_records where id = {q(rid)}::uuid);")
        stats['案件'] += 1
    stats['協勤'] += 1
    months[('協勤', d[:7])] += 1

# ------------------------------ 零用金 ------------------------------
fin = data.get('finance') or {}
hist = fin.get('cash_history')
if isinstance(hist, str):
    try:
        hist = json.loads(hist)
    except json.JSONDecodeError:
        hist = []
for e in sorted(hist or [], key=lambda e: str(e.get('date', ''))):
    d = norm_date(e.get('date'))
    if not in_sync(d):
        continue
    if not num(e.get('income')) and not num(e.get('expense')):
        continue  # 只有結餘、沒有收支的列（期初結轉）不用補
    item = e.get('item') or e.get('desc') or e.get('description') or e.get('name') or e.get('title') or '（未命名）'
    inc, exp = num(e.get('income')), num(e.get('expense'))
    sel = f"select {squad_sql}, {q(d)}::date, {q(item)}, {inc}, {exp}, {q(e.get('note') or e.get('remark'))}"
    cond = '' if before_cut(d) else (
        f" where not exists (select 1 from fund_entries where squad_id = {squad_sql} and date = {q(d)} "
        f"and item = {q(item)} and income = {inc} and expense = {exp})")
    lines.append(f'insert into fund_entries (squad_id, date, item, income, expense, note) {sel}{cond};')
    stats['零用金'] += 1
    months[('零用金', d[:7])] += 1
old_balance = fin.get('squad_fund')

# 檢查：同步後零用金結餘應該等於舊網站顯示的結餘
if old_balance not in (None, ''):
    lines.append(
        f"do $$ declare b int; begin select coalesce(sum(income - expense), 0) into b from fund_entries where squad_id = {squad_sql}; "
        f"if b <> {num(old_balance)} then raise notice '零用金結餘 % 和舊網站 {num(old_balance)} 不同，請核對', b; end if; end $$;")

lines.append('commit;')
# 執行完顯示各月筆數，方便跟舊網站對照
lines.append(
    f"select to_char(d, 'YYYY-MM') as 月份, sum(shifts) as 排班, sum(tasks) as 公差會議, sum(recs) as 協勤, sum(fund) as 零用金 from ("
    f"select date_trunc('month', date) d, 1 shifts, 0 tasks, 0 recs, 0 fund from shifts where squad_id = {squad_sql} and date >= {q(START)} "
    f"union all select date_trunc('month', date), 0, 1, 0, 0 from tasks where squad_id = {squad_sql} and date >= {q(START)} "
    f"union all select date_trunc('month', date), 0, 0, 1, 0 from assistance_records where squad_id = {squad_sql} and date >= {q(START)} "
    f"union all select date_trunc('month', date), 0, 0, 0, 1 from fund_entries where squad_id = {squad_sql} and date >= {q(START)}"
    ") x group by 1 order by 1;")

open(out_path, 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
print('同步範圍：', START, '起（', CUT, '前整段重建）')
print('匯出檔筆數：', dict(stats))
for k in sorted(months, key=lambda x: (x[1], x[0])):
    print(f'  {k[1]} {k[0]}：{months[k]}')
if old_balance not in (None, ''):
    print('舊網站零用金結餘：', num(old_balance))
print(f'警告 {len(warnings)} 則')
for w in warnings[:30]:
    print('  -', w)
