# Keep the access token in the API client's memory and refresh it there

Supersedes [ADR 0004](./0004-session-expiry-through-the-api-client.md).

The API issues access tokens that expire after 15 minutes, and a refresh
token, in an httpOnly `refresh_token` cookie, that lasts 30 days and is
replaced on every refresh. The web client keeps the access token only in
memory, inside the API client (`makeApiClient` in `src/api/client.ts`), and
never in the Model or in localStorage. Page loads start a Session by calling
`/auth/refresh`, which needs only the cookie.

The client adds the `Bearer` header to every authorized request. When a
request gets a 401, the client refreshes the token and retries the request
once, so a User who keeps using Tulsi is never logged out. Pages and update
functions never see this: Commands just yield `authorizedApi`.

## Decisions

- **The token lives in a `Ref` in the client, not in the Model.** In memory,
  a cross-site scripting bug can still make requests while the tab is open,
  but it can't take a credential away: the only lasting one is the cookie,
  which scripts can't read. With the token outside the Model, a refreshed
  token never has to find its way back into the Model, and no Command or
  update function takes a token argument.
- **One refresh at a time.** A semaphore guards the refresh. Each refresh
  token works only once, and the API revokes all of a User's refresh tokens
  when one is reused, so parallel refreshes would log the User out. A request
  that got a 401 checks, once it holds the semaphore, whether the token has
  changed since it was sent: if so, another request already refreshed and it
  retries with the new token.
- **The client decides when a Session ends.** A refresh rejected with a 401,
  or a retried request that still gets a 401, ends the Session: the client
  forgets the token and reports it on `endedSessions`. A root Subscription
  turns that into `ExpiredSession`, and the root update shows the Log in page.
  A refresh that fails for another reason (network, 5xx) fails the request
  with that error and keeps the Session.
- **A page load shows a loading state until `/auth/refresh` answers.** The
  Model's `Restoring { route }` state keeps the route the User asked for, so
  the Log in page never flashes for a User who is still logged in.
- **Every request uses `credentials: 'include'`.** The browser only stores
  and sends a cross-origin cookie with it. The cookie's `Path=/auth` still
  keeps it off every other request. It is set on Effect's
  `FetchHttpClient.RequestInit`, which Foldkit's `Http.layer` reads on every
  request.

## Considered Options

- **Keep the token in the Model, as ADR 0004 did.** A refreshed token would
  have to travel back from the client into the Model, and every Command would
  keep its `token` argument. The Model only needs to know who is logged in.
- **Keep the token in localStorage.** Survives a reload without a refresh
  call, but any script on the page can read it and use it elsewhere.
- **Compare the rejected token with the current Session's in update**, as
  ADR 0004 did, to ignore a late 401 from an earlier Session. The client now
  makes that check itself: it ends a Session only if the rejected token is
  still the current one.

## Consequences

- Every page load makes one `/auth/refresh` call before showing the app.
- The refresh cookie is `SameSite=Strict`, so the web client and the API must
  be on the same site. `localhost:5173` and `localhost:8080` are. In
  production both must be served from subdomains of one domain we own: the
  default `*.pages.dev` and `*.up.railway.app` hosts are on the Public Suffix
  List, so the browser would never send the cookie and every page load would
  end on the Log in page.
- Each tab keeps its own access token and refreshes on load. Two tabs
  refreshing at the same moment send the same refresh token, and the second
  counts as reuse, which logs the User out everywhere. A Web Locks API lock
  around the refresh, with the winning tab sharing its token over a
  `BroadcastChannel`, would fix this. Deferred (see TUL-004).
- `src/api/client.test.ts` covers refreshing, retrying and ending a Session;
  the root `src/story.test.ts` covers page load, Log out and an ended
  Session.
