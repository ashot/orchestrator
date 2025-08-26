import { create } from 'zustand';
import { Session, SessionEvent, FileOperation } from '../../shared/types';
import { api } from '../services/api';

interface SessionStore {
  sessions: Session[];
  selectedSessionId: string | null;
  selectedSession: Session | null;
  sessionEvents: SessionEvent[];
  sessionOperations: FileOperation[];
  isLoading: boolean;
  error: string | null;

  initializeStore: () => Promise<void>;
  loadSessions: () => Promise<void>;
  selectSession: (sessionId: string) => Promise<void>;
  markSessionRead: (sessionId: string) => Promise<void>;
  sendPrompt: (sessionId: string, prompt: string) => Promise<void>;
  undoOperation: (operationId: string) => Promise<void>;
}

export const useSessionStore = create<SessionStore>((set, get) => ({
  sessions: [],
  selectedSessionId: null,
  selectedSession: null,
  sessionEvents: [],
  sessionOperations: [],
  isLoading: false,
  error: null,

  initializeStore: async () => {
    await get().loadSessions();
  },

  loadSessions: async () => {
    set({ isLoading: true, error: null });
    
    try {
      console.log('Loading sessions...');
      const sessions = await api.getSessions();
      console.log('Loaded sessions:', sessions.length);
      set({ sessions, isLoading: false });
    } catch (error) {
      console.error('Failed to load sessions:', error);
      set({ 
        error: error instanceof Error ? error.message : 'Failed to load sessions',
        isLoading: false 
      });
    }
  },

  selectSession: async (sessionId: string) => {
    console.log('Selecting session:', sessionId);
    set({ isLoading: true, error: null });
    
    try {
      const sessions = get().sessions;
      const session = sessions.find(s => s.sessionId === sessionId);
      console.log('Found session:', session);
      
      const [events, operations] = await Promise.all([
        api.getSessionEvents(sessionId),
        api.getSessionOperations(sessionId)
      ]);
      
      console.log('Loaded events:', events.length, 'operations:', operations.length);

      set({
        selectedSessionId: sessionId,
        selectedSession: session || null,
        sessionEvents: events,
        sessionOperations: operations,
        isLoading: false
      });

      await api.markSessionRead(sessionId);
      
      // Update sessions to reflect read status
      set(state => ({
        sessions: state.sessions.map(s => 
          s.sessionId === sessionId ? { ...s, unreadCount: 0 } : s
        )
      }));
    } catch (error) {
      console.error('Failed to select session:', error);
      set({ 
        error: error instanceof Error ? error.message : 'Failed to load session',
        isLoading: false 
      });
    }
  },

  markSessionRead: async (sessionId: string) => {
    try {
      await api.markSessionRead(sessionId);
      
      set(state => ({
        sessions: state.sessions.map(s => 
          s.sessionId === sessionId ? { ...s, unreadCount: 0 } : s
        )
      }));
    } catch (error) {
      console.error('Failed to mark session as read:', error);
    }
  },

  sendPrompt: async (sessionId: string, prompt: string) => {
    console.log('[Store] Sending prompt:', prompt);
    
    try {
      // Add the prompt to the events immediately for optimistic UI update
      const newEvent: SessionEvent = {
        _id: `event-${Date.now()}`,
        sessionId,
        timestamp: Date.now(),
        type: 'user',
        content: prompt
      };
      
      set(state => ({
        sessionEvents: [...state.sessionEvents, newEvent]
      }));
      
      // Send to API which will use Claude Code CLI
      await api.sendPrompt(sessionId, prompt);
      
      console.log('[Store] Prompt sent successfully');
      
      // Set up listener for the response (temporary solution)
      const handleSessionUpdate = (event: CustomEvent) => {
        if (event.detail.sessionId === sessionId) {
          console.log('[Store] Received session update event');
          // Refresh the events to get the latest
          get().selectSession(sessionId);
        }
      };
      
      window.addEventListener('session-updated', handleSessionUpdate as any, { once: true });
      
      // Clean up listener after 30 seconds
      setTimeout(() => {
        window.removeEventListener('session-updated', handleSessionUpdate as any);
      }, 30000);
      
    } catch (error) {
      console.error('[Store] Failed to send prompt:', error);
      set({ 
        error: error instanceof Error ? error.message : 'Failed to send prompt'
      });
    }
  },

  undoOperation: async (operationId: string) => {
    try {
      await api.undoOperation(operationId);
      
      const { selectedSessionId } = get();
      if (selectedSessionId) {
        const operations = await api.getSessionOperations(selectedSessionId);
        set({ sessionOperations: operations });
      }
    } catch (error) {
      set({ 
        error: error instanceof Error ? error.message : 'Failed to undo operation'
      });
    }
  }
}));