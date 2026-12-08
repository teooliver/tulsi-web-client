import { Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Dialog } from '@foldkit/ui'

import {
  formStyles,
  submitButtonView,
  textFieldView,
  textareaFieldView,
} from '../../../ui/form'
import { isSubmitting, submissionErrorView } from '../../../ui/submission'
import { Message } from './message'
import { Model, NAME_FIELD_ID, canSubmit } from './model'
import styles from './view.module.css'

// VIEW

const DESCRIPTION_ROWS = 4

const formView = (
  model: Model,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): Html =>
  h.form(
    [h.Class(formStyles.form), h.OnSubmit(Message.SubmittedForm())],
    [
      submissionErrorView(model.submission, h),
      textFieldView(
        {
          id: NAME_FIELD_ID,
          label: 'Name',
          type: 'text',
          autocomplete: 'off',
          value: model.name,
          onInput: value => Message.UpdatedName({ value }),
        },
        h,
      ),
      textareaFieldView(
        {
          id: 'board-description',
          label: 'Description',
          value: model.description,
          rows: DESCRIPTION_ROWS,
          onInput: value => Message.UpdatedDescription({ value }),
        },
        h,
      ),
      h.div(
        [h.Class(styles.actions)],
        [
          h.button(
            [...render.closeButton, h.Class(formStyles.secondaryButton)],
            ['Cancel'],
          ),
          submitButtonView(
            isSubmitting(model.submission) ? 'Creating…' : 'Create Board',
            !canSubmit(model),
            h,
          ),
        ],
      ),
    ],
  )

const dialogPanelView = (
  model: Model,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
  h.div([...render.backdrop, h.Class(styles.backdrop)]),
  h.div(
    [...render.panel, h.Class(styles.panel)],
    [
      h.h2([...render.title, h.Class(styles.title)], ['New Board']),
      formView(model, render, h),
    ],
  ),
]

const dialogView = (model: Model, h: HtmlBuilder<Message>): Html =>
  h.submodel({
    slotId: 'new-board-dialog',
    model: model.dialog,
    view: Dialog.view,
    viewInputs: {
      toView: (render: Dialog.RenderInfo) =>
        h.dialog(
          [...render.dialog],
          render.isVisible ? dialogPanelView(model, render, h) : [],
        ),
    },
    toParentMessage: message => Message.GotDialogMessage({ message }),
  })

/** A button that opens a dialog with the form for creating a Board. */
export const view = Submodel.defineView<Model, Message>((model, h) =>
  h.div(
    [],
    [
      Button.view(
        {
          onClick: Message.ClickedNewBoard(),
          toView: attributes =>
            h.button(
              [...attributes.button, h.Class(formStyles.button)],
              ['New Board'],
            ),
        },
        h,
      ),
      dialogView(model, h),
    ],
  ),
)
