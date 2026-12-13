import { Duration, Effect, Equal, Option, type Result, Schema } from 'effect'
import { AsyncData } from 'foldkit'
import { defineTaggedUnion } from 'foldkit/schema'
import { modifyFields } from 'foldkit/struct'

import { ApiError } from '../api/client'

/** The AsyncData Schema for something loaded from the API. */
export const ApiData = <A, AI>(dataSchema: Schema.Codec<A, AI>) =>
  AsyncData.Schema(dataSchema, ApiError)

export type ApiData<A> = AsyncData.AsyncData<A, ApiError>

// LOADING NOTICE

/**
 * How long a load with nothing to show yet runs before the page says it is
 * loading. A faster response shows no loading message, so it does not flash.
 */
export const LOADING_NOTICE_DELAY = Duration.millis(500)

/** Waits for `LOADING_NOTICE_DELAY`, for a Command that reports a slow load. */
export const waitBeforeLoadingNotice = Effect.sleep(LOADING_NOTICE_DELAY)

/** Whether the page says that a load with nothing to show yet is loading. */
export const LoadingNotice = defineTaggedUnion({
  Hidden: {},
  Shown: {},
})
export type LoadingNotice = typeof LoadingNotice.Type

// REMOTE

/**
 * Something loaded from the API, such as the Board being shown or the list of
 * Boards. `maybeKey` is the key of the latest load, so a response for any
 * other key can be ignored. A list loaded without a key has none.
 */
export const Remote = <A, AI>(dataSchema: Schema.Codec<A, AI>) =>
  Schema.Struct({
    maybeKey: Schema.Option(Schema.String),
    data: ApiData(dataSchema).schema,
    loadingNotice: LoadingNotice,
  })

export type Remote<A> = Readonly<{
  maybeKey: Option.Option<string>
  data: ApiData<A>
  loadingNotice: LoadingNotice
}>

const make = <A>(
  maybeKey: Option.Option<string>,
  data: ApiData<A>,
): Remote<A> => ({ maybeKey, data, loadingNotice: LoadingNotice.Hidden() })

/** Nothing loaded or asked for yet. */
export const idle = <A>(): Remote<A> => make(Option.none(), AsyncData.Idle())

/** Loading for `key`, with nothing loaded before. */
export const loading = <A>(key: string): Remote<A> =>
  make(Option.some(key), AsyncData.Loading())

/** Loaded for `key`. */
export const loaded = <A>(key: string, data: A): Remote<A> =>
  make(Option.some(key), AsyncData.Success({ data }))

/** A load for `key` that failed. */
export const failed = <A>(key: string, error: ApiError): Remote<A> =>
  make(Option.some(key), AsyncData.Failure({ error }))

/** Something loaded without a key, such as a list, in the state `data`. */
export const unkeyed = <A>(data: ApiData<A>): Remote<A> =>
  make(Option.none(), data)

/**
 * Loads again for the same key, or without a key for a list. Loaded data
 * stays shown while it refreshes, so the page does not flash a loading
 * message. A load still waiting for its first data keeps its loading notice.
 */
export const reload = <A>(remote: Remote<A>): Remote<A> =>
  Option.match(AsyncData.getData(remote.data), {
    onNone: () =>
      AsyncData.isLoading(remote.data)
        ? remote
        : make<A>(remote.maybeKey, AsyncData.Loading()),
    onSome: data => make(remote.maybeKey, AsyncData.Refreshing({ data })),
  })

/**
 * Starts loading for `key`. Data loaded for the same key stays shown while it
 * refreshes. Whatever was loaded for another key is dropped, so the page never
 * shows one Board while saying it is another.
 */
export const load = <A>(remote: Remote<A>, key: string): Remote<A> =>
  Option.contains(remote.maybeKey, key) ? reload(remote) : loading(key)

const isWaitingForData = (remote: Remote<unknown>): boolean =>
  AsyncData.isLoading(remote.data)

/**
 * The Commands that report a slow load, for the load that turned `previous`
 * into `next`: one, built by `toWait`, when it starts waiting for data,
 * otherwise none. A load that refreshes shown data needs none, and neither
 * does one already waiting for the same key.
 */
export const loadingNoticeWait = <Command>(
  previous: Remote<unknown>,
  next: Remote<unknown>,
  toWait: () => Command,
): ReadonlyArray<Command> =>
  isWaitingForData(next) &&
  !(
    isWaitingForData(previous) && Equal.equals(previous.maybeKey, next.maybeKey)
  )
    ? [toWait()]
    : []

/**
 * Shows the loading message of a load that still has nothing to show. Does
 * nothing once the load has settled.
 */
export const showLoadingNotice = <A>(remote: Remote<A>): Remote<A> =>
  AsyncData.isLoading(remote.data)
    ? modifyFields(remote, { loadingNotice: () => LoadingNotice.Shown() })
    : remote

/** Like `showLoadingNotice`, but only while loading for `key`. */
export const showLoadingNoticeFor = <A>(
  remote: Remote<A>,
  key: string,
): Remote<A> =>
  Option.contains(remote.maybeKey, key) ? showLoadingNotice(remote) : remote

/** Whether a load for `key` is waiting for its response. */
export const isLoadingFor = <A>(remote: Remote<A>, key: string): boolean =>
  Option.contains(remote.maybeKey, key) && AsyncData.isPending(remote.data)

/**
 * Settles the response of the latest load. A response that arrives when
 * nothing is loading is ignored. A failed refresh keeps the loaded data.
 */
export const settle = <A>(
  remote: Remote<A>,
  result: Result.Result<A, ApiError>,
): Remote<A> =>
  AsyncData.isPending(remote.data)
    ? make(remote.maybeKey, AsyncData.settle(remote.data, result))
    : remote

/**
 * Settles the response of a load for `key`. A response for another key, or
 * one that arrives when nothing is loading, is ignored.
 */
export const settleFor = <A>(
  remote: Remote<A>,
  key: string,
  result: Result.Result<A, ApiError>,
): Remote<A> =>
  Option.contains(remote.maybeKey, key) ? settle(remote, result) : remote

/** The key of a load that failed, to try it again. */
export const failedKey = <A>(remote: Remote<A>): Option.Option<string> =>
  AsyncData.isFailure(remote.data) ? remote.maybeKey : Option.none()

/** The loaded data, if there is any. */
export const getData = <A>(remote: Remote<A>): Option.Option<A> =>
  AsyncData.getData(remote.data)

/** Changes the loaded data, keeping its key and state. */
export const mapData = <A>(remote: Remote<A>, f: (data: A) => A): Remote<A> =>
  modifyFields(remote, { data: data => AsyncData.map(data, f) })
