import { Equal, Option, flow } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button, Input, Textarea } from '@foldkit/ui'

import styles from './form.module.css'

export { styles as formStyles }

/** Sends `onEscape` when Escape is pressed in the field, if it is given. */
const escapeAttributes = <Message>(
  onEscape: Message | undefined,
  h: HtmlBuilder<Message>,
) =>
  onEscape === undefined
    ? []
    : [
        h.OnKeyDownPreventDefault(
          flow(
            Option.liftPredicate(Equal.equals('Escape')),
            Option.map(() => onEscape),
          ),
        ),
      ]

type TextFieldConfig<Message> = Readonly<{
  id: string
  label: string
  type: 'text' | 'email' | 'password'
  autocomplete: string
  value: string
  onInput: (value: string) => Message
  onEscape?: Message
}>

export const textFieldView = <Message>(
  config: TextFieldConfig<Message>,
  h: HtmlBuilder<Message>,
): Html =>
  Input.view(
    {
      id: config.id,
      name: config.id,
      type: config.type,
      value: config.value,
      onInput: config.onInput,
      toView: attributes =>
        h.div(
          [h.Class(styles.field)],
          [
            h.label(
              [...attributes.label, h.Class(styles.label)],
              [config.label],
            ),
            h.input([
              ...attributes.input,
              h.Autocomplete(config.autocomplete),
              h.Class(styles.input),
              ...escapeAttributes(config.onEscape, h),
            ]),
          ],
        ),
    },
    h,
  )

type TextareaFieldConfig<Message> = Readonly<{
  id: string
  label: string
  value: string
  rows: number
  onInput: (value: string) => Message
  onEscape?: Message
}>

export const textareaFieldView = <Message>(
  config: TextareaFieldConfig<Message>,
  h: HtmlBuilder<Message>,
): Html =>
  Textarea.view(
    {
      id: config.id,
      name: config.id,
      value: config.value,
      rows: config.rows,
      onInput: config.onInput,
      toView: attributes =>
        h.div(
          [h.Class(styles.field)],
          [
            h.label(
              [...attributes.label, h.Class(styles.label)],
              [config.label],
            ),
            h.textarea([
              ...attributes.textarea,
              h.Class(`${styles.input} ${styles.textarea}`),
              ...escapeAttributes(config.onEscape, h),
            ]),
          ],
        ),
    },
    h,
  )

export const submitButtonView = <Message>(
  label: string,
  isDisabled: boolean,
  h: HtmlBuilder<Message>,
): Html =>
  Button.view(
    {
      type: 'submit',
      isDisabled,
      toView: attributes =>
        h.button([...attributes.button, h.Class(styles.button)], [label]),
    },
    h,
  )

export const formErrorView = <Message>(
  message: string,
  h: HtmlBuilder<Message>,
): Html => h.p([h.Role('alert'), h.Class(styles.error)], [message])
