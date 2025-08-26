#!/usr/bin/env bun

import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

async function testClaudeCLI() {
  console.log('Testing Claude CLI integration with Bun...\n');
  
  // Test 1: Check if claude CLI is available
  console.log('1. Checking Claude CLI availability...');
  try {
    const { stdout } = await execAsync('which claude');
    console.log('✅ Claude CLI found at:', stdout.trim());
  } catch (error) {
    console.log('❌ Claude CLI not found. Please install it first.');
    return;
  }
  
  // Test 2: Try to list recent sessions
  console.log('\n2. Listing recent sessions...');
  try {
    const { stdout } = await execAsync('claude --resume 2>&1 | head -20');
    console.log('Recent sessions:');
    console.log(stdout);
  } catch (error: any) {
    console.log('Could not list sessions:', error.message);
  }
  
  // Test 3: Test print mode prompt (will create a new session)
  console.log('\n3. Testing print mode (-p flag)...');
  const testPrompt = 'What is 2+2? Just give me the number.';
  
  try {
    console.log('Sending prompt:', testPrompt);
    const { stdout, stderr } = await execAsync(
      `claude -p "${testPrompt}" 2>&1`,
      { 
        maxBuffer: 10 * 1024 * 1024,
        timeout: 30000,
        env: { ...process.env, TERM: 'dumb' }
      }
    );
    
    if (stderr && !stderr.includes('Warning')) {
      console.log('Stderr:', stderr);
    }
    
    console.log('Response:', stdout.substring(0, 500));
  } catch (error: any) {
    console.log('❌ Failed to send prompt:', error.message);
  }
  
  // Test 4: Test continue with most recent session
  console.log('\n4. Testing --continue with -p flag...');
  const continuePrompt = 'What about 3+3?';
  
  try {
    console.log('Continuing session with:', continuePrompt);
    const { stdout } = await execAsync(
      `claude --continue -p "${continuePrompt}" 2>&1`,
      { 
        maxBuffer: 10 * 1024 * 1024,
        timeout: 30000,
        env: { ...process.env, TERM: 'dumb' }
      }
    );
    
    console.log('Response:', stdout.substring(0, 500));
  } catch (error: any) {
    console.log('❌ Failed to continue session:', error.message);
  }
  
  console.log('\n✅ Testing complete!');
  console.log('\nNote: The server API uses similar commands to communicate with Claude.');
  console.log('Check the server logs when sending prompts from the web interface.');
  console.log('\nTo start the server, run: bun run server');
  console.log('For development with auto-reload: bun run server:dev');
}

testClaudeCLI().catch(console.error);