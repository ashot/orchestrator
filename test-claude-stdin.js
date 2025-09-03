import { spawn } from 'child_process';

console.log('Testing claude with -p flag and closed stdin...');

const child = spawn('/Users/ashot/.bun/bin/claude', [
  '--permission-mode', 'acceptEdits',
  '--verbose', 
  '--output-format', 'stream-json',
  '-p', 'just say hello'
], {
  stdio: ['pipe', 'pipe', 'pipe']
});

// Close stdin immediately - this is KEY!
child.stdin.end();

let output = '';

child.stdout.on('data', (data) => {
  output += data.toString();
  console.log('Got stdout chunk, length:', data.length);
});

child.stderr.on('data', (data) => {
  console.log('Got stderr:', data.toString());
});

child.on('close', (code) => {
  console.log('Exited with code:', code);
  console.log('Total output length:', output.length);
  if (output.length > 0) {
    console.log('SUCCESS! Command worked');
    // Parse first line to check session ID
    const firstLine = output.split('\n')[0];
    try {
      const obj = JSON.parse(firstLine);
      if (obj.session_id) {
        console.log('Session ID:', obj.session_id);
      }
    } catch {}
  }
});

setTimeout(() => {
  if (!child.killed) {
    console.log('Timeout - killing after 30 seconds');
    child.kill();
  }
}, 30000);