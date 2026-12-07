import { Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Dialog } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import {
  formErrorView,
  formStyles,
  submitButtonView,
  textFieldView,
  textareaFieldView,
} from '../../../ui/form'
import {
  NETWORK_ERROR,
  Submission,
  UNEXPECTED_ERROR,
  isSubmitting,
} from '../../../ui/submission'
import { Message } from './message'
import { Model, NAME_FIELD_ID } from './model'
import { canSubmit } from './update'
import styles from './view.module.css'

// VIEW

const DESCRIPTION_ROWS = 4

const errorMessage = (error: ApiError): string =>
  ApiError.match(error, {
    BadRequest: ({ message }) => message,
    NetworkError: () => NETWORK_ERROR,
    Unauthorized: () => UNEXPECTED_ERROR,
    NotFound: () => UNEXPECTED_ERROR,
    Conflict: () => UNEXPECTED_ERROR,
    ServerError: () => UNEXPECTED_ERROR,
    InvalidResponse: () => UNEXPECTED_ERROR,
  })

const formView = (
  model: Model,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): Html =>
  h.form(
    [h.Class(formStyles.form), h.OnSubmit(Message.SubmittedForm())],
    [
      Submission.match(model.submission, {
        Failed: ({ error }) => formErrorView(errorMessage(error), h),
        Idle: () => h.empty,
        Submitting: () => h.empty,
      }),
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
          id: 'project-description',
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
            isSubmitting(model.submission) ? 'Creating…' : 'Create Project',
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
      h.h2([...render.title, h.Class(styles.title)], ['New Project']),
      formView(model, render, h),
    ],
  ),
]

const dialogView = (model: Model, h: HtmlBuilder<Message>): Html =>
  h.submodel({
    slotId: 'new-project-dialog',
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

/** A button that opens a dialog with the form for creating a Project. */
export const view = Submodel.defineView<Model, Message>((model, h) =>
  h.div(
    [],
    [
      Button.view(
        {
          onClick: Message.ClickedNewProject(),
          toView: attributes =>
            h.button(
              [...attributes.button, h.Class(formStyles.button)],
              ['New Project'],
            ),
        },
        h,
      ),
      dialogView(model, h),
    ],
  ),
)
