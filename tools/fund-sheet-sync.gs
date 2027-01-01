/**
 * ==========================================
 * 海山救護義消・零用金試算表 → 新協勤平台 自動同步
 * 貼到試算表的「擴充功能 → Apps Script」，取代原本同步到 Firebase 的程式。
 *
 * 試算表格式（跟原本一樣）：第 3 列是標題「日期｜項目｜收入｜支出｜結餘｜備註」，第 4 列起是資料，一年一個分頁。
 * 每次同步會把「這個分頁那一年」的收支整年換成試算表上的內容；其他年份不動。
 * 收入、支出都是 0 的列（例如第一列「115年度結餘」）不會寫入，只拿來核對上一年結餘。
 *
 * 第一次設定：
 *   1. Apps Script 左邊「專案設定（齒輪）」→ 最下面「指令碼屬性」→ 新增屬性
 *      名稱 FUND_SYNC_KEY，值貼上在 Supabase 執行 select set_fund_sync_key('海山'); 得到的金鑰
 *   2. 回到試算表，重新整理，上方選單「☁️ 系統功能」→「🔼 手動上傳資料」試一次
 *   3. 再按「⚙️ 啟用自動同步」，之後改 A～F 欄就會自動上傳
 * ==========================================
 */

const EMS_SUPABASE = {
  url: 'https://avyexuqgddrpvcwaddaa.supabase.co',
  key: 'sb_publishable_qdR5PjP0SZOZG-H1Tn-Llg_G0vEWpfN', // 公開金鑰（網站上本來就看得到），權限由同步金鑰控制
};

// ==========================================
// 1. 讀分頁、整理資料、上傳
// ==========================================
function executeSync(sheet, isAuto) {
  const ui = isAuto ? null : SpreadsheetApp.getUi();
  const say = (msg) => { if (ui) ui.alert(msg); else SpreadsheetApp.getActiveSpreadsheet().toast(msg, '零用金同步', 6); };

  const headerA = sheet.getRange('A3').getDisplayValue().trim();
  const headerB = sheet.getRange('B3').getDisplayValue().trim();
  if (headerA !== '日期' || headerB !== '項目') {
    if (!isAuto) say('❌ 目前的分頁看起來不是「零用金收支表」（A3 要是「日期」、B3 要是「項目」）。');
    return;
  }
  const syncKey = PropertiesService.getScriptProperties().getProperty('FUND_SYNC_KEY');
  if (!syncKey) { say('❌ 還沒設定同步金鑰：請在 Apps Script「專案設定 → 指令碼屬性」新增 FUND_SYNC_KEY。'); return; }

  const lastRow = sheet.getLastRow();
  if (lastRow < 4) { if (!isAuto) say('⚠️ 沒有發現零用金資料！'); return; }
  const values = sheet.getRange(4, 1, lastRow - 3, 6).getValues();

  const rows = [];
  const problems = [];
  let opening = null, sheetBalance = null, carryDate = '';
  for (let i = 0; i < values.length; i++) {
    const [d, item, inc, exp, bal, note] = values[i];
    if (String(item).trim() === '合計') break;           // 表尾的合計列
    if (!item || String(item).trim() === '') continue;    // 只有公式結餘的空白列
    const income = toNum(inc), expense = toNum(exp), balance = toNum(bal);
    const date = toDate(d);
    if (!date) { problems.push('第 ' + (i + 4) + ' 列日期看不懂'); continue; }
    if (income < 0 || expense < 0) { problems.push('第 ' + (i + 4) + ' 列金額是負的'); continue; }
    if (!income && !expense) {                            // 年度結餘（結轉）列
      if (opening === null && rows.length === 0) { opening = balance; carryDate = date; }
      continue;
    }
    if (opening === null && rows.length === 0 && bal !== '' && bal !== null) opening = balance - income + expense;
    rows.push({ date: date, item: String(item).trim(), income: income, expense: expense, note: String(note || '').trim() });
    if (bal !== '' && bal !== null) sheetBalance = balance;
  }
  if (problems.length) { say('❌ 沒有同步，請先修正：\n' + problems.slice(0, 8).join('\n')); return; }

  // 這個分頁是哪一年：看資料的日期（結轉列也算）
  const years = {};
  rows.forEach((r) => { const y = r.date.slice(0, 4); years[y] = (years[y] || 0) + 1; });
  let year = Number(Object.keys(years).sort((a, b) => years[b] - years[a])[0]);
  if (!year && carryDate) year = Number(carryDate.slice(0, 4));
  if (!year) { if (!isAuto) say('⚠️ 這個分頁還沒有收支資料。'); return; }
  const other = rows.filter((r) => Number(r.date.slice(0, 4)) !== year);
  if (other.length) { say('❌ 沒有同步：這個分頁是 ' + year + ' 年，但有 ' + other.length + ' 列日期不是 ' + year + ' 年（例如 ' + other[0].date + ' ' + other[0].item + '）。'); return; }

  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) { say('⚠️ 上一次同步還在進行，請稍後再試。'); return; }
  let res;
  try {
    const r = UrlFetchApp.fetch(EMS_SUPABASE.url + '/rest/v1/rpc/sync_fund_sheet', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { apikey: EMS_SUPABASE.key, Authorization: 'Bearer ' + EMS_SUPABASE.key },
      payload: JSON.stringify({ p_key: syncKey, p_year: year, p_rows: rows, p_opening: opening }),
    });
    if (r.getResponseCode() !== 200) { say('❌ 同步失敗（' + r.getResponseCode() + '）：' + r.getContentText().slice(0, 200)); return; }
    res = JSON.parse(r.getContentText());
  } finally { lock.releaseLock(); }

  if (!res || !res.ok) { say('❌ 同步失敗：' + ((res && res.message) || '未知錯誤')); return; }
  const warn = [];
  if (res.opening_ok === false) warn.push('⚠️ 上一年結餘：試算表 ' + fmt(opening) + '，平台 ' + fmt(res.opening) + '，請核對');
  if (sheetBalance !== null && sheetBalance !== res.balance) warn.push('⚠️ 目前結餘：試算表 ' + fmt(sheetBalance) + '，平台 ' + fmt(res.balance) + '，請核對');
  if (isAuto) {
    SpreadsheetApp.getActiveSpreadsheet().toast(warn.length ? warn.join('\n') : year + ' 年 ' + res.count + ' 筆，結餘 ' + fmt(res.balance), warn.length ? '⚠️ 已同步，但數字對不上' : '🔄 已同步到協勤平台', warn.length ? 10 : 3);
  } else {
    say('✅ 同步完成！\n\n分頁：【' + sheet.getName() + '】\n' + year + ' 年共 ' + res.count + ' 筆收支\n平台目前結餘：' + fmt(res.balance) + ' 元' + (warn.length ? '\n\n' + warn.join('\n') : ''));
  }
}

