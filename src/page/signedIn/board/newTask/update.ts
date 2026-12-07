import { Match, String } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { type Api } from '../../../../api/client'
import { type AccessToken } from '../../../../domain/session'
import { Submission, isSubmitting } from '../../../../ui/submission'
import { CreateTask, FocusAddTaskButton, FocusTitleInput } from './command'
import { Message, OutMessage } from './message'
import { Model } from './model'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>
type OpenModel = typeof Model.Open.Type

/** Closes the form, putting focus back on its Column's "+ Add Task" button. */
const closedForm = (columnId: string): Update.Return<Model, Message> => ({
  model: Model.Closed(),
  commands: [FocusAddTaskButton({ columnId })],
})

const emptyForm = (columnId: string): Update.Return<Model, Message> => ({
  model: Model.Open({
    columnId,
    title: '',
    description: '',
    submission: Submission.Idle(),
  }),
  commands: [FocusTitleInput()],
})

export const canSubmit = (open: OpenModel): boolean =>
  String.isNonEmpty(String.trim(open.title)) && !isSubmitting(open.submission)

const whenOpen = (
  model: Model,
  onOpen: (open: OpenModel) => UpdateReturn,
): UpdateReturn =>
  Match.value(model).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.tag('Open', onOpen),
    Match.orElse(() => ({ model })),
  )

const isSubmittingIn = (model: Model, columnId: string): boolean =>
  model._tag === 'Open' &&
  model.columnId === columnId &&
  isSubmitting(model.submission)

// UPDATE

/**
 * The form closes once its Task is added. A result that arrives after the form
 * was closed, moved to another Column or sent again leaves the form alone.
 */
export const update = (model: Model, message: Message, token: AccessToken) =>
  Message.match<UpdateReturn>(message, {
    ClickedAddTask: ({ columnId }) => emptyForm(columnId),

    CancelledNewTask: () =>
      Match.value(model).pipe(
        Match.withReturnType<UpdateReturn>(),
        Match.tag('Open', ({ columnId }) => closedForm(columnId)),
        Match.orElse(() => ({ model })),
      ),

    UpdatedTitle: ({ value }) =>
      whenOpen(model, open => ({
        model: modifyFields(open, { title: () => value }),
      })),

    UpdatedDescription: ({ value }) =>
      whenOpen(model, open => ({
        model: modifyFields(open, { description: () => value }),
      })),

    SubmittedForm: () =>
      whenOpen(model, open => {
        if (!canSubmit(open)) {
          return { model }
        }
        const description = String.trim(open.description)
        return {
          model: modifyFields(open, {
            submission: () => Submission.Submitting(),
          }),
          commands: [
            CreateTask({
              token,
              columnId: open.columnId,
              title: String.trim(open.title),
              description: String.isNonEmpty(description) ? description : null,
            }),
          ],
        }
      }),

    SucceededCreateTask: ({ columnId, task }) => {
      const createdTask = OutMessage.CreatedTask({ columnId, task })
      if (isSubmittingIn(model, columnId)) {
        return Update.withOutMessage(closedForm(columnId), createdTask)
      }
      return { model, outMessage: createdTask }
    },

    FailedCreateTask: ({ columnId, error }) => {
      if (error._tag === 'Unauthorized') {
        return { model, outMessage: OutMessage.ExpiredSession() }
      }
      return whenOpen(model, open =>
        isSubmittingIn(open, columnId)
          ? {
              model: modifyFields(open, {
                submission: () => Submission.Failed({ error }),
              }),
            }
          : { model },
      )
    },

    CompletedFocusTitleInput: () => ({ model }),
    CompletedFocusAddTaskButton: () => ({ model }),
  })
