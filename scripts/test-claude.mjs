import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const CLAUDE_BIN = process.env.CLAUDE_BIN || '/Users/ashot/.bun/bin/claude'
const PATH = `${process.env.PATH || ''}:/Users/ashot/.bun/bin`

function section(title) {
  console.log(`\n=== ${title} ===`)
}

function trunc(s, n = 800) {
  if (!s) return ''
  return s.length > n ? s.slice(0, n) + '\n…[truncated]…' : s
}

async function runClaude(args, timeoutMs = 20000) {
  console.log(`[RUN] ${CLAUDE_BIN} ${args.join(' ')}`)
  const { stdout, stderr } = await execFileAsync(CLAUDE_BIN, args, {
    timeout: timeoutMs,
    maxBuffer: 20 * 1024 * 1024,
    env: {
      ...process.env,
      TERM: 'dumb',
      FORCE_COLOR: '0',
      PATH,
    },
  })
  if (stderr?.trim()) console.error('[stderr]\n' + trunc(stderr))
  if (stdout?.trim()) console.log('[stdout]\n' + trunc(stdout))
}

;(async () => {
  try {
    section('claude --version')
    await runClaude(['--version'], 5000)

    section('claude -p basic (10s timeout)')
    await runClaude(['-p', 'Say hello briefly.'], 10000)

    section('claude -p stream-json + verbose (20s timeout)')
    await runClaude(['--permission-mode', 'acceptEdits', '--verbose', '--output-format', 'stream-json', '-p', 'Say hello in one short line.'], 20000)
  } catch (e) {
    console.error('ERROR:', e?.message || e)
    process.exitCode = 1
  }
})()