function toNum(v) { if (v === '' || v === null) return 0; const n = Number(String(v).replace(/[,\s$元]/g, '')); return isFinite(n) ? Math.round(n) : 0; }
function toDate(v) {
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v)) return Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd');
  const m = String(v || '').trim().match(/^(\d{2,4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/);
  if (!m) return '';
  let y = Number(m[1]); if (y < 1911) y += 1911;
  return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
}
function fmt(n) { return Number(n || 0).toLocaleString('en-US'); }

// ==========================================
// 2. 手動上傳
// ==========================================
function manualSync() { executeSync(SpreadsheetApp.getActiveSpreadsheet().getActiveSheet(), false); }

// ==========================================
// 3. 編輯 A～F 欄時自動上傳（要先按一次「啟用自動同步」）
// ==========================================
function onEditTrigger(e) {
  if (!e) return;
  const range = e.range;
  if (range.getRow() + range.getNumRows() - 1 >= 4 && range.getColumn() <= 6) executeSync(range.getSheet(), true);
}

function setupAutoSync() {
  const ss = SpreadsheetApp.getActive();
  const has = ScriptApp.getUserTriggers(ss).some((t) => t.getHandlerFunction() === 'onEditTrigger');
  if (has) { SpreadsheetApp.getUi().alert('✅ 自動同步已經在運作了。\n改 A～F 欄的資料就會自動上傳到協勤平台。'); return; }
  ScriptApp.newTrigger('onEditTrigger').forSpreadsheet(ss).onEdit().create();
  SpreadsheetApp.getUi().alert('🎉 設定成功！\n\n之後只要在零用金分頁的 A～F 欄新增、修改或刪除資料，就會自動同步到協勤平台。');
}

// ==========================================
// 4. 試算表選單
// ==========================================
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('☁️ 系統功能')
    .addItem('🔼 手動上傳資料', 'manualSync')
    .addSeparator()
    .addItem('⚙️ 啟用「自動同步」(只需點一次)', 'setupAutoSync')
    .addToUi();
}
