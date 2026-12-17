import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = process.cwd()
const packageJsonPath = resolve(rootDir, 'package.json')

function runGit(command, fallback = 'unknown') {
  try {
    return execSync(command, { cwd: rootDir, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim() || fallback
  } catch {
    return fallback
  }
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function getBuildNumber(date) {
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
  ].join('') + '.' + [
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join('')
}

export function generateVersion() {
  const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8'))
  const now = new Date()
  const buildNumber = getBuildNumber(now)
  const commit = runGit('git rev-parse --short HEAD')
  const version = pkg.version || '0.0.0'
  return {
    version, buildNumber, commit, branch: runGit('git rev-parse --abbrev-ref HEAD'),
    environment: (process.env.BUILD_ENV || 'local').toLowerCase(),
    builtAt: now.toISOString(),
    fullVersion: version + '+' + buildNumber + '.' + commit,
  }
}
