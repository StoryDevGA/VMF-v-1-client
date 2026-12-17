import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildRelease } from './build-release.mjs'

function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), 'release copy '))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const rootDir = join(base, 'client source')
  const releaseRoot = join(base, 'release root')
  const destination = join(releaseRoot, 'DEV-client-v1')
  mkdirSync(join(rootDir, 'dist', 'assets'), { recursive: true })
  mkdirSync(destination, { recursive: true })
  writeFileSync(join(destination, '.htaccess'), 'existing hosting rules')
  writeFileSync(join(destination, 'old.js'), 'old release')
  const build = ({ env }) => {
    writeFileSync(join(rootDir, 'dist', 'index.html'), '<script src="assets/app.js"></script>')
    writeFileSync(join(rootDir, 'dist', 'assets', 'app.js'), 'new build')
    writeFileSync(join(rootDir, 'dist', 'version.json'), JSON.stringify({ environment: env.BUILD_ENV }))
  }
  return { rootDir, releaseRoot, destination, build }
}

function productionFixture(t) {
  const f = fixture(t)
  const destination = join(f.releaseRoot, 'PROD-client-v1')
  const dist = join(f.rootDir, 'dist')
  mkdirSync(destination)
  mkdirSync(join(f.rootDir, 'public'))
  writeFileSync(join(destination, '.htaccess'), 'hosting rules')
  writeFileSync(join(destination, 'old.js'), 'previous')
  const build = () => {
    mkdirSync(join(dist, '.vite'), { recursive: true })
    writeFileSync(join(dist, '.vite', 'manifest.json'), JSON.stringify({
      'index.html': { isEntry: true, file: 'assets/app-Ab12_3-x.js' },
    }))
    writeFileSync(join(dist, 'version.json'), JSON.stringify({ environment: 'prod' }))
    writeFileSync(join(dist, 'index.html'), '<script src="assets/app-Ab12_3-x.js"></script>')
    writeFileSync(join(dist, 'assets', 'app-Ab12_3-x.js'), 'bundle')
  }
  return { ...f, destination, dist, build, environment: 'prod' }
}

test('production accepts generated files and skips empty QA folders', t => {
  const f = productionFixture(t)
  mkdirSync(join(f.dist, 'qa'))
  buildRelease(f)
  assert.equal(existsSync(join(f.destination, 'qa')), false)
  assert.equal(existsSync(join(f.destination, '.vite')), false)
  assert.equal(readFileSync(join(f.destination, '.htaccess'), 'utf8'), 'hosting rules')
  assert.equal(readFileSync(join(f.destination, 'assets', 'app-Ab12_3-x.js'), 'utf8'), 'bundle')
})

for (const name of ['.env', '.htaccess', 'check.jsx', 'server.cjs', 'assets/run.log', 'assets/probe.js', 'assets/bundle.js.map', 'assets/.tmp-Ab12_3-x.js', 'assets/qa/temp-Ab12_3-x.js']) {
  test('production rejects ' + name + ' before replacing existing files', t => {
    const f = productionFixture(t)
    mkdirSync(join(f.dist, 'assets', 'qa'))
    writeFileSync(join(f.dist, name), 'unexpected')
    assert.throws(() => buildRelease(f), /Unexpected production file/)
    assert.equal(readFileSync(join(f.destination, 'old.js'), 'utf8'), 'previous')
  })
}

test('production rejects a public file even if its name resembles a generated asset', t => {
  const f = productionFixture(t)
  mkdirSync(join(f.rootDir, 'public', 'assets'))
  writeFileSync(join(f.rootDir, 'public', 'assets', 'probe-Ab12_3-x.js'), 'unexpected')
  assert.throws(() => buildRelease({ ...f, build: () => assert.fail('must not build') }), /Unexpected production file/)
})

for (const name of ['public', 'dist']) {
  test('production checks ' + name + ' before build', t => {
    const f = productionFixture(t)
    const path = join(f.rootDir, name)
    rmSync(path, { recursive: true })
    symlinkSync(f.destination, path, 'junction')
    assert.throws(() => buildRelease({ ...f, build: () => assert.fail('must not build') }), /Redirected production directory/)
  })
}

