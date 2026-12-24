import { Equal, Option, flow } from 'effect'
import { Attribute, Html, HtmlBuilder } from 'foldkit/html'

import { Button, Input, Select, Textarea } from '@foldkit/ui'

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
  type: 'text' | 'email' | 'password' | 'search'
  autocomplete: string
  /** The on-screen keyboard to show, when the type alone doesn't say. */
  inputMode?: 'decimal'
  value: string
  onInput: (value: string) => Message
  onEscape?: Message
  /** Text under the input, read out with it. Shown as an error when invalid. */
  description?: string
  isInvalid?: boolean
  isReadOnly?: boolean
}>

const descriptionView = <Message>(
  attributes: ReadonlyArray<Attribute<Message>>,
  description: string | undefined,
  isInvalid: boolean,
  h: HtmlBuilder<Message>,
): Html =>
  description === undefined
    ? h.empty
    : h.p(
        [
          ...attributes,
          h.Class(isInvalid ? styles.invalidDescription : styles.description),
        ],
        [description],
      )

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
      hasDescription: config.description !== undefined,
      isInvalid: config.isInvalid ?? false,
      isReadOnly: config.isReadOnly ?? false,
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
              ...(config.inputMode === undefined
                ? []
                : [h.Attribute('inputmode', config.inputMode)]),
              ...escapeAttributes(config.onEscape, h),
            ]),
            descriptionView(
              attributes.description,
              config.description,
              config.isInvalid ?? false,
              h,
            ),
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

type SelectFieldConfig<Message> = Readonly<{
  id: string
  label: string
  value: string
  onChange: (value: string) => Message
}>

/** An `option` of a select, selected when it has the select's `value`. */
export const optionView = <Message>(
  option: Readonly<{ value: string; text: string }>,
  value: string,
  h: HtmlBuilder<Message>,
): Html =>
  h.keyed('option')(
    option.value,
    [h.Value(option.value), h.Selected(option.value === value)],
    [option.text],
  )

export const selectFieldView = <Message>(
  config: SelectFieldConfig<Message>,
  options: ReadonlyArray<Html>,
  h: HtmlBuilder<Message>,
): Html =>
  Select.view(
    {
      id: config.id,
      value: config.value,
      onChange: config.onChange,
      toView: attributes =>
        h.div(
          [h.Class(styles.field)],
          [
            h.label(
              [...attributes.label, h.Class(styles.label)],
              [config.label],
            ),
            h.select([...attributes.select, h.Class(styles.input)], options),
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
