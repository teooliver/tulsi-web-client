// Explores the running app with Bombadil (see bombadil/README.md).
//
//   node scripts/explore.mjs [extra bombadil options, e.g. --time-limit=30s]
//
// Runs Bombadil in chrome-headless-shell, which it downloads into
// .bombadil/browsers the first time. With full headless Chrome, Bombadil's
// clicks stop reaching the page partway through a run.
// The trace goes to .bombadil/trace (open it with `pnpm explore:inspect`).

import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

import {
  Browser,
  computeExecutablePath,
  detectBrowserPlatform,
  install,
  resolveBuildId,
} from '@puppeteer/browsers'

const ORIGIN = 'http://localhost:5173'
const SPEC_PATH = 'bombadil/spec.ts'
const BROWSERS_DIR = '.bombadil/browsers'
const TRACE_PATH = '.bombadil/trace'

const installHeadlessShell = async () => {
  const platform = detectBrowserPlatform()
  if (platform === undefined) {
    throw new Error('chrome-headless-shell has no build for this platform')
  }
  const browser = Browser.CHROMEHEADLESSSHELL
  const buildId = await resolveBuildId(browser, platform, 'stable')
  const options = { browser, buildId, platform, cacheDir: BROWSERS_DIR }
  await install(options)
  return computeExecutablePath(options)
}

mkdirSync('.bombadil', { recursive: true })
const chrome = await installHeadlessShell()

const extraOptions = process.argv.slice(2)
const hasTimeLimit = extraOptions.some(option =>
  option.startsWith('--time-limit'),
)

const result = spawnSync(
  'bombadil',
  [
    'browser',
    'test',
    '--chrome-variant',
    'headless-shell',
    ...(hasTimeLimit ? [] : ['--time-limit=2m']),
    '--output-path',
    TRACE_PATH,
    '--output-path-overwrite',
    ...extraOptions,
    ORIGIN,
    SPEC_PATH,
  ],
  { stdio: 'inherit', env: { ...process.env, CHROME: chrome } },
)
process.exit(result.status ?? 1)
