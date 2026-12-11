import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Dialog } from '@foldkit/ui'

import { formStyles, submitButtonView } from './form'
import styles from './formDialog.module.css'
import {
  type ErrorTextOverrides,
  type Submission,
  isSubmitting,
  submissionErrorView,
} from './submission'

type FormDialogConfig<Message> = Readonly<{
  slotId: string
  title: string
  openLabel: string
  submitLabel: string
  submittingLabel: string
  dialog: Dialog.Model
  submission: Submission
  errorTexts?: ErrorTextOverrides
  isSubmittable: boolean
  fields: ReadonlyArray<Html>
  onOpen: Message
  onSubmit: Message
  toDialogMessage: (message: Dialog.Message) => Message
}>

const formView = <Message>(
  config: FormDialogConfig<Message>,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): Html =>
  h.form(
    [h.Class(formStyles.form), h.OnSubmit(config.onSubmit)],
    [
      submissionErrorView(config.submission, h, config.errorTexts),
      ...config.fields,
      h.div(
        [h.Class(styles.actions)],
        [
          h.button(
            [...render.closeButton, h.Class(formStyles.secondaryButton)],
            ['Cancel'],
          ),
          submitButtonView(
            isSubmitting(config.submission)
              ? config.submittingLabel
              : config.submitLabel,
            !config.isSubmittable,
            h,
          ),
        ],
      ),
    ],
  )

const panelView = <Message>(
  config: FormDialogConfig<Message>,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
  h.div([...render.backdrop, h.Class(styles.backdrop)]),
  h.div(
    [...render.panel, h.Class(styles.panel)],
    [
      h.h2([...render.title, h.Class(styles.title)], [config.title]),
      formView(config, render, h),
    ],
  ),
]

/**
 * A button that opens a dialog holding a form: the given fields, the error of
 * a failed request, and Cancel and submit buttons.
 */
export const formDialogView = <Message>(
  config: FormDialogConfig<Message>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [],
    [
      Button.view(
        {
          onClick: config.onOpen,
          toView: attributes =>
            h.button(
              [...attributes.button, h.Class(formStyles.button)],
              [config.openLabel],
            ),
        },
        h,
      ),
      h.submodel({
        slotId: config.slotId,
        model: config.dialog,
        view: Dialog.view,
        viewInputs: {
          toView: (render: Dialog.RenderInfo) =>
            h.dialog(
              [...render.dialog],
              render.isVisible ? panelView(config, render, h) : [],
            ),
        },
        toParentMessage: config.toDialogMessage,
      }),
    ],
  )
