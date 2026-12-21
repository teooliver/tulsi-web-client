import { Option } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Dialog } from '@foldkit/ui'

import styles from './drawer.module.css'

export { styles as drawerStyles }

export type DrawerConfig<Message> = Readonly<{
  slotId: string
  model: Dialog.Model
  title: string
  toParentMessage: (message: Dialog.Message) => Message
  /** What the drawer holds. None renders an empty drawer. */
  maybeContent: Option.Option<(render: Dialog.RenderInfo) => Html>
}>

const panelView = <Message>(
  config: DrawerConfig<Message>,
  content: (render: Dialog.RenderInfo) => Html,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
  h.div([...render.backdrop, h.Class(styles.backdrop)]),
  h.div(
    [...render.panel, h.Class(styles.panel)],
    [
      h.header(
        [h.Class(styles.panelHeader)],
        [
          h.h2([...render.title, h.Class(styles.panelTitle)], [config.title]),
          h.button(
            [
              ...render.closeButton,
              h.Class(styles.closeButton),
              h.AriaLabel('Close'),
            ],
            ['×'],
          ),
        ],
      ),
      content(render),
    ],
  ),
]

/**
 * A modal dialog that slides in from the right edge of the screen, with a
 * title and a close button. Escape, the close button and a click on the
 * backdrop send the Dialog's `RequestedClose`.
 */
export const drawerView = <Message>(
  config: DrawerConfig<Message>,
  h: HtmlBuilder<Message>,
): Html =>
  h.submodel({
    slotId: config.slotId,
    model: config.model,
    view: Dialog.view,
    viewInputs: {
      toView: (render: Dialog.RenderInfo) =>
        h.dialog(
          [...render.dialog],
          Option.match(config.maybeContent, {
            onNone: () => [],
            onSome: content =>
              render.isVisible ? panelView(config, content, render, h) : [],
          }),
        ),
    },
    toParentMessage: config.toParentMessage,
  })
