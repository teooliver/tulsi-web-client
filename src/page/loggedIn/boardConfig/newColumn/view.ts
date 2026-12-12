import { Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button } from '@foldkit/ui'

import {
  formStyles,
  submitButtonView,
  textFieldView,
} from '../../../../ui/form'
import {
  type ErrorTextOverrides,
  isSubmitting,
  submissionErrorView,
} from '../../../../ui/submission'
import { Message } from './message'
import { Model, NAME_INPUT_ID, canSubmit } from './model'
import styles from './view.module.css'

// VIEW

type OpenModel = typeof Model.Open.Type

const errorTexts: ErrorTextOverrides = {
  NotFound: () => 'This Board no longer exists.',
}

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
  textFieldView(
    {
      id: NAME_INPUT_ID,
      label: 'Column name',
      type: 'text',
      autocomplete: 'off',
      value: open.name,
      onInput: value => Message.UpdatedName({ value }),
      onEscape: Message.CancelledNewColumn(),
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
      submissionErrorView(open.submission, h, errorTexts),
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
