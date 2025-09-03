import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  getSessions: () => ipcRenderer.invoke('get-sessions'),
  getSessionEvents: (sessionId: string) => ipcRenderer.invoke('get-session-events', sessionId),
  getSessionOperations: (sessionId: string) => ipcRenderer.invoke('get-session-operations', sessionId),
  markSessionRead: (sessionId: string) => ipcRenderer.invoke('mark-session-read', sessionId),
  sendPrompt: (sessionId: string, prompt: string) => ipcRenderer.invoke('send-prompt', sessionId, prompt),
  forkSession: (sessionId: string, initialPrompt?: string) => ipcRenderer.invoke('fork-session', sessionId, initialPrompt),
  undoOperation: (operationId: string) => ipcRenderer.invoke('undo-operation', operationId),
  
  onSessionUpdate: (callback: (session: any) => void) => {
    ipcRenderer.on('session-update', (_, session) => callback(session));
  },
  
  onNewNotification: (callback: (notification: any) => void) => {
    ipcRenderer.on('new-notification', (_, notification) => callback(notification));
  }
});

declare global {
  interface Window {
    electronAPI: {
      getSessions: () => Promise<any[]>;
      getSessionEvents: (sessionId: string) => Promise<any[]>;
      getSessionOperations: (sessionId: string) => Promise<any[]>;
      markSessionRead: (sessionId: string) => Promise<void>;
      sendPrompt: (sessionId: string, prompt: string) => Promise<void>;
      forkSession: (sessionId: string, initialPrompt?: string) => Promise<{ success: boolean; newSessionId?: string; error?: string }>;
      undoOperation: (operationId: string) => Promise<void>;
      onSessionUpdate: (callback: (session: any) => void) => void;
      onNewNotification: (callback: (notification: any) => void) => void;
    };
  }
}
