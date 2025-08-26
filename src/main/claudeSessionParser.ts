import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { Session, SessionEvent } from '../shared/types';

export interface ClaudeLogEntry {
  type: string;
  timestamp?: string;
  role?: string;
  content?: any;
  name?: string;
  input?: any;
  output?: any;
  id?: string;
  tool_use_id?: string;
  session_id?: string;
  project_path?: string;
}

export class ClaudeSessionParser {
  private claudeProjectsPath: string;

  constructor() {
    this.claudeProjectsPath = path.join(os.homedir(), '.claude', 'projects');
  }

  async getAllSessions(): Promise<Session[]> {
    if (!fs.existsSync(this.claudeProjectsPath)) {
      console.log('Claude projects directory not found:', this.claudeProjectsPath);
      return [];
    }

    const sessions: Session[] = [];
    
    try {
      // Look for JSONL files in the projects directory
      const files = await this.findSessionFiles(this.claudeProjectsPath);
      
      for (const file of files) {
        const session = await this.parseSessionFile(file);
        if (session) {
          sessions.push(session);
        }
      }
      
      // Sort sessions by lastActivity (most recent first)
      sessions.sort((a, b) => b.lastActivity - a.lastActivity);
    } catch (error) {
      console.error('Error reading Claude sessions:', error);
    }

    return sessions;
  }

  private async findSessionFiles(dir: string): Promise<string[]> {
    const files: string[] = [];
    
    const walkDir = (currentPath: string) => {
      const entries = fs.readdirSync(currentPath, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = path.join(currentPath, entry.name);
        
        if (entry.isDirectory()) {
          walkDir(fullPath);
        } else if (entry.name.endsWith('.jsonl')) {
          files.push(fullPath);
        }
      }
    };

    walkDir(dir);
    return files;
  }

