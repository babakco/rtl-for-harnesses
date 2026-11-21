#!/usr/bin/env node
/**
 * Runs every freebuff harness test in order and fails on the first failure.
 * Used by the CLI (`./rtl-harness test freebuff`) so a single manifest entry can
 * cover both the direction rules and the app.asar rewriter.
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const here = import.meta.dirname
const runs = [
  [process.execPath, [path.join(here, 'rtl.test.cjs')]],
  [process.execPath, ['--test', path.join(here, 'hosted.test.mjs')]],
]

for (const [cmd, args] of runs) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', cwd: here })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
