import { Equal, Option, flow } from 'effect'
import { Submodel } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Input } from '@foldkit/ui'

import { formStyles, submitButtonView } from '../../../../ui/form'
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
