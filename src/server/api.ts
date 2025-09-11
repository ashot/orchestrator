import express from 'express';
import cors from 'cors';
import { exec } from 'child_process';
import { promisify } from 'util';
import chokidar from 'chokidar';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { ClaudeSessionParser } from '../main/claudeSessionParser';
import { ClaudeRunner } from '../main/claudeRunner';
import type { Session, SessionEvent } from '../shared/types';

const app = express();
const parser = new ClaudeSessionParser();
const runner = new ClaudeRunner((process.env.CLAUDE_PERMISSION_MODE as any) || 'acceptEdits');
const execAsync = promisify(exec);

app.use(cors());
app.use(express.json());

// Simple request logger to trace incoming calls end-to-end
app.use((req, res, next) => {
  const start = Date.now();
  const ua = req.get('user-agent') || '';
  const ip = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '';
  console.log(`[REQ] ${req.method} ${req.originalUrl} ip=${ip} ua=${ua}`);
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    try { console.log(`[REQ] Body: ${JSON.stringify(req.body)}`); } catch {}
  }
  res.on('finish', () => {
    const ms = Date.now() - start;
    console.log(`[RES] ${req.method} ${req.originalUrl} -> ${res.statusCode} in ${ms}ms`);
  });
  next();
});

// Health check: verifies CLI availability and reports config
app.get('/api/health', async (req, res) => {
  try {
    let claudeFound = false;
    let claudeVersion = '';
    try {
      const whichRes = await execAsync('which claude');
      claudeFound = whichRes.stdout.trim().length > 0;
    } catch {}
    if (claudeFound) {
      try {
        const verRes = await execAsync('claude --version');
        claudeVersion = verRes.stdout.trim();
      } catch {}
    }
    const payload = {
      status: 'ok',
      claudeFound,
      claudeVersion,
      permissionMode: process.env.CLAUDE_PERMISSION_MODE || 'acceptEdits',
      cwd: process.cwd(),
    };
    console.log(`[HEALTH] ${JSON.stringify(payload)}`);
    res.json(payload);
  } catch (error: any) {
    console.error('[HEALTH] error:', error);
    res.status(500).json({ status: 'error', message: error?.message || 'unknown' });
  }
});

// Get all sessions
app.get('/api/sessions', async (req, res) => {
  try {
    const sessions = await parser.getAllSessions();
    console.log(`[SESSIONS] returning ${sessions.length} sessions`);
    res.json(sessions);
  } catch (error) {
    console.error('Error fetching sessions:', error);
    res.status(500).json({ error: 'Failed to fetch sessions' });
  }
});