  private async parseSessionFile(filePath: string): Promise<Session | null> {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const lines = content.split('\n').filter(line => line.trim());
      
      if (lines.length === 0) return null;

      // Extract session ID from filename or first entry
      const sessionId = this.extractSessionId(filePath, lines[0]);
      if (!sessionId) return null;

      // Parse first and last entries to get metadata
      const firstEntry = JSON.parse(lines[0]);
      const lastEntry = JSON.parse(lines[lines.length - 1]);
      
      // Extract project info
      const projectPath = path.dirname(filePath);
      const projectName = path.basename(projectPath);
      
      // Get file stats as fallback for timestamps
      const stats = fs.statSync(filePath);
      
      // Use timestamp from entries if available, otherwise use file stats
      const createdAt = firstEntry.timestamp ? 
        this.parseTimestamp(firstEntry.timestamp) : 
        stats.birthtime.getTime();
      
      const lastActivity = lastEntry.timestamp ? 
        this.parseTimestamp(lastEntry.timestamp) : 
        stats.mtime.getTime();
      
      // Count unread messages (simplified - could be enhanced)
      const unreadCount = 0;
      
      // Create session object
      const session: Session = {
        _id: sessionId,
        sessionId,
        projectPath,
        projectName,
        createdAt,
        lastActivity,
        isActive: this.isRecentActivity(lastEntry.timestamp || stats.mtime.toISOString()),
        unreadCount,
        activeOn: os.hostname(),
        summary: this.extractSummary(lines)
      };

      return session;
    } catch (error) {
      console.error('Error parsing session file:', filePath, error);
      return null;
    }
  }

  async getSessionEvents(sessionId: string): Promise<SessionEvent[]> {
    const sessionFile = await this.findSessionFileById(sessionId);
    if (!sessionFile) return [];

    try {
      const content = fs.readFileSync(sessionFile, 'utf-8');
      const lines = content.split('\n').filter(line => line.trim());
      const events: SessionEvent[] = [];

      for (const line of lines) {
        try {
          const entry = JSON.parse(line) as ClaudeLogEntry;
          const event = this.convertToSessionEvent(entry, sessionId);
          if (event) {
            events.push(event);
          }
        } catch (error) {
          console.error('Error parsing JSONL line:', error);
        }
      }

      return events;
    } catch (error) {
      console.error('Error reading session events:', error);
      return [];
    }
  }

  async findSessionFileById(sessionId: string): Promise<string | null> {
    const files = await this.findSessionFiles(this.claudeProjectsPath);
    
    for (const file of files) {
      if (file.includes(sessionId)) {
        return file;
      }
      
      // Also check file content for session ID
      try {
        const content = fs.readFileSync(file, 'utf-8');
        const firstLine = content.split('\n')[0];
        if (firstLine && firstLine.includes(sessionId)) {
          return file;
        }
      } catch (error) {
        continue;
      }
    }
    
    return null;
  }

  private convertToSessionEvent(entry: any, sessionId: string): SessionEvent | null {
    const timestamp = this.parseTimestamp(entry.timestamp) || Date.now();
    const _id = `${sessionId}_${timestamp}_${Math.random()}`;

    // Handle user messages
    if (entry.type === 'user' && entry.message) {
      const content = entry.message.content?.[0]?.text || entry.message.content || '';
      return {
        _id,
        sessionId,
        timestamp,
        type: 'user',
        content
      };
    }

    // Handle assistant messages  
    if (entry.type === 'assistant' && entry.message) {
      const content = entry.message.content?.[0]?.text || entry.message.content || '';
      return {
        _id,
        sessionId,
        timestamp,
        type: 'assistant',
        content
      };
    }

    // Handle old format
    if (entry.type === 'message' && entry.role) {
      return {
        _id,
        sessionId,
        timestamp,
        type: entry.role === 'user' ? 'user' : 'assistant',
        content: entry.content
      };
    }

    if (entry.type === 'tool_use') {
      return {
        _id,
        sessionId,
        timestamp,
        type: 'tool_use',
        content: entry.input,
        toolName: entry.name,
        toolInput: entry.input,
        operationId: entry.id
      };
    }

    if (entry.type === 'tool_result') {
      return {
        _id,
        sessionId,
        timestamp,
        type: 'tool_result',
        content: entry.output,
        toolOutput: entry.output,
        operationId: entry.tool_use_id
      };
    }

    return null;
  }

  private extractSessionId(filePath: string, firstLine: string): string {
    // Try to extract from filename
    const filenameMatch = path.basename(filePath).match(/([a-f0-9-]+)\.jsonl$/);
    if (filenameMatch) {
      return filenameMatch[1];
    }

    // Try to extract from first entry
    try {
      const entry = JSON.parse(firstLine) as ClaudeLogEntry;
      if (entry.session_id) {
        return entry.session_id;
      }
    } catch (error) {
      // Continue to fallback
    }

    // Fallback to filename hash
    return path.basename(filePath, '.jsonl');
  }

  private parseTimestamp(timestamp?: string | number): number {
    if (!timestamp) return Date.now();
    
    // If it's already a number (milliseconds), return it
    if (typeof timestamp === 'number') {
      return timestamp;
    }
    
    try {
      // Try parsing as ISO string
      const parsed = new Date(timestamp).getTime();
      if (!isNaN(parsed)) {
        return parsed;
      }
    } catch (error) {
      // Fall through to return current time
    }
    
    return Date.now();
  }

  private isRecentActivity(timestamp?: string): boolean {
    if (!timestamp) return false;
    
    const time = this.parseTimestamp(timestamp);
    const fiveMinutesAgo = Date.now() - (5 * 60 * 1000);
    
    return time > fiveMinutesAgo;
  }

  private extractSummary(lines: string[]): string {
    // Find first user message as summary
    for (const line of lines.slice(0, 20)) { // Check first 20 lines
      try {
        const entry = JSON.parse(line);
        
        // Handle new format with type:"user" and message.content
        if (entry.type === 'user' && entry.message) {
          let content = '';
          
          if (entry.message.content) {
            if (Array.isArray(entry.message.content) && entry.message.content[0]?.text) {
              content = entry.message.content[0].text;
            } else if (typeof entry.message.content === 'string') {
              content = entry.message.content;
            }
          } else if (typeof entry.message === 'string') {
            content = entry.message;
          }
          
          if (content) {
            // Skip system instructions and summaries
            if (content.startsWith('This session is being continued')) {
              continue;
            }
            if (content.includes('<system_instruction>')) {
              // Extract content after system instruction
              const match = content.match(/<\/system_instruction>\s*(.+)/s);
              if (match && match[1]) {
                content = match[1];
              }
            }
            
            // Get first meaningful line
            const lines = content.split('\n').filter(l => l.trim() && !l.startsWith('<'));
            if (lines.length > 0) {
              const firstLine = lines[0].trim();
              if (firstLine.length > 10) {
                return firstLine.substring(0, 100) + (firstLine.length > 100 ? '...' : '');
              }
            }
          }
        }
        
        // Handle old format with role:"user"
        if (entry.role === 'user' && entry.content) {
          const content = typeof entry.content === 'string' 
            ? entry.content 
            : JSON.stringify(entry.content);
          const firstLine = content.split('\n')[0].trim();
          if (firstLine.length > 10) {
            return firstLine.substring(0, 100) + (firstLine.length > 100 ? '...' : '');
          }
        }
      } catch (error) {
        continue;
      }
    }
    
    return 'Claude Code Session';
  }
}