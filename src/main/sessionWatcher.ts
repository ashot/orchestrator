import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { watch } from 'chokidar';
import { Database } from '../shared/database';
import { Session, SessionEvent, FileOperation } from '../shared/types';
import { ipcMain, Notification } from 'electron';
import { ClaudeSessionParser } from './claudeSessionParser';
import { exec } from 'child_process';
import { promisify } from 'util';
import { ClaudeRunner } from './claudeRunner';

const execAsync = promisify(exec);

export class SessionWatcher {
  private db: Database;
  private watcher: any;
  private claudeProjectsPath: string;
  private parser: ClaudeSessionParser;
  private activeSessions: Map<string, Session> = new Map();
  private runner: ClaudeRunner;

  constructor() {
    this.db = new Database('main');
    this.claudeProjectsPath = path.join(os.homedir(), '.claude', 'projects');
    this.parser = new ClaudeSessionParser();
    this.runner = new ClaudeRunner('acceptEdits');
  }

  async start() {
    // Load existing sessions first
    const sessions = await this.parser.getAllSessions();
    for (const session of sessions) {
      this.activeSessions.set(session.sessionId, session);
      try {
        await this.db.addSession(session);
      } catch (e: any) {
        // If conflict, try update instead
        try {
          await this.db.updateSession(session.sessionId, session);
        } catch {
          // ignore
        }
      }
    }

    if (!fs.existsSync(this.claudeProjectsPath)) {
      console.log('Claude projects directory not found:', this.claudeProjectsPath);
      return;
    }

    this.watcher = watch(path.join(this.claudeProjectsPath, '**/*.jsonl'), {
      persistent: true,
      ignoreInitial: false,
      awaitWriteFinish: {
        stabilityThreshold: 500,
        pollInterval: 100
      }
    });

    this.watcher
      .on('add', (filePath: string) => this.handleNewSession(filePath))
      .on('change', (filePath: string) => this.handleSessionUpdate(filePath))
      .on('error', (error: Error) => console.error('Watcher error:', error));

    this.setupIpcHandlers();
  }

  stop() {
    if (this.watcher) {
      this.watcher.close();
    }
  }

  private async handleNewSession(filePath: string) {
    const sessionId = this.extractSessionId(filePath);
    if (!sessionId) return;

    // Check if we already have this session
    if (this.activeSessions.has(sessionId)) {
      return;
    }

    const sessions = await this.parser.getAllSessions();
    const session = sessions.find(s => s.sessionId === sessionId);
    
    if (session) {
      this.activeSessions.set(sessionId, session);
      try {
        await this.db.addSession(session);
      } catch (e: any) {
        try { await this.db.updateSession(sessionId, session); } catch {}
      }
      
      const events = await this.parser.getSessionEvents(sessionId);
      for (const event of events) {
        await this.db.addEvent(event);
      }
    }
  }

  private async handleSessionUpdate(filePath: string) {
    const sessionId = this.extractSessionId(filePath);
    if (!sessionId) return;

    try {
      const session = this.activeSessions.get(sessionId);
      if (!session) {
        await this.handleNewSession(filePath);
        return;
      }

      await this.db.updateSession(sessionId, {
        lastActivity: Date.now(),
        unreadCount: session.unreadCount + 1
      });

      const newEvents = await this.parseNewEvents(filePath, sessionId);
      
      for (const event of newEvents) {
        await this.db.addEvent(event);
        
        if (event.type === 'assistant' && !this.isSessionInFocus(sessionId)) {
          this.showNotification(session, event);
        }
        
        if (event.type === 'tool_use' && event.toolName === 'Edit') {
          await this.handleFileOperation(event, sessionId);
        }
      }
    } catch (error) {
      console.error('Error handling session update:', error);
    }
  }

  private async parseNewEvents(filePath: string, sessionId: string): Promise<SessionEvent[]> {
    const existingEvents = await this.db.getSessionEvents(sessionId);
    const lastTimestamp = existingEvents.length > 0 
      ? existingEvents[existingEvents.length - 1].timestamp 
      : 0;

    const allEvents = await this.parser.getSessionEvents(sessionId);
    return allEvents.filter(event => event.timestamp > lastTimestamp);
  }

  private async handleFileOperation(event: SessionEvent, sessionId: string) {
    if (!event.toolInput) return;

    const operation: Omit<FileOperation, '_id'> = {
      operationId: event.operationId || `op_${Date.now()}`,
      sessionId,
      timestamp: event.timestamp,
      type: 'edit',
      filePath: event.toolInput.file_path || event.toolInput.path,
      oldContent: event.toolInput.old_string,
      newContent: event.toolInput.new_string
    };

    await this.db.addOperation(operation);
  }

  private extractSessionId(filePath: string): string | null {
    const match = filePath.match(/([a-f0-9-]+)\.jsonl$/);
    return match ? match[1] : null;
  }

  private isSessionInFocus(sessionId: string): boolean {
    // This could be enhanced to check if the app window is focused on this session
    return false;
  }

  private showNotification(session: Session, event: SessionEvent) {
    const notification = new Notification({
      title: `Claude (${session.projectName})`,
      body: this.truncateText(event.content, 100),
      silent: false
    });

    notification.on('click', () => {
      ipcMain.emit('open-session', sessionId);
    });

    notification.show();
  }

