import { Effect, Layer, Option } from 'effect'
import {
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
} from 'effect/http'

import { Api, makeApiClient } from '../api/client'

export type FakeRoute = Readonly<{ status: number; body: unknown }>

const BASE_URL = 'http://api.test'

/** An Api that answers each path from `routes`, and with a 404 otherwise. */
export const fakeApi = (routes: Readonly<Record<string, FakeRoute>>) => {
  const httpClient = HttpClient.make(
    (request: HttpClientRequest.HttpClientRequest) => {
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
  return Layer.succeed(Api, makeApiClient(httpClient, BASE_URL))
}
