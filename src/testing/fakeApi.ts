import { Effect, Layer, Option } from 'effect'
import {
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
  UrlParams,
} from 'effect/http'

import { Api, makeApiClient } from '../api/client'

export type FakeRoute = Readonly<{ status: number; body: unknown }>

const BASE_URL = 'http://api.test'

/** A 204 response can't have a body. */
const noContent = (route: FakeRoute): boolean => route.status === 204

const jsonBody = (request: HttpClientRequest.HttpClientRequest): unknown =>
  request.body._tag === 'Uint8Array'
    ? JSON.parse(new TextDecoder().decode(request.body.body))
    : undefined

/**
 * An Api that answers each path from `routes`, and with a 404 otherwise. Pass
 * `sentBodies` to collect the JSON body of every request it receives, and
 * `sentRequests` to collect each request's method and path. `sentQueries`
 * collects the query of each request that has one.
 */
export const fakeApi = (
  routes: Readonly<Record<string, FakeRoute>>,
  sentBodies?: Array<unknown>,
  sentRequests?: Array<string>,
  sentQueries?: Array<string>,
) => {
  const httpClient = HttpClient.make(
    (request: HttpClientRequest.HttpClientRequest) => {
      sentBodies?.push(jsonBody(request))
      const path = request.url.replace(BASE_URL, '')
      sentRequests?.push(`${request.method} ${path}`)
      const query = UrlParams.toString(request.urlParams)
      if (query !== '') {
        sentQueries?.push(query)
      }
      const route = Option.getOrElse(
        Option.fromNullishOr(routes[path]),
        () => ({ status: 404, body: null }),
      )
      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(noContent(route) ? null : JSON.stringify(route.body), {
            status: route.status,
            headers: { 'content-type': 'application/json' },
          }),
        ),
      )
    },
  )
  return Layer.effect(Api, makeApiClient(httpClient, BASE_URL))
}
