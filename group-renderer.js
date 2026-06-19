const api = window.desktopGroup;
const elements = {
  group: document.querySelector("#group"),
  name: document.querySelector("#group-name"),
  count: document.querySelector("#group-count"),
  files: document.querySelector("#files"),
  open: document.querySelector("#open-button"),
  lock: document.querySelector("#lock-button"),
  collapse: document.querySelector("#collapse-button")
};
let currentState = null;
let draggedFile = null;
let dragCompletedInternally = false;

const types = {
  image: new Set(["jpg", "jpeg", "png", "gif", "webp", "heic", "svg", "bmp", "tiff"]),
  video: new Set(["mp4", "mov", "mkv", "avi", "webm", "m4v"]),
  audio: new Set(["mp3", "wav", "aac", "flac", "m4a", "ogg"]),
  document: new Set(["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "rtf", "pages", "numbers", "key"]),
  archive: new Set(["zip", "rar", "7z", "tar", "gz", "bz2", "xz"]),
  code: new Set(["js", "jsx", "ts", "tsx", "py", "java", "c", "h", "cpp", "go", "rs", "swift", "html", "css", "json", "xml", "yaml", "yml", "sh", "sql"])
};

function extension(fileName) {
  const parts = fileName.split(".");
  return parts.length > 1 ? parts.pop().toLowerCase() : "folder";
}

function type(fileName) {
  const ext = extension(fileName);
  return Object.entries(types).find(([, values]) => values.has(ext))?.[0] || "other";
}

function fileTile(fileName, locked) {
  const item = document.createElement("div");
  item.className = "file";
  item.title = fileName;
  item.dataset.fileName = fileName;
  item.draggable = !locked;
  const icon = document.createElement("span");
  icon.className = `file-icon ${type(fileName)}`;
  const ext = extension(fileName);
  if (ext === "folder") {
    icon.className = "folder-icon";
    icon.textContent = "";
  } else {
    icon.textContent = ext.slice(0, 4);
  }
  const label = document.createElement("span");
  label.className = "file-name";
  label.textContent = fileName;
  item.append(icon, label);
  item.addEventListener("dblclick", () => api.showFile(fileName));
  item.addEventListener("dragstart", (event) => {
    if (currentState?.locked) {
      event.preventDefault();
      return;
    }
    draggedFile = item;
    dragCompletedInternally = false;
    item.classList.add("dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-desktop-group-file", fileName);
  });
  item.addEventListener("dragend", async () => {
    item.classList.remove("dragging");
    const name = draggedFile?.dataset?.fileName;
    draggedFile = null;
    if (!dragCompletedInternally && name && currentState && !currentState.locked) {
      try {
        await api.moveFileToDesktop(name);
      } catch {
        // ignore errors during drag-out
      }
      await render();
    }
  });
  return item;
}

async function render() {
  const state = await api.getState();
  currentState = state;
  elements.name.textContent = state.name;
  elements.count.textContent = `${state.files.length} 个文件`;
  elements.group.dataset.color = state.view?.color || "blue";
  elements.group.style.setProperty("--group-opacity", state.view?.opacity ?? 0.86);
  elements.group.classList.toggle("collapsed", state.collapsed);
  elements.group.classList.toggle("locked", state.locked);
  elements.lock.title = state.locked ? "解锁" : "锁定";
  elements.lock.setAttribute("aria-label", elements.lock.title);
  elements.collapse.title = state.collapsed ? "展开" : "折叠";
  elements.collapse.setAttribute("aria-label", elements.collapse.title);
  elements.files.replaceChildren();
  if (state.files.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "从桌面拖入文件";
    elements.files.append(empty);
  } else {
    state.files.forEach((fileName) => elements.files.append(fileTile(fileName, state.locked)));
  }
}

elements.open.addEventListener("click", () => api.open());
elements.lock.addEventListener("click", () => api.toggleLock());
elements.collapse.addEventListener("click", () => api.toggle());
elements.files.addEventListener("dragover", (event) => {
  if (currentState?.locked) return;
  event.preventDefault();
  if (!draggedFile) {
    event.dataTransfer.dropEffect = "copy";
    return;
  }
  event.stopPropagation();
  event.dataTransfer.dropEffect = "move";
  const target = event.target.closest(".file");
  if (!target || target === draggedFile) {
    if (!target) elements.files.append(draggedFile);
    return;
  }
  const bounds = target.getBoundingClientRect();
  const sameRow = Math.abs(event.clientY - (bounds.top + bounds.height / 2)) < bounds.height / 2;
  const placeBefore = sameRow
    ? event.clientX < bounds.left + bounds.width / 2
    : event.clientY < bounds.top + bounds.height / 2;
  elements.files.insertBefore(draggedFile, placeBefore ? target : target.nextSibling);
});
elements.files.addEventListener("drop", async (event) => {
  if (!draggedFile) {
    if (currentState?.locked) {
      event.preventDefault();
      event.stopPropagation();
    }
    return;
  }
  if (currentState?.locked) return;
  event.preventDefault();
  event.stopPropagation();
  dragCompletedInternally = true;
  const order = [...elements.files.querySelectorAll(".file")].map(
    (item) => item.dataset.fileName
  );
  draggedFile.classList.remove("dragging");
  draggedFile = null;
  await api.saveFileOrder(order);
});
window.addEventListener("dragenter", (event) => {
  const internal = event.dataTransfer?.types.includes("application/x-desktop-group-file");
  if (!internal && !currentState?.locked) elements.group.classList.add("drag-over");
});
window.addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) elements.group.classList.remove("drag-over");
});
window.addEventListener("drop", () => {
  elements.group.classList.remove("drag-over");
  window.setTimeout(render, 80);
});
api.onStateUpdated(render);
render();
