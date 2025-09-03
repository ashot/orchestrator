import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export type PermissionMode = 'acceptEdits' | 'bypassPermissions';

export interface ClaudeOptions {
  permissionMode?: PermissionMode;
  systemPrompt?: string;
  disallowedTools?: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}

// Minimal message shapes from Claude --output-format stream-json
type RawMessage = {
  type: string;
  session_id?: string;
  message?: {
    content?: any;
  } | string;
  subtype?: string;
  result?: string;
};

export interface ConversationResult {
  sessionId: string;
  output: string; // Assistant/result text extracted per priority
  rawOutput: string; // Full stdout from the CLI call
}

export class ClaudeRunner {
  private defaultPermission: PermissionMode;

  constructor(defaultPermission: PermissionMode = 'acceptEdits') {
    this.defaultPermission = defaultPermission;
  }

  async startNewConversation(prompt: string, options?: ClaudeOptions): Promise<ConversationResult> {
    const args = this.buildArgs({ prompt, options });
    return this.executeClaude(args, options);
  }

  async continueConversation(sessionId: string, prompt: string, options?: ClaudeOptions): Promise<ConversationResult> {
    const args = this.buildArgs({ prompt, sessionId, options });
    return this.executeClaude(args, options);
  }

  private buildArgs(params: { prompt: string; sessionId?: string; options?: ClaudeOptions }): string[] {
    const { prompt, sessionId, options } = params;
    const permission = options?.permissionMode || this.defaultPermission;

    const args: string[] = [
      '--permission-mode', permission,
      '--verbose',
      '--output-format', 'stream-json',
    ];

    if (sessionId) {
      args.push('--resume', sessionId);
    }

    args.push('-p', prompt);

    if (options?.systemPrompt) {
      args.push('--append-system-prompt', options.systemPrompt);
    }

    if (options?.disallowedTools && options.disallowedTools.length > 0) {
      args.push('--disallowedTools', options.disallowedTools.join(' '));
    }

    return args;
  }

  private async executeClaude(args: string[], options?: ClaudeOptions): Promise<ConversationResult> {
    const cmd = `claude ${args.map(escapeArg).join(' ')}`;
    let stdout: string;
    try {
      const res = await execAsync(cmd, {
        cwd: options?.cwd,
        maxBuffer: 20 * 1024 * 1024,
        timeout: 5 * 60 * 1000,
        env: {
          ...process.env,
          TERM: 'dumb',
          FORCE_COLOR: '0',
          ...(options?.env || {}),
        },
      });
      stdout = res.stdout;
    } catch (err: any) {
      const out = err?.stdout ?? '';
      const errout = err?.stderr ?? '';
      const code = err?.code;
      const killed = err?.killed;
      throw new Error(`Claude command failed (code=${code}, killed=${killed}). STDOUT: ${truncate(out)} STDERR: ${truncate(errout)}`);
    }

    const messages = parseStreamJson(stdout);
    const sessionId = extractSessionId(messages) || 'unknown';
    const output = extractBestOutput(messages) || '';

    return { sessionId, output, rawOutput: stdout };
  }
}

// Utilities
function escapeArg(s: string): string {
  // Naive shell escaping for simple cases; args are already tokenized
  if (/[^A-Za-z0-9_:\/.@+=,-]/.test(s)) {
    return `'${s.replace(/'/g, "'\\''")}'`;
  }
  return s;
}

function truncate(s: string, max = 1000): string {
  if (!s) return '';
  return s.length > max ? s.slice(0, max) + '…' : s;
}

export function parseStreamJson(output: string): RawMessage[] {
  const lines = output.split('\n').map(l => l.trim()).filter(Boolean);
  const msgs: RawMessage[] = [];
  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (obj && typeof obj === 'object') {
        msgs.push(obj as RawMessage);
      }
    } catch {
      // ignore non-JSON lines
    }
  }
  return msgs;
}

export function extractSessionId(messages: RawMessage[]): string | undefined {
  for (const m of messages) {
    if (m.session_id) return m.session_id;
  }
  return undefined;
}

export function extractBestOutput(messages: RawMessage[]): string | undefined {
  // Priority 1: ExitPlanMode tool content if present
  for (let i = messages.length - 1; i >= 0; i--) {
    const m: any = messages[i];
    if (m.type === 'assistant' && m.message && Array.isArray(m.message.content)) {
      const toolUse = m.message.content.find((c: any) => c?.type === 'tool_use' && c?.name === 'ExitPlanMode');
      if (toolUse?.input?.plan) return toolUse.input.plan as string;
    }
  }

  // Priority 2: result subtype
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.type === 'result' && typeof m.result === 'string' && m.result.length > 0) {
      return m.result;
    }
  }

  // Priority 3: assistant text content
  for (let i = messages.length - 1; i >= 0; i--) {
    const m: any = messages[i];
    if (m.type === 'assistant' && m.message) {
      const content = m.message.content;
      if (Array.isArray(content)) {
        const textItem = content.find((c: any) => c?.type === 'text' && typeof c?.text === 'string');
        if (textItem?.text) return textItem.text as string;
      } else if (typeof content === 'string') {
        return content;
      }
    }
  }
  return undefined;
}
