import { Schema } from 'effect'

import { Dialog } from '@foldkit/ui'

import { Submission } from '../../../ui/submission'

// MODEL

export const NAME_FIELD_ID = 'project-name'

export const Model = Schema.Struct({
  dialog: Dialog.Model,
  name: Schema.String,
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
    description: '',
    submission: Submission.Idle(),
  })
