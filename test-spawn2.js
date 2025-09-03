import { spawn, execFile, exec } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

async function test_without_print() {
  console.log('\n=== Test WITHOUT --print flag ===');
  const args = [
    '--permission-mode', 'acceptEdits',
    '--verbose',
    '--output-format', 'stream-json',
    '-p', 'just say hello'
  ];
  
  console.log('Command: claude', args.join(' '));
  
  const child = spawn('/Users/ashot/.bun/bin/claude', args);
  
  let output = '';
  let error = '';
  
  child.stdout.on('data', (data) => {
    output += data.toString();
    console.log('STDOUT chunk received, length:', data.length);
    // Try to parse first JSON line
    const lines = data.toString().split('\n');
    for (const line of lines) {
      if (line.trim()) {
        try {
          const obj = JSON.parse(line);
          console.log('  JSON type:', obj.type);
          if (obj.session_id) console.log('  Session ID:', obj.session_id);
        } catch {
          console.log('  Non-JSON:', line.slice(0, 80));
        }
      }
    }
  });
  
  child.stderr.on('data', (data) => {
    error += data.toString();
    console.log('STDERR:', data.toString());
  });
  
  child.on('close', (code) => {
    console.log('Process exited with code:', code);
    console.log('Total output length:', output.length);
    if (code === 0 && output) {
      console.log('SUCCESS! Got output from claude');
    }
  });
  
  child.on('error', (err) => {
    console.error('Spawn error:', err);
  });
  
  // Kill after 30 seconds if still running
  setTimeout(() => {
    if (!child.killed) {
      console.log('Killing process after 30 seconds...');
      child.kill();
    }
  }, 30000);
}

test_without_print();