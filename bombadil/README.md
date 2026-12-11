# Exploring the app with Bombadil

[Bombadil](https://antithesishq.github.io/bombadil/) is a property-based tester
for web UIs. Our stories and scenes check the sequences we wrote down. Bombadil
instead runs the app in a real Chrome against the real API, clicking, typing,
scrolling, going back and forward and reloading at random. After every step
it checks the properties in `spec.ts` and reports any state that breaks one.

This is a spike (TUL-011 in the Tulsi Home Repo). It is not part of `pnpm
check` or CI.

## Running it

You need:

1. The backend on `:8080` with the seed User
   (`seed@example.com` / `password123`). In `tulsi-rust-backend`:

   ```bash
   docker compose up -d
   cargo run -p seed     # once; creates the seed User and some data
   ```

   Bombadil creates, edits and deletes Boards, Projects and Tasks for that User,
   so use a database you don't mind messing up.

2. The web client on `:5173`: `pnpm dev`.

Then:

```bash
pnpm explore                     # explore for 2 minutes
pnpm explore --time-limit=30s    # any extra options go to Bombadil
pnpm explore --exit-on-violation # stop at the first violation
pnpm explore:inspect             # open the trace: every state, action and screenshot
```

`pnpm explore` (`scripts/explore.mjs`) runs Bombadil in `chrome-headless-shell`,
which it downloads into `.bombadil/browsers` the first time. The trace goes to
`.bombadil/trace`.

When a property is violated, Bombadil prints which one, when and the value
that broke it. It also prints a `--reproduce` command that replays the same
run from the trace.

## How `spec.ts` works

A spec is a TypeScript module. Everything it exports is either a property or
an action generator.

- **Extractors** (`extract(state => ...)`) run in the browser on every state
  and return JSON, such as the texts of "Loading …" lines or the stored access
  token. Read the latest value with `.current`.
- **Properties** are temporal-logic formulas over extractors:
  - `always(p)`: `p` holds in every state.
  - `eventually(p).within(5, 'seconds')`: `p` holds within 5 seconds.
  - `now(p).implies(q)`: if `p` holds now, `q` must hold too.
  - `next(p)`: `p` holds in the next state.
- **Action generators** list the actions possible in the current state.
  `weighted` picks one of them at random, by weight. Bombadil's defaults
  (`clicks`, `inputs`, `scroll`, `back`, `forward`, `reload`) find what's on the
  page by themselves.
- **Custom actions** (`registerCustomAction`) run a script in the page.
  `signIn` uses one to fill in the sign-in form as the seed User, because
  random typing would almost never guess the password.

The properties we check:

| Property                                                                  | Meaning                                            |
| ------------------------------------------------------------------------- | -------------------------------------------------- |
| `noUncaughtExceptions`, `noUnhandledPromiseRejections`, `noConsoleErrors` | Bombadil's defaults.                               |
| `loadingEventuallyEnds`                                                   | A "Loading …" line goes away within 5 seconds.     |
| `accessTokenIsNeverShown`                                                 | The stored access token never appears in the page. |

We leave out the default `noHttpErrorCodes`. A wrong password (401) or a Board
that was deleted (404) are expected answers that the app handles.

The `explore` action skips clicks on the Foldkit devtools overlay, because it
isn't part of the app.

## Why chrome-headless-shell

With full Chrome in headless mode (Bombadil's default), Bombadil 0.8.1 stopped
delivering mouse input to the page after a few to a few dozen actions. It kept
"clicking" Home, Boards and Sign out, but nothing happened, so most of a run
explored very little. Only about a third of nav clicks reached their page.
This was not the app freezing:

- Checked from inside the run, no `pointerdown`, `mousedown` or `click` event
  reached the document, and the DOM wasn't changing.
- Nothing covered the page: no `inert`, no `pointer-events: none`, no open
  `<dialog>`, and `elementFromPoint` found the clicked element.
- Back, forward, reload and typed text still worked, and the same flows done
  directly in Chrome worked.

With `--chrome-variant headless-shell`, every nav click reached its page. It
may be worth reporting upstream with a trace.