  private truncateText(text: any, maxLength: number): string {
    const str = typeof text === 'string' ? text : JSON.stringify(text);
    return str.length > maxLength ? str.substring(0, maxLength) + '...' : str;
  }

  private setupIpcHandlers() {
    ipcMain.handle('get-sessions', async () => {
      const sessions = await this.parser.getAllSessions();
      return sessions;
    });

    ipcMain.handle('get-session-events', async (_, sessionId: string) => {
      // Primary: by session ID
      const primary = await this.parser.getSessionEvents(sessionId);
      if (primary && primary.length > 0) {
        return primary;
      }

      // Fallback: aggregate all JSONL files under the same project directory
      const session = this.activeSessions.get(sessionId);
      if (session?.projectPath) {
        const aggregated = await this.parser.getSessionEventsForProject(session.projectPath, sessionId);
        return aggregated;
      }

      return [];
    });

    ipcMain.handle('mark-session-read', async (_, sessionId: string) => {
      await this.db.updateSession(sessionId, { unreadCount: 0 });
      const session = this.activeSessions.get(sessionId);
      if (session) {
        session.unreadCount = 0;
      }
    });

    ipcMain.handle('get-session-operations', async (_, sessionId: string) => {
      return await this.db.getSessionOperations(sessionId);
    });

    ipcMain.handle('send-prompt', async (_, sessionId: string, prompt: string) => {
      try {
        const cwd = this.activeSessions.get(sessionId)?.projectPath;
        const result = await this.runner.continueConversation(sessionId, prompt, { cwd });

        // Optimistically record assistant response in DB (file watcher may also pick it up)
        const assistantEvent: SessionEvent = {
          _id: `${sessionId}_${Date.now()}_${Math.random()}`,
          sessionId,
          timestamp: Date.now(),
          type: 'assistant',
          content: result.output,
        };
        await this.db.addEvent(assistantEvent);
        await this.db.updateSession(sessionId, { lastActivity: Date.now() });

        return { success: true, output: result.output };
      } catch (error: any) {
        console.error('Error sending prompt:', error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle('fork-session', async (_, sessionId: string, initialPrompt?: string) => {
      try {
        const baseSession = this.activeSessions.get(sessionId);
        const cwd = baseSession?.projectPath;
        const prompt = initialPrompt || 'Forking this session: please summarize the current state and next steps.';

        const result = await this.runner.startNewConversation(prompt, { cwd });

        // Create a new managed session entry
        const newSession: Session = {
          _id: result.sessionId,
          sessionId: result.sessionId,
          projectPath: baseSession?.projectPath || process.cwd(),
          projectName: baseSession?.projectName || 'Project',
          createdAt: Date.now(),
          lastActivity: Date.now(),
          isActive: false,
          unreadCount: 0,
          activeOn: undefined,
          summary: baseSession?.summary || 'Forked session',
          // Mark as web-managed by extending type (source optional)
          // @ts-ignore
          source: 'web',
        } as any;
        await this.db.addSession(newSession);

        // Seed with the fork prompt and assistant reply
        const userEvent: SessionEvent = {
          _id: `${result.sessionId}_${Date.now()}_${Math.random()}`,
          sessionId: result.sessionId,
          timestamp: Date.now(),
          type: 'user',
          content: prompt,
        };
        const assistantEvent: SessionEvent = {
          _id: `${result.sessionId}_${Date.now()}_${Math.random()}`,
          sessionId: result.sessionId,
          timestamp: Date.now(),
          type: 'assistant',
          content: result.output,
        };
        await this.db.addEvent(userEvent);
        await this.db.addEvent(assistantEvent);

        return { success: true, newSessionId: result.sessionId };
      } catch (error: any) {
        console.error('Error forking session:', error);
        return { success: false, error: error.message };
      }
    });

    ipcMain.handle('undo-operation', async (_, operationId: string) => {
      // Integration with ccundo
      try {
        const operation = await this.db.getOperation(operationId);
        if (!operation) {
          throw new Error('Operation not found');
        }

        // Try to use ccundo if available
        const { stdout, stderr } = await execAsync(
          `npx ccundo undo ${operationId} --yes`,
          { cwd: this.activeSessions.get(operation.sessionId)?.projectPath }
        );
        
        console.log('Undo result:', stdout);
        return { success: true, output: stdout };
      } catch (error) {
        console.error('Error undoing operation:', error);
        // Fallback to manual undo
        return this.manualUndo(operationId);
      }
    });
  }

  private async manualUndo(operationId: string): Promise<any> {
    const operation = await this.db.getOperation(operationId);
    if (!operation) {
      return { success: false, error: 'Operation not found' };
    }

    try {
      // Simple file revert
      if (operation.type === 'edit' && operation.oldContent !== undefined) {
        fs.writeFileSync(operation.filePath, operation.oldContent);
        return { success: true, output: 'File reverted' };
      }
      
      if (operation.type === 'create') {
        fs.unlinkSync(operation.filePath);
        return { success: true, output: 'File deleted' };
      }

      return { success: false, error: 'Cannot undo this operation type' };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}
