const { app, BrowserWindow, dialog, ipcMain, shell, screen } = require("electron");
const path = require("node:path");
const os = require("node:os");
const { DesktopOrganizer } = require("./organizer");

let mainWindow;
let organizer;
let suppressActivateUntil = 0;
const groupWindows = new Map();
const viewTimers = new Map();
const COLLAPSED_GROUP_HEIGHT = 58;

function groupView(group, index) {
  const primary = screen.getPrimaryDisplay();
  const fallback = {
    x: 36 + (index % 3) * 350,
    y: 48 + Math.floor(index / 3) * 280,
    width: 330,
    height: 250,
    color: ["blue", "violet", "mint", "amber", "rose", "slate"][index % 6]
  };
  const view = { ...fallback, ...(group.view || {}) };
  return {
    x: primary.bounds.x + Math.round(view.x),
    y: primary.bounds.y + Math.round(view.y),
    width: Math.round(view.width),
    height: group.collapsed ? COLLAPSED_GROUP_HEIGHT : Math.round(view.height),
    color: view.color,
    opacity: view.opacity ?? 0.86
  };
}

function saveWindowViewSoon(name, window) {
  clearTimeout(viewTimers.get(name));
  viewTimers.set(
    name,
    setTimeout(() => {
      if (window.isDestroyed()) return;
      const primary = screen.getPrimaryDisplay();
      const bounds = window.getBounds();
      const state = organizer.getState();
      const group = state.groups.find((item) => item.name === name);
      organizer.saveGroupView(name, {
        x: bounds.x - primary.bounds.x,
        y: bounds.y - primary.bounds.y,
        width: bounds.width,
        height: group?.collapsed ? (group.view?.height || 250) : bounds.height,
        color: group?.view?.color || "blue",
        opacity: group?.view?.opacity ?? 0.86
      });
    }, 250)
  );
}

