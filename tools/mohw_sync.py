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
  * 存進資料庫的受訓紀錄會拿掉身分證、生日、姓名欄位
"""
import json
import os
import random
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

# ---------------------------------------------------------------------
# 衛福部查詢設定（2026/11 從「受訓紀錄及效期查詢」實際請求確認）
#   POST https://ems.mohw.gov.tw/EMTHome/QueryEMTTrainInfo
#   表單欄位：ID、BIRTHDAY（西元 yyyy-mm-dd）、__RequestVerificationToken
#   回傳 JSON：Success、EMT_NAME、EMT_TYPE、EMT_SERVICE_TYPE、EMT_SERVICE_DEPT、
#              EMT_NNI_SDATE/EDATE、NEW_NNI_SDATE/EDATE、EMT_NNI_SUM_HOUR、
#              EMT_NNI_REQUIRED_HOUR、EMT_NNI_SUM_HOUR_TXT、EMT_TRAIN_HISTORY[]、EMT_NURSE_EXTEND[]
# ---------------------------------------------------------------------
MOHW_PAGE = 'https://ems.mohw.gov.tw/'
MOHW_QUERY_URL = 'https://ems.mohw.gov.tw/EMTHome/QueryEMTTrainInfo'
TOKEN_RE = re.compile(r'name="__RequestVerificationToken"[^>]*value="([^"]+)"|value="([^"]+)"[^>]*name="__RequestVerificationToken"')
# 受訓紀錄裡跟個人身分有關的欄位，不存進資料庫
DROP_FIELDS = {'R_NNI_ID', 'R_NNI_NAME', 'R_NNI_BIRTHDAY', 'R_TRAIN_COURSE_PARAM'}

DELAY_SECONDS = (4, 8)
QUIET = bool(os.environ.get('GITHUB_ACTIONS'))       # 每個人之間隨機停幾秒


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
        # 新版金鑰（sb_secret_ 開頭）只放 apikey；舊版 service_role（JWT，eyJ 開頭）兩個都要放
        self.h = {'apikey': key, 'Content-Type': 'application/json'}
        if key.startswith('eyJ'):
            self.h['Authorization'] = 'Bearer ' + key

    def members(self, only=None):
        q = 'members?select=id,squad_id,name,birthday,id_number&is_suspended=eq.false&id_number=not.is.null&birthday=not.is.null'
        r = requests.get(self.url + q, headers=self.h, timeout=30)
        if r.status_code in (401, 403):
            sys.exit(f'Supabase 拒絕（{r.status_code}）：{r.text[:200]}\n→ 請確認 SUPABASE_SERVICE_KEY 是 service_role / secret key，不是 anon / publishable key')
        r.raise_for_status()
        rows = r.json()
        return [m for m in rows if not only or m['name'] == only]

    def save(self, row):
        h = dict(self.h, Prefer='resolution=merge-duplicates,return=minimal')
        r = requests.post(self.url + 'mohw_records?on_conflict=member_id', headers=h, data=json.dumps(row, ensure_ascii=False).encode(), timeout=30)
        r.raise_for_status()


def get_token(session):
    r = session.get(MOHW_PAGE, timeout=30)
    r.raise_for_status()
    m = TOKEN_RE.search(r.text) or re.search(r"RequestVerificationToken['\"]?\s*[:=,]\s*['\"]([A-Za-z0-9_\-:]{20,})['\"]", r.text)
    if not m:
        raise RuntimeError('首頁找不到 __RequestVerificationToken，網站可能改版了')
    tok = next(g for g in m.groups() if g)
    # 「cookie 驗證碼:表單驗證碼」：前半放 cookie、後半放表單
    if ':' in tok and '__RequestVerificationToken' not in session.cookies:
        c, f = tok.split(':', 1)
        session.cookies.set('__RequestVerificationToken', c, domain='ems.mohw.gov.tw')
        session.header_token = tok
        return f
    session.header_token = tok
    return tok


def query_mohw(session, token, id_number, birthday):
    """回傳 (basic_info, training_data, extend_data)；查不到回傳 None"""
    r = session.post(MOHW_QUERY_URL, timeout=30,
                     data={'ID': id_number.upper(), 'BIRTHDAY': birthday, '__RequestVerificationToken': token},
                     headers={'RequestVerificationToken': getattr(session, 'header_token', token), 'Referer': MOHW_PAGE, 'Origin': MOHW_PAGE.rstrip('/'), 'X-Requested-With': 'XMLHttpRequest',
                              'Accept': 'application/json, text/javascript, */*; q=0.01'})
    r.raise_for_status()
    try:
        j = r.json()
    except ValueError:
        raise RuntimeError('回應不是 JSON（可能驗證碼過期）')
    if not j.get('Success'):
        return None
    s = lambda k: (j.get(k) or '').strip() if isinstance(j.get(k), str) else (j.get(k) if j.get(k) is not None else '')
    basic = {
        '姓名': s('EMT_NAME'),
        '資格': s('EMT_TYPE'),
        '服務狀態': s('EMT_SERVICE_TYPE'),
        '服務單位': s('EMT_SERVICE_DEPT'),
        '累計時數': s('EMT_NNI_SUM_HOUR'),
        '必修時數': s('EMT_NNI_REQUIRED_HOUR'),
        '系統有效期間': f"{s('EMT_NNI_SDATE')} 至 {s('EMT_NNI_EDATE')}" if s('EMT_NNI_EDATE') else '',
        '證書有效期間': f"{s('NEW_NNI_SDATE')} 至 {s('NEW_NNI_EDATE')}" if s('NEW_NNI_EDATE') else '',
        '說明': s('EMT_NNI_SUM_HOUR_TXT'),
    }
    clean = lambda rows: [{k: v for k, v in (x or {}).items() if k not in DROP_FIELDS and v is not None} for x in (rows or [])]
    return basic, clean(j.get('EMT_TRAIN_HISTORY')), clean(j.get('EMT_NURSE_EXTEND'))


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    sb = Supabase(*load_env())
    people = sb.members(only)
    print(f'要查 {len(people)} 人')
    s = requests.Session()
    s.headers['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) haishan-ems-sync'
    token = get_token(s)
    ok = miss = fail = 0
    for i, m in enumerate(people, 1):
        row = {'member_id': m['id'], 'squad_id': m['squad_id'], 'fetched_at': datetime.now(timezone.utc).isoformat()}
        try:
            try:
                res = query_mohw(s, token, m['id_number'], m['birthday'])
            except RuntimeError:
                token = get_token(s)  # 驗證碼過期就重拿一次
                res = query_mohw(s, token, m['id_number'], m['birthday'])
            if res is None:
                row.update(status='not_found', message='衛福部查無資料'); miss += 1; msg = '查無資料'
            else:
                b, t, e = res
                row.update(status='ok', message=None, basic_info=b, training_data=t, extend_data=e); ok += 1
                msg = f"{b.get('資格', '')}・證書 {b.get('證書有效期間', '')}・{len(t)} 筆受訓"
        except Exception as ex:  # noqa: BLE001
            row.update(status='error', message=str(ex)[:300]); fail += 1; msg = '失敗：' + str(ex)[:80]
        sb.save(row)
        # 在 GitHub Actions 上跑時，紀錄可能是公開的：只印編號，不印姓名和內容
        print(f'[{i}/{len(people)}] ' + (row['status'] if QUIET else f'{m["name"]}：{msg}'))
        if i < len(people):
            time.sleep(random.uniform(*DELAY_SECONDS))
    print(f'完成：成功 {ok}、查無 {miss}、失敗 {fail}')


if __name__ == '__main__':
    main()
