import { Context, Effect, Fiber, Option, Stream } from 'effect'
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  type HttpClientRequest,
  HttpClientResponse,
} from 'effect/http'
import { describe, expect, test } from 'vitest'

import {
  type ApiClient,
  ApiError,
  catchApiError,
  makeApiClient,
  toApiError,
} from './client'

const BASE_URL = 'http://api.test'

type Sent = Readonly<{ path: string; authorization: string | undefined }>
type Reply = Readonly<{ status: number; body?: unknown }>

const json = (request: HttpClientRequest.HttpClientRequest, reply: Reply) =>
  HttpClientResponse.fromWeb(
    request,
    new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'content-type': 'application/json' },
    }),
  )

/** An Api whose server answers with `reply`, and which records every request
 * it receives. */
const fakeServer = (reply: (sent: Sent) => Reply | Effect.Effect<Reply>) => {
  const sent: Array<Sent> = []
  const httpClient = HttpClient.make(request => {
    const entry = {
      path: request.url.replace(BASE_URL, ''),
      authorization: request.headers['authorization'],
    }
    sent.push(entry)
    const answer = reply(entry)
    return Effect.map(
      Effect.isEffect(answer) ? answer : Effect.succeed(answer),
      reply => json(request, reply),
    )
  })
  return { api: Effect.runSync(makeApiClient(httpClient, BASE_URL)), sent }
}

const respondWith = (status: number, body?: unknown) =>
  fakeServer(() => ({ status, body })).api

const user = {
  id: '6f1c3c1e-2f7a-4d55-9a53-0b4c8c3f2a10',
  name: 'Ada',
  email: 'ada@example.com',
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
}

const logIn = { email: 'ada@example.com', password: 'secret' }

const failureOf = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.runPromise(
    effect.pipe(
      Effect.flatMap(() => Effect.die('expected the request to fail')),
      Effect.catch(toApiError),
    ),
  )

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect)

const pathsOf = (sent: ReadonlyArray<Sent>) => sent.map(({ path }) => path)

/** A server where Log in issues `first`, a refresh issues `second`, and
 * `/tasks` accepts only the tokens in `accepted`. */
const refreshingServer = (
  accepted: ReadonlyArray<string>,
  refresh: Reply = { status: 200, body: { token: 'second', user } },
) =>
  fakeServer(({ path, authorization }) => {
    if (path === '/auth/login') {
      return { status: 200, body: { token: 'first', user } }
    }
    if (path === '/auth/refresh') {
      return Effect.as(Effect.sleep('5 millis'), refresh)
    }
    if (path === '/auth/logout') {
      return { status: 204 }
    }
    return accepted.some(token => authorization === `Bearer ${token}`)
      ? { status: 200, body: [] }
      : { status: 401, body: { error: 'Invalid or expired token' } }
  })

/** Waits briefly for an ended Session, longer than any fake response takes. */
const ENDED_WAIT = '50 millis'

/** Whether the client reported an ended Session while `call` ran. */
const endsSession = <A, E>(api: ApiClient, call: Effect.Effect<A, E>) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const endedSession = yield* api.endedSessions.pipe(
          Stream.runHead,
          Effect.timeoutOption(ENDED_WAIT),
          Effect.map(Option.flatten),
          Effect.forkScoped,
        )
        yield* Effect.yieldNow
        yield* Effect.ignore(call)
        return Option.isSome(yield* Fiber.join(endedSession))
      }),
    ),
  )

describe('makeApiClient', () => {
  test('prefixes the base URL and returns the User from Log in', async () => {
    const { api, sent } = refreshingServer(['first'])

    const loggedIn = await run(api.logIn(logIn))

    expect(loggedIn.email).toBe('ada@example.com')
    expect(sent).toEqual([{ path: '/auth/login', authorization: undefined }])
  })

  test('authorized requests carry the token from Log in', async () => {
    const { api, sent } = refreshingServer(['first'])

    await run(
      Effect.andThen(api.logIn(logIn), api.authorized.listTasks(undefined)),
    )

    expect(sent[1]).toEqual({ path: '/tasks', authorization: 'Bearer first' })
  })

  test('authorized requests carry the token from Register', async () => {
    const { api, sent } = fakeServer(({ path }) =>
      path === '/auth/register'
        ? { status: 201, body: { token: 'first', user } }
        : { status: 200, body: [] },
    )

    await run(
      Effect.andThen(
        api.register({ name: 'Ada', ...logIn }),
        api.authorized.listTasks(undefined),
      ),
    )

    expect(sent[1]?.authorization).toBe('Bearer first')
  })

  test('every request lets the browser send the refresh cookie', async () => {
    const requestInits: Array<RequestInit | undefined> = []
    const httpClient = HttpClient.make((request, _url, _signal, fiber) => {
      requestInits.push(
        Context.getOrUndefined(fiber.context, FetchHttpClient.RequestInit),
      )
      return Effect.succeed(json(request, { status: 200, body: [] }))
    })
    const api = Effect.runSync(makeApiClient(httpClient, BASE_URL))

    await run(Effect.ignore(api.authorized.listTasks(undefined)))

    expect(requestInits).toEqual([{ credentials: 'include' }])
  })
})

