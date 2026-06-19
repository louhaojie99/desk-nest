const { contextBridge, ipcRenderer, webUtils } = require("electron");

const argument = process.argv.find((item) => item.startsWith("--desktop-group="));
const groupName = decodeURIComponent(argument?.slice("--desktop-group=".length) || "");

contextBridge.exposeInMainWorld("desktopGroup", {
  name: groupName,
  getState: () => ipcRenderer.invoke("desktop-group:get-state", groupName),
  toggle: () => ipcRenderer.invoke("organizer:toggle-group", groupName),
  toggleLock: () => ipcRenderer.invoke("organizer:toggle-group-lock", groupName),
  saveFileOrder: (fileNames) =>
    ipcRenderer.invoke("organizer:save-group-file-order", groupName, fileNames),
  open: () => ipcRenderer.invoke("organizer:open-group", groupName),
  showFile: (fileName) => ipcRenderer.invoke("organizer:show-file", groupName, fileName),
  moveFileToDesktop: (fileName) =>
    ipcRenderer.invoke("desktop-group:move-file-to-desktop", groupName, fileName),
  onStateUpdated: (callback) => {
    ipcRenderer.on("desktop-group:state-updated", callback);
  }
});

window.addEventListener("dragover", (event) => {
  event.preventDefault();
});

window.addEventListener("drop", async (event) => {
  event.preventDefault();
  event.stopPropagation();

  // capture paths synchronously — webUtils.getPathForFile requires user-gesture context,
  // which is lost after the first await
  const paths = [];
  const files = event.dataTransfer.files;
  for (let i = 0; i < files.length; i++) {
    try {
      const p = webUtils.getPathForFile(files[i]);
      if (p) paths.push(p);
    } catch {
      // skip unresolvable files
    }
  }

  if (paths.length === 0) return;

  const state = await ipcRenderer.invoke("desktop-group:get-state", groupName);
  if (state.locked) return;

  await ipcRenderer.invoke("desktop-group:drop-files", groupName, paths);
});
