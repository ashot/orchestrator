import { spawn } from 'child_process';

console.log('Testing claude --version...');

const child = spawn('/Users/ashot/.bun/bin/claude', ['--version']);

child.stdout.on('data', (data) => {
  console.log('Got stdout:', data.toString());
});

child.stderr.on('data', (data) => {
  console.log('Got stderr:', data.toString());
});

child.on('close', (code) => {
  console.log('Exited with code:', code);
});