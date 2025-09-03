import React, { useState, useRef, useEffect } from 'react';
import { useSessionStore } from '../store/sessionStore';
import { SessionEvent } from '../../shared/types';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import './SessionDetail.css';
import { api } from '../services/api';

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
  const [forking, setForking] = useState(false);
  const [expandedTools, setExpandedTools] = useState<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [sessionEvents]);

  if (!selectedSession) {
    return null;
  }

  const isTerminalSession = selectedSession?.source === 'terminal';

  const handleFork = async () => {
    if (!selectedSession) return;
    try {
      setForking(true);
      const initialPrompt = promptInput || 'Please continue from the existing context and summarize next steps.';
      const res = await api.forkSession(selectedSession.sessionId, initialPrompt);
      if (res?.success && res.newSessionId) {
        const targetId = res.newSessionId;
        // Poll sessions briefly until the new session appears (watcher may be slightly delayed)
        const maxAttempts = 10;
        for (let i = 0; i < maxAttempts; i++) {
          await useSessionStore.getState().loadSessions();
          const found = useSessionStore.getState().sessions.some(s => s.sessionId === targetId);
          if (found) {
            await useSessionStore.getState().selectSession(targetId);
            setPromptInput('');
            break;
          }
          await new Promise(r => setTimeout(r, 300));
        }
      } else {
        console.error('[Fork] Failed:', res?.error);
      }
    } finally {
      setForking(false);
    }
  };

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

  const toggleToolExpansion = (toolId: string) => {
    const newExpanded = new Set(expandedTools);
    if (newExpanded.has(toolId)) {
      newExpanded.delete(toolId);
    } else {
      newExpanded.add(toolId);
    }
    setExpandedTools(newExpanded);
  };

  const renderEvent = (event: SessionEvent, index: number, allEvents: SessionEvent[]) => {
    switch (event.type) {
      case 'user':
        // Skip rendering if this is an empty user message (likely a tool response placeholder)
        const userContent = formatContentForMarkdown(event.content);
        if (!userContent || userContent.trim() === '') {
          return null;
        }
        
        return (
          <div className="message user-message">
            <div className="message-header">User</div>
            <div className="message-content">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {userContent}
              </ReactMarkdown>
            </div>
          </div>
        );
      
      case 'assistant':
        // Extract text content and tool uses separately
        let textContent = '';
        let toolUses: any[] = [];
        
        if (typeof event.content === 'string') {
          textContent = event.content;
        } else if (Array.isArray(event.content)) {
          event.content.forEach(item => {
            if (typeof item === 'string') {
              textContent += item + '\n';
            } else if (item.type === 'text' && item.text) {
              textContent += item.text + '\n';
            } else if (item.type === 'tool_use') {
              toolUses.push(item);
            }
          });
        } else if (typeof event.content === 'object' && event.content) {
          if (event.content.text) {
            textContent = event.content.text;
          } else if (event.content.type === 'text' && event.content.text) {
            textContent = event.content.text;
          } else if (event.content.type === 'tool_use') {
            toolUses.push(event.content);
          }
        }
        
        // Check if this is part of a continuing assistant session
        const prevEvent = index > 0 ? allEvents[index - 1] : null;
        const isContaining = prevEvent?.type === 'assistant' || prevEvent?.type === 'tool_result';
        
        return (
          <>
            {textContent.trim() && (
              <div className="message assistant-message">
                {!isContaining && <div className="message-header">Claude</div>}
                <div className="message-content">
                  <ReactMarkdown 
                    remarkPlugins={[remarkGfm]}
                    components={{
                      code: ({node, inline, className, children, ...props}) => {
                        const match = /language-(\w+)/.exec(className || '');
                        const language = match ? match[1] : '';
                        return !inline ? (
                          <div className="code-block">
                            {language && <div className="code-language">{language}</div>}
                            <pre>
                              <code className={className} {...props}>
                                {children}
                              </code>
                            </pre>
                          </div>
                        ) : (
                          <code className="inline-code" {...props}>
                            {children}
                          </code>
                        );
                      }
                    }}
                  >
                    {textContent.trim()}
                  </ReactMarkdown>
                </div>
              </div>
            )}
            {toolUses.map((toolData, toolIndex) => {
              const toolId = toolData.id || `tool_${index}_${toolIndex}`;
              const isExpanded = expandedTools.has(toolId);
              return (
                <div key={toolId} className="tool-container">
                  <div className="tool-call">
                    <div className="tool-header" onClick={() => toggleToolExpansion(toolId)}>
                      <div className="tool-header-left">
                        <span className="tool-expand-icon">
                          {isExpanded ? '▼' : '▶'}
                        </span>
                        <span className="tool-name">{toolData.name || 'Tool'}</span>
                        {toolData.input?.description && (
                          <span className="tool-description">{toolData.input.description}</span>
                        )}
                      </div>
                    </div>
                    {isExpanded && (
                      <div className="tool-content">
                        {renderToolInput(toolData.name, toolData.input)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </>
        );
      
      case 'tool_use':
        const nextEvent = index < allEvents.length - 1 ? allEvents[index + 1] : null;
        const hasResult = nextEvent?.type === 'tool_result' && 
                         nextEvent.operationId === event.operationId;
        const toolId = event.operationId || `tool_${index}`;
        const isExpanded = expandedTools.has(toolId);
        
        return (
          <div className="tool-container">
            <div className="tool-call">
              <div className="tool-header" onClick={() => toggleToolExpansion(toolId)}>
                <div className="tool-header-left">
                  <span className="tool-expand-icon">
                    {isExpanded ? '▼' : '▶'}
                  </span>
                  <span className="tool-name">{event.toolName}</span>
                  {!hasResult && <span className="tool-spinner">⟳</span>}
                </div>
                {event.operationId && (
                  <button 
                    className="undo-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      undoOperation(event.operationId!);
                    }}
                    title="Undo this operation"
                  >
                    ↶
                  </button>
                )}
              </div>
              {isExpanded && (
                <div className="tool-content">
                  {renderToolInput(event.toolName!, event.toolInput)}
                </div>
              )}
            </div>
          </div>
        );
      
      case 'tool_result':
        const prevToolEvent = index > 0 ? allEvents[index - 1] : null;
        const isLinkedToPrevious = prevToolEvent?.type === 'tool_use' && 
                                   prevToolEvent.operationId === event.operationId;
        
        if (isLinkedToPrevious) {
          const toolId = event.operationId || `tool_${index - 1}`;
          const isExpanded = expandedTools.has(toolId);
          
          return isExpanded ? (
            <div className="tool-result-inline">
              <div className="tool-result-content">
                {formatToolOutput(event.toolOutput)}
              </div>
            </div>
          ) : null;
        }
        
        // Standalone tool result (shouldn't happen usually)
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

  const formatContentForMarkdown = (content: any): string => {
    if (typeof content === 'string') {
      return content;
    }
    
    // Handle array of content blocks (common in Claude responses)
    if (Array.isArray(content)) {
      return content.map(item => {
        if (typeof item === 'string') return item;
        if (typeof item === 'object' && item.text) return item.text;
        if (typeof item === 'object' && item.type === 'text' && item.text) return item.text;
        // Skip tool_use blocks as they're handled separately
        if (typeof item === 'object' && item.type === 'tool_use') return '';
        return '';
      }).filter(Boolean).join('\n');
    }
    
    // Handle object with text property
    if (typeof content === 'object' && content !== null) {
      if (content.text) return content.text;
      if (content.type === 'text' && content.text) return content.text;
      // Don't render tool_use objects as text
      if (content.type === 'tool_use') return '';
    }
    
    // Fallback for simple values
    return String(content);
  };

  const renderToolInput = (toolName: string, input: any) => {
    if (!input) return null;
    
    if (toolName === 'TodoWrite') {
      // Parse and display todos nicely
      const todos = input.todos || [];
      return (
        <div className="todo-list">
          {todos.map((todo: any, idx: number) => (
            <div key={todo.id || idx} className="todo-item">
              <span className={`todo-status todo-status-${todo.status}`}>
                {todo.status === 'completed' ? '✓' : 
                 todo.status === 'in_progress' ? '⟳' : '○'}
              </span>
              <span className="todo-content">{todo.content}</span>
            </div>
          ))}
        </div>
      );
    }
    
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
          <div className="bash-label">Command:</div>
          <code className="bash-code">{input.command || input}</code>
          {input.description && (
            <div className="bash-description">{input.description}</div>
          )}
        </div>
      );
    }
    
    if (toolName === 'Read') {
      return (
        <div className="file-operation">
          <div className="file-path">{input.file_path || input.path || input}</div>
          {input.offset && <div className="file-meta">Starting at line {input.offset}</div>}
          {input.limit && <div className="file-meta">Reading {input.limit} lines</div>}
        </div>
      );
    }
    
    if (toolName === 'Grep' || toolName === 'Search') {
      return (
        <div className="search-operation">
          <div className="search-pattern">Pattern: <code>{input.pattern || input.query}</code></div>
          {input.path && <div className="search-path">Path: {input.path}</div>}
          {input.glob && <div className="search-glob">Files: {input.glob}</div>}
        </div>
      );
    }
    
    // For other tools, show key-value pairs nicely
    if (typeof input === 'object') {
      return (
        <div className="tool-params">
          {Object.entries(input).map(([key, value]) => (
            <div key={key} className="tool-param">
              <span className="param-key">{key}:</span>
              <span className="param-value">
                {typeof value === 'string' ? value : JSON.stringify(value)}
              </span>
            </div>
          ))}
        </div>
      );
    }
    
    return <div className="tool-simple-input">{String(input)}</div>;
  };

  const formatToolOutput = (output: any): React.ReactNode => {
    if (typeof output === 'string') {
      // Check if it's base64 image data
      if (output.startsWith('data:image/') || 
          (output.length > 100 && /^[A-Za-z0-9+/]+=*$/.test(output))) {
        // If it looks like raw base64, add the data URI prefix
        const imgSrc = output.startsWith('data:') ? output : `data:image/png;base64,${output}`;
        return (
          <div className="tool-image-output">
            <img src={imgSrc} alt="Tool output image" />
          </div>
        );
      }
      
      // Check if it's a message about todos being modified
      if (output.includes('Todos have been modified successfully') || 
          output.includes('todo list')) {
        return <div className="tool-success-message">{output.split('.')[0]}.</div>;
      }
      
      // Limit the height for very long outputs
      const lines = output.split('\n');
      if (lines.length > 20) {
        return (
          <div className="tool-output-scrollable">
            <pre>{output}</pre>
          </div>
        );
      }
      return <pre>{output}</pre>;
    }
    
    // Handle arrays (like search results)
    if (Array.isArray(output)) {
      // Check if it's an array with image data
      const hasImages = output.some(item => 
        typeof item === 'object' && item !== null && 
        (item.type === 'image' || item.source?.type === 'base64')
      );
      
      if (hasImages) {
        return (
          <div className="tool-output-list">
            {output.map((item, idx) => {
              if (typeof item === 'object' && item !== null) {
                // Handle image objects
                if (item.type === 'image' || item.source?.type === 'base64') {
                  const imgData = item.source?.data || item.data || item.content;
                  const mediaType = item.source?.media_type || item.media_type || 'image/png';
                  const imgSrc = imgData.startsWith('data:') ? imgData : `data:${mediaType};base64,${imgData}`;
                  return (
                    <div key={idx} className="tool-image-output">
                      <img src={imgSrc} alt={`Image ${idx + 1}`} />
                    </div>
                  );
                }
              }
              return (
                <div key={idx} className="tool-output-item">
                  {typeof item === 'string' ? item : formatToolOutput(item)}
                </div>
              );
            })}
          </div>
        );
      }
      
      return (
        <div className="tool-output-list">
          {output.map((item, idx) => (
            <div key={idx} className="tool-output-item">
              {typeof item === 'string' ? item : formatToolOutput(item)}
            </div>
          ))}
        </div>
      );
    }
    
    // Handle objects
    if (typeof output === 'object' && output !== null) {
      // Check for image objects
      if (output.type === 'image' || output.source?.type === 'base64') {
        const imgData = output.source?.data || output.data || output.content;
        const mediaType = output.source?.media_type || output.media_type || 'image/png';
        const imgSrc = imgData?.startsWith('data:') ? imgData : `data:${mediaType};base64,${imgData}`;
        return (
          <div className="tool-image-output">
            <img src={imgSrc} alt="Tool output image" />
          </div>
        );
      }
      
      // Extract readable content from common fields
      if (output.content) return formatToolOutput(output.content);
      if (output.output) return formatToolOutput(output.output);
      if (output.result) return formatToolOutput(output.result);
      if (output.message) return formatToolOutput(output.message);
      if (output.error) return <div className="tool-error">Error: {output.error}</div>;
      
      // For file operations, show a nice summary
      if (output.file_path || output.path) {
        return (
          <div className="file-operation-result">
            <div className="file-path">{output.file_path || output.path}</div>
            {output.success !== undefined && (
              <div className={output.success ? "success" : "error"}>
                {output.success ? "✓ Success" : "✗ Failed"}
              </div>
            )}
          </div>
        );
      }
      
      // For other simple objects, show key-value pairs
      const keys = Object.keys(output);
      if (keys.length <= 5) {
        return (
          <div className="tool-output-props">
            {keys.map(key => (
              <div key={key} className="prop-row">
                <span className="prop-key">{key}:</span>
                <span className="prop-value">{String(output[key])}</span>
              </div>
            ))}
          </div>
        );
      }
      
      // Fallback for complex objects - show formatted but collapsed
      return (
        <details className="tool-output-details">
          <summary>Output data</summary>
          <pre>{JSON.stringify(output, null, 2)}</pre>
        </details>
      );
    }
    
    return <pre>{String(output)}</pre>;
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
        {sessionEvents.map((event, index) => {
          const rendered = renderEvent(event, index, sessionEvents);
          return rendered ? (
            <div key={event._id || index}>
              {rendered}
            </div>
          ) : null;
        })}
        <div ref={messagesEndRef} />
      </div>

      {isTerminalSession ? (
        <div className="prompt-input-container">
          <textarea
            className="prompt-input"
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            placeholder="This terminal session is read-only. Enter a message to fork into a managed session..."
          />
          <button
            className="send-btn"
            onClick={handleFork}
            disabled={forking}
          >
            {forking ? 'Forking…' : 'Fork to managed session'}
          </button>
        </div>
      ) : (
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
      )}
    </div>
  );
}
