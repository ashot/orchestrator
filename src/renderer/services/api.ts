import { Session, SessionEvent, FileOperation } from '../../shared/types';

// Mock data for development
const mockSessions: Session[] = [
  {
    _id: 'session-1',
    sessionId: 'session-1',
    projectPath: '/Users/demo/project1',
    projectName: 'React Todo App',
    createdAt: Date.now() - 3600000,
    lastActivity: Date.now() - 1800000,
    isActive: false,
    unreadCount: 2,
    summary: 'Implementing todo list features'
  },
  {
    _id: 'session-2',
    sessionId: 'session-2',
    projectPath: '/Users/demo/project2',
    projectName: 'API Server',
    createdAt: Date.now() - 7200000,
    lastActivity: Date.now() - 300000,
    isActive: true,
    unreadCount: 0,
    activeOn: 'MacBook-Pro',
    summary: 'Setting up authentication endpoints'
  }
];

const mockEvents: Record<string, SessionEvent[]> = {
  'session-1': [
    {
      _id: 'event-1',
      sessionId: 'session-1',
      timestamp: Date.now() - 3600000,
      type: 'user',
      content: 'Help me create a todo list app with React'
    },
    {
      _id: 'event-2',
      sessionId: 'session-1',
      timestamp: Date.now() - 3580000,
      type: 'assistant',
      content: 'I\'ll help you create a React todo list app. Let me start by creating the basic structure.'
    },
    {
      _id: 'event-3',
      sessionId: 'session-1',
      timestamp: Date.now() - 3560000,
      type: 'tool_use',
      content: { file_path: 'src/App.tsx', new_string: 'import React from "react";' },
      toolName: 'Edit',
      toolInput: { file_path: 'src/App.tsx', old_string: '', new_string: 'import React from "react";' },
      operationId: 'op-1'
    }
  ],
  'session-2': [
    {
      _id: 'event-4',
      sessionId: 'session-2',
      timestamp: Date.now() - 600000,
      type: 'user',
      content: 'Add JWT authentication to the API'
    },
    {
      _id: 'event-5',
      sessionId: 'session-2',
      timestamp: Date.now() - 580000,
      type: 'assistant',
      content: 'I\'ll help you add JWT authentication to your API. First, let\'s install the necessary packages.'
    }
  ]
};

const mockOperations: Record<string, FileOperation[]> = {
  'session-1': [
    {
      _id: 'op-1',
      operationId: 'op-1',
      sessionId: 'session-1',
      timestamp: Date.now() - 3560000,
      type: 'create',
      filePath: 'src/App.tsx',
      newContent: 'import React from "react";'
    }
  ],
  'session-2': []
};

// API abstraction layer
class API {
  private apiUrl = 'http://localhost:3001';

  async getSessions(): Promise<Session[]> {
    // Try to fetch from local API server first
    try {
      const response = await fetch(`${this.apiUrl}/api/sessions`);
      if (response.ok) {
        const sessions = await response.json();
        if (sessions.length > 0) {
          return sessions;
        }
      }
    } catch (error) {
      console.log('API server not available, using mock data');
    }
    
    // Fallback to mock data
    return Promise.resolve(mockSessions);
  }

  async getSessionEvents(sessionId: string): Promise<SessionEvent[]> {
    // Try to fetch from local API server first
    try {
      const response = await fetch(`${this.apiUrl}/api/sessions/${sessionId}/events`);
      if (response.ok) {
        const events = await response.json();
        if (events.length > 0) {
          return events;
        }
      }
    } catch (error) {
      console.log('API server not available, using mock data');
    }
    
    return Promise.resolve(mockEvents[sessionId] || []);
  }

  async getSessionOperations(sessionId: string): Promise<FileOperation[]> {
    try {
      const response = await fetch(`${this.apiUrl}/api/sessions/${sessionId}/operations`);
      if (response.ok) {
        const ops = await response.json();
        return ops;
      }
    } catch (error) {
      console.log('API server not available, using mock operations');
    }
    return Promise.resolve(mockOperations[sessionId] || []);
  }

  async markSessionRead(sessionId: string): Promise<void> {
    // Update mock data
    const session = mockSessions.find(s => s.sessionId === sessionId);
    if (session) {
      session.unreadCount = 0;
    }
    return Promise.resolve();
  }

  async sendPrompt(sessionId: string, prompt: string): Promise<void> {
    console.log(`[API] Sending prompt to session ${sessionId}:`, prompt);
    
    // Try to send via API server
    try {
      const response = await fetch(`${this.apiUrl}/api/sessions/${sessionId}/prompt`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ prompt })
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        console.error('[API] Server error:', errorData);
        throw new Error(errorData.error || 'Failed to send prompt');
      }
      
      const result = await response.json();
      console.log('[API] Prompt sent successfully');
      console.log('[API] Method:', result.method);
      console.log('[API] Session ID:', result.sessionId);
      console.log('[API] Message:', result.message);
      
      if (result.response) {
        console.log('[API] Response preview:', result.response.substring(0, 200));
        
        // Add Claude's response to the mock events for now
        // In production, this would come through the file watcher
        const assistantEvent: SessionEvent = {
          _id: `event-${Date.now() + 1}`,
          sessionId,
          timestamp: Date.now(),
          type: 'assistant',
          content: result.response
        };
        
        if (!mockEvents[sessionId]) {
          mockEvents[sessionId] = [];
        }
        mockEvents[sessionId].push(assistantEvent);
        
        // Trigger an update in the UI
        // This is a temporary solution - in production, use SSE/WebSocket
        window.dispatchEvent(new CustomEvent('session-updated', { 
          detail: { sessionId, response: result.response }
        }));
      }
      
      return;
    } catch (error) {
      console.error('[API] Failed to send prompt:', error);
      
      // Fall back to mock for demo
      const newEvent: SessionEvent = {
        _id: `event-${Date.now()}`,
        sessionId,
        timestamp: Date.now(),
        type: 'user',
        content: prompt
      };
      if (!mockEvents[sessionId]) {
        mockEvents[sessionId] = [];
      }
      mockEvents[sessionId].push(newEvent);
    }
  }

  async forkSession(sessionId: string, initialPrompt?: string): Promise<{ success: boolean; newSessionId?: string; error?: string }> {
    try {
      const response = await fetch(`${this.apiUrl}/api/sessions/${sessionId}/fork`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initialPrompt })
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        return { success: false, error: err.error || 'Fork failed' };
      }
      const result = await response.json();
      return { success: true, newSessionId: result.newSessionId };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  }
  async undoOperation(operationId: string): Promise<void> {
    // Try to use ccundo via API server
    try {
      const response = await fetch(`${this.apiUrl}/api/undo/${operationId}`, {
        method: 'POST'
      });
      if (response.ok) {
        return;
      }
    } catch (error) {
      console.error('Failed to undo operation:', error);
    }
    
    console.log('Undo operation:', operationId);
    return Promise.resolve();
  }

  async createSession(initialPrompt?: string, projectDir?: string): Promise<{ success: boolean; newSessionId?: string; error?: string }> {
    try {
      const response = await fetch(`${this.apiUrl}/api/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initialPrompt, projectDir })
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        return { success: false, error: err.error || 'Create session failed' };
      }
      const result = await response.json();
      return { success: true, newSessionId: result.newSessionId };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  }
}

export const api = new API();
