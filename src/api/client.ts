import {
  Context,
  Effect,
  Layer,
  Match,
  Option,
  PubSub,
  Redacted,
  Ref,
  Schema,
  Semaphore,
  Stream,
} from 'effect'
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  type HttpClientResponse,
} from 'effect/http'
import { Http } from 'foldkit'
import { defineTaggedUnion } from 'foldkit/schema'

import { type AuthResponse, type TulsiApi, make } from './generated'

// CONFIG

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8080'

// ERROR

export const ApiError = defineTaggedUnion({
  Unauthorized: {},
  NotFound: {},
  Conflict: {},
  BadRequest: { message: Schema.String },
  ServerError: {},
  NetworkError: {},
  InvalidResponse: {},
})
export type ApiError = typeof ApiError.Type

const ErrorBody = Schema.Struct({ error: Schema.String })

const DEFAULT_BAD_REQUEST_MESSAGE = 'The request was not valid.'

const readErrorMessage = (response: HttpClientResponse.HttpClientResponse) =>
  response.json.pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(ErrorBody)),
    Effect.map(body => body.error),
    Effect.orElseSucceed(() => DEFAULT_BAD_REQUEST_MESSAGE),
  )

const fromStatus = (
  response: HttpClientResponse.HttpClientResponse,
): Effect.Effect<ApiError> =>
  Match.value(response.status).pipe(
    Match.when(401, () => Effect.succeed(ApiError.Unauthorized())),
    Match.when(404, () => Effect.succeed(ApiError.NotFound())),
    Match.when(409, () => Effect.succeed(ApiError.Conflict())),
    Match.when(
      status => status >= 500,
      () => Effect.succeed(ApiError.ServerError()),
    ),
    Match.orElse(() =>
      readErrorMessage(response).pipe(
        Effect.map(message => ApiError.BadRequest({ message })),
      ),
    ),
  )

const hasResponse = (
  error: unknown,
): error is { readonly response: HttpClientResponse.HttpClientResponse } =>
  typeof error === 'object' &&
  error !== null &&
  'response' in error &&
  typeof error.response === 'object' &&
  error.response !== null &&
  'status' in error.response

const isApiError = Schema.is(ApiError)

/** Maps any failure from a generated API call into an ApiError. An ApiError
 * passes through unchanged. */
export const toApiError = (error: unknown): Effect.Effect<ApiError> => {
  if (isApiError(error)) {
    return Effect.succeed(error)
  }
  if (HttpClientError.isHttpClientError(error)) {
    return Option.match(Option.fromNullishOr(error.response), {
      onNone: () =>
        Effect.succeed(
          error.reason._tag === 'TransportError'
            ? ApiError.NetworkError()
            : ApiError.InvalidResponse(),
        ),
      onSome: response =>
        error.reason._tag === 'StatusCodeError'
          ? fromStatus(response)
          : Effect.succeed(ApiError.InvalidResponse()),
    })
  }
  if (hasResponse(error)) {
    return fromStatus(error.response)
  }
  return Effect.succeed(ApiError.InvalidResponse())
}

// CLIENT

const UNAUTHORIZED_STATUS = 401

const ACCESS_TOKEN_LABEL = 'access token'

/** Kept only inside the client, never in the Model or in storage. */
type AccessToken = Redacted.Redacted<string>

type LogInPayload = Parameters<TulsiApi['login']>[0]['payload']
type RegisterPayload = Parameters<TulsiApi['register']>[0]['payload']

/** Lets the browser store and send the httpOnly `refresh_token` cookie on
 * cross-origin requests. The cookie's `Path=/auth` keeps it off the rest. */
const REQUEST_INIT: globalThis.RequestInit = { credentials: 'include' }

/**
 * The one client for the Tulsi API. It owns the access token: `logIn`,
 * `register` and `restoreSession` start a Session and return its User,
 * `authorized` adds the token to every request, and `logOut` ends it.
 *
 * When an authorized request gets a 401, the client refreshes the access
 * token with the `refresh_token` cookie and retries the request once. One
 * refresh serves every request rejected with the same token. When the API
 * rejects the refresh, or the retried request, the Session is over: the
 * client forgets the token and reports it on `endedSessions`.
 */
