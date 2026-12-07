"use strict";

/* ===== 상수와 상태 ===== */

const STORAGE_KEY = "todo-app:v1";
const BACKUP_KEY = "todo-app:v1:backup";
const MAX_TITLE = 100;
const CATEGORIES = { work: "업무", personal: "개인", study: "공부" };

const isCategory = (value) => Object.prototype.hasOwnProperty.call(CATEGORIES, value);
const isFilter = (value) => value === "all" || isCategory(value);
const cleanTitle = (title) => String(title).trim().slice(0, MAX_TITLE);

const defaultState = () => ({ version: 1, filter: "all", lastCategory: "work", todos: [] });

let state = defaultState();

/* 화면 전용 상태: 저장하지 않는다 */
let editingId = null; // 편집 중인 항목 id
let pendingFocus = null; // render() 직후 포커스를 줄 요소의 선택자

/* ===== 저장 ===== */

/** 저장 데이터나 백업 파일의 todos를 검사해 정리한다. 하나라도 잘못되면 null. */
function normalizeTodos(list) {
  if (!Array.isArray(list)) return null;
  const valid = list.every((t) =>
    t && typeof t.id === "string" && typeof t.title === "string" && cleanTitle(t.title) !== "" &&
    isCategory(t.category) && typeof t.completed === "boolean"
  );
  if (!valid) return null;
  return list.map((t) => ({
    id: t.id,
    title: cleanTitle(t.title),
    category: t.category,
    completed: t.completed,
    createdAt: typeof t.createdAt === "number" ? t.createdAt : Date.now(),
    completedAt: t.completed && typeof t.completedAt === "number" ? t.completedAt : null,
  }));
}

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    console.warn("localStorage를 읽을 수 없어 빈 목록으로 시작합니다.", err);
  }
  if (raw === null) return defaultState();

  try {
    const data = JSON.parse(raw);
    const todos = normalizeTodos(data && data.todos);
    if (!todos) throw new Error("todos 형식이 올바르지 않습니다.");
    return {
      ...defaultState(),
      filter: isFilter(data.filter) ? data.filter : "all",
      lastCategory: isCategory(data.lastCategory) ? data.lastCategory : "work",
      todos,
    };
  } catch (err) {
    console.warn("저장된 데이터가 손상되어 백업 후 빈 목록으로 시작합니다.", err);
    try {
      localStorage.setItem(BACKUP_KEY, raw);
    } catch (backupErr) {
      console.warn("손상된 데이터를 백업하지 못했습니다.", backupErr);
    }
    return defaultState();
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn("localStorage에 저장하지 못했습니다.", err);
  }
}

function commit() {
  save();
  render();
}

/* ===== 상태 변경: 모두 마지막에 commit() ===== */

