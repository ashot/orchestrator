import React, { useState, useRef, useEffect } from 'react';
import { useSessionStore } from '../store/sessionStore';
import { SessionEvent } from '../../shared/types';
import './SessionDetail.css';

export function SessionDetail() {
  const {
    selectedSession,
    sessionEvents,
    sessionOperations,
    sendPrompt,
    undoOperation
  } = useSessionStore();
  
  const [promptInput, setPromptInput] = useState('');
  const [showOperations, setShowOperations] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [sessionEvents]);

  if (!selectedSession) {
    return null;
  }

  const handleSendPrompt = async () => {
    if (promptInput.trim() && selectedSession) {
      console.log('[SessionDetail] Sending prompt:', promptInput);
      console.log('[SessionDetail] Session ID:', selectedSession.sessionId);
      
      try {
        await sendPrompt(selectedSession.sessionId, promptInput);
        setPromptInput('');
        console.log('[SessionDetail] Prompt sent successfully');
      } catch (error) {
        console.error('[SessionDetail] Failed to send prompt:', error);
      }
    }
  };

  const renderEvent = (event: SessionEvent) => {
    switch (event.type) {
      case 'user':
        return (
          <div className="message user-message">
            <div className="message-header">User</div>
            <div className="message-content">{formatContent(event.content)}</div>
          </div>
        );
      
      case 'assistant':
        return (
          <div className="message assistant-message">
            <div className="message-header">Claude</div>
            <div className="message-content">{formatContent(event.content)}</div>
          </div>
        );
      
      case 'tool_use':
        return (
          <div className="message tool-message">
            <div className="tool-header">
              <span className="tool-name">{event.toolName}</span>
              {event.operationId && (
                <button 
                  className="undo-btn"
                  onClick={() => undoOperation(event.operationId!)}
                  title="Undo this operation"
                >
                  ↶
                </button>
              )}
            </div>
            <div className="tool-content">
              {renderToolInput(event.toolName!, event.toolInput)}
            </div>
          </div>
        );
      
      case 'tool_result':
        return (
          <div className="message tool-result">
            <div className="tool-result-content">
              {formatToolOutput(event.toolOutput)}
            </div>
          </div>
        );
      
      default:
        return null;
    }
  };

  const formatContent = (content: any): string => {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content.map(item => 
        typeof item === 'object' && item.text ? item.text : JSON.stringify(item)
      ).join('\n');
    }
    return JSON.stringify(content, null, 2);
  };

  const renderToolInput = (toolName: string, input: any) => {
    if (toolName === 'Edit' || toolName === 'Write') {
      return (
        <div className="file-operation">
          <div className="file-path">{input.file_path || input.path}</div>
          {input.old_string && (
            <div className="diff">
              <div className="diff-old">- {input.old_string}</div>
              <div className="diff-new">+ {input.new_string}</div>
            </div>
          )}
          {input.content && (
            <pre className="file-content">{input.content}</pre>
          )}
        </div>
      );
    }
    
    if (toolName === 'Bash') {
      return (
        <div className="bash-command">
          <code>{input.command}</code>
        </div>
      );
    }
    
    return <pre>{JSON.stringify(input, null, 2)}</pre>;
  };

  const formatToolOutput = (output: any): React.ReactNode => {
    if (typeof output === 'string') {
      return <pre>{output}</pre>;
    }
    return <pre>{JSON.stringify(output, null, 2)}</pre>;
  };

  return (
    <div className="session-detail">
      <div className="session-header">
        <h2>{selectedSession.projectName}</h2>
        <div className="session-actions">
          <button 
            className="toggle-operations"
            onClick={() => setShowOperations(!showOperations)}
          >
            {showOperations ? 'Hide' : 'Show'} Operations ({sessionOperations.length})
          </button>
        </div>
      </div>

      {showOperations && (
        <div className="operations-panel">
          <h3>File Operations</h3>
          <div className="operations-list">
            {sessionOperations.map((op) => (
              <div key={op.operationId} className="operation-item">
                <span className="op-type">{op.type}</span>
                <span className="op-file">{op.filePath}</span>
                <button 
                  className="undo-btn"
                  onClick={() => undoOperation(op.operationId)}
                >
                  Undo
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="messages-container">
        {sessionEvents.map((event, index) => (
          <div key={event._id || index}>
            {renderEvent(event)}
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      <div className="prompt-input-container">
        <textarea
          className="prompt-input"
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.metaKey) {
              handleSendPrompt();
            }
          }}
          placeholder="Type your message... (⌘+Enter to send)"
        />
        <button 
          className="send-btn"
          onClick={handleSendPrompt}
          disabled={!promptInput.trim()}
        >
          Send
        </button>
      </div>
    </div>
  );
}