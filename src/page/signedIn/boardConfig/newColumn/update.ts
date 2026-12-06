import { Match, String } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api } from '../../../../api/client'
import { type AccessToken } from '../../../../domain/session'
import { Submission, isSubmitting } from '../../../../ui/submission'
import { CreateColumn, FocusNameInput } from './command'
import { Message, OutMessage } from './message'
import { Model } from './model'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>

type OpenModel = typeof Model.Open.Type

/** Where a new Column goes: the Board it joins and its Position there. */
export type Placement = Readonly<{
  token: AccessToken
  boardId: string
  position: number
}>

const emptyForm = (): Update.Return<Model, Message> => ({
  model: Model.Open({ name: '', submission: Submission.Idle() }),
  commands: [FocusNameInput()],
})

export const canSubmit = (open: OpenModel): boolean =>
  String.isNonEmpty(String.trim(open.name)) && !isSubmitting(open.submission)

const isSubmittingForm = (model: Model): boolean =>
  model._tag === 'Open' && isSubmitting(model.submission)

const whenOpen = (
  model: Model,
  onOpen: (open: OpenModel) => UpdateReturn,
): UpdateReturn =>
  Match.value(model).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.tag('Open', onOpen),
    Match.orElse(() => ({ model })),
  )

// UPDATE

/**
 * The form stays open after a Column is added, empty and focused, ready for
 * the next one. A result that arrives after the form was closed or sent again
 * leaves the form alone.
 */
export const update = (model: Model, message: Message, placement: Placement) =>
  Message.match<UpdateReturn>(message, {
    ClickedAddColumn: emptyForm,

    CancelledNewColumn: () => ({ model: Model.Closed() }),

    UpdatedName: ({ value }) =>
      whenOpen(model, open => ({
        model: modifyFields(open, { name: () => value }),
      })),

    SubmittedForm: () =>
      whenOpen(model, open => {
        if (!canSubmit(open)) {
          return { model }
        }
        return {
          model: modifyFields(open, {
            submission: () => Submission.Submitting(),
          }),
          commands: [
            CreateColumn({
              token: placement.token,
              boardId: placement.boardId,
              name: String.trim(open.name),
              position: placement.position,
            }),
          ],
        }
      }),

    SucceededCreateColumn: ({ column }) => {
      const createdColumn = OutMessage.CreatedColumn({ column })
      if (isSubmittingForm(model)) {
        return Update.withOutMessage(emptyForm(), createdColumn)
      }
      return { model, outMessage: createdColumn }
    },

    FailedCreateColumn: ({ error }) => {
      if (error._tag === 'Unauthorized') {
        return { model, outMessage: OutMessage.ExpiredSession() }
      }
      return whenOpen(model, open =>
        isSubmitting(open.submission)
          ? {
              model: modifyFields(open, {
                submission: () => Submission.Failed({ error }),
              }),
            }
          : { model },
      )
    },

    CompletedFocusNameInput: () => ({ model }),
  })
