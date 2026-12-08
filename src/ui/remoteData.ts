import { Option, type Result, Schema } from 'effect'
import { AsyncData } from 'foldkit'

import { ApiError } from '../api/client'

/** The AsyncData Schema for something loaded from the API. */
export const ApiData = <A, AI>(dataSchema: Schema.Codec<A, AI>) =>
  AsyncData.Schema(dataSchema, ApiError)

export type ApiData<A> = AsyncData.AsyncData<A, ApiError>

/**
 * Something loaded from the API for one key, such as the Board being shown.
 * `maybeKey` is the key of the latest load, so a response for any other key
 * can be ignored.
 */
export const ForKey = <A, AI>(dataSchema: Schema.Codec<A, AI>) =>
  Schema.Struct({
    maybeKey: Schema.Option(Schema.String),
    data: ApiData(dataSchema).schema,
  })

export type ForKey<A> = Readonly<{
  maybeKey: Option.Option<string>
  data: ApiData<A>
}>

/** Nothing loaded or asked for yet. */
export const idle = <A>(): ForKey<A> => ({
  maybeKey: Option.none(),
  data: AsyncData.Idle(),
})

/** Starts loading for `key`, dropping whatever was loaded before. */
export const load = <A>(key: string): ForKey<A> => ({
  maybeKey: Option.some(key),
  data: AsyncData.Loading(),
})

/** Loaded for `key`. */
export const loaded = <A>(key: string, data: A): ForKey<A> => ({
  maybeKey: Option.some(key),
  data: AsyncData.Success({ data }),
})

/** A load for `key` that failed. */
export const failed = <A>(key: string, error: ApiError): ForKey<A> => ({
  maybeKey: Option.some(key),
  data: AsyncData.Failure({ error }),
})

/** Whether a load for `key` is waiting for its response. */
export const isLoadingFor = <A>(forKey: ForKey<A>, key: string): boolean =>
  Option.contains(forKey.maybeKey, key) && AsyncData.isPending(forKey.data)

/**
 * Settles the response of a load for `key`. A response for another key, or
 * one that arrives when nothing is loading, is ignored.
 */
export const settleFor = <A>(
  forKey: ForKey<A>,
  key: string,
  result: Result.Result<A, ApiError>,
): ForKey<A> =>
  isLoadingFor(forKey, key)
    ? { maybeKey: forKey.maybeKey, data: AsyncData.settle(forKey.data, result) }
    : forKey

/** The key of a load that failed, to try it again. */
export const failedKey = <A>(forKey: ForKey<A>): Option.Option<string> =>
  AsyncData.isFailure(forKey.data) ? forKey.maybeKey : Option.none()

/** The loaded data, if there is any. */
export const getData = <A>(forKey: ForKey<A>): Option.Option<A> =>
  AsyncData.getData(forKey.data)

/** Changes the loaded data, keeping its key and state. */
export const mapData = <A>(
  forKey: ForKey<A>,
  f: (data: A) => A,
): ForKey<A> => ({
  maybeKey: forKey.maybeKey,
  data: AsyncData.map(forKey.data, f),
})
