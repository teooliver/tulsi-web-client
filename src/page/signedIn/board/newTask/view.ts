import { Equal, Option, flow } from 'effect'
import { Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Input, Textarea } from '@foldkit/ui'

import { ApiError } from '../../../../api/client'
import {
  formErrorView,
  formStyles,
  submitButtonView,
} from '../../../../ui/form'
import {
  NETWORK_ERROR,
  Submission,
  UNEXPECTED_ERROR,
  isSubmitting,
} from '../../../../ui/submission'
import { Message } from './message'
import {
  DESCRIPTION_INPUT_ID,
  Model,
  TITLE_INPUT_ID,
  addTaskButtonId,
} from './model'
import { canSubmit } from './update'
import styles from './view.module.css'

// VIEW

type OpenModel = typeof Model.Open.Type

/** The Column whose New Task button or form this is. */
export type ViewInputs = Readonly<{ columnId: string; columnName: string }>

const errorMessage = (error: ApiError): string =>
  ApiError.match(error, {
    BadRequest: ({ message }) => message,
    NetworkError: () => NETWORK_ERROR,
    Unauthorized: () => UNEXPECTED_ERROR,
    NotFound: () => 'This Column no longer exists.',
    Conflict: () => UNEXPECTED_ERROR,
    ServerError: () => UNEXPECTED_ERROR,
    InvalidResponse: () => UNEXPECTED_ERROR,
  })

const cancelOnEscape = flow(
  Option.liftPredicate(Equal.equals('Escape')),
  Option.map(() => Message.CancelledNewTask()),
)

const addTaskButtonView = (inputs: ViewInputs, h: HtmlBuilder<Message>): Html =>
  Button.view(
    {
      onClick: Message.ClickedAddTask({ columnId: inputs.columnId }),
      toView: attributes =>
        h.button(
          [
            ...attributes.button,
            h.Id(addTaskButtonId(inputs.columnId)),
            h.Class(styles.addTask),
            h.AriaLabel(`Add Task to ${inputs.columnName}`),
          ],
          ['+ Add Task'],
        ),
    },
    h,
  )

const titleFieldView = (open: OpenModel, h: HtmlBuilder<Message>): Html =>
  Input.view(
    {
      id: TITLE_INPUT_ID,
      name: TITLE_INPUT_ID,
      value: open.title,
      onInput: value => Message.UpdatedTitle({ value }),
      toView: attributes =>
        h.div(
          [h.Class(formStyles.field)],
          [
            h.label(
              [...attributes.label, h.Class(formStyles.label)],
              ['Title'],
            ),
            h.input([
              ...attributes.input,
              h.Autocomplete('off'),
              h.Class(formStyles.input),
              h.OnKeyDownPreventDefault(cancelOnEscape),
            ]),
          ],
        ),
    },
    h,
  )

const descriptionFieldView = (open: OpenModel, h: HtmlBuilder<Message>): Html =>
  Textarea.view(
    {
      id: DESCRIPTION_INPUT_ID,
      name: DESCRIPTION_INPUT_ID,
      value: open.description,
      rows: 3,
      onInput: value => Message.UpdatedDescription({ value }),
      toView: attributes =>
        h.div(
          [h.Class(formStyles.field)],
          [
            h.label(
              [...attributes.label, h.Class(formStyles.label)],
              ['Description (optional)'],
            ),
            h.textarea([
              ...attributes.textarea,
              h.Class(`${formStyles.input} ${formStyles.textarea}`),
              h.OnKeyDownPreventDefault(cancelOnEscape),
            ]),
          ],
        ),
    },
    h,
  )

const formView = (
  open: OpenModel,
  inputs: ViewInputs,
  h: HtmlBuilder<Message>,
): Html =>
  h.form(
    [
      h.Class(styles.form),
      h.AriaLabel(`New Task in ${inputs.columnName}`),
      h.OnSubmit(Message.SubmittedForm()),
    ],
    [
      Submission.match(open.submission, {
        Failed: ({ error }) => formErrorView(errorMessage(error), h),
        Idle: () => h.empty,
        Submitting: () => h.empty,
      }),
      titleFieldView(open, h),
      descriptionFieldView(open, h),
      h.div(
        [h.Class(styles.actions)],
        [
          Button.view(
            {
              onClick: Message.CancelledNewTask(),
              toView: attributes =>
                h.button(
                  [...attributes.button, h.Class(formStyles.secondaryButton)],
                  ['Cancel'],
                ),
            },
            h,
          ),
          submitButtonView(
            isSubmitting(open.submission) ? 'Adding…' : 'Add Task',
            !canSubmit(open),
            h,
          ),
        ],
      ),
    ],
  )

/** Adds a Task to the bottom of a Column. */
export const view = Submodel.defineView<Model, Message, ViewInputs>(
  (model, inputs, h) =>
    Model.match(model, {
      Closed: () => addTaskButtonView(inputs, h),
      Open: open =>
        open.columnId === inputs.columnId
          ? formView(open, inputs, h)
          : addTaskButtonView(inputs, h),
    }),
)
