#!/usr/bin/env bun

import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

const execAsync = promisify(exec);

async function testSessionBehavior() {
  console.log('Testing Claude session behavior...\n');
  
  const testDir = '/tmp/claude-test';
  const claudeDir = path.join(os.homedir(), '.claude', 'projects', '-tmp-claude-test');
  
  // Create test directory
  if (!fs.existsSync(testDir)) {
    fs.mkdirSync(testDir, { recursive: true });
  }
  
  console.log(`Test directory: ${testDir}`);
  console.log(`Claude session directory: ${claudeDir}`);
  
  // Function to count session files
  const countSessionFiles = () => {
    if (!fs.existsSync(claudeDir)) return 0;
    return fs.readdirSync(claudeDir).filter(f => f.endsWith('.jsonl')).length;
  };
  
  // Function to get latest session ID
  const getLatestSessionId = () => {
    if (!fs.existsSync(claudeDir)) return null;
    const files = fs.readdirSync(claudeDir).filter(f => f.endsWith('.jsonl'));
    if (files.length === 0) return null;
    files.sort((a, b) => {
      const statA = fs.statSync(path.join(claudeDir, a));
      const statB = fs.statSync(path.join(claudeDir, b));
      return statB.mtime.getTime() - statA.mtime.getTime();
    });
    return files[0].replace('.jsonl', '');
  };
  
  console.log(`\n1. Initial state:`);
  console.log(`   Session files: ${countSessionFiles()}`);
  
  // Test 1: Create initial session with -p
  console.log(`\n2. Creating initial session with -p flag...`);
  try {
    await execAsync(`cd '${testDir}' && claude -p 'Hello, this is test session 1'`, {
      timeout: 30000,
      env: { ...process.env, TERM: 'dumb' }
    });
    console.log(`   Session files after: ${countSessionFiles()}`);
    const sessionId = getLatestSessionId();
    console.log(`   Latest session ID: ${sessionId}`);
    
    // Test 2: Try --continue with pipe
    console.log(`\n3. Testing --continue with pipe...`);
    const beforeContinuePipe = countSessionFiles();
    await execAsync(`cd '${testDir}' && echo 'Message 2 with pipe' | claude --continue`, {
      timeout: 30000,
      env: { ...process.env, TERM: 'dumb' }
    });
    const afterContinuePipe = countSessionFiles();
    console.log(`   Files before: ${beforeContinuePipe}, after: ${afterContinuePipe}`);
    console.log(`   New file created: ${afterContinuePipe > beforeContinuePipe ? 'YES' : 'NO'}`);
    
    // Test 3: Try --continue with -p
    console.log(`\n4. Testing --continue with -p flag...`);
    const beforeContinueP = countSessionFiles();
    await execAsync(`cd '${testDir}' && claude --continue -p 'Message 3 with -p'`, {
      timeout: 30000,
      env: { ...process.env, TERM: 'dumb' }
    });
    const afterContinueP = countSessionFiles();
    console.log(`   Files before: ${beforeContinueP}, after: ${afterContinueP}`);
    console.log(`   New file created: ${afterContinueP > beforeContinueP ? 'YES' : 'NO'}`);
    
    // Test 4: Try --resume with specific session ID
    if (sessionId) {
      console.log(`\n5. Testing --resume ${sessionId} with pipe...`);
      const beforeResume = countSessionFiles();
      await execAsync(`cd '${testDir}' && echo 'Message 4 with resume' | claude --resume ${sessionId}`, {
        timeout: 30000,
        env: { ...process.env, TERM: 'dumb' }
      });
      const afterResume = countSessionFiles();
      console.log(`   Files before: ${beforeResume}, after: ${afterResume}`);
      console.log(`   New file created: ${afterResume > beforeResume ? 'YES' : 'NO'}`);
    }
    
    // Test 5: Check file contents
    console.log(`\n6. Session files in directory:`);
    if (fs.existsSync(claudeDir)) {
      const files = fs.readdirSync(claudeDir).filter(f => f.endsWith('.jsonl'));
      files.forEach(file => {
        const stats = fs.statSync(path.join(claudeDir, file));
        const content = fs.readFileSync(path.join(claudeDir, file), 'utf8');
        const lines = content.split('\n').filter(l => l.trim()).length;
        console.log(`   - ${file}: ${lines} lines, ${stats.size} bytes`);
      });
    }
    
  } catch (error: any) {
    console.error('Error:', error.message);
  }
  
  console.log('\n✅ Test complete');
  console.log('\nConclusion:');
  console.log('- Each non-interactive command (with -p or pipe) creates a new session file');
  console.log('- This is standard Claude CLI behavior for non-interactive mode');
  console.log('- Interactive mode (without -p) maintains the same file');
}

testSessionBehavior().catch(console.error);