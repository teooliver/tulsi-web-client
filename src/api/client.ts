import {
  Context,
  Effect,
  Layer,
  Match,
  Option,
  PubSub,
  Redacted,
  Schema,
  Stream,
} from 'effect'
import {
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  type HttpClientResponse,
} from 'effect/http'
import { Http } from 'foldkit'
import { defineTaggedUnion } from 'foldkit/schema'

import { type TulsiApi, make } from './generated'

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

export type ApiClient = Readonly<{
  anonymous: TulsiApi
  authorized: (token: Redacted.Redacted<string>) => TulsiApi
  /** Each access token the API rejected with a 401, as it happens. */
  rejectedTokens: Stream.Stream<Redacted.Redacted<string>>
}>

export const makeApiClient = (
  httpClient: HttpClient.HttpClient,
  baseUrl: string,
): Effect.Effect<ApiClient> =>
  Effect.map(PubSub.unbounded<Redacted.Redacted<string>>(), rejected => {
    const base = httpClient.pipe(
      HttpClient.mapRequest(HttpClientRequest.prependUrl(baseUrl)),
      HttpClient.mapRequest(HttpClientRequest.acceptJson),
    )
    const reportRejected =
      (token: Redacted.Redacted<string>) =>
      (response: HttpClientResponse.HttpClientResponse) =>
        response.status === UNAUTHORIZED_STATUS
          ? PubSub.publish(rejected, token)
          : Effect.void
    return {
      anonymous: make(base),
      authorized: token =>
        make(
          base.pipe(
            HttpClient.mapRequest(HttpClientRequest.bearerToken(token)),
            HttpClient.tap(reportRejected(token)),
          ),
        ),
      rejectedTokens: Stream.fromPubSub(rejected),
    }
  })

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

/** The client for requests made as the signed-in User. */
export const authorizedApi = (
  token: Redacted.Redacted<string>,
): Effect.Effect<TulsiApi, never, Api> =>
  Effect.map(Api, api => api.authorized(token))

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
