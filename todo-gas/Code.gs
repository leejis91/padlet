/**
 * 오늘의 할 일 — 구글 앱스크립트 웹앱 (서버)
 *
 * 데이터: 이 스크립트가 연결된 구글 시트의 '할일' 탭
 * 설정(필터, 마지막 카테고리): 사용자 속성(UserProperties)
 */

/* ===== 바꿀 수 있는 값 ===== */
const CONFIG = {
  TITLE: '오늘의 할 일',
  SHEET_NAME: '할일',
  MAX_TITLE: 100,
  TIME_ZONE: 'Asia/Seoul',
};

const HEADERS = ['ID', '제목', '카테고리', '완료', '생성일시', '완료일시'];
const CATEGORY_LABELS = { work: '업무', personal: '개인', study: '공부' };
const SETTINGS_KEY = 'todo-settings';

/* ===== 메뉴와 웹앱 ===== */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('할 일')
    .addItem('▶ 화면 열기', 'openDialog')
    .addItem('⚙ 초기 설정(setup)', 'setup')
    .addToUi();
}

function openDialog() {
  const html = HtmlService.createHtmlOutputFromFile('Index').setWidth(620).setHeight(760);
  SpreadsheetApp.getUi().showModalDialog(html, CONFIG.TITLE);
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(CONFIG.TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** 탭, 머리글, 서식, 체크박스, 카테고리 목록을 만든다. 기존 데이터는 건드리지 않는다. */
function setup() {
  const sheet = getSheet_();
  sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#eef2f7');
  sheet.setFrozenRows(1);
  sheet.setColumnWidth(1, 90);
  sheet.setColumnWidth(2, 320);
  sheet.setColumnWidths(5, 2, 140);
  sheet.hideColumns(1); // ID는 앱이 쓰는 값이라 숨긴다

  const rows = sheet.getMaxRows() - 1;
  sheet.getRange(2, 4, rows, 1).insertCheckboxes();
  sheet.getRange(2, 3, rows, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(Object.values(CATEGORY_LABELS), true).build()
  );
  sheet.getRange(2, 5, rows, 2).setNumberFormat('yyyy-mm-dd hh:mm');
  return getData();
}

/* ===== 화면에서 부르는 함수: 모두 { todos, settings }를 돌려준다 ===== */

function getData() {
  return withLock_(function () {
    return { todos: readTodos_(getSheet_()), settings: readSettings_() };
  });
}

function addTodo(item) {
  return withLock_(function () {
    const sheet = getSheet_();
    const id = String(item && item.id || '');
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) throw new Error('할 일 ID가 올바르지 않아요. 새로고침 후 다시 시도해 주세요.');
    if (findRow_(sheet, id)) throw new Error('이미 추가된 할 일이에요.');
    const title = cleanTitle_(item.title);
    const label = categoryLabel_(item.category);
    sheet.appendRow([id, title, label, false, new Date(), '']);
    saveSettingsValue_({ lastCategory: item.category });
    return result_(sheet);
  });
}

function updateTodo(id, title, category) {
  return withLock_(function () {
    const sheet = getSheet_();
    const row = requireRow_(sheet, id);
    sheet.getRange(row, 2, 1, 2).setValues([[cleanTitle_(title), categoryLabel_(category)]]);
    return result_(sheet);
  });
}

/** completed를 값으로 받는다(두 번 눌러도 상태가 꼬이지 않게). */
function toggleTodo(id, completed) {
  return withLock_(function () {
    const sheet = getSheet_();
    const row = requireRow_(sheet, id);
    const done = completed === true;
    sheet.getRange(row, 4, 1, 3).setValues([[done, sheet.getRange(row, 5).getValue(), done ? new Date() : '']]);
    return result_(sheet);
  });
}

function deleteTodo(id) {
  return withLock_(function () {
    const sheet = getSheet_();
    const row = findRow_(sheet, id);
    if (row) sheet.deleteRow(row); // 이미 지워졌으면 그대로 둔다
    return result_(sheet);
  });
}

function clearCompleted() {
  return withLock_(function () {
    const sheet = getSheet_();
    const values = sheet.getDataRange().getValues();
    for (let i = values.length - 1; i >= 1; i--) {
      if (values[i][3] === true) sheet.deleteRow(i + 1); // 아래에서부터 지워야 행 번호가 밀리지 않는다
    }
    return result_(sheet);
  });
}

function saveSettings(settings) {
  saveSettingsValue_(settings || {});
  return readSettings_();
}

/* ===== 내부 함수 ===== */

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('다른 저장이 진행 중이에요. 잠시 후 다시 시도해 주세요.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.SHEET_NAME);
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  }
  return sheet;
}

