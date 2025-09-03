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
  const { loadSessions } = useSessionStore();
  const onNewSession = async () => {
    const prompt = window.prompt('Initial prompt for new session (optional):') || '';
    const { api } = await import('../services/api');
    const res = await api.createSession(prompt);
    if (res.success && res.newSessionId) {
      // Poll sessions until it shows up
      const targetId = res.newSessionId;
      for (let i = 0; i < 10; i++) {
        await loadSessions();
        const found = useSessionStore.getState().sessions.some(s => s.sessionId === targetId);
        if (found) {
          await selectSession(targetId);
          break;
        }
        await new Promise(r => setTimeout(r, 300));
      }
    } else if (!res.success) {
      console.error('[New Session] Failed:', res.error);
    }
  };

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

  const getSessionPath = (session: Session) => {
    // Extract the actual working directory where Claude was run
    const path = session.projectPath;
    
    // First check if this is already a proper path (for new sessions that store actual path)
    if (path.startsWith('/') || path.match(/^[A-Z]:\\/)) {
      return path;
    }
    
    // Otherwise try to extract from .claude/projects/ format
    const claudeProjectsPattern = /\.claude[\/\\]projects[\/\\]/;
    if (claudeProjectsPattern.test(path)) {
      const parts = path.split(claudeProjectsPattern);
      if (parts.length > 1) {
        // Return the path after .claude/projects/
        const projectId = parts[1];
        
        // Try to extract the actual path from the project ID
        // Format can be like "Users-username-projectname-hash" or just a hash
        if (projectId.includes('-')) {
          // Attempt to reconstruct path from dashes
          const segments = projectId.split('-');
          
          // Common pattern: Users-username-path-components-hash
          if (segments[0] === 'Users' && segments.length > 2) {
            // Remove the hash at the end if it looks like one
            const lastSegment = segments[segments.length - 1];
            const isHash = /^[a-f0-9]{8,}$/i.test(lastSegment);
            const pathSegments = isHash ? segments.slice(0, -1) : segments;
            
            // Reconstruct the path
            const cleanPath = '/' + pathSegments.join('/');
            return cleanPath;
          }
        }
        
        // If we can't parse it, just return the project ID
        return '~/.claude/projects/' + projectId;
      }
    }
    
    return path;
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
        <button className="new-session-btn" onClick={onNewSession} style={{ marginLeft: 'auto' }}>
          New Session
        </button>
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
              <h3 className="session-title" title={getSessionTitle(session)}>
                {getSessionTitle(session)}
              </h3>
              {session.unreadCount > 0 && (
                <span className="unread-badge">{session.unreadCount}</span>
              )}
            </div>
            
            <div className="session-item-meta">
              <span className="project-path" title={getSessionPath(session)}>
                {getSessionPath(session)}
              </span>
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
