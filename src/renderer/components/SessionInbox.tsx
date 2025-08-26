import React from 'react';
import { useSessionStore } from '../store/sessionStore';
import { Session } from '../../shared/types';
import './SessionInbox.css';

export function SessionInbox() {
  const { 
    sessions, 
    selectedSessionId, 
    selectSession, 
    isLoading 
  } = useSessionStore();

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    
    if (diff < 60000) return 'just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    if (diff < 604800000) return `${Math.floor(diff / 86400000)}d ago`;
    
    return date.toLocaleDateString();
  };

  const getSessionTitle = (session: Session) => {
    return session.summary || session.projectName || 'Untitled Session';
  };

  if (isLoading && sessions.length === 0) {
    return (
      <div className="inbox-loading">
        <div className="spinner" />
        <span>Loading sessions...</span>
      </div>
    );
  }

  return (
    <div className="session-inbox">
      <div className="inbox-header">
        <h2>Sessions</h2>
        <span className="session-count">{sessions.length}</span>
      </div>
      
      <div className="session-list">
        {sessions.map((session) => (
          <div
            key={session.sessionId}
            className={`session-item ${
              selectedSessionId === session.sessionId ? 'selected' : ''
            } ${session.unreadCount > 0 ? 'unread' : ''}`}
            onClick={() => selectSession(session.sessionId)}
          >
            <div className="session-item-header">
              <h3 className="session-title">{getSessionTitle(session)}</h3>
              {session.unreadCount > 0 && (
                <span className="unread-badge">{session.unreadCount}</span>
              )}
            </div>
            
            <div className="session-item-meta">
              <span className="project-path">{session.projectPath}</span>
              <span className="session-time">{formatTime(session.lastActivity)}</span>
            </div>
            
            <div className="session-item-status">
              {session.isActive && (
                <span className="status-indicator active">Active</span>
              )}
              {session.activeOn && (
                <span className="host-name">{session.activeOn}</span>
              )}
            </div>
          </div>
        ))}
      </div>
      
      {sessions.length === 0 && (
        <div className="empty-inbox">
          <p>No Claude Code sessions found</p>
          <small>Sessions will appear here when you use Claude Code</small>
        </div>
      )}
    </div>
  );
}