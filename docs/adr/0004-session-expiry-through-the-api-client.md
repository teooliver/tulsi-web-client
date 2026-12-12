# Sign out on a rejected access token through the API client, not OutMessages

**Superseded** by [ADR 0005](./0005-access-token-in-memory-with-refresh-cookie.md): the API client now keeps the access token and refreshes it, so update no longer compares tokens.

When the API rejects a signed-in request with a 401, the User's Session is
over and the app signs them out. The signed-in API client
(`api.authorized(token)` in `src/api/client.ts`) reports the token of every
401 response on its `rejectedTokens` stream. A root Subscription
(`src/subscription.ts`), active while the User is signed in, turns each one
into `Message.ExpiredSession { token }`, and the root update signs the User
out only when that token is the current Session's.

Submodels do not handle 401s. To them, `Unauthorized` is a failure like any
other: a form records it, a page shows its failed state. The root replaces
the whole signed-in Model in the same moment, so the User sees the sign-in
page.

The anonymous client (sign in, register) reports nothing, so a wrong
password stays an error on the sign-in form.

## Considered Options

- **Pass `ExpiredSession` up as an OutMessage from every Submodel.** What we
  did first. Foldkit OutMessages are typed per Submodel, so eight Submodels
  each declared `ExpiredSession`, four kept a copy of `handleApiError`, forms
  checked for `Unauthorized` themselves, and parents relayed it across up to
  three levels. Every new request had to remember all of that, and eight
  story suites tested the same rule.
- **Filter stale tokens inside the Subscription's Stream.** Puts the decision
  where story tests cannot reach it. The comparison lives in update instead,
  where the Model is the source of truth.

## Consequences

- A request sent with an earlier Session's token can come back with a 401
  after the User signed in again. The token in `ExpiredSession` is compared
  with the current Session's, so that late 401 is ignored.
- A restored Session is checked with `/auth/me` like any other signed-in
  request: if the API rejects its token, the same path signs the User out.
- `src/api/client.test.ts` covers what the client reports; the root
  `src/story.test.ts` covers when update signs the User out.
