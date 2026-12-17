import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, renameSync, cpSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const clientRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const folders = { dev: 'DEV-client-v1', staging: 'STAGING-client-v1', prod: 'PROD-client-v1' }

function runBuild({ cwd, env }) {
  if (!process.env.npm_execpath) throw new Error('Run this command through npm run build:dev, build:staging or build:prod.')
  const result = spawnSync(process.execPath, [process.env.npm_execpath, 'run', 'build', '--', '--mode', 'production'], {
    cwd, env, stdio: 'inherit', shell: false,
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Build failed (${result.status ?? result.signal}); copy skipped.`)
}

function contains(parent, child) {
  const path = relative(parent, child)
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`))
}

const publicFiles = new Set(['version.json', 'favicon.svg', 'favicon-dark.svg', 'favicon-light.svg', 'vite.svg'])
const builtAsset = /^assets\/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.(?:js|css|svg|png)$/

function validateTree(directory, accept, root = directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    const stat = lstatSync(path)
    if (stat.isSymbolicLink()) throw new Error(`Build output contains a symbolic link: ${path}`)
    if (stat.isDirectory()) validateTree(path, accept, root)
    else if (!stat.isFile()) throw new Error(`Unsupported build output: ${path}`)
    else if (accept && !accept(relative(root, path).split(sep).join('/'))) {
      throw new Error(`Unexpected production file: ${path}`)
    }
  }
}

function checkProductionInputs(root) {
  // The version generator writes into public before Vite clears dist.
  const entries = readdirSync(root)
  for (const name of ['public', 'dist']) {
    if (!entries.includes(name)) continue
    const path = join(root, name)
    if (!lstatSync(path).isDirectory() || realpathSync(path) !== path) {
      throw new Error(`Redirected production directory: ${path}`)
    }
    validateTree(path, name === 'public' ? file => publicFiles.has(file) : undefined)
  }
}

