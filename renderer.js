const api = window.desktopOrganizer;
const elements = {
  groupCount: document.querySelector("#group-count"),
  looseCount: document.querySelector("#loose-count"),
  groupsList: document.querySelector("#groups-list"),
  looseFiles: document.querySelector("#loose-files"),
  showDesktop: document.querySelector("#show-desktop-button"),
  newGroup: document.querySelector("#new-group-button"),
  refresh: document.querySelector("#refresh-button"),
  auto: document.querySelector("#auto-button"),
  modalBackdrop: document.querySelector("#modal-backdrop"),
  modalClose: document.querySelector("#modal-close"),
  modalKicker: document.querySelector("#modal-kicker"),
  modalTitle: document.querySelector("#modal-title"),
  modalContent: document.querySelector("#modal-content"),
  modalActions: document.querySelector("#modal-actions"),
  toast: document.querySelector("#toast")
};

const colors = ["blue", "violet", "mint", "amber", "rose", "slate"];
const colorValues = {
  blue: "#6f8cff", violet: "#a77bf3", mint: "#4fc4ad",
  amber: "#e0a94f", rose: "#e67e93", slate: "#91a0b4"
};
let state = { groups: [], looseFiles: [] };
let toastTimer;

function showToast(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.remove("hidden");
  toastTimer = setTimeout(() => elements.toast.classList.add("hidden"), 2600);
}

function modalButton(label, primary, action) {
  const item = document.createElement("button");
  item.type = "button";
  item.className = `modal-button${primary ? " primary" : ""}`;
  item.textContent = label;
  item.addEventListener("click", action);
  return item;
}

function closeModal() {
  elements.modalBackdrop.classList.add("hidden");
  elements.modalContent.replaceChildren();
  elements.modalActions.replaceChildren();
}

function openModal(kicker, title, content, actions) {
  elements.modalKicker.textContent = kicker;
  elements.modalTitle.textContent = title;
  elements.modalContent.replaceChildren(content);
  elements.modalActions.replaceChildren(...actions);
  elements.modalBackdrop.classList.remove("hidden");
}

function openRename(group) {
  const wrapper = document.createElement("div");
  const input = document.createElement("input");
  input.className = "modal-input";
  input.value = group.name;
  input.maxLength = 40;
  const help = document.createElement("p");
  help.className = "modal-help";
  help.textContent = "桌面上的真实文件夹也会同步改名。";
  wrapper.append(input, help);
  const save = modalButton("保存", true, async () => {
    try {
      state = await api.renameGroup(group.name, input.value);
      closeModal();
      render();
    } catch (error) {
      showToast(error.message);
    }
  });
  openModal("RENAME GROUP", "修改分组名称", wrapper, [
    modalButton("取消", false, closeModal), save
  ]);
  setTimeout(() => { input.focus(); input.select(); });
}

function openSettings(group) {
  const wrapper = document.createElement("div");
  wrapper.className = "settings-form";

  const locationLabel = document.createElement("label");
  locationLabel.className = "field-label";
  locationLabel.textContent = "文件夹位置";
  const location = document.createElement("div");
  location.className = "path-display";
  location.textContent = group.directory;
  location.title = group.directory;

  const opacityHeading = document.createElement("div");
  opacityHeading.className = "range-heading";
  const opacityLabel = document.createElement("label");
  opacityLabel.className = "field-label";
  opacityLabel.textContent = "背景透明度";
  const opacityValue = document.createElement("span");
  const opacity = document.createElement("input");
  opacity.type = "range";
  opacity.className = "opacity-range";
  opacity.min = "30";
  opacity.max = "100";
  opacity.step = "1";
  opacity.value = String(Math.round((group.view?.opacity ?? 0.86) * 100));
  const updateValue = () => {
    opacityValue.textContent = `${opacity.value}%`;
  };
  opacity.addEventListener("input", updateValue);
  updateValue();
  opacityHeading.append(opacityLabel, opacityValue);
  wrapper.append(locationLabel, location, opacityHeading, opacity);

  const save = modalButton("保存", true, async () => {
    try {
      await api.saveGroupView(group.name, {
        ...(group.view || {}),
        opacity: Number(opacity.value) / 100
      });
      state = await api.getState();
      closeModal();
      render();
    } catch (error) {
      showToast(error.message);
    }
  });
  openModal("GROUP SETTINGS", "分组设置", wrapper, [
    modalButton("取消", false, closeModal), save
  ]);
}

function renderGroups() {
  elements.groupsList.replaceChildren();
  if (state.groups.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "还没有桌面分组，点击右上角新建一个。";
    elements.groupsList.append(empty);
    return;
  }
  for (const group of state.groups) {
    const row = document.createElement("div");
    row.className = "group-row";
    const accent = document.createElement("span");
    accent.className = "row-accent";
    accent.style.background = colorValues[group.view?.color || "blue"];
    const copy = document.createElement("div");
    copy.className = "row-copy";
    const name = document.createElement("strong");
    name.textContent = group.name;
    const count = document.createElement("span");
    const status = group.collapsed ? "已折叠" : "显示在桌面";
    count.textContent = `${group.files.length} 个文件 · ${status}${group.locked ? " · 已锁定" : ""}`;
    copy.append(name, count);
    const actions = document.createElement("div");
    actions.className = "row-actions";
    const open = document.createElement("button");
    open.textContent = "Finder";
    open.addEventListener("click", () => api.openGroup(group.name));
    const toggle = document.createElement("button");
    toggle.textContent = group.collapsed ? "展开" : "折叠";
    toggle.addEventListener("click", async () => {
      state = await api.toggleGroup(group.name);
      render();
    });
    actions.append(open);
    const settings = document.createElement("button");
    settings.textContent = "设置";
    settings.addEventListener("click", () => openSettings(group));
    actions.append(settings);
    if (group.custom) {
      const rename = document.createElement("button");
      rename.textContent = "改名";
      rename.addEventListener("click", () => openRename(group));
      actions.append(rename);
    }
    const lock = document.createElement("button");
    lock.textContent = group.locked ? "解锁" : "锁定";
    lock.addEventListener("click", async () => {
      try {
        state = await api.toggleGroupLock(group.name);
        render();
      } catch (error) {
        showToast(error.message);
      }
    });
    actions.append(lock);
    actions.append(toggle);
    row.append(accent, copy, actions);
    elements.groupsList.append(row);
  }
}