function createGroupWindow(group, index) {
  const view = groupView(group, index);
  const window = new BrowserWindow({
    x: view.x,
    y: view.y,
    width: view.width,
    height: view.height,
    minWidth: 240,
    minHeight: group.collapsed ? COLLAPSED_GROUP_HEIGHT : 128,
    type: "panel",
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    roundedCorners: true,
    resizable: !group.collapsed,
    movable: !group.locked,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    acceptFirstMouse: true,
    show: false,
    title: group.name,
    webPreferences: {
      preload: path.join(__dirname, "group-preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      additionalArguments: [`--desktop-group=${encodeURIComponent(group.name)}`]
    }
  });

  // macOS 的桌面图标层是 -2147483603；放在它上一层，普通应用仍会自然盖住分组。
  const macDesktopGroupLevel = -2147483602;
  window.setAlwaysOnTop(true, "normal", macDesktopGroupLevel);
  window.setVisibleOnAllWorkspaces(false);
  window.setHiddenInMissionControl(true);
  window.setWindowButtonVisibility(false);
  window.loadFile("group.html");

  window.once("ready-to-show", () => window.showInactive());
  window.on("move", () => saveWindowViewSoon(group.name, window));
  window.on("resize", () => saveWindowViewSoon(group.name, window));
  window.on("closed", () => groupWindows.delete(group.name));
  groupWindows.set(group.name, window);
  return window;
}

function syncGroupWindows() {
  const state = organizer.getState();
  const wanted = new Set(state.groups.map((group) => group.name));

  for (const [name, window] of groupWindows) {
    if (!wanted.has(name)) {
      groupWindows.delete(name);
      window.destroy();
    }
  }

  state.groups.forEach((group, index) => {
    let window = groupWindows.get(group.name);
    if (!window || window.isDestroyed()) {
      window = createGroupWindow(group, index);
    } else {
      const view = groupView(group, index);
      window.setResizable(!group.collapsed);
      window.setMovable(!group.locked);
      window.setMinimumSize(240, group.collapsed ? COLLAPSED_GROUP_HEIGHT : 128);
      if (group.collapsed) {
        const bounds = window.getBounds();
        if (bounds.height !== COLLAPSED_GROUP_HEIGHT) {
          window.setBounds({ height: COLLAPSED_GROUP_HEIGHT });
        }
      } else if (window.getBounds().height === COLLAPSED_GROUP_HEIGHT) {
        window.setBounds({ height: view.height });
      }
      window.webContents.send("desktop-group:state-updated");
    }
  });

  mainWindow?.webContents.send("organizer:state-updated");
  return state;
}

function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1040,
    height: 720,
    minWidth: 880,
    minHeight: 580,
    titleBarStyle: "hidden",
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: "#111722",
    title: "桌面分组",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile("index.html");
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function registerHandlers() {
  ipcMain.handle("organizer:get-state", () => organizer.getState());
  ipcMain.handle("organizer:choose-group-location", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "选择分组文件夹的存放位置",
      defaultPath: organizer.desktopPath,
      properties: ["openDirectory", "createDirectory"]
    });
    return result.canceled ? null : result.filePaths[0];
  });
  ipcMain.handle("organizer:create-group", (_event, name, parentDirectory) => {
    organizer.createGroup(name, parentDirectory);
    return syncGroupWindows();
  });
  ipcMain.handle("organizer:toggle-group", (_event, name) => {
    organizer.toggleGroup(name);
    return syncGroupWindows();
  });
  ipcMain.handle("organizer:toggle-group-lock", (_event, name) => {
    organizer.toggleGroupLock(name);
    return syncGroupWindows();
  });
  ipcMain.handle("organizer:save-group-view", (_event, name, view) => {
    const saved = organizer.saveGroupView(name, view);
    const win = groupWindows.get(name);
    if (win && !win.isDestroyed()) {
      const group = organizer.getState().groups.find((g) => g.name === name);
      if (group && !group.collapsed) {
        const gv = groupView(group, 0);
        win.setBounds({ x: gv.x, y: gv.y, width: gv.width, height: gv.height });
      }
      win.webContents.send("desktop-group:state-updated");
    }
    return saved;
  });
  ipcMain.handle("organizer:save-group-file-order", (_event, name, fileNames) => {
    const saved = organizer.saveGroupFileOrder(name, fileNames);
    groupWindows.get(name)?.webContents.send("desktop-group:state-updated");
    return saved;
  });
  ipcMain.handle("organizer:rename-group", (_event, name, newName) => {
    organizer.renameGroup(name, newName);
    const oldWindow = groupWindows.get(name);
    if (oldWindow) {
      groupWindows.delete(name);
      oldWindow.destroy();
    }
    return syncGroupWindows();
  });
  ipcMain.handle("organizer:delete-group", (_event, name) => {
    const state = organizer.deleteGroup(name);
    syncGroupWindows();
    return state;
  });
  ipcMain.handle("organizer:move-files", (_event, fileNames, sourceGroup, groupName) => {
    const moved = organizer.moveFilesBetween(fileNames, sourceGroup, groupName);
    syncGroupWindows();
    return moved;
  });
  ipcMain.handle("organizer:open-group", (_event, groupName) =>
    shell.openPath(organizer.getGroupDirectory(groupName))
  );
  ipcMain.handle("organizer:show-file", (_event, groupName, fileName) => {
    const directory = groupName ? organizer.getGroupDirectory(groupName) : organizer.desktopPath;
    const candidate = path.resolve(directory, String(fileName));
    if (path.dirname(candidate) !== path.resolve(directory)) {
      throw new Error("文件路径不安全");
    }
    shell.showItemInFolder(candidate);
  });
  ipcMain.handle("organizer:show-desktop", () => {
    suppressActivateUntil = Date.now() + 1200;
    mainWindow?.hide();
    for (const window of groupWindows.values()) window.showInactive();
  });

  ipcMain.handle("desktop-group:get-state", (_event, name) => {
    const group = organizer.getState().groups.find((item) => item.name === name);
    if (!group) throw new Error("分组不存在");
    return group;
  });
  ipcMain.handle("desktop-group:drop-files", (_event, name, paths) => {
    const moved = organizer.moveDesktopPaths(paths, name);
    syncGroupWindows();
    return moved;
  });
  ipcMain.handle("desktop-group:move-file-to-desktop", (_event, name, fileName) => {
    const result = organizer.moveFileToDesktop(fileName, name);
    syncGroupWindows();
    return result;
  });
}

app.whenReady().then(() => {
  organizer = new DesktopOrganizer(
    path.join(os.homedir(), "Desktop"),
    path.join(app.getPath("userData"), "config.json")
  );
  registerHandlers();
  syncGroupWindows();
  createMainWindow();

  app.on("activate", () => {
    if (Date.now() >= suppressActivateUntil) createMainWindow();
  });
  screen.on("display-metrics-changed", syncGroupWindows);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
