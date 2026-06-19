const api = window.desktopOrganizer;
const elements = {
  groupCount: document.querySelector("#group-count"),
  groupsList: document.querySelector("#groups-list"),
  showDesktop: document.querySelector("#show-desktop-button"),
  newGroup: document.querySelector("#new-group-button"),
  refresh: document.querySelector("#refresh-button"),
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
  help.textContent = "仅修改分组显示名称，文件夹位置不变。";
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
  const sizeLabel = document.createElement("label");
  sizeLabel.className = "field-label";
  sizeLabel.textContent = "窗口尺寸";
  const sizeRow = document.createElement("div");
  sizeRow.className = "size-controls";
  const widthGroup = document.createElement("div");
  widthGroup.className = "size-field";
  const widthLabel = document.createElement("span");
  widthLabel.textContent = "宽";
  const widthInput = document.createElement("input");
  widthInput.type = "number";
  widthInput.className = "size-input";
  widthInput.min = "240";
  widthInput.max = "900";
  widthInput.step = "10";
  widthInput.value = String(group.view?.width || 330);
  widthGroup.append(widthLabel, widthInput);
  const heightGroup = document.createElement("div");
  heightGroup.className = "size-field";
  const heightLabel = document.createElement("span");
  heightLabel.textContent = "高";
  const heightInput = document.createElement("input");
  heightInput.type = "number";
  heightInput.className = "size-input";
  heightInput.min = "128";
  heightInput.max = "900";
  heightInput.step = "10";
  heightInput.value = String(group.view?.height || 260);
  heightGroup.append(heightLabel, heightInput);
  sizeRow.append(widthGroup, heightGroup);

  wrapper.append(locationLabel, location, sizeLabel, sizeRow, opacityHeading, opacity);

  const save = modalButton("保存", true, async () => {
    try {
      await api.saveGroupView(group.name, {
        ...(group.view || {}),
        width: Number(widthInput.value),
        height: Number(heightInput.value),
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
    const dims = document.createElement("div");
    dims.className = "row-dims";
    const wInput = document.createElement("input");
    wInput.type = "number";
    wInput.className = "dim-input";
    wInput.min = "240";
    wInput.max = "900";
    wInput.step = "10";
    wInput.value = String(group.view?.width || 330);
    wInput.title = "宽度";
    const dimSep = document.createElement("span");
    dimSep.textContent = "×";
    const hInput = document.createElement("input");
    hInput.type = "number";
    hInput.className = "dim-input";
    hInput.min = "128";
    hInput.max = "900";
    hInput.step = "10";
    hInput.value = String(group.view?.height || 260);
    hInput.title = "高度";
    dims.append(wInput, dimSep, hInput);
    let dimTimer;
    const saveDims = () => {
      clearTimeout(dimTimer);
      dimTimer = setTimeout(async () => {
        const w = Number(wInput.value);
        const h = Number(hInput.value);
        if (w >= 240 && w <= 900 && h >= 128 && h <= 900) {
          await api.saveGroupView(group.name, { ...(group.view || {}), width: w, height: h });
        }
      }, 400);
    };
    wInput.addEventListener("input", saveDims);
    hInput.addEventListener("input", saveDims);
    const actions = document.createElement("div");
    actions.className = "row-actions";
    const open = document.createElement("button");
    open.textContent = "打开";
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
    if (group.custom) {
      const del = document.createElement("button");
      del.textContent = "删除";
      del.style.color = "#e67e93";
      del.addEventListener("click", () => openDeleteConfirm(group));
      actions.append(del);
    }
    row.append(accent, copy, dims, actions);
    elements.groupsList.append(row);
  }
}

function render() {
  elements.groupCount.textContent = String(state.groups.length);
  renderGroups();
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
  const sizeLabel = document.createElement("label");
  sizeLabel.className = "field-label";
  sizeLabel.textContent = "窗口尺寸";
  const sizeRow = document.createElement("div");
  sizeRow.className = "size-controls";
  const widthGroup = document.createElement("div");
  widthGroup.className = "size-field";
  const widthLabel = document.createElement("span");
  widthLabel.textContent = "宽";
  const widthInput = document.createElement("input");
  widthInput.type = "number";
  widthInput.className = "size-input";
  widthInput.min = "240";
  widthInput.max = "900";
  widthInput.step = "10";
  widthInput.value = "330";
  widthGroup.append(widthLabel, widthInput);
  const heightGroup = document.createElement("div");
  heightGroup.className = "size-field";
  const heightLabel = document.createElement("span");
  heightLabel.textContent = "高";
  const heightInput = document.createElement("input");
  heightInput.type = "number";
  heightInput.className = "size-input";
  heightInput.min = "128";
  heightInput.max = "900";
  heightInput.step = "10";
  heightInput.value = "260";
  heightGroup.append(heightLabel, heightInput);
  sizeRow.append(widthGroup, heightGroup);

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
  wrapper.append(input, help, locationLabel, locationRow, sizeLabel, sizeRow, swatches);
  const create = modalButton("创建分组", true, async () => {
    try {
      state = await api.createGroup(input.value, parentDirectory);
      const group = state.groups.find((item) => item.name === input.value.trim());
      if (group) {
        await api.saveGroupView(group.name, {
          ...(group.view || {}),
          width: Number(widthInput.value),
          height: Number(heightInput.value),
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

function openDeleteConfirm(group) {
  const wrapper = document.createElement("div");
  wrapper.className = "delete-confirm";
  const warning = document.createElement("p");
  warning.className = "delete-warning";
  const fileCount = group.files.length;
  if (fileCount > 0) {
    warning.textContent = `"${group.name}"中还有 ${fileCount} 个文件，只有空文件夹才能安全删除。请先将文件移出。`;
  } else {
    warning.textContent = `确定要删除分组"${group.name}"吗？桌面上的文件夹也会被移除。`;
  }
  wrapper.append(warning);
  const actions = [
    modalButton("取消", false, closeModal),
    modalButton("删除", true, async () => {
      try {
        state = await api.deleteGroup(group.name);
        closeModal();
        render();
        showToast(`已删除分组"${group.name}"`);
      } catch (error) {
        showToast(error.message);
      }
    })
  ];
  if (fileCount > 0) {
    actions[1].disabled = true;
  }
  openModal("DELETE GROUP", "删除分组", wrapper, actions);
}

elements.showDesktop.addEventListener("click", () => api.showDesktop());
elements.newGroup.addEventListener("click", openCreate);
elements.refresh.addEventListener("click", refresh);
elements.modalClose.addEventListener("click", closeModal);
elements.modalBackdrop.addEventListener("click", (event) => {
  if (event.target === elements.modalBackdrop) closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
});
api.onStateUpdated(refresh);
refresh();