function renderFiles() {
  elements.looseFiles.replaceChildren();
  if (state.looseFiles.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "桌面已经很干净。";
    elements.looseFiles.append(empty);
    return;
  }
  for (const fileName of state.looseFiles) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "file-row";
    row.textContent = fileName;
    row.title = "在 Finder 中显示";
    row.addEventListener("dblclick", () => api.showFile(null, fileName));
    elements.looseFiles.append(row);
  }
}

function render() {
  elements.groupCount.textContent = String(state.groups.length);
  elements.looseCount.textContent = String(state.looseFiles.length);
  elements.auto.disabled = state.looseFiles.length === 0;
  renderGroups();
  renderFiles();
}

async function refresh() {
  try {
    state = await api.getState();
    render();
    if (state.warning) showToast(state.warning);
  } catch (error) {
    showToast(error.message);
  }
}

function openCreate() {
  const wrapper = document.createElement("div");
  const input = document.createElement("input");
  input.className = "modal-input";
  input.placeholder = "例如：正在进行、客户资料、灵感";
  input.maxLength = 40;
  const help = document.createElement("p");
  help.className = "modal-help";
  help.textContent = "分组窗口会显示在桌面，文件夹可存放在你指定的位置。";
  const locationLabel = document.createElement("label");
  locationLabel.className = "field-label create-location-label";
  locationLabel.textContent = "文件夹存放位置";
  const locationRow = document.createElement("div");
  locationRow.className = "location-row";
  const location = document.createElement("div");
  location.className = "path-display";
  location.textContent = "桌面（默认）";
  const chooseLocation = document.createElement("button");
  chooseLocation.type = "button";
  chooseLocation.className = "location-button";
  chooseLocation.textContent = "选择位置";
  let parentDirectory = null;
  chooseLocation.addEventListener("click", async () => {
    try {
      const selected = await api.chooseGroupLocation();
      if (!selected) return;
      parentDirectory = selected;
      location.textContent = selected;
      location.title = selected;
    } catch (error) {
      showToast(error.message);
    }
  });
  locationRow.append(location, chooseLocation);
  const swatches = document.createElement("div");
  swatches.className = "color-options";
  let selected = colors[state.groups.length % colors.length];
  for (const color of colors) {
    const swatch = document.createElement("button");
    swatch.type = "button";
    swatch.className = `color-option${selected === color ? " selected" : ""}`;
    swatch.style.background = colorValues[color];
    swatch.addEventListener("click", () => {
      selected = color;
      swatches.querySelectorAll("button").forEach((item) =>
        item.classList.toggle("selected", item === swatch)
      );
    });
    swatches.append(swatch);
  }
  wrapper.append(input, help, locationLabel, locationRow, swatches);
  const create = modalButton("创建分组", true, async () => {
    try {
      state = await api.createGroup(input.value, parentDirectory);
      const group = state.groups.find((item) => item.name === input.value.trim());
      if (group) {
        await api.saveGroupView(group.name, {
          ...(group.view || {}),
          color: selected
        });
      }
      state = await api.getState();
      closeModal();
      render();
      await api.showDesktop();
    } catch (error) {
      showToast(error.message);
    }
  });
  openModal("NEW DESKTOP GROUP", "新建桌面分组", wrapper, [
    modalButton("取消", false, closeModal), create
  ]);
  setTimeout(() => input.focus());
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") create.click();
  });
}

elements.showDesktop.addEventListener("click", () => api.showDesktop());
elements.newGroup.addEventListener("click", openCreate);
elements.refresh.addEventListener("click", refresh);
elements.auto.addEventListener("click", async () => {
  const plan = await api.planAuto();
  const list = document.createElement("ul");
  list.className = "preview-list";
  for (const item of plan) {
    const row = document.createElement("li");
    row.innerHTML = `<span></span><b></b>`;
    row.firstElementChild.textContent = item.fileName;
    row.lastElementChild.textContent = `→ ${item.groupName}`;
    list.append(row);
  }
  openModal("SMART ORGANIZE", `归类 ${plan.length} 个文件`, list, [
    modalButton("取消", false, closeModal),
    modalButton("确认归类", true, async () => {
      const moved = await api.executeAuto(plan);
      closeModal();
      showToast(`已归类 ${moved.length} 个文件`);
      refresh();
    })
  ]);
});
elements.modalClose.addEventListener("click", closeModal);
elements.modalBackdrop.addEventListener("click", (event) => {
  if (event.target === elements.modalBackdrop) closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
});
api.onStateUpdated(refresh);
refresh();