test('production stops on unknown retained files or non-file hosting rules', t => {
  const f = productionFixture(t)
  const hidden = join(f.destination, '.scratch')
  writeFileSync(hidden, 'keep')
  assert.throws(() => buildRelease(f), /Unexpected retained production entry/)
  unlinkSync(hidden)
  unlinkSync(join(f.destination, '.htaccess'))
  mkdirSync(join(f.destination, '.htaccess'))
  assert.throws(() => buildRelease(f), /Unexpected retained production entry/)
  assert.equal(readFileSync(join(f.destination, 'old.js'), 'utf8'), 'previous')
})

test('copies fresh output with spaces in paths, removes stale assets and preserves hosting rules', t => {
  const f = fixture(t)
  buildRelease({ ...f, environment: 'dev', build: options => {
    assert.equal(options.cwd, f.rootDir)
    assert.equal(options.env.BUILD_ENV, 'dev')
    f.build(options)
  } })
  assert.equal(existsSync(join(f.destination, 'old.js')), false)
  assert.equal(readFileSync(join(f.destination, '.htaccess'), 'utf8'), 'existing hosting rules')
  for (const file of ['index.html', 'version.json', 'assets/app.js']) {
    const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex')
    assert.equal(hash(join(f.destination, file)), hash(join(f.rootDir, 'dist', file)))
  }
})

test('build failure leaves release untouched', t => {
  const f = fixture(t)
  assert.throws(() => buildRelease({ ...f, environment: 'dev', build: () => { throw new Error('build failed') } }), /build failed/)
  assert.equal(readFileSync(join(f.destination, 'old.js'), 'utf8'), 'old release')
})

test('missing destination and unknown environment fail before building', t => {
  const f = fixture(t)
  const build = () => assert.fail('must not build')
  assert.throws(() => buildRelease({ ...f, environment: 'staging', build }), /ENOENT/)
  assert.throws(() => buildRelease({ ...f, environment: '../dev', build }), /Expected environment/)
})

test('incomplete or wrong-environment output leaves release untouched', t => {
  const f = fixture(t)
  assert.throws(() => buildRelease({ ...f, environment: 'dev', build: () => {} }), /ENOENT/)
  f.build({ env: { BUILD_ENV: 'local' } })
  assert.throws(() => buildRelease({ ...f, environment: 'dev', build: () => {} }), /environment does not match/)
  assert.equal(readFileSync(join(f.destination, 'old.js'), 'utf8'), 'old release')
})

test('overlapping source and release destination are rejected before building', t => {
  const f = fixture(t)
  assert.throws(() => buildRelease({ ...f, rootDir: f.releaseRoot, environment: 'dev', build: () => assert.fail('must not build') }), /overlaps/)
  assert.equal(readFileSync(join(f.destination, 'old.js'), 'utf8'), 'old release')
})

test('redirected destination and symbolic links in output cannot affect other folders', t => {
  const f = fixture(t)
  f.build({ env: { BUILD_ENV: 'dev' } })
  symlinkSync(f.destination, join(f.rootDir, 'dist', 'assets', 'outside'), 'junction')
  assert.throws(() => buildRelease({ ...f, environment: 'dev', build: () => {} }), /symbolic link/)
  assert.equal(readFileSync(join(f.destination, 'old.js'), 'utf8'), 'old release')
  unlinkSync(join(f.rootDir, 'dist', 'assets', 'outside'))
  rmSync(f.destination, { recursive: true })
  const other = join(f.releaseRoot, 'other')
  mkdirSync(other)
  writeFileSync(join(other, 'keep.txt'), 'untouched')
  symlinkSync(other, f.destination, 'junction')
  assert.throws(() => buildRelease({ ...f, environment: 'dev', build: () => assert.fail('must not build') }), /direct directory/)
  assert.equal(readFileSync(join(other, 'keep.txt'), 'utf8'), 'untouched')
})

