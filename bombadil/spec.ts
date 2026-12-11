// Bombadil specification for exploring tulsi-web in a real browser.
// See bombadil/README.md for how to run it.
//
// Bombadil loads this module, then loops: capture the page state, check every
// exported property, pick one of the exported actions at random, perform it.
// Everything exported here must be a property (a Formula) or an action
// generator.

import { always, eventually, now } from '@antithesishq/bombadil'
import { isAction, type Range } from '@antithesishq/bombadil/actions'
import {
  actions,
  extract,
  type Point,
  registerCustomAction,
  weighted,
} from '@antithesishq/bombadil/browser'
import {
  back,
  clicks,
  forward,
  inputs,
  reload,
  scroll,
} from '@antithesishq/bombadil/browser/defaults/actions'

// PROPERTIES FROM BOMBADIL

// `noHttpErrorCodes` is left out on purpose: a wrong password (401) or a
// Board that no longer exists (404) are expected answers the app handles.
export {
  noConsoleErrors,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from '@antithesishq/bombadil/browser/defaults/properties'

// EXTRACTORS
//
// An extractor runs in the browser on every captured state and returns JSON.
// Read its latest value with `.current`.

const SESSION_STORAGE_KEY = 'tulsi.session'

const isOnSignInPage = extract(
  state => state.document.querySelector('form #email') !== null,
)

/** Texts like "Loading Boards…" shown while something loads. */
const loadingTexts = extract(state =>
  Array.from(state.document.querySelectorAll('p'))
    .map(paragraph => paragraph.textContent ?? '')
    .filter(text => text.startsWith('Loading ')),
)

/** The stored access token, if the User is signed in. */
const accessToken = extract(state => {
  const stored = state.window.localStorage.getItem(SESSION_STORAGE_KEY)
  if (stored === null) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(stored)
    return typeof parsed === 'object' &&
      parsed !== null &&
      'token' in parsed &&
      typeof parsed.token === 'string'
      ? parsed.token
      : null
  } catch {
    return null
  }
})

const pageText = extract(state => state.document.body.innerText)

/**
 * Where the Foldkit devtools overlay sits on screen: the boxes of everything
 * in its shadow root. It is only there in `pnpm dev`, and it isn't part of
 * the app, so clicks on it are skipped.
 */
const devToolsBoxes = extract(state => {
  const overlay = state.document.getElementById('foldkit-devtools')
  return Array.from(overlay?.shadowRoot?.querySelectorAll('*') ?? [])
    .map(element => element.getBoundingClientRect())
    .filter(box => box.width > 0 && box.height > 0)
    .map(box => ({
      left: box.left,
      top: box.top,
      right: box.right,
      bottom: box.bottom,
    }))
})

/** A click point is a number or a `[min, max]` Range; this checks both ends. */
const toBounds = (range: Range): [number, number] =>
  typeof range === 'number' ? [range, range] : range

const isOnDevTools = (point: Point<Range>): boolean => {
  const [minX, maxX] = toBounds(point.x)
  const [minY, maxY] = toBounds(point.y)
  return devToolsBoxes.current.some(
    box =>
      maxX >= box.left &&
      minX <= box.right &&
      maxY >= box.top &&
      minY <= box.bottom,
  )
}

// TULSI PROPERTIES

/** Whatever starts loading finishes (or fails) within 5 seconds. */
export const loadingEventuallyEnds = always(
  now(() => loadingTexts.current.length > 0).implies(
    eventually(() => loadingTexts.current.length === 0).within(5, 'seconds'),
  ),
)

/** The access token is kept out of the page (it is `Redacted` in the Model). */
export const accessTokenIsNeverShown = always(() => {
  const token = accessToken.current
  return token === null || !pageText.current.includes(token)
})

// ACTIONS

// The seed User from tulsi-rust-backend (`cargo run -p seed`).
const SEED_EMAIL = 'seed@example.com'
const SEED_PASSWORD = 'password123'

const typeInto = (input: HTMLInputElement | null, value: string): void => {
  if (input === null) {
    return
  }
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * Fills in the sign-in form and submits it. A custom action because random
 * typing would almost never guess the password.
 */
const signIn = registerCustomAction(
  'signIn',
  async (document, window, email: string, password: string) => {
    typeInto(document.querySelector<HTMLInputElement>('#email'), email)
    typeInto(document.querySelector<HTMLInputElement>('#password'), password)
    // Let the app render the enabled submit button before clicking it.
    await new Promise(resolve => window.setTimeout(resolve, 100))
    document
      .querySelector<HTMLButtonElement>('form button[type="submit"]')
      ?.click()
  },
)

const appClicks = clicks.filter(
  action => !(isAction(action, 'Click') && isOnDevTools(action.Click.point)),
)

const signInAsSeedUser = actions(() =>
  isOnSignInPage.current ? [signIn(SEED_EMAIL, SEED_PASSWORD)] : [],
)

/**
 * The actions Bombadil picks from, with weights. On the sign-in page, signing
 * in as the seed User wins most of the time; random typing there still
 * exercises the sign-in errors now and then.
 */
export const explore = weighted([
  [50, signInAsSeedUser],
  [10, appClicks],
  [5, inputs],
  [2, scroll],
  [1, back],
  [1, forward],
  [1, reload],
])
