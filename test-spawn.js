import { spawn, execFile, exec } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const execAsync = promisify(exec);

async function test1_echo() {
  console.log('\n=== Test 1: Simple echo ===');
  try {
    const { stdout } = await execFileAsync('echo', ['hello', 'world']);
    console.log('Success:', stdout);
  } catch (e) {
    console.error('Failed:', e.message);
  }
}

async function test2_claude_version() {
  console.log('\n=== Test 2: Claude --version ===');
  try {
    const { stdout } = await execFileAsync('/Users/ashot/.bun/bin/claude', ['--version']);
    console.log('Success:', stdout);
  } catch (e) {
    console.error('Failed:', e.message);
  }
}

async function test3_claude_help() {
  console.log('\n=== Test 3: Claude --help (first 5 lines) ===');
  try {
    const { stdout } = await execAsync('/Users/ashot/.bun/bin/claude --help | head -5');
    console.log('Success:', stdout);
  } catch (e) {
    console.error('Failed:', e.message);
  }
}

async function test4_claude_simple() {
  console.log('\n=== Test 4: Claude with --print (5 second timeout) ===');
  const child = spawn('/Users/ashot/.bun/bin/claude', ['--print', 'just say hi']);
  
  let output = '';
  let error = '';
  
  child.stdout.on('data', (data) => {
    output += data.toString();
    console.log('STDOUT chunk:', data.toString().slice(0, 100));
  });
  
  child.stderr.on('data', (data) => {
    error += data.toString();
    console.log('STDERR:', data.toString());
  });
  
  child.on('close', (code) => {
    console.log('Process exited with code:', code);
    if (output) console.log('Total output length:', output.length);
  });
  
  child.on('error', (err) => {
    console.error('Spawn error:', err);
  });
  
  // Kill after 5 seconds if still running
  setTimeout(() => {
    if (!child.killed) {
      console.log('Killing process after 5 seconds...');
      child.kill();
    }
  }, 5000);
}

async function test5_claude_with_flags() {
  console.log('\n=== Test 5: Claude with all flags (5 second timeout) ===');
  const args = [
    '--print',
    '--permission-mode', 'acceptEdits',
    '--verbose',
    '--output-format', 'stream-json',
    'just say hello'
  ];
  
  console.log('Command: claude', args.join(' '));
  
  const child = spawn('/Users/ashot/.bun/bin/claude', args);
  
  let output = '';
  let error = '';
  
  child.stdout.on('data', (data) => {
    output += data.toString();
    console.log('STDOUT chunk received, length:', data.length);
    // Try to parse JSON lines
    const lines = data.toString().split('\n');
    for (const line of lines) {
      if (line.trim()) {
        try {
          const obj = JSON.parse(line);
          console.log('  Parsed JSON type:', obj.type);
          if (obj.session_id) console.log('  Session ID:', obj.session_id);
        } catch {
          console.log('  Non-JSON line:', line.slice(0, 50));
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
  });
  
  child.on('error', (err) => {
    console.error('Spawn error:', err);
  });
  
  // Kill after 5 seconds if still running
  setTimeout(() => {
    if (!child.killed) {
      console.log('Killing process after 5 seconds...');
      child.kill();
    }
  }, 5000);
}

async function runTests() {
  await test1_echo();
  await test2_claude_version();
  await test3_claude_help();
  
  console.log('\n=== Starting spawn tests (may take a few seconds) ===');
  
  await test4_claude_simple();
  await new Promise(resolve => setTimeout(resolve, 6000));
  
  await test5_claude_with_flags();
  await new Promise(resolve => setTimeout(resolve, 6000));
  
  console.log('\n=== All tests complete ===');
}

runTests();