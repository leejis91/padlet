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

function renderTodo(todo) {
  const li = el("li", todo.completed ? "todo completed" : "todo");
  li.dataset.id = todo.id;

  const check = el("input", "todo__check");
  check.type = "checkbox";
  check.checked = todo.completed;
  check.setAttribute("aria-label", `'${todo.title}' 완료`);

  const title = el("span", "todo__title", todo.title);
  const badge = el("span", `badge badge--${todo.category}`, CATEGORIES[todo.category]);

  const actions = el("div", "todo__actions");
  const editBtn = el("button", "btn btn--text", "수정");
  editBtn.type = "button";
  editBtn.dataset.action = "edit";
  const deleteBtn = el("button", "btn btn--text", "삭제");
  deleteBtn.type = "button";
  deleteBtn.dataset.action = "delete";
  actions.append(editBtn, deleteBtn);

  li.append(check, title, badge, actions);
  return li;
}

function render() {
  const fragment = document.createDocumentFragment();

  if (state.todos.length === 0) {
    fragment.append(el("li", "todo-list__empty", "할 일을 추가해 보세요"));
  } else {
    sortTodos(state.todos).forEach((todo) => fragment.append(renderTodo(todo)));
  }

  els.list.replaceChildren(fragment);
  els.category.value = state.lastCategory;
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

/* ===== 시작 ===== */

state = load();
render();
els.title.focus();
