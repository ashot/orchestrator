// src/preload/index.ts
var import_electron = require("electron");
import_electron.contextBridge.exposeInMainWorld("electronAPI", {
  getSessions: () => import_electron.ipcRenderer.invoke("get-sessions"),
  getSessionEvents: (sessionId) => import_electron.ipcRenderer.invoke("get-session-events", sessionId),
  getSessionOperations: (sessionId) => import_electron.ipcRenderer.invoke("get-session-operations", sessionId),
  markSessionRead: (sessionId) => import_electron.ipcRenderer.invoke("mark-session-read", sessionId),
  sendPrompt: (sessionId, prompt) => import_electron.ipcRenderer.invoke("send-prompt", sessionId, prompt),
  undoOperation: (operationId) => import_electron.ipcRenderer.invoke("undo-operation", operationId),
  onSessionUpdate: (callback) => {
    import_electron.ipcRenderer.on("session-update", (_, session) => callback(session));
  },
  onNewNotification: (callback) => {
    import_electron.ipcRenderer.on("new-notification", (_, notification) => callback(notification));
  }
});
