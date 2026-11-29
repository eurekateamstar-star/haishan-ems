"""
衛福部 EMT 受訓紀錄同步（在你自己的電腦上跑，台灣網路）

做什麼：
  1. 用 Supabase service_role 金鑰讀出隊員的身分證、生日（只在這台電腦的記憶體裡）
  2. 一個一個到衛福部「受訓紀錄及效期查詢」查詢
  3. 把結果寫進 Supabase 的 mohw_records 表，App 就會顯示

使用方式：
  1. 安裝：pip install requests
  2. 在這個檔案旁邊建立 .env（不要上傳、不要傳給任何人），內容兩行：
       SUPABASE_URL=https://你的專案.supabase.co
       SUPABASE_SERVICE_KEY=你的 service_role 金鑰
  3. 執行：python mohw_sync.py            （全部隊員）
           python mohw_sync.py 劉奕昕     （只查一個人）

注意：
  * 每查一個人會停幾秒，不要改快，避免造成衛福部網站負擔
  * 終端機只印姓名和結果，不會印出身分證、生日
"""
import json
import os
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

# ---------------------------------------------------------------------
# 衛福部查詢設定（從瀏覽器 F12 → Network 看到的實際請求填進來）
# ---------------------------------------------------------------------
MOHW_PAGE = 'https://ems.mohw.gov.tw/'
MOHW_QUERY_URL = ''          # TODO：查詢按鈕送出的網址
MOHW_METHOD = 'POST'         # TODO：GET 或 POST
MOHW_ID_FIELD = ''           # TODO：身分證欄位名稱
MOHW_BIRTH_FIELD = ''        # TODO：生日欄位名稱
MOHW_EXTRA_FIELDS = {}       # TODO：其他固定欄位（例如受訓年度＝全部）
MOHW_SEND_JSON = False       # TODO：送出格式是 JSON 還是表單

DELAY_SECONDS = (4, 8)       # 每個人之間隨機停幾秒


def load_env():
    env = {}
    f = Path(__file__).with_name('.env')
    if f.exists():
        for line in f.read_text(encoding='utf-8').splitlines():
            if '=' in line and not line.strip().startswith('#'):
                k, v = line.split('=', 1)
                env[k.strip()] = v.strip()
    env.update({k: v for k, v in os.environ.items() if k.startswith('SUPABASE_')})
    if not env.get('SUPABASE_URL') or not env.get('SUPABASE_SERVICE_KEY'):
        sys.exit('找不到 SUPABASE_URL 或 SUPABASE_SERVICE_KEY，請在 .env 填好')
    return env['SUPABASE_URL'].rstrip('/'), env['SUPABASE_SERVICE_KEY']


class Supabase:
    def __init__(self, url, key):
        self.url = url + '/rest/v1/'
        self.h = {'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'}

    def members(self, only=None):
        q = 'members?select=id,squad_id,name,birthday,id_number&is_suspended=eq.false&id_number=not.is.null&birthday=not.is.null'
        r = requests.get(self.url + q, headers=self.h, timeout=30)
        r.raise_for_status()
        rows = r.json()
        return [m for m in rows if not only or m['name'] == only]

    def save(self, row):
        h = dict(self.h, Prefer='resolution=merge-duplicates,return=minimal')
        r = requests.post(self.url + 'mohw_records?on_conflict=member_id', headers=h, data=json.dumps(row, ensure_ascii=False).encode(), timeout=30)
        r.raise_for_status()


def query_mohw(session, id_number, birthday):
    """回傳 (basic_info, training_data, extend_data)；查不到回傳 None"""
    if not MOHW_QUERY_URL:
        sys.exit('還沒設定衛福部查詢網址（MOHW_QUERY_URL），請先完成檔案上方的 TODO')
    payload = dict(MOHW_EXTRA_FIELDS)
    payload[MOHW_ID_FIELD] = id_number.upper()
    payload[MOHW_BIRTH_FIELD] = birthday
    kw = {'timeout': 30, 'headers': {'Referer': MOHW_PAGE, 'X-Requested-With': 'XMLHttpRequest'}}
    if MOHW_METHOD == 'GET':
        r = session.get(MOHW_QUERY_URL, params=payload, **kw)
    elif MOHW_SEND_JSON:
        r = session.post(MOHW_QUERY_URL, json=payload, **kw)
    else:
        r = session.post(MOHW_QUERY_URL, data=payload, **kw)
    r.raise_for_status()
    return parse_response(r)


def parse_response(r):
    # TODO：依照實際回應的格式整理成 basic_info / training_data / extend_data
    raise NotImplementedError('還沒設定回應格式')


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    sb = Supabase(*load_env())
    people = sb.members(only)
    print(f'要查 {len(people)} 人')
    s = requests.Session()
    s.headers['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) haishan-ems-sync'
    s.get(MOHW_PAGE, timeout=30)
    ok = miss = fail = 0
    for i, m in enumerate(people, 1):
        row = {'member_id': m['id'], 'squad_id': m['squad_id'], 'fetched_at': datetime.now(timezone.utc).isoformat()}
        try:
            res = query_mohw(s, m['id_number'], m['birthday'])
            if res is None:
                row.update(status='not_found', message='衛福部查無資料'); miss += 1; msg = '查無資料'
            else:
                b, t, e = res
                row.update(status='ok', message=None, basic_info=b, training_data=t, extend_data=e); ok += 1
                msg = f"{b.get('資格', '')}・證書 {b.get('證書有效期間', '')}・{len(t)} 筆受訓"
        except Exception as ex:  # noqa: BLE001
            row.update(status='error', message=str(ex)[:300]); fail += 1; msg = '失敗：' + str(ex)[:80]
        sb.save(row)
        print(f'[{i}/{len(people)}] {m["name"]}：{msg}')
        if i < len(people):
            time.sleep(random.uniform(*DELAY_SECONDS))
    print(f'完成：成功 {ok}、查無 {miss}、失敗 {fail}')


if __name__ == '__main__':
    main()
