export interface Session {
  _id: string;
  sessionId: string;
  projectPath: string;
  projectName: string;
  createdAt: number;
  lastActivity: number;
  isActive: boolean;
  unreadCount: number;
  activeOn?: string;
  summary?: string;
}

export interface SessionEvent {
  _id: string;
  sessionId: string;
  timestamp: number;
  type: 'user' | 'assistant' | 'tool_use' | 'tool_result' | 'system';
  content: any;
  toolName?: string;
  toolInput?: any;
  toolOutput?: any;
  operationId?: string;
}

export interface FileOperation {
  operationId: string;
  sessionId: string;
  timestamp: number;
  type: 'create' | 'edit' | 'delete';
  filePath: string;
  oldContent?: string;
  newContent?: string;
  diff?: string;
}

export interface SessionStats {
  totalMessages: number;
  userMessages: number;
  assistantMessages: number;
  toolOperations: number;
  filesModified: string[];
  duration: number;
}