// Get session events
app.get('/api/sessions/:sessionId/events', async (req, res) => {
  try {
    const { sessionId } = req.params;
    console.log(`[EVENTS] sessionId=${sessionId}`);
    let events = await parser.getSessionEvents(sessionId);

    if (!events || events.length === 0) {
      // Fallback by project: find the session to get projectPath
      const sessions = await parser.getAllSessions();
      const match = sessions.find(s => s.sessionId === sessionId);
      if (match?.projectPath) {
        console.log(`[EVENTS] fallback by projectPath=${match.projectPath}`);
        events = await parser.getSessionEventsForProject(match.projectPath, sessionId);
      }
    }
    console.log(`[EVENTS] returning ${events?.length || 0} events for ${sessionId}`);
    res.json(events || []);
  } catch (error) {
    console.error('Error fetching events:', error);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

// Derive operations from tool_use events (Edit/Write) for a session
app.get('/api/sessions/:sessionId/operations', async (req, res) => {
  try {
    const { sessionId } = req.params;
    console.log(`[OPS] sessionId=${sessionId}`);
    let events = await parser.getSessionEvents(sessionId);
    if (!events || events.length === 0) {
      const sessions = await parser.getAllSessions();
      const match = sessions.find(s => s.sessionId === sessionId);
      if (match?.projectPath) {
        console.log(`[OPS] fallback by projectPath=${match.projectPath}`);
        events = await parser.getSessionEventsForProject(match.projectPath, sessionId);
      }
    }

    const ops = (events || [])
      .filter((e: any) => e.type === 'tool_use' && (e.toolName === 'Edit' || e.toolName === 'Write'))
      .map((e: any) => ({
        operationId: e.operationId || `${sessionId}_${e.timestamp}`,
        sessionId,
        timestamp: e.timestamp,
        type: 'edit',
        filePath: e.toolInput?.file_path || e.toolInput?.path || '',
        oldContent: e.toolInput?.old_string,
        newContent: e.toolInput?.new_string,
      }));

    console.log(`[OPS] returning ${ops.length} operations for ${sessionId}`);
    res.json(ops);
  } catch (error) {
    console.error('Error fetching operations:', error);
    res.status(500).json({ error: 'Failed to fetch operations' });
  }
});

// Undo operation using ccundo
app.post('/api/undo/:operationId', async (req, res) => {
  try {
    // For now, we'll just call ccundo with a placeholder
    // In production, this would map operationId to actual file changes
    const { stdout, stderr } = await execAsync('ccundo --list 2>/dev/null || echo "ccundo not installed"');
    
    if (stderr) {
      console.error('ccundo error:', stderr);
    }
    
    res.json({ 
      success: true, 
      message: 'Undo operation triggered',
      output: stdout.trim()
    });
  } catch (error) {
    console.error('Error executing undo:', error);
    res.status(500).json({ error: 'Failed to execute undo operation' });
  }
});

// Send prompt to session
app.post('/api/sessions/:sessionId/prompt', async (req, res) => {
  const { sessionId } = req.params;
  const { prompt } = req.body;
  
  if (!prompt) {
    return res.status(400).json({ error: 'Prompt is required' });
  }
  
  console.log(`\n=== PROMPT REQUEST sessionId=${sessionId} ===`);
  console.log(`[PROMPT] Prompt: ${prompt}`);
  
  try {
    // Find the project path and actual session ID for this session
    const sessionFile = await parser.findSessionFileById(sessionId);
    
    let projectDir = process.cwd(); // Default to current directory
    let actualSessionId = sessionId;
    let hasValidSession = false;
    
    if (sessionFile) {
      const projectPath = path.dirname(sessionFile);
      const projectName = path.basename(projectPath);
      projectDir = '/' + projectName.slice(1).replace(/-/g, '/');
      
      // Extract the actual session ID from the filename
      // Format: timestamp_sessionId.jsonl or just sessionId.jsonl
      const sessionFileName = path.basename(sessionFile, '.jsonl');
      if (sessionFileName.includes('_')) {
        actualSessionId = sessionFileName.split('_').pop() || sessionId;
      } else {
        actualSessionId = sessionFileName;
      }
      
      console.log(`[PROMPT] sessionFile=${sessionFile}`);
      console.log(`[PROMPT] derived projectDir=${projectDir}`);
      console.log(`[PROMPT] actualSessionId=${actualSessionId}`);
      
      // Check if directory exists
      if (!fs.existsSync(projectDir)) {
        console.log(`[PROMPT] Warning: Project directory ${projectDir} does not exist, using current directory`);
        projectDir = process.cwd();
        hasValidSession = false;
      } else {
        hasValidSession = true;
      }
    } else {
      console.log(`[PROMPT] No session file found for ${sessionId}`);
    }
    
    // Use the stream-json runner (like ccagent) to resume the session
    console.log(`[PROMPT] calling runner.continueConversation cwd=${hasValidSession ? projectDir : process.cwd()} permission=${process.env.CLAUDE_PERMISSION_MODE || 'acceptEdits'}`);
    const result = await runner.continueConversation(actualSessionId, prompt, { cwd: hasValidSession ? projectDir : process.cwd() });
    console.log(`[PROMPT] result sessionId=${result.sessionId} outputLen=${(result.output||'').length}`);

    // Let file watcher/SSE notify clients; also return response to caller
    res.json({
      success: true,
      method: 'resume-session',
      sessionId: actualSessionId,
      response: result.output,
      message: 'Prompt sent successfully',
    });
    
  } catch (error: any) {
    console.error('[PROMPT] Error:', error?.message || error);
    res.status(500).json({ 
      error: 'Failed to send prompt',
      details: error.message,
      hint: 'Make sure Claude CLI is installed and working. Try running "claude -p test" in terminal.'
    });
  }
});

// Fork a terminal session into a managed (web) session
app.post('/api/sessions/:sessionId/fork', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { initialPrompt } = req.body || {};
    console.log(`\n=== FORK REQUEST sessionId=${sessionId} ===`);
    console.log(`[FORK] initialPrompt: ${initialPrompt || ''}`);

    const sessions = await parser.getAllSessions();
    const base = sessions.find(s => s.sessionId === sessionId);
    if (!base) {
      console.log(`[FORK] base session not found: ${sessionId}`);
      return res.status(404).json({ error: 'Base session not found' });
    }
    console.log(`[FORK] base found projectPath=${base.projectPath} projectName=${base.projectName}`);

    // Attempt to derive original project directory from sanitized name (best-effort)
    let cwd = process.cwd();
    try {
      const sessionFile = await parser.findSessionFileById(sessionId);
      if (sessionFile) {
        const projectPath = path.dirname(sessionFile);
        const projectName = path.basename(projectPath);
        const candidate = '/' + projectName.slice(1).replace(/-/g, '/');
        if (fs.existsSync(candidate)) {
          cwd = candidate;
        }
        console.log(`[FORK] sessionFile=${sessionFile} candidateDir=${candidate} usingCwd=${cwd}`);
      }
    } catch {}

    const prompt: string = initialPrompt || 'Forking this session: please summarize the current state and next steps.';
    console.log(`[FORK] calling runner.continueConversation with sessionId=${sessionId} cwd=${cwd} permission=${process.env.CLAUDE_PERMISSION_MODE || 'acceptEdits'}`);
    // Use continueConversation to preserve context from the original session
    const result = await runner.continueConversation(sessionId, prompt, { cwd });
    console.log(`[FORK] continued sessionId=${result.sessionId} outputLen=${(result.output||'').length}`);

    // Broadcast that sessions have been updated so UI refreshes
    parser.getAllSessions().then(sessions => {
      broadcastUpdate('sessions_updated', { sessions });
    });

    res.json({ success: true, newSessionId: result.sessionId });
  } catch (error: any) {
    console.error('[FORK] Error:', error?.message || error);
    res.status(500).json({ error: error.message || 'Failed to fork session' });
  }
});

// Create a new managed session directly
app.post('/api/sessions', async (req, res) => {
  try {
    const { initialPrompt, projectDir } = req.body || {};
    const cwd = projectDir && fs.existsSync(projectDir) ? projectDir : process.cwd();
    const prompt = initialPrompt || 'New managed session: briefly introduce yourself and wait for further instructions.';
    const result = await runner.startNewConversation(prompt, { cwd });
    
    // Broadcast that sessions have been updated so UI refreshes
    parser.getAllSessions().then(sessions => {
      broadcastUpdate('sessions_updated', { sessions });
    });
    
    res.json({ success: true, newSessionId: result.sessionId });
  } catch (error: any) {
    console.error('Error creating session:', error);
    res.status(500).json({ error: error.message || 'Failed to create session' });
  }
});

// WebSocket support for live updates
const clients = new Set<any>();

// SSE endpoint for live updates
app.get('/api/live', (req, res) => {
  const ua = req.get('user-agent') || '';
  const ip = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '';
  console.log(`[SSE] client connected ip=${ip} ua=${ua}`);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*'
  });
  
  clients.add(res);
  
  req.on('close', () => {
    console.log(`[SSE] client disconnected ip=${ip}`);
    clients.delete(res);
  });
});

