import { Submodel } from 'foldkit'

import { textFieldView, textareaFieldView } from '../../../ui/form'
import { formDialogView } from '../../../ui/formDialog'
import { prefixErrorTexts, prefixFieldView } from '../../../ui/prefixField'
import { Message } from './message'
import {
  Model,
  NAME_FIELD_ID,
  PREFIX_FIELD_ID,
  canSubmit,
  prefixOf,
} from './model'

// VIEW

const DESCRIPTION_ROWS = 4

/** A button that opens a dialog with the form for creating a Project. */
export const view = Submodel.defineView<Model, Message>((model, h) => {
  const prefix = prefixOf(model)
  return formDialogView(
    {
      slotId: 'new-project-dialog',
      title: 'New Project',
      openLabel: 'New Project',
      submitLabel: 'Create Project',
      submittingLabel: 'Creating…',
      dialog: model.dialog,
      submission: model.submission,
      errorTexts: prefixErrorTexts(prefix),
      isSubmittable: canSubmit(model),
      fields: [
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
        prefixFieldView(
          {
            id: PREFIX_FIELD_ID,
            prefix,
            onInput: value => Message.UpdatedPrefix({ value }),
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
      ],
      onOpen: Message.ClickedNewProject(),
      onSubmit: Message.SubmittedForm(),
      toDialogMessage: message => Message.GotDialogMessage({ message }),
    },
    h,
  )
})
