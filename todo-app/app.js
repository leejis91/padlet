"use strict";

/* ===== 상수 ===== */

const STORAGE_KEY = "todo-app:v1";
const BACKUP_KEY = "todo-app:v1:backup";
const MAX_TITLE = 100;

const CATEGORIES = {
  work: "업무",
  personal: "개인",
  study: "공부",
};

/* ===== 상태 ===== */

function createDefaultState() {
  return { version: 1, filter: "all", lastCategory: "work", todos: [] };
}

let state = createDefaultState();

/* 화면 전용 상태: 저장하지 않는다 */
let editingId = null; // 편집 중인 항목 id
let pendingFocus = null; // render() 직후 포커스를 줄 요소의 선택자

/* ===== 저장 ===== */

function load() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    console.warn("localStorage를 읽을 수 없어 빈 목록으로 시작합니다.", err);
    return createDefaultState();
  }
  if (raw === null) return createDefaultState();

  try {
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.todos)) throw new Error("todos가 배열이 아닙니다.");
    const base = createDefaultState();
    return {
      version: base.version,
      filter: data.filter === "all" || data.filter in CATEGORIES ? data.filter : base.filter,
      lastCategory: data.lastCategory in CATEGORIES ? data.lastCategory : base.lastCategory,
      todos: data.todos,
    };
  } catch (err) {
    console.warn("저장된 데이터가 손상되어 백업 후 빈 목록으로 시작합니다.", err);
    try {
      localStorage.setItem(BACKUP_KEY, raw);
    } catch (backupErr) {
      console.warn("손상된 데이터를 백업하지 못했습니다.", backupErr);
    }
    return createDefaultState();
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

/* ===== 상태 변경 ===== */

function createId() {
  if (window.crypto && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

/** 할 일을 추가한다. 제목이 비어 있으면 false를 돌려준다. */
function addTodo(title, category) {
  const trimmed = title.trim().slice(0, MAX_TITLE);
  if (!trimmed || !(category in CATEGORIES)) return false;

  state.todos.push({
    id: createId(),
    title: trimmed,
    category,
    completed: false,
    createdAt: Date.now(),
    completedAt: null,
  });
  state.lastCategory = category;
  commit();
  return true;
}

function findTodo(id) {
  return state.todos.find((todo) => todo.id === id);
}

function toggleTodo(id) {
  const todo = findTodo(id);
  if (!todo) return;
  todo.completed = !todo.completed;
  todo.completedAt = todo.completed ? Date.now() : null;
  commit();
}

/** 제목이 비어 있으면 바꾸지 않는다(삭제로 처리하지 않음). */
function updateTodo(id, title, category) {
  const todo = findTodo(id);
  const trimmed = title.trim().slice(0, MAX_TITLE);
  if (!todo || !trimmed || !(category in CATEGORIES)) return false;
  todo.title = trimmed;
  todo.category = category;
  commit();
  return true;
}

function deleteTodo(id) {
  state.todos = state.todos.filter((todo) => todo.id !== id);
  commit();
}

function setFilter(filter) {
  if (filter !== "all" && !(filter in CATEGORIES)) return;
  state.filter = filter;
  commit();
}

function setLastCategory(category) {
  if (!(category in CATEGORIES) || state.lastCategory === category) return;
  state.lastCategory = category;
  commit();
}

/* ===== 렌더링 ===== */

const els = {
  form: document.getElementById("add-form"),
  title: document.getElementById("new-title"),
  category: document.getElementById("new-category"),
  list: document.getElementById("todo-list"),
  today: document.getElementById("today"),
  remaining: document.getElementById("remaining-count"),
  overallValue: document.getElementById("overall-value"),
  overallBar: document.getElementById("overall-bar"),
  allDone: document.getElementById("all-done"),
  filters: document.querySelector(".filters"),
};

/** 미완료 먼저, 그 안에서는 createdAt 오름차순 */
function sortTodos(todos) {
  return todos.slice().sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    return a.createdAt - b.createdAt;
  });
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, action, label) {
  const btn = el("button", "btn btn--text", text);
  btn.type = "button";
  btn.dataset.action = action;
  btn.setAttribute("aria-label", label);
  return btn;
}

function categorySelect(className, value) {
  const select = el("select", className);
  Object.keys(CATEGORIES).forEach((key) => {
    const option = el("option", "", CATEGORIES[key]);
    option.value = key;
    select.append(option);
  });
  select.value = value;
  return select;
}

function renderEditingTodo(todo) {
  const li = el("li", "todo editing");
  li.dataset.id = todo.id;

  const input = el("input", "todo__edit-input");
  input.type = "text";
  input.value = todo.title;
  input.maxLength = MAX_TITLE;
  input.setAttribute("aria-label", "할 일 제목 수정 (Enter 저장, Esc 취소)");

  const select = categorySelect("todo__edit-category", todo.category);
  select.setAttribute("aria-label", "카테고리 수정");

  li.append(input, select);
  return li;
}

function renderTodo(todo) {
  if (todo.id === editingId) return renderEditingTodo(todo);

  const li = el("li", todo.completed ? "todo completed" : "todo");
  li.dataset.id = todo.id;

  const check = el("input", "todo__check");
  check.type = "checkbox";
  check.checked = todo.completed;
  check.setAttribute("aria-label", `'${todo.title}' 완료`);

  const title = el("span", "todo__title", todo.title);
  title.title = "더블클릭하여 수정";
  const badge = el("span", `badge badge--${todo.category}`, CATEGORIES[todo.category]);

  const actions = el("div", "todo__actions");
  actions.append(
    button("수정", "edit", `'${todo.title}' 수정`),
    button("삭제", "delete", `'${todo.title}' 삭제`)
  );

  li.append(check, title, badge, actions);
  return li;
}

/** render() 후 지정된 요소로 포커스를 옮긴다(다시 그리면 포커스가 사라지므로). */
function applyPendingFocus() {
  if (!pendingFocus) return;
  const target = document.querySelector(pendingFocus);
  pendingFocus = null;
  if (!target) return;
  target.focus();
  if (target.classList.contains("todo__edit-input")) target.select();
}

/** 완료 수, 전체 수, 퍼센트(0으로 나누지 않음) */
function stats(todos) {
  const total = todos.length;
  const done = todos.filter((todo) => todo.completed).length;
  return { total, done, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

function setBar(barEl, percent) {
  barEl.parentElement.setAttribute("aria-valuenow", String(percent));
  barEl.style.width = percent + "%";
}

function renderProgress() {
  const overall = stats(state.todos);
  els.overallValue.textContent = `${overall.done} / ${overall.total} 완료 · ${overall.percent}%`;
  setBar(els.overallBar, overall.percent);
  els.allDone.hidden = !(overall.total > 0 && overall.done === overall.total);
  els.remaining.textContent = String(overall.total - overall.done);

  Object.keys(CATEGORIES).forEach((key) => {
    const row = document.querySelector(`.cat-progress[data-category="${key}"]`);
    const s = stats(state.todos.filter((todo) => todo.category === key));
    row.querySelector(".cat-progress__value").textContent = `${s.done}/${s.total} · ${s.percent}%`;
    setBar(row.querySelector(".bar__fill"), s.percent);
  });
}

function renderFilters() {
  els.filters.querySelectorAll(".filter").forEach((btn) => {
    const active = btn.dataset.filter === state.filter;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function render() {
  const visible = state.filter === "all"
    ? state.todos
    : state.todos.filter((todo) => todo.category === state.filter);
  const fragment = document.createDocumentFragment();

  if (state.todos.length === 0) {
    fragment.append(el("li", "todo-list__empty", "할 일을 추가해 보세요"));
  } else if (visible.length === 0) {
    fragment.append(el("li", "todo-list__empty", "이 카테고리에 할 일이 없어요"));
  } else {
    sortTodos(visible).forEach((todo) => fragment.append(renderTodo(todo)));
  }

  els.list.replaceChildren(fragment);
  els.category.value = state.lastCategory;
  renderFilters();
  renderProgress();
  applyPendingFocus();
}

/* ===== 편집 ===== */

function itemSelector(id, part) {
  return `[data-id="${CSS.escape(id)}"] ${part}`;
}

function startEdit(id) {
  if (!findTodo(id)) return;
  if (editingId && editingId !== id) finishEdit(true, false);
  editingId = id;
  pendingFocus = itemSelector(id, ".todo__edit-input");
  render();
}

/**
 * 편집을 끝낸다. Enter와 blur가 연달아 와도 editingId를 먼저 비우므로 한 번만 실행된다.
 * @param {boolean} shouldSave 저장 여부 (Esc면 false)
 * @param {boolean} restoreFocus 키보드로 끝냈을 때 "수정" 버튼으로 포커스를 돌려준다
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
  if (addTodo(els.title.value, els.category.value)) {
    els.title.value = "";
  }
  els.title.focus();
});

els.category.addEventListener("change", () => {
  setLastCategory(els.category.value);
});

/* 목록 이벤트는 <ul> 하나에 위임한다. */
function itemId(target) {
  const li = target.closest("[data-id]");
  return li ? li.dataset.id : null;
}

els.list.addEventListener("change", (event) => {
  if (!event.target.classList.contains("todo__check")) return;
  const id = itemId(event.target);
  pendingFocus = itemSelector(id, ".todo__check");
  toggleTodo(id);
});

els.list.addEventListener("click", (event) => {
  const btn = event.target.closest("button[data-action]");
  if (!btn) return;
  const id = itemId(btn);
  const todo = findTodo(id);
  if (!todo) return;

  if (btn.dataset.action === "edit") {
    startEdit(id);
  } else if (btn.dataset.action === "delete") {
    if (!confirm(`'${todo.title}'을(를) 삭제할까요?`)) return;
    pendingFocus = focusAfterDelete(id);
    deleteTodo(id);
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
  if (!li || li.contains(event.relatedTarget)) return;
  finishEdit(true, false);
});

/* ===== 시작 ===== */

els.filters.addEventListener("click", (event) => {
  const btn = event.target.closest(".filter");
  if (btn) setFilter(btn.dataset.filter);
});

state = load();
els.today.textContent = new Date().toLocaleDateString("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
});
render();
els.title.focus();
