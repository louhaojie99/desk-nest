const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopOrganizer", {
  getState: () => ipcRenderer.invoke("organizer:get-state"),
  chooseGroupLocation: () => ipcRenderer.invoke("organizer:choose-group-location"),
  createGroup: (name, parentDirectory) =>
    ipcRenderer.invoke("organizer:create-group", name, parentDirectory),
  toggleGroup: (name) => ipcRenderer.invoke("organizer:toggle-group", name),
  toggleGroupLock: (name) => ipcRenderer.invoke("organizer:toggle-group-lock", name),
  saveGroupView: (name, view) => ipcRenderer.invoke("organizer:save-group-view", name, view),
  renameGroup: (name, newName) => ipcRenderer.invoke("organizer:rename-group", name, newName),
  deleteGroup: (name) => ipcRenderer.invoke("organizer:delete-group", name),
  moveFiles: (fileNames, sourceGroup, groupName) =>
    ipcRenderer.invoke("organizer:move-files", fileNames, sourceGroup, groupName),
  openGroup: (name) => ipcRenderer.invoke("organizer:open-group", name),
  showFile: (groupName, fileName) =>
    ipcRenderer.invoke("organizer:show-file", groupName, fileName),
  showDesktop: () => ipcRenderer.invoke("organizer:show-desktop"),
  onStateUpdated: (callback) => {
    ipcRenderer.on("organizer:state-updated", callback);
  }
});
