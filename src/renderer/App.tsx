import React, { useEffect } from 'react';
import { useSessionStore } from './store/sessionStore';
import { SessionInbox } from './components/SessionInbox';
import { SessionDetail } from './components/SessionDetail';
import { useRealtimeUpdates } from './hooks/useRealtimeUpdates';
import './App.css';

export function App() {
  const { 
    selectedSessionId, 
    initializeStore 
  } = useSessionStore();

  useEffect(() => {
    initializeStore();
  }, [initializeStore]);

  // Enable real-time updates
  useRealtimeUpdates();

  return (
    <div className="app">
      <div className="app-sidebar">
        <SessionInbox />
      </div>
      <div className="app-main">
        {selectedSessionId ? (
          <SessionDetail />
        ) : (
          <div className="empty-state">
            <h2>Select a session to view</h2>
            <p>Choose a Claude Code session from the sidebar to see its conversation history</p>
          </div>
        )}
      </div>
    </div>
  );
}