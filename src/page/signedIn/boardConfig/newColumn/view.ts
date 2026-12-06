import { Equal, Option, flow } from 'effect'
import { Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Input } from '@foldkit/ui'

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
import { Model, NAME_INPUT_ID } from './model'
import { canSubmit } from './update'
import styles from './view.module.css'

// VIEW

type OpenModel = typeof Model.Open.Type

const errorMessage = (error: ApiError): string =>
  ApiError.match(error, {
    BadRequest: ({ message }) => message,
    NetworkError: () => NETWORK_ERROR,
    Unauthorized: () => UNEXPECTED_ERROR,
    NotFound: () => 'This Board no longer exists.',
    Conflict: () => UNEXPECTED_ERROR,
    ServerError: () => UNEXPECTED_ERROR,
    InvalidResponse: () => UNEXPECTED_ERROR,
  })

const addColumnButtonView = (h: HtmlBuilder<Message>): Html =>
  Button.view(
    {
      onClick: Message.ClickedAddColumn(),
      toView: attributes =>
        h.button(
          [...attributes.button, h.Class(styles.addColumn)],
          ['+ Add Column'],
        ),
    },
    h,
  )

const nameFieldView = (open: OpenModel, h: HtmlBuilder<Message>): Html =>
  Input.view(
    {
      id: NAME_INPUT_ID,
      name: NAME_INPUT_ID,
      value: open.name,
      onInput: value => Message.UpdatedName({ value }),
      toView: attributes =>
        h.div(
          [h.Class(formStyles.field)],
          [
            h.label(
              [...attributes.label, h.Class(formStyles.label)],
              ['Column name'],
            ),
            h.input([
              ...attributes.input,
              h.Autocomplete('off'),
              h.Class(formStyles.input),
              h.OnKeyDownPreventDefault(
                flow(
                  Option.liftPredicate(Equal.equals('Escape')),
                  Option.map(() => Message.CancelledNewColumn()),
                ),
              ),
            ]),
          ],
        ),
    },
    h,
  )

const formView = (open: OpenModel, h: HtmlBuilder<Message>): Html =>
  h.form(
    [
      h.Class(styles.form),
      h.AriaLabel('New Column'),
      h.OnSubmit(Message.SubmittedForm()),
    ],
    [
      Submission.match(open.submission, {
        Failed: ({ error }) => formErrorView(errorMessage(error), h),
        Idle: () => h.empty,
        Submitting: () => h.empty,
      }),
      nameFieldView(open, h),
      h.div(
        [h.Class(styles.actions)],
        [
          Button.view(
            {
              onClick: Message.CancelledNewColumn(),
              toView: attributes =>
                h.button(
                  [...attributes.button, h.Class(formStyles.secondaryButton)],
                  ['Cancel'],
                ),
            },
            h,
          ),
          submitButtonView(
            isSubmitting(open.submission) ? 'Adding…' : 'Add Column',
            !canSubmit(open),
            h,
          ),
        ],
      ),
    ],
  )

/** Adds a Column at the end of a Board. */
export const view = Submodel.defineView<Model, Message>((model, h) =>
  Model.match(model, {
    Closed: () => addColumnButtonView(h),
    Open: open => formView(open, h),
  }),
)
