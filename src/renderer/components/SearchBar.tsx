import React, { useState, useCallback } from 'react';
import { useSessionStore } from '../store/sessionStore';
import './SearchBar.css';

export function SearchBar() {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const { sessions, sessionEvents, selectSession } = useSessionStore();

  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    const query = searchQuery.toLowerCase();
    const results: any[] = [];

    // Search through sessions
    for (const session of sessions) {
      const sessionMatches = 
        session.projectName?.toLowerCase().includes(query) ||
        session.projectPath?.toLowerCase().includes(query) ||
        session.summary?.toLowerCase().includes(query);

      if (sessionMatches) {
        results.push({
          type: 'session',
          data: session,
          match: 'Session metadata'
        });
      }

      // Search through events if we have them loaded
      if (session.sessionId === useSessionStore.getState().selectedSessionId) {
        const events = sessionEvents || [];
        
        for (const event of events) {
          const content = typeof event.content === 'string' 
            ? event.content 
            : JSON.stringify(event.content);
          
          if (content.toLowerCase().includes(query)) {
            results.push({
              type: 'event',
              sessionId: session.sessionId,
              data: event,
              match: content.substring(0, 100)
            });
          }
        }
      }
    }

    setSearchResults(results);
    setIsSearching(false);
  }, [searchQuery, sessions, sessionEvents]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSearch();
    }
  };

  const handleResultClick = (result: any) => {
    if (result.type === 'session') {
      selectSession(result.data.sessionId);
    } else if (result.type === 'event') {
      selectSession(result.sessionId);
      // Could also scroll to the specific event
    }
    setSearchResults([]);
    setSearchQuery('');
  };

  return (
    <div className="search-bar">
      <div className="search-input-container">
        <input
          type="text"
          placeholder="Search sessions, messages, code..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          className="search-input"
        />
        <button 
          onClick={handleSearch} 
          disabled={isSearching}
          className="search-button"
        >
          {isSearching ? '⏳' : '🔍'}
        </button>
      </div>

      {searchResults.length > 0 && (
        <div className="search-results">
          <div className="results-header">
            Found {searchResults.length} results
          </div>
          {searchResults.map((result, index) => (
            <div
              key={index}
              className="search-result-item"
              onClick={() => handleResultClick(result)}
            >
              <div className="result-type">
                {result.type === 'session' ? '📁' : '💬'}
              </div>
              <div className="result-content">
                <div className="result-title">
                  {result.type === 'session' 
                    ? result.data.projectName 
                    : `Event in session ${result.sessionId}`}
                </div>
                <div className="result-match">
                  {result.match}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}