function result_(sheet) {
  return { todos: readTodos_(sheet), settings: readSettings_() };
}

function cleanTitle_(title) {
  const trimmed = String(title == null ? '' : title).trim().slice(0, CONFIG.MAX_TITLE);
  if (!trimmed) throw new Error('할 일 제목을 입력해 주세요.');
  return trimmed;
}

function categoryLabel_(key) {
  if (!Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, key)) throw new Error('카테고리는 업무·개인·공부 중 하나여야 해요.');
  return CATEGORY_LABELS[key];
}

function categoryKey_(label) {
  const text = String(label).trim();
  const keys = Object.keys(CATEGORY_LABELS);
  for (let i = 0; i < keys.length; i++) {
    if (CATEGORY_LABELS[keys[i]] === text || keys[i] === text) return keys[i];
  }
  return 'personal'; // 시트에서 직접 잘못 입력한 값은 '개인'으로 본다
}

function findRow_(sheet, id) {
  if (!id || sheet.getLastRow() < 2) return 0;
  const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return 0;
}

function requireRow_(sheet, id) {
  const row = findRow_(sheet, id);
  if (!row) throw new Error('할 일을 찾을 수 없어요. 시트에서 지워졌을 수 있어요.');
  return row;
}

function toMillis_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return value.getTime();
  return null;
}

/**
 * 시트를 읽어 할 일 목록으로 바꾼다. Date는 숫자(ms)로 바꿔 돌려준다(google.script.run은 Date를 못 보냄).
 * 시트에 직접 적은 행(ID가 비어 있음)에는 ID와 생성일시를 채워 준다.
 */
function readTodos_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const range = sheet.getRange(2, 1, lastRow - 1, HEADERS.length);
  const values = range.getValues();
  let filled = false;
  const todos = [];

  values.forEach(function (row, i) {
    const title = String(row[1]).trim();
    if (!title) return; // 빈 행은 건너뛴다
    if (!row[0]) {
      row[0] = Utilities.getUuid();
      if (!(row[4] instanceof Date)) row[4] = new Date();
      values[i] = row;
      filled = true;
    }
    const completed = row[3] === true;
    todos.push({
      id: String(row[0]),
      title: title.slice(0, CONFIG.MAX_TITLE),
      category: categoryKey_(row[2]),
      completed: completed,
      createdAt: toMillis_(row[4]) || 0,
      completedAt: completed ? toMillis_(row[5]) : null,
    });
  });

  if (filled) range.setValues(values);
  return todos;
}

function readSettings_() {
  const defaults = { filter: 'all', lastCategory: 'work' };
  try {
    const saved = JSON.parse(PropertiesService.getUserProperties().getProperty(SETTINGS_KEY) || '{}');
    const isCategory = function (v) { return Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, v); };
    return {
      filter: saved.filter === 'all' || isCategory(saved.filter) ? saved.filter : defaults.filter,
      lastCategory: isCategory(saved.lastCategory) ? saved.lastCategory : defaults.lastCategory,
    };
  } catch (err) {
    return defaults;
  }
}

function saveSettingsValue_(changes) {
  const next = readSettings_();
  if (changes.filter === 'all' || Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, changes.filter)) next.filter = changes.filter;
  if (Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, changes.lastCategory)) next.lastCategory = changes.lastCategory;
  PropertiesService.getUserProperties().setProperty(SETTINGS_KEY, JSON.stringify(next));
}
