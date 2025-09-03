import { spawn } from 'child_process';

console.log('Testing claude with stdin input...');

const child = spawn('/Users/ashot/.bun/bin/claude', [
  '--permission-mode', 'acceptEdits',
  '--output-format', 'stream-json',
  '-p', 'test'
]);

// Write to stdin and close it
child.stdin.write('hello world\n');
child.stdin.end();

let output = '';

child.stdout.on('data', (data) => {
  output += data.toString();
  console.log('Got stdout:', data.toString().slice(0, 100));
});

child.stderr.on('data', (data) => {
  console.log('Got stderr:', data.toString());
});

child.on('close', (code) => {
  console.log('Exited with code:', code);
  console.log('Total output length:', output.length);
});

setTimeout(() => {
  if (!child.killed) {
    console.log('Timeout - killing process');
    child.kill();
  }
}, 5000);