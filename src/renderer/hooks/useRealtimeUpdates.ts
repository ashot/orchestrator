import { useEffect } from 'react';
import { useSessionStore } from '../store/sessionStore';
import { notificationService } from '../services/notifications';

export function useRealtimeUpdates() {
  const { selectedSessionId, loadSessions, selectSession } = useSessionStore();

  useEffect(() => {
    // Connect to SSE endpoint for live updates
    const eventSource = new EventSource('http://localhost:3001/api/live');
    
    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        console.log('Live update:', data);
        
        if (data.type === 'sessions_updated') {
          loadSessions();
          notificationService.showSessionUpdate('Sessions updated');
        } else if (data.type === 'file_changed') {
          // Extract session name from path
          const pathParts = data.data.path.split('/');
          const sessionFolder = pathParts[pathParts.length - 2];
          
          if (selectedSessionId && data.data.path.includes(selectedSessionId)) {
            // Reload current session if its file changed
            selectSession(selectedSessionId);
          } else {
            // Show notification for other sessions
            notificationService.showSessionUpdate(sessionFolder || 'Session');
          }
        }
      } catch (error) {
        console.error('Failed to parse SSE message:', error);
      }
    };
    
    eventSource.onerror = (error) => {
      console.error('SSE connection error:', error);
    };
    
    return () => {
      eventSource.close();
    };
  }, [loadSessions, selectSession, selectedSessionId]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'electronAPI' in window) {
      // Listen for session updates from main process
      window.electronAPI.onSessionUpdate((session: any) => {
        loadSessions();
      });

      // Listen for notifications
      window.electronAPI.onNewNotification((notification: any) => {
        // Could show in-app notification here
        console.log('New notification:', notification);
      });
    }
  }, [loadSessions]);
}