function createId() {
  if (window.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

const findTodo = (id) => state.todos.find((todo) => todo.id === id);

/** 제목이 비어 있으면 추가하지 않고 false */
function addTodo(title, category) {
  const trimmed = cleanTitle(title);
  if (!trimmed || !isCategory(category)) return false;
  const now = Date.now();
  state.todos.push({ id: createId(), title: trimmed, category, completed: false, createdAt: now, completedAt: null });
  state.lastCategory = category;
  commit();
  return true;
}

function toggleTodo(id) {
  const todo = findTodo(id);
  if (!todo) return;
  todo.completed = !todo.completed;
  todo.completedAt = todo.completed ? Date.now() : null;
  commit();
}

/** 제목이 비어 있으면 바꾸지 않고 false (삭제로 처리하지 않음) */
function updateTodo(id, title, category) {
  const todo = findTodo(id);
  const trimmed = cleanTitle(title);
  if (!todo || !trimmed || !isCategory(category)) return false;
  todo.title = trimmed;
  todo.category = category;
  commit();
  return true;
}

function removeTodos(predicate) {
  state.todos = state.todos.filter((todo) => !predicate(todo));
  commit();
}

function replaceTodos(todos) {
  state.todos = todos;
  editingId = null;
  commit();
}

function setFilter(filter) {
  if (!isFilter(filter)) return;
  state.filter = filter;
  commit();
}

function setLastCategory(category) {
  if (!isCategory(category) || state.lastCategory === category) return;
  state.lastCategory = category;
  commit();
}

/* ===== 렌더링: state만 보고 다시 그린다 ===== */

const $ = (selector) => document.querySelector(selector);
const els = {
  form: $("#add-form"),
  title: $("#new-title"),
  category: $("#new-category"),
  list: $("#todo-list"),
  today: $("#today"),
  remaining: $("#remaining-count"),
  overallValue: $("#overall-value"),
  overallBar: $("#overall-bar"),
  allDone: $("#all-done"),
  filters: $(".filters"),
  clearCompleted: $("#clear-completed"),
  exportBtn: $("#export-btn"),
  importBtn: $("#import-btn"),
  importFile: $("#import-file"),
};

/** 사용자 입력은 항상 textContent로 넣는다(XSS 방지). */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function actionButton(text, action, label) {
  const btn = el("button", "btn btn--text", text);
  btn.type = "button";
  btn.dataset.action = action;
  btn.setAttribute("aria-label", label);
  return btn;
}

const itemSelector = (id, part) => `[data-id="${CSS.escape(id)}"] ${part}`;

function renderTodo(todo) {
  const li = el("li", "todo");
  li.dataset.id = todo.id;

  if (todo.id === editingId) {
    li.classList.add("editing");
    const input = el("input", "todo__edit-input");
    input.value = todo.title;
    input.maxLength = MAX_TITLE;
    input.setAttribute("aria-label", "할 일 제목 수정 (Enter 저장, Esc 취소)");
    const select = el("select", "todo__edit-category");
    select.setAttribute("aria-label", "카테고리 수정");
    Object.entries(CATEGORIES).forEach(([key, name]) => {
      const option = el("option", "", name);
      option.value = key;
      select.append(option);
    });
    select.value = todo.category;
    li.append(input, select);
    return li;
  }

  li.classList.toggle("completed", todo.completed);
  const check = el("input", "todo__check");
  check.type = "checkbox";
  check.checked = todo.completed;
  check.setAttribute("aria-label", `'${todo.title}' 완료`);
  const title = el("span", "todo__title", todo.title);
  title.title = "더블클릭하여 수정";
  const actions = el("div", "todo__actions");
  actions.append(
    actionButton("수정", "edit", `'${todo.title}' 수정`),
    actionButton("삭제", "delete", `'${todo.title}' 삭제`)
  );
  li.append(check, title, el("span", `badge badge--${todo.category}`, CATEGORIES[todo.category]), actions);
  return li;
}

/** 완료 수, 전체 수, 퍼센트(항목이 없으면 0%) */
function stats(todos) {
  const total = todos.length;
  const done = todos.filter((todo) => todo.completed).length;
  return { total, done, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

function setBar(fill, percent) {
  fill.parentElement.setAttribute("aria-valuenow", String(percent));
  fill.style.width = percent + "%";
}

function renderProgress() {
  const all = stats(state.todos);
  els.overallValue.textContent = `${all.done} / ${all.total} 완료 · ${all.percent}%`;
  setBar(els.overallBar, all.percent);
  els.allDone.hidden = !(all.total > 0 && all.done === all.total);
  els.remaining.textContent = String(all.total - all.done);
  els.clearCompleted.disabled = all.done === 0;

  Object.keys(CATEGORIES).forEach((key) => {
    const row = $(`.cat-progress[data-category="${key}"]`);
    const s = stats(state.todos.filter((todo) => todo.category === key));
    row.querySelector(".cat-progress__value").textContent = `${s.done}/${s.total} · ${s.percent}%`;
    setBar(row.querySelector(".bar__fill"), s.percent);
  });
}

function render() {
  const visible = state.todos
    .filter((todo) => state.filter === "all" || todo.category === state.filter)
    // 미완료 먼저, 그 안에서는 만든 순서대로
    .sort((a, b) => (a.completed - b.completed) || (a.createdAt - b.createdAt));

  if (state.todos.length === 0) {
    els.list.replaceChildren(el("li", "todo-list__empty", "할 일을 추가해 보세요"));
  } else if (visible.length === 0) {
    els.list.replaceChildren(el("li", "todo-list__empty", "이 카테고리에 할 일이 없어요"));
  } else {
    els.list.replaceChildren(...visible.map(renderTodo));
  }

  els.category.value = state.lastCategory;
  els.filters.querySelectorAll(".filter").forEach((btn) => {
    const active = btn.dataset.filter === state.filter;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  renderProgress();

  // 다시 그리면 포커스가 사라지므로 지정된 요소로 옮긴다.
  const target = pendingFocus && $(pendingFocus);
  pendingFocus = null;
  if (target) {
    target.focus();
    if (target.classList.contains("todo__edit-input")) target.select();
  }
}

/* ===== 편집 ===== */

function startEdit(id) {
  if (!findTodo(id)) return;
  if (editingId && editingId !== id) finishEdit(true, false);
  editingId = id;
  pendingFocus = itemSelector(id, ".todo__edit-input");
  render();
}

/**
 * 편집을 끝낸다. editingId를 먼저 비우므로 Enter와 blur가 연달아 와도 한 번만 실행된다.
 * restoreFocus: 키보드로 끝냈으면 그 항목의 "수정" 버튼으로 포커스를 돌려준다.
 */
function finishEdit(shouldSave, restoreFocus) {
  const id = editingId;
  if (!id) return;
  const li = els.list.querySelector(`[data-id="${CSS.escape(id)}"]`);
  editingId = null;
  if (restoreFocus) pendingFocus = itemSelector(id, '[data-action="edit"]');
  if (shouldSave && li) {
    const title = li.querySelector(".todo__edit-input").value;
    const category = li.querySelector(".todo__edit-category").value;
    if (updateTodo(id, title, category)) return;
  }
  render(); // 취소했거나 빈 제목이면 원래 모습으로
}

/** 삭제 후 포커스를 줄 곳: 다음 항목 → 이전 항목 → 입력창 */
function focusAfterDelete(id) {
  const items = Array.from(els.list.querySelectorAll(".todo[data-id]"));
  const index = items.findIndex((li) => li.dataset.id === id);
  const neighbor = items[index + 1] || items[index - 1];
  return neighbor ? itemSelector(neighbor.dataset.id, ".todo__check") : "#new-title";
}

/* ===== 이벤트 ===== */

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (addTodo(els.title.value, els.category.value)) els.title.value = "";
  els.title.focus();
});

els.category.addEventListener("change", () => setLastCategory(els.category.value));

els.filters.addEventListener("click", (event) => {
  const btn = event.target.closest(".filter");
  if (btn) setFilter(btn.dataset.filter);
});

/* 목록 이벤트는 <ul> 하나에 위임한다. */
const itemId = (target) => {
  const li = target.closest("[data-id]");
  return li ? li.dataset.id : null;
};

els.list.addEventListener("change", (event) => {
  if (!event.target.classList.contains("todo__check")) return;
  const id = itemId(event.target);
  pendingFocus = itemSelector(id, ".todo__check");
  toggleTodo(id);
});

els.list.addEventListener("click", (event) => {
  const btn = event.target.closest("button[data-action]");
  const todo = btn && findTodo(itemId(btn));
  if (!todo) return;
  if (btn.dataset.action === "edit") {
    startEdit(todo.id);
  } else if (btn.dataset.action === "delete" && confirm(`'${todo.title}'을(를) 삭제할까요?`)) {
    pendingFocus = focusAfterDelete(todo.id);
    removeTodos((t) => t.id === todo.id);
  }
});

els.list.addEventListener("dblclick", (event) => {
  if (event.target.classList.contains("todo__title")) startEdit(itemId(event.target));
});

els.list.addEventListener("keydown", (event) => {
  if (!editingId || !event.target.closest(".editing")) return;
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    finishEdit(true, true);
  } else if (event.key === "Escape") {
    event.preventDefault();
    finishEdit(false, true);
  }
});

/* 편집 영역(입력창 + select) 밖으로 포커스가 나가면 저장한다. */
els.list.addEventListener("focusout", (event) => {
  const li = event.target.closest(".editing");
  if (li && !li.contains(event.relatedTarget)) finishEdit(true, false);
});

els.clearCompleted.addEventListener("click", () => {
  const count = stats(state.todos).done;
  if (count === 0 || !confirm(`완료된 할 일 ${count}개를 삭제할까요?`)) return;
  pendingFocus = "#new-title"; // 버튼이 비활성화되며 포커스를 잃으므로
  removeTodos((t) => t.completed);
});

/* ===== 백업: 내보내기 / 가져오기 ===== */

els.exportBtn.addEventListener("click", () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }));
  const link = el("a");
  link.href = url;
  link.download = `todo-backup-${date}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
});

els.importBtn.addEventListener("click", () => els.importFile.click());

els.importFile.addEventListener("change", () => {
  const file = els.importFile.files[0];
  els.importFile.value = ""; // 같은 파일을 다시 골라도 change가 일어나도록
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let todos = null;
    try {
      todos = normalizeTodos(JSON.parse(String(reader.result)).todos);
    } catch (err) {
      todos = null;
    }
    if (!todos) {
      alert("올바른 백업 파일이 아니에요. 기존 할 일은 그대로 두었어요.");
    } else if (confirm(`현재 할 일을 파일 내용(${todos.length}개)으로 바꿀까요?`)) {
      replaceTodos(todos);
    }
  };
  reader.onerror = () => alert("파일을 읽지 못했어요.");
  reader.readAsText(file);
});

/* ===== 시작 ===== */

state = load();
els.today.textContent = new Date().toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
render();
els.title.focus();