function broadcastUpdate(type: string, data: any) {
  const message = JSON.stringify({ type, data, timestamp: Date.now() });
  clients.forEach(client => {
    client.write(`data: ${message}\n\n`);
  });
}

const PORT = process.env.PORT || 3001;

export function startApiServer() {
  app.listen(PORT, () => {
    console.log(`API server running on http://localhost:${PORT}`);
    console.log(`Permission mode: ${process.env.CLAUDE_PERMISSION_MODE || 'acceptEdits'}`);
    
    // Set up file watcher for Claude sessions
    const claudePath = path.join(os.homedir(), '.claude', 'projects');
    
    const watcher = chokidar.watch(claudePath, {
      persistent: true,
      ignoreInitial: true,
      depth: 2
    });
    
    watcher
      .on('add', (filePath) => {
        console.log(`[WATCH] added ${filePath}`);
        broadcastUpdate('file_added', { path: filePath });
      })
      .on('change', (filePath) => {
        console.log(`[WATCH] changed ${filePath}`);
        broadcastUpdate('file_changed', { path: filePath });
        // Reload sessions when a session file changes
        if (filePath.endsWith('.jsonl')) {
          parser.getAllSessions().then(sessions => {
            broadcastUpdate('sessions_updated', { sessions });
          });
        }
      })
      .on('unlink', (filePath) => {
        console.log(`[WATCH] removed ${filePath}`);
        broadcastUpdate('file_removed', { path: filePath });
      });
    
    console.log(`Watching for changes in: ${claudePath}`);
  });
}

// Run if executed directly
if (require.main === module) {
  startApiServer();
}
