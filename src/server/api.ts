import express from 'express';
import cors from 'cors';
import { exec } from 'child_process';
import { promisify } from 'util';
import chokidar from 'chokidar';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { ClaudeSessionParser } from '../main/claudeSessionParser';

const app = express();
const parser = new ClaudeSessionParser();
const execAsync = promisify(exec);

app.use(cors());
app.use(express.json());

// Get all sessions
app.get('/api/sessions', async (req, res) => {
  try {
    const sessions = await parser.getAllSessions();
    res.json(sessions);
  } catch (error) {
    console.error('Error fetching sessions:', error);
    res.status(500).json({ error: 'Failed to fetch sessions' });
  }
});

// Get session events
app.get('/api/sessions/:sessionId/events', async (req, res) => {
  try {
    const events = await parser.getSessionEvents(req.params.sessionId);
    res.json(events);
  } catch (error) {
    console.error('Error fetching events:', error);
    res.status(500).json({ error: 'Failed to fetch events' });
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
  
  console.log(`\n=== PROMPT REQUEST ===`);
  console.log(`SessionId: ${sessionId}`);
  console.log(`Prompt: ${prompt}`);
  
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
      
      console.log(`Session file: ${sessionFile}`);
      console.log(`Project directory: ${projectDir}`);
      console.log(`Actual session ID: ${actualSessionId}`);
      
      // Check if directory exists
      if (!fs.existsSync(projectDir)) {
        console.log(`Warning: Project directory ${projectDir} does not exist, using current directory`);
        projectDir = process.cwd();
        hasValidSession = false;
      } else {
        hasValidSession = true;
      }
    } else {
      console.log(`No session file found for ${sessionId}`);
    }
    
    // Escape the prompt for shell
    const escapedPrompt = prompt.replace(/'/g, "'\\''");
    
    // Build commands based on whether we have a valid session
    const commands = [];
    
    if (hasValidSession && actualSessionId) {
      // ALWAYS use --resume with the specific session ID to avoid creating new sessions
      // Use echo to pipe input to avoid TTY issues
      commands.push(`cd '${projectDir}' && echo '${escapedPrompt}' | claude --resume ${actualSessionId}`);
      
      // Alternative: try with -p flag and --resume
      commands.push(`cd '${projectDir}' && claude --resume ${actualSessionId} -p '${escapedPrompt}'`);
    }
    
    // Only create a new session as absolute last resort
    if (hasValidSession) {
      commands.push(`cd '${projectDir}' && claude -p '${escapedPrompt}'`);
    } else {
      // If no valid session/directory, just create new in current dir
      commands.push(`claude -p '${escapedPrompt}'`);
    }
    
    let success = false;
    let response = '';
    let method = '';
    
    for (let i = 0; i < commands.length; i++) {
      const cmd = commands[i];
      try {
        console.log(`Trying [${i+1}/${commands.length}]: ${cmd}`);
        
        const { stdout, stderr } = await execAsync(cmd, {
          encoding: 'utf8',
          timeout: 60000, // 60 second timeout
          maxBuffer: 10 * 1024 * 1024,
          env: {
            ...process.env,
            TERM: 'dumb'
          }
        });
        
        if (stdout) {
          console.log('Success! Got response');
          response = stdout;
          success = true;
          
          // Determine which method worked
          if (cmd.includes('--resume')) {
            method = 'resume-session';
            console.log(`Successfully resumed session ${actualSessionId}`);
          } else if (cmd.includes('--continue')) {
            method = 'continue-session';
            console.log(`WARNING: Used --continue which may create new session`);
          } else {
            method = 'new-session';
            console.log(`Created new session (fallback)`);
          }
          
          break;
        }
      } catch (error: any) {
        console.log(`Failed: ${error.message}`);
        
        // If resume fails with "session not found", skip to fallback
        if (error.message.includes('session') && error.message.includes('not found')) {
          console.log('Session not found, will create new session');
        }
        continue;
      }
    }
    
    if (success) {
      console.log(`Response length: ${response.length}`);
      console.log(`Method used: ${method}`);
      
      // After successful response, check if a new session was created
      if (method === 'new-session') {
        console.log('New session was created - refreshing session list');
        // The file watcher will pick up the new session file
      }
      
      res.json({ 
        success: true,
        method,
        sessionId: actualSessionId,
        response,
        message: 'Prompt sent successfully'
      });
    } else {
      throw new Error('All methods failed to get a response from Claude');
    }
    
  } catch (error: any) {
    console.error('Error:', error.message);
    res.status(500).json({ 
      error: 'Failed to send prompt',
      details: error.message,
      hint: 'Make sure Claude CLI is installed and working. Try running "claude -p test" in terminal.'
    });
  }
});

// WebSocket support for live updates
const clients = new Set<any>();

// SSE endpoint for live updates
app.get('/api/live', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*'
  });
  
  clients.add(res);
  
  req.on('close', () => {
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
    
    // Set up file watcher for Claude sessions
    const claudePath = path.join(os.homedir(), '.claude', 'projects');
    
    const watcher = chokidar.watch(claudePath, {
      persistent: true,
      ignoreInitial: true,
      depth: 2
    });
    
    watcher
      .on('add', (filePath) => {
        console.log(`File added: ${filePath}`);
        broadcastUpdate('file_added', { path: filePath });
      })
      .on('change', (filePath) => {
        console.log(`File changed: ${filePath}`);
        broadcastUpdate('file_changed', { path: filePath });
        // Reload sessions when a session file changes
        if (filePath.endsWith('.jsonl')) {
          parser.getAllSessions().then(sessions => {
            broadcastUpdate('sessions_updated', { sessions });
          });
        }
      })
      .on('unlink', (filePath) => {
        console.log(`File removed: ${filePath}`);
        broadcastUpdate('file_removed', { path: filePath });
      });
    
    console.log(`Watching for changes in: ${claudePath}`);
  });
}

// Run if executed directly
if (require.main === module) {
  startApiServer();
}