describe('refreshing the access token', () => {
  test('a 401 refreshes the token and retries the request with it', async () => {
    const { api, sent } = refreshingServer(['second'])
    await run(api.logIn(logIn))

    const ended = await endsSession(api, api.authorized.listTasks(undefined))

    expect(ended).toBe(false)
    expect(sent.slice(1)).toEqual([
      { path: '/tasks', authorization: 'Bearer first' },
      { path: '/auth/refresh', authorization: undefined },
      { path: '/tasks', authorization: 'Bearer second' },
    ])
  })

  test('later requests use the refreshed token', async () => {
    const { api, sent } = refreshingServer(['second'])
    await run(api.logIn(logIn))
    await run(api.authorized.listTasks(undefined))

    await run(api.authorized.listTasks(undefined))

    expect(sent.at(-1)?.authorization).toBe('Bearer second')
  })

  test('a rejected refresh ends the Session and fails the request', async () => {
    const { api, sent } = refreshingServer([], { status: 401 })
    await run(api.logIn(logIn))

    const ended = await endsSession(api, api.authorized.listTasks(undefined))

    expect(ended).toBe(true)
    expect(await failureOf(api.authorized.listTasks(undefined))).toEqual(
      ApiError.Unauthorized(),
    )
    expect(sent.at(-1)).toEqual({ path: '/tasks', authorization: undefined })
  })

  test('a retried request that still gets a 401 ends the Session without another refresh', async () => {
    const { api, sent } = refreshingServer([])
    await run(api.logIn(logIn))

    const ended = await endsSession(api, api.authorized.listTasks(undefined))

    expect(ended).toBe(true)
    expect(pathsOf(sent)).toEqual([
      '/auth/login',
      '/tasks',
      '/auth/refresh',
      '/tasks',
    ])
  })

  test('requests rejected at the same time share one refresh', async () => {
    const { api, sent } = refreshingServer(['second'])
    await run(api.logIn(logIn))

    await run(
      Effect.all(
        [
          api.authorized.listTasks(undefined),
          api.authorized.listTasks(undefined),
          api.authorized.listTasks(undefined),
        ],
        { concurrency: 'unbounded' },
      ),
    )

    expect(pathsOf(sent).filter(path => path === '/auth/refresh')).toHaveLength(
      1,
    )
    expect(sent.filter(({ path }) => path === '/tasks').slice(-3)).toEqual(
      Array.from({ length: 3 }, () => ({
        path: '/tasks',
        authorization: 'Bearer second',
      })),
    )
  })

  test('a refresh that fails for another reason keeps the Session', async () => {
    const { api } = refreshingServer(['second'], { status: 500 })
    await run(api.logIn(logIn))

    const ended = await endsSession(api, api.authorized.listTasks(undefined))

    expect(ended).toBe(false)
    expect(await failureOf(api.authorized.listTasks(undefined))).toEqual(
      ApiError.ServerError(),
    )
  })

  test('a 401 to Log in ends nothing', async () => {
    const api = respondWith(401, { error: 'Invalid credentials' })
    expect(await endsSession(api, api.logIn(logIn))).toBe(false)
  })

  test('a 401 with no Session neither refreshes nor ends anything', async () => {
    const { api, sent } = refreshingServer([])

    const ended = await endsSession(api, api.authorized.listTasks(undefined))

    expect(ended).toBe(false)
    expect(pathsOf(sent)).toEqual(['/tasks'])
  })
})

describe('restoreSession', () => {
  test('starts a Session from the refresh cookie', async () => {
    const { api, sent } = refreshingServer(['second'])

    const restored = await run(api.restoreSession)
    await run(api.authorized.listTasks(undefined))

    expect(restored.email).toBe('ada@example.com')
    expect(sent.at(-1)?.authorization).toBe('Bearer second')
  })

  test('fails with Unauthorized when there is no Session to restore', async () => {
    const { api } = refreshingServer([], { status: 401 })
    expect(await failureOf(api.restoreSession)).toEqual(ApiError.Unauthorized())
  })
})