export const makeApiClient = (
  httpClient: HttpClient.HttpClient,
  baseUrl: string,
) =>
  Effect.gen(function* () {
    const accessToken = yield* Ref.make(Option.none<AccessToken>())
    const refreshPermit = yield* Semaphore.make(1)
    const ended = yield* PubSub.unbounded<void>()

    const withCredentials = httpClient.pipe(
      HttpClient.transform(response =>
        Effect.provideService(
          response,
          FetchHttpClient.RequestInit,
          REQUEST_INIT,
        ),
      ),
    )
    const base = withCredentials.pipe(
      HttpClient.mapRequest(HttpClientRequest.prependUrl(baseUrl)),
      HttpClient.mapRequest(HttpClientRequest.acceptJson),
    )
    const anonymous = make(base)

    const startSession = (response: AuthResponse) =>
      Effect.as(
        Ref.set(
          accessToken,
          Option.some(
            Redacted.make(response.token, { label: ACCESS_TOKEN_LABEL }),
          ),
        ),
        response.user,
      )

    const endSession = Effect.andThen(
      Ref.set(accessToken, Option.none()),
      PubSub.publish(ended, undefined),
    )

    /** Ends the Session only if `token` is still its token, so a late 401
     * never ends a newer Session. */
    const endSessionOf = (token: AccessToken) =>
      Effect.flatMap(Ref.get(accessToken), current =>
        Option.contains(current, token) ? endSession : Effect.void,
      )

    /** A new access token and User from the refresh cookie, or None when the
     * API rejects the cookie. */
    const requestRefresh = anonymous.refresh(undefined).pipe(
      Effect.map(Option.some),
      Effect.catch(error =>
        Effect.flatMap(toApiError(error), apiError =>
          apiError._tag === 'Unauthorized'
            ? Effect.succeedNone
            : Effect.fail(error),
        ),
      ),
    )

    /** The token to retry with after `rejected` got a 401. Only the first
     * request rejected with a token refreshes; the others find the new one. */
    const tokenAfterRejection = (rejected: AccessToken) =>
      refreshPermit.withPermits(1)(
        Effect.gen(function* () {
          const current = yield* Ref.get(accessToken)
          if (Option.isNone(current) || current.value !== rejected) {
            return current
          }
          const maybeRefreshed = yield* requestRefresh
          if (Option.isNone(maybeRefreshed)) {
            yield* endSession
            return Option.none<AccessToken>()
          }
          yield* startSession(maybeRefreshed.value)
          return yield* Ref.get(accessToken)
        }),
      )

    /** Sends a request `base` has already prepared, with the current token. */
    const sendAuthorized = (request: HttpClientRequest.HttpClientRequest) =>
      Effect.gen(function* () {
        const maybeToken = yield* Ref.get(accessToken)
        if (Option.isNone(maybeToken)) {
          return yield* withCredentials.execute(request)
        }
        const sendWith = (token: AccessToken) =>
          withCredentials.execute(
            request.pipe(HttpClientRequest.bearerToken(token)),
          )

        const response = yield* sendWith(maybeToken.value)
        if (response.status !== UNAUTHORIZED_STATUS) {
          return response
        }
        const maybeRetryToken = yield* tokenAfterRejection(maybeToken.value)
        if (Option.isNone(maybeRetryToken)) {
          return response
        }
        const retried = yield* sendWith(maybeRetryToken.value)
        if (retried.status === UNAUTHORIZED_STATUS) {
          yield* refreshPermit.withPermits(1)(
            endSessionOf(maybeRetryToken.value),
          )
        }
        return retried
      })

    const authorized = make(
      base.pipe(HttpClient.transform((_, request) => sendAuthorized(request))),
    )

    return {
      authorized,
      logIn: (payload: LogInPayload) =>
        Effect.flatMap(anonymous.login({ payload }), startSession),
      register: (payload: RegisterPayload) =>
        Effect.flatMap(anonymous.register({ payload }), startSession),
      /** Starts a Session from the refresh cookie alone, as on page load.
       * Fails with Unauthorized when there is no Session to restore. */
      restoreSession: refreshPermit.withPermits(1)(
        Effect.flatMap(requestRefresh, maybeRefreshed =>
          Option.match(maybeRefreshed, {
            onNone: () => Effect.fail(ApiError.Unauthorized()),
            onSome: startSession,
          }),
        ),
      ),
      /** Revokes the refresh cookie, and forgets the access token even if
       * that request fails. */
      logOut: refreshPermit.withPermits(1)(
        anonymous
          .logout(undefined)
          .pipe(Effect.ensuring(Ref.set(accessToken, Option.none()))),
      ),
      /** Each time the API ends the Session, as it happens. */
      endedSessions: Stream.fromPubSub(ended),
    }
  })

export type ApiClient = Effect.Success<ReturnType<typeof makeApiClient>>
export type AuthorizedApi = ApiClient['authorized']

export class Api extends Context.Service<Api, ApiClient>()('Api') {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const httpClient = yield* HttpClient.HttpClient
      return yield* makeApiClient(httpClient, API_URL)
    }),
  ).pipe(Layer.provide(Http.layer))
}

// COMMANDS

/** The client for requests made as the logged-in User. */
export const authorizedApi: Effect.Effect<AuthorizedApi, never, Api> =
  Effect.map(Api, api => api.authorized)

/** Turns a failed call's error into an ApiError, keeping it as a failure. Use
 * it inside an Effect that combines several calls. */
export const failWithApiError = (
  error: unknown,
): Effect.Effect<never, ApiError> =>
  Effect.flatMap(toApiError(error), Effect.fail)

/** Ends a Command's Effect: any failure becomes the Message built from its
 * ApiError, so the Command never fails. */
export const catchApiError =
  <FailedMessage>(toFailedMessage: (error: ApiError) => FailedMessage) =>
  <A, E, R>(
    effect: Effect.Effect<A, E, R>,
  ): Effect.Effect<A | FailedMessage, never, R> =>
    Effect.catch(effect, error =>
      Effect.map(toApiError(error), toFailedMessage),
    )
