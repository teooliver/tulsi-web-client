import { Effect, Layer, Option } from 'effect'
import {
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
} from 'effect/http'

import { Api, makeApiClient } from '../api/client'

export type FakeRoute = Readonly<{ status: number; body: unknown }>

const BASE_URL = 'http://api.test'

const jsonBody = (request: HttpClientRequest.HttpClientRequest): unknown =>
  request.body._tag === 'Uint8Array'
    ? JSON.parse(new TextDecoder().decode(request.body.body))
    : undefined

/**
 * An Api that answers each path from `routes`, and with a 404 otherwise. Pass
 * `sentBodies` to collect the JSON body of every request it receives.
 */
export const fakeApi = (
  routes: Readonly<Record<string, FakeRoute>>,
  sentBodies?: Array<unknown>,
) => {
  const httpClient = HttpClient.make(
    (request: HttpClientRequest.HttpClientRequest) => {
      sentBodies?.push(jsonBody(request))
      const path = request.url.replace(BASE_URL, '')
      const route = Option.getOrElse(
        Option.fromNullishOr(routes[path]),
        () => ({ status: 404, body: null }),
      )
      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(route.body), {
            status: route.status,
            headers: { 'content-type': 'application/json' },
          }),
        ),
      )
    },
  )
  return Layer.effect(Api, makeApiClient(httpClient, BASE_URL))
}
