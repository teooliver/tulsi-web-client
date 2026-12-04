import { Html, HtmlBuilder } from 'foldkit/html'

import { Button } from '@foldkit/ui'

import styles from './notice.module.css'

/** A quiet line of text for loading and empty states. */
export const statusView = <Message>(
  text: string,
  h: HtmlBuilder<Message>,
): Html => h.p([h.Class(styles.status)], [text])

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