function verifyProductionCopy(source, stage) {
  const manifest = JSON.parse(readFileSync(join(source, '.vite', 'manifest.json'), 'utf8'))
  const entry = manifest['index.html']
  const html = readFileSync(join(stage, 'index.html'), 'utf8')
  const files = new Set()
  for (const chunk of Object.values(manifest)) {
    for (const dependency of [...(chunk.imports || []), ...(chunk.dynamicImports || [])]) {
      if (!Object.hasOwn(manifest, dependency)) throw new Error('Missing manifest dependency: ' + dependency)
    }
    for (const file of [chunk.file, ...(chunk.css || []), ...(chunk.assets || [])]) {
      if (!builtAsset.test(file)) throw new Error('Unexpected manifest file: ' + file)
      files.add(file)
    }
  }
  let foundEntry = false
  for (const [, tag, url] of html.matchAll(/<(script|link|img)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/gi)) {
    if (/^(?:https?:|data:|\/\/)/i.test(url)) continue
    const file = url.split(/[?#]/)[0].replace(/^\.?\//, '')
    if (!files.has(file) && !publicFiles.has(file)) throw new Error('Unknown entry reference: ' + file)
    if (tag === 'script' && file === entry?.file && file.endsWith('.js')) foundEntry = true
    files.add(file)
  }
  if (!entry?.isEntry || !foundEntry) throw new Error('Missing production entry script')
  for (const file of ['index.html', ...publicFiles]) {
    if (existsSync(join(source, file))) files.add(file)
  }
  validateTree(stage, file => files.has(file))
  for (const file of files) {
    const bytes = readFileSync(join(stage, file))
    if (!bytes.length || !bytes.equals(readFileSync(join(source, file)))) throw new Error('Incomplete copy: ' + file)
  }
}

function publishProduction(source, destination, move) {
  const work = mkdtempSync(join(dirname(destination), '.release-'))
  const stage = join(work, 'next')
  const backup = join(work, 'previous')
  try {
    cpSync(source, stage, {
      recursive: true,
      filter: path => !lstatSync(path).isDirectory() || path === source || path === join(source, 'assets'),
    })
    verifyProductionCopy(source, stage)
    const rules = join(destination, '.htaccess')
    if (existsSync(rules)) cpSync(rules, join(stage, '.htaccess'))
    renameSync(destination, backup)
    try {
      move(stage, destination)
    } catch (error) {
      renameSync(backup, destination)
      throw error
    }
    rmSync(backup, { recursive: true })
  } finally {
    // Preserve the previous copy for recovery if even the rollback rename failed.
    if (!existsSync(backup)) rmSync(work, { recursive: true, force: true })
  }
}

export function buildRelease({ environment, rootDir = clientRoot, releaseRoot = process.env.STORYLINE_RELEASE_ROOT, build = runBuild, move = renameSync }) {
  if (!Object.hasOwn(folders, environment)) throw new Error('Expected environment: dev, staging or prod.')
  if (!releaseRoot || !isAbsolute(releaseRoot) || resolve(releaseRoot) === dirname(resolve(releaseRoot)) ||
      (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(releaseRoot))) {
    throw new Error('Set STORYLINE_RELEASE_ROOT to the absolute local parent of the release folders.')
  }
  const releasePath = realpathSync(releaseRoot)
  if (releasePath !== resolve(releaseRoot)) throw new Error('Redirected release root is not allowed.')
  const destination = realpathSync(join(releaseRoot, folders[environment]))
  if (dirname(destination) !== releasePath || basename(destination) !== folders[environment] || !lstatSync(destination).isDirectory()) {
    throw new Error('Release destination must be a direct directory inside the release root.')
  }
  const root = realpathSync(rootDir)
  if (contains(root, destination) || contains(destination, root)) throw new Error('Release destination overlaps the client source.')

  const production = environment === 'prod'
  if (production) checkProductionInputs(root)
  console.log(`[release] Building ${environment}; destination: ${destination}`)
  const env = { ...process.env, BUILD_ENV: environment }
  if (production) env.NODE_ENV = 'production'
  build({ cwd: root, env })

  const source = realpathSync(join(root, 'dist'))
  if (source !== join(root, 'dist')) throw new Error('Build output must not redirect outside dist.')
  if (!lstatSync(join(source, 'index.html')).isFile() || !lstatSync(join(source, 'assets')).isDirectory()) {
    throw new Error('Incomplete build output; copy skipped.')
  }
  validateTree(source, production
    ? file => publicFiles.has(file) || file === 'index.html' || file === '.vite/manifest.json' || builtAsset.test(file)
    : undefined)
  const version = JSON.parse(readFileSync(join(source, 'version.json'), 'utf8'))
  if (version.environment !== environment) throw new Error('Build environment does not match release; copy skipped.')
  // Recheck the exact destination after the build and before deleting anything.
  if (realpathSync(join(releaseRoot, folders[environment])) !== destination) throw new Error('Release destination changed during build.')
  if (production) {
    for (const entry of readdirSync(destination)) {
      if (entry.startsWith('.') && (entry !== '.htaccess' || !lstatSync(join(destination, entry)).isFile())) {
        throw new Error(`Unexpected retained production entry: ${entry}`)
      }
    }
    publishProduction(source, destination, move)
    return destination
  }
  for (const entry of readdirSync(destination)) {
    // Match the legacy shell glob: retain root dotfiles such as the hosting .htaccess.
    if (!entry.startsWith('.')) rmSync(join(destination, entry), { recursive: true, force: true })
  }
  cpSync(source, destination, { recursive: true })
  console.log(`[info] Build succeeded; ${environment} copy complete: ${destination}`)
  return destination
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: npm run build:dev (or build:staging / build:prod)')
    buildRelease({ environment: process.argv[2] })
  } catch (error) {
    console.error(`[error] ${error.message}`)
    process.exitCode = 1
  }
}
