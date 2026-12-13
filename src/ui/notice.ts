import { Html, HtmlBuilder } from 'foldkit/html'

import { Button } from '@foldkit/ui'

import { type ApiError } from '../api/client'
import styles from './notice.module.css'
import { LoadingNotice, type Remote } from './remoteData'

/** A quiet line of text for loading and empty states. */
export const statusView = <Message>(
  text: string,
  h: HtmlBuilder<Message>,
): Html => h.p([h.Class(styles.status)], [text])

/**
 * The loading message of a load with nothing to show yet. Nothing until the
 * load has run for `LOADING_NOTICE_DELAY`, so a quick one does not flash.
 */
export const loadingView = <Message>(
  remote: Remote<unknown>,
  text: string,
  h: HtmlBuilder<Message>,
): Html =>
  LoadingNotice.match(remote.loadingNotice, {
    Hidden: () => h.empty,
    Shown: () => statusView(text, h),
  })

type FailedConfig<Message> = Readonly<{
  text: string
  onRetry: Message
}>

/** An alert for a failed request, with a button to try again. */
export const failedView = <Message>(
  config: FailedConfig<Message>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(styles.failed), h.Role('alert')],
    [
      h.p([h.Class(styles.failedText)], [config.text]),
      Button.view(
        {
          onClick: config.onRetry,
          toView: attributes =>
            h.button(
              [...attributes.button, h.Class(styles.retry)],
              ['Try again'],
            ),
        },
        h,
      ),
    ],
  )

type LoadFailedConfig<Message> = Readonly<{
  notFoundText: string
  failedText: string
  onRetry: Message
}>

/**
 * Why something could not be loaded: a quiet line when it does not exist,
 * otherwise an alert with a button to try again.
 */
export const loadFailedView = <Message>(
  error: ApiError,
  config: LoadFailedConfig<Message>,
  h: HtmlBuilder<Message>,
): Html =>
  error._tag === 'NotFound'
    ? statusView(config.notFoundText, h)
    : failedView({ text: config.failedText, onRetry: config.onRetry }, h)
