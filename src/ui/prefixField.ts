import { Option, String } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'

import { PREFIX_RULE, prefixProblem } from '../domain/project'
import { textFieldView } from './form'
import { type ErrorTextOverrides } from './submission'

const PREFIX_HINT = `Starts the Task Reference of every Task in this Project, like WEB-42. ${PREFIX_RULE}`

/** What a form says when the API refuses its Prefix. */
export const prefixErrorTexts = (prefix: string): ErrorTextOverrides => ({
  Conflict: () =>
    `Another Project already uses the Prefix ${prefix}. Pick another one.`,
  BadRequest: () =>
    `${prefix} can't be used as a Prefix. A Prefix is ${PREFIX_RULE}`,
})

type PrefixFieldConfig<Message> = Readonly<{
  id: string
  prefix: string
  onInput: (value: string) => Message
}>

/** A Prefix field that explains the rules, or what is wrong with the Prefix. */
export const prefixFieldView = <Message>(
  config: PrefixFieldConfig<Message>,
  h: HtmlBuilder<Message>,
): Html => {
  const maybeProblem = String.isEmpty(config.prefix)
    ? Option.none()
    : prefixProblem(config.prefix)
  return textFieldView(
    {
      id: config.id,
      label: 'Prefix',
      type: 'text',
      autocomplete: 'off',
      value: config.prefix,
      onInput: config.onInput,
      description: Option.getOrElse(maybeProblem, () => PREFIX_HINT),
      isInvalid: Option.isSome(maybeProblem),
    },
    h,
  )
}
