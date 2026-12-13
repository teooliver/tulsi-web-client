import { Schema, String } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { Dialog } from '@foldkit/ui'

import { isValidPrefix, suggestPrefix } from '../../../domain/project'
import { Submission, canSubmitWith } from '../../../ui/submission'

// MODEL

export const NAME_FIELD_ID = 'project-name'
export const PREFIX_FIELD_ID = 'project-prefix'

/**
 * The Prefix follows the name (`Website` → `WEBS`) until the User types one
 * of their own.
 */
export const PrefixField = defineTaggedUnion({
  Suggested: {},
  Typed: { value: Schema.String },
})
export type PrefixField = typeof PrefixField.Type

export const Model = Schema.Struct({
  dialog: Dialog.Model,
  name: Schema.String,
  prefixField: PrefixField,
  description: Schema.String,
  submission: Submission,
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model =>
  Model.make({
    dialog: Dialog.init({
      id: 'new-project-dialog',
      focusSelector: `#${NAME_FIELD_ID}`,
    }),
    name: '',
    prefixField: PrefixField.Suggested(),
    description: '',
    submission: Submission.Idle(),
  })

/** The Prefix the form shows and sends. */
export const prefixOf = (model: Model): string =>
  PrefixField.match(model.prefixField, {
    Suggested: () => suggestPrefix(String.trim(model.name)),
    Typed: ({ value }) => value,
  })

/**
 * The form can be sent once it has a name and a valid Prefix and is not
 * already sending.
 */
export const canSubmit = (model: Model): boolean =>
  isValidPrefix(prefixOf(model)) &&
  canSubmitWith(model.submission, [model.name])
