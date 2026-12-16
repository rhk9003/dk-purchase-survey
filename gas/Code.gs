/**
 * @OnlyCurrentDoc  只存取綁定的這一份試算表
 *
 * DK 購後問卷：把回覆存進試算表，回傳客人所選尺寸的 91 優惠券。
 * 券的數量、期限、每人限領都在 91 後台控制，這裡不發號、不核銷，也不收手機號碼。
 *
 * 安裝步驟見 README.md。改了這份程式要重新部署：部署 → 管理部署作業 → 編輯 → 版本選「新版本」（網址不變）。
 * 「設定」分頁直接改格子就生效（最慢 1 分鐘），不用重新部署。
 */

var TZ = 'Asia/Taipei';
var TAB_SETTINGS = '設定';
var TAB_ANSWERS = '問卷回覆';
var SIZES = ['25', '27'];   // 襪子尺寸，要和 config.js 的 sockSizes 一致

// [題目 id, 試算表欄名]。id 要和 questions.js 一致。
// 資料照欄名存，所以試算表的欄可以搬動，但標題不要改名。新題目的欄會自動加在最後面。
var QUESTIONS = [
  ['channel', '購買通路'],
  ['source', '得知管道'],
  ['reason', '購買原因'],
  ['size_by', '尺寸依據'],
  ['delivery', '到貨速度'],
  ['service', '現場服務(1-5)'],
  ['worn', '穿過幾次'],
  ['fit', '尺寸合適'],
  ['comfort', '舒適度(1-5)'],
  ['returned', '退換貨'],
  ['return_issue', '退換貨卡關'],
  ['air_known', '知道的空氣鞋特色'],
  ['air_effect', '空氣鞋對購買的影響'],
  ['air_felt', '穿著感受'],
  ['again', '再購意願(0-10)'],
  ['age', '年齡層'],
  ['advice', '建議'],
  ['staff_note', '給門市人員的話']
];
var HEADERS = ['回覆編號', '填寫時間', '發送來源']
  .concat(QUESTIONS.map(function (q) { return q[1]; }), ['襪子尺寸', '題目版本']);

var SETTINGS = [['問卷開放', '是', '填「否」會停止收問卷。']].concat(SIZES.map(function (size) {
  return [size + '號優惠券', '', '貼 91 的領券連結（https 開頭），或填優惠碼。留空＝頁面上不能選這個尺寸；兩個都留空＝不送券。'];
}));

/* ---------- 入口 ---------- */

function doGet() {
  return respond_(function () {
    var cache = CacheService.getScriptCache();
    var cached = cache.get('status');
    if (cached) return JSON.parse(cached);
    var settings = settings_();
    var status = { open: settings.open, sizes: Object.keys(settings.coupons) };   // 只給尺寸，券要送出問卷後才給
    cache.put('status', JSON.stringify(status), 60);
    return status;
  });
}

function doPost(event) {
  return respond_(function () {
    var raw = event && event.postData ? String(event.postData.contents || '') : '';
    var data = null;
    try { if (raw.length <= 20000) data = JSON.parse(raw); } catch (_) { /* 下面一起擋 */ }
    // website 是隱藏欄位，只有機器人會填
    if (!data || data.website || !/^[a-f0-9-]{36}$/i.test(String(data.submissionId))) fail_('資料格式不正確，請重新整理後再試。');
    return submit_(data);
  });
}

function submit_(data) {
  var answers = data.answers && typeof data.answers === 'object' ? data.answers : {};
  if (!text_(answers.channel, 50)) fail_('問卷還沒填完，請回上一步檢查。');
  var settings = settings_();
  if (!settings.open) fail_('這份問卷已經結束，謝謝您的支持。');
  var size = SIZES.indexOf(String(data.size)) === -1 ? '' : String(data.size);

  var record = {
    '回覆編號': String(data.submissionId),
    '填寫時間': Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'),
    '發送來源': text_(data.source, 40),
    '襪子尺寸': size,
    '題目版本': text_(data.version, 20)
  };
  QUESTIONS.forEach(function (q) {
    var value = answers[q[0]];
    record[q[1]] = Array.isArray(value) ? value.slice(0, 20).map(function (v) { return text_(v, 100); }).join('｜') : text_(value, 500);
  });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) fail_('現在填寫的人比較多，請稍後再按一次送出。');
  try { save_(record); } finally { lock.releaseLock(); }
  return { coupon: settings.coupons[size] ? { size: size, value: settings.coupons[size] } : null };
}