for (const failure of ['entry', 'chunk', 'switch', 'empty', 'extra']) {
  test('keeps prior production copy after failure in ' + failure, t => {
    const f = productionFixture(t)
    const build = () => {
      f.build()
      const entry = join(f.dist, 'assets', 'app-Ab12_3-x.js')
      if (failure === 'entry') unlinkSync(entry)
      if (failure === 'empty') writeFileSync(entry, '')
      if (failure === 'extra') writeFileSync(join(f.dist, 'assets', 'extra-12345678.js'), 'probe')
      if (failure === 'chunk') writeFileSync(join(f.dist, '.vite', 'manifest.json'), JSON.stringify({
        'index.html': { isEntry: true, file: 'assets/app-Ab12_3-x.js', dynamicImports: ['lazy'] },
        lazy: { file: 'assets/lazy-12345678.js' },
      }))
    }
    const move = failure === 'switch' ? () => { throw new Error('interrupted switch') } : undefined
    assert.throws(() => buildRelease({ ...f, build, move }), failure === 'switch' ? /interrupted switch/ : /ENOENT|Incomplete copy|Unexpected production file/)
    assert.equal(readFileSync(join(f.destination, 'old.js'), 'utf8'), 'previous')
    assert.equal(readFileSync(join(f.destination, '.htaccess'), 'utf8'), 'hosting rules')
  })
}

test('rejects blank or relative release roots before building', t => {
  const f = productionFixture(t)
  for (const releaseRoot of ['', '../release']) {
    assert.throws(() => buildRelease({ ...f, releaseRoot, build: () => assert.fail('must not build') }), /STORYLINE_RELEASE_ROOT/)
  }
  assert.equal(readFileSync(join(f.destination, 'old.js'), 'utf8'), 'previous')
})

test('production removes Runtime Control fixtures even with mock opt-in', async () => {
  const { build } = await import('vite')
  const result = await build({
    mode: 'production',
    logLevel: 'error',
    define: { 'import.meta.env.VITE_RUNTIME_CONTROL_ALLOW_MOCK': JSON.stringify('true') },
    build: { write: false },
  })
  const outputs = [result].flat().flatMap(bundle => bundle.output)
  const chunks = outputs.filter(file => file.type === 'chunk')
  const metadata = JSON.parse(outputs.find(file => file.fileName === 'version.json').source)
  assert.ok(metadata.builtAt && metadata.environment && metadata.version)
  assert.ok(chunks.some(file => file.code.includes(metadata.builtAt)), 'Bundle must identify its own build')
  assert.ok(chunks.some(file => Object.keys(file.modules).some(id => id.endsWith('/runtimeControlApi.js'))))
  const markers = [
    '__RUNTIME_CONTROL_API_MOCK__', 'ui-contract-vmf-ui-contract-v1', 'path-vmf-id',
    'pkg-vmf-231', 'policy-vmf-publish', 'agent-validator', 'skill-snapshot',
    'framework-vmf', 'validation-required-sections-check', '2026-04-29T07:45:00.000Z',
  ]
  for (const chunk of chunks) {
    for (const marker of markers) {
      assert.ok(!chunk.code.includes(marker), 'Unexpected mock marker in ' + chunk.fileName + ': ' + marker)
    }
  }
})

test('a development parent cannot produce a production-labelled mock build', async t => {
  const f = productionFixture(t)
  const previous = { NODE_ENV: process.env.NODE_ENV, BUILD_ENV: process.env.BUILD_ENV }
  try {
    process.env.NODE_ENV = 'development'
    process.env.BUILD_ENV = 'prod'
    buildRelease({ ...f, build: ({ env }) => {
      assert.equal(env.NODE_ENV, 'production')
      f.build()
    } })
    const { resolveConfig } = await import('vite')
    await assert.rejects(resolveConfig({ mode: 'production' }, 'build'), /require production mode/)
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('the retired copy command has no executable build or copy path', () => {
  const script = readFileSync(new URL('../copy_paste.sh', import.meta.url), 'utf8')
  assert.match(script.trim(), /^#!\/usr\/bin\/env bash\r?\necho '[^'\r\n]*STORYLINE_RELEASE_ROOT[^'\r\n]*' >&2\r?\nexit 1$/)
})
