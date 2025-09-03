import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const cmd = process.argv.slice(2).join(' ') || 'echo hello-from-bash'
try {
  const { stdout, stderr } = await execFileAsync('/bin/bash', ['-lc', cmd], { env: { ...process.env, TERM: 'dumb', FORCE_COLOR: '0' } })
  if (stdout) process.stdout.write(stdout)
  if (stderr) process.stderr.write(stderr)
} catch (e) {
  console.error(e.message || e)
  process.exit(1)
}