describe('logOut', () => {
  test('revokes the refresh cookie and forgets the access token', async () => {
    const { api, sent } = refreshingServer(['first'])
    await run(api.logIn(logIn))

    await run(api.logOut)
    await run(Effect.ignore(api.authorized.listTasks(undefined)))

    expect(sent.slice(1)).toEqual([
      { path: '/auth/logout', authorization: undefined },
      { path: '/tasks', authorization: undefined },
    ])
  })

  test('forgets the access token even when the request fails', async () => {
    const { api, sent } = fakeServer(({ path }) =>
      path === '/auth/login'
        ? { status: 200, body: { token: 'first', user } }
        : { status: 500 },
    )
    await run(api.logIn(logIn))

    await run(Effect.ignore(api.logOut))
    await run(Effect.ignore(api.authorized.listTasks(undefined)))

    expect(sent.at(-1)?.authorization).toBeUndefined()
  })
})

describe('toApiError', () => {
  test('a declared 401 becomes Unauthorized', async () => {
    const api = respondWith(401, { error: 'Invalid credentials' })
    expect(await failureOf(api.logIn(logIn))).toEqual(ApiError.Unauthorized())
  })

  test('an undeclared 401 also becomes Unauthorized', async () => {
    const api = respondWith(401, { error: 'Invalid or expired token' })
    expect(await failureOf(api.authorized.listTasks(undefined))).toEqual(
      ApiError.Unauthorized(),
    )
  })

  test('409 becomes Conflict', async () => {
    const api = respondWith(409, { error: 'Email already registered' })
    expect(
      await failureOf(
        api.register({ name: 'Ada', email: 'ada@example.com', password: 'x' }),
      ),
    ).toEqual(ApiError.Conflict())
  })

  test('404 becomes NotFound', async () => {
    const api = respondWith(404, { error: 'Task not found' })
    expect(await failureOf(api.authorized.getTask(user.id, undefined))).toEqual(
      ApiError.NotFound(),
    )
  })

  test('other 4xx become BadRequest with the backend message', async () => {
    const api = respondWith(422, { error: 'Title is required' })
    expect(await failureOf(api.authorized.listTasks(undefined))).toEqual(
      ApiError.BadRequest({ message: 'Title is required' }),
    )
  })

  test('a declared 403 also becomes BadRequest with the backend message', async () => {
    const api = respondWith(403, { error: 'Registration is closed.' })
    expect(
      await failureOf(
        api.register({ name: 'Ada', email: 'ada@example.com', password: 'x' }),
      ),
    ).toEqual(ApiError.BadRequest({ message: 'Registration is closed.' }))
  })

  test('BadRequest falls back to a default message without an error body', async () => {
    const api = respondWith(400)
    expect(await failureOf(api.authorized.listTasks(undefined))).toEqual(
      ApiError.BadRequest({ message: 'The request was not valid.' }),
    )
  })

  test('5xx becomes ServerError', async () => {
    const api = respondWith(500)
    expect(await failureOf(api.logIn(logIn))).toEqual(ApiError.ServerError())
  })

  test('a body that does not match the schema becomes InvalidResponse', async () => {
    const api = respondWith(200, { token: 42 })
    expect(await failureOf(api.logIn(logIn))).toEqual(
      ApiError.InvalidResponse(),
    )
  })

  test('a failed connection becomes NetworkError', async () => {
    const httpClient = HttpClient.make(request =>
      Effect.fail(
        new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({ request }),
        }),
      ),
    )
    const api = Effect.runSync(makeApiClient(httpClient, BASE_URL))
    expect(await failureOf(api.logIn(logIn))).toEqual(ApiError.NetworkError())
  })

  test('an ApiError passes through unchanged', async () => {
    const notFound = ApiError.NotFound()
    expect(await Effect.runPromise(toApiError(notFound))).toBe(notFound)
  })
})

describe('catchApiError', () => {
  test('turns a failed call into the failed Message', async () => {
    const api = respondWith(404)
    const command = api
      .logIn(logIn)
      .pipe(catchApiError(error => ({ failedWith: error })))
    expect(await Effect.runPromise(command)).toEqual({
      failedWith: ApiError.NotFound(),
    })
  })

  test('keeps an ApiError raised inside a combined call', async () => {
    const command = Effect.fail(ApiError.Conflict()).pipe(
      catchApiError(error => ({ failedWith: error })),
    )
    expect(await Effect.runPromise(command)).toEqual({
      failedWith: ApiError.Conflict(),
    })
  })
})