/* ---------- 試算表 ---------- */

/** 同一份問卷重送（例如斷線後再按一次）不會多存一列。一律存成文字，客人打的 = 不會變成公式。 */
function save_(record) {
  var tab = tab_(TAB_ANSWERS);
  var last = tab.getLastRow();
  var titles = tab.getRange(1, 1, 1, tab.getLastColumn()).getDisplayValues()[0];
  HEADERS.forEach(function (title) {
    if (titles.indexOf(title) !== -1) return;
    titles.push(title);
    if (titles.length > tab.getMaxColumns()) tab.insertColumnsAfter(tab.getMaxColumns(), 1);
    styleTitles_(tab.getRange(1, titles.length, 1, 1).setValues([[title]]));
  });
  var idColumn = titles.indexOf('回覆編號') + 1;
  if (last > 1 && tab.getRange(2, idColumn, last - 1, 1).createTextFinder(record['回覆編號']).matchEntireCell(true).findNext()) return;
  var row = titles.map(function (title) { return record[title] || ''; });
  if (last >= tab.getMaxRows()) tab.insertRowsAfter(tab.getMaxRows(), 200);
  var range = tab.getRange(last + 1, 1, 1, row.length);
  range.setNumberFormats([row.map(function () { return '@'; })]);
  range.setValues([row.map(function (value) { return /^[=+\-@']/.test(value) ? "'" + value : value; })]);
  SpreadsheetApp.flush();
}

function styleTitles_(range) {
  range.setFontWeight('bold').setBackground('#8B2332').setFontColor('#FFFFFF');
}

function settings_() {
  var map = {};
  tab_(TAB_SETTINGS).getDataRange().getDisplayValues().forEach(function (row) { map[row[0]] = String(row[1]).trim(); });
  var coupons = {};
  SIZES.forEach(function (size) { if (map[size + '號優惠券']) coupons[size] = map[size + '號優惠券']; });
  return { open: map['問卷開放'] !== '否', coupons: coupons };
}

function tab_(name) {
  var tab = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!tab) throw new Error('找不到分頁「' + name + '」，請先執行 setupSheet');
  return tab;
}

function text_(value, max) {
  return String(value === null || value === undefined ? '' : value).replace(/[\u0000-\u0009\u000b-\u001f]/g, '').trim().slice(0, max);
}

/* ---------- 回應 ---------- */

function respond_(work) {
  var body;
  try {
    body = work();
    body.ok = true;
  } catch (error) {
    if (!error.isPublic) console.error(error && error.stack ? error.stack : error);
    body = { ok: false, message: error.isPublic ? error.message : '系統忙碌，請稍後再試一次。' };
  }
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(message) {
  var error = new Error(message);
  error.isPublic = true;
  throw error;
}

/* ---------- 第一次安裝：在編輯器選這個函式按「執行」 ---------- */

function setupSheet() {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  book.setSpreadsheetTimeZone(TZ);
  [[TAB_SETTINGS, ['項目', '值', '說明']], [TAB_ANSWERS, HEADERS]].forEach(function (plan) {
    var tab = book.getSheetByName(plan[0]) || book.insertSheet(plan[0]);
    if (tab.getLastRow() > 0) return;                   // 已經有資料就不動它
    styleTitles_(tab.getRange(1, 1, 1, plan[1].length).setValues([plan[1]]));
    tab.setFrozenRows(1);
    if (plan[0] === TAB_SETTINGS) {
      tab.getRange(2, 1, SETTINGS.length, 3).setValues(SETTINGS);
      tab.setColumnWidth(1, 130).setColumnWidth(2, 360).setColumnWidth(3, 460);
    }
  });
  var blank = book.getSheetByName('工作表1') || book.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0) book.deleteSheet(blank);
  console.log('設定完成。下一步：到「設定」分頁貼上 25 號、27 號的 91 優惠券。');
}
