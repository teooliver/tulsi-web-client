import { Array, DateTime, Match, Option, String } from 'effect'
import { AsyncData, Submodel } from 'foldkit'
import {
  type ChildAttribute,
  Html,
  HtmlBuilder,
  childAttributes,
} from 'foldkit/html'

import { Button, Dialog } from '@foldkit/ui'

import { type ApiError } from '../../../api/client'
import {
  type TaskHistory as HistoryEvent,
  type Label,
  type Task,
} from '../../../api/generated'
import { estimateText } from '../../../domain/estimate'
import {
  type HistoryNames,
  describeHistoryEvent,
} from '../../../domain/taskHistory'
import { formStyles } from '../../../ui/form'
import formDialogStyles from '../../../ui/formDialog.module.css'
import {
  failedView,
  loadFailedView,
  loadingView,
  statusView,
} from '../../../ui/notice'
import {
  type ErrorTextOverrides,
  isSubmitting,
  submissionErrorView,
} from '../../../ui/submission'
import { editTaskButtonView } from '../editTask'
import { Message } from './message'
import {
  ActionsMenu,
  DELETE_CANCEL_BUTTON_ID,
  HistoryDetail,
  Model,
  OlderHistory,
  type TaskAction,
  type TaskDetails,
} from './model'
import styles from './view.module.css'

// VIEW

/** Where the Task is shown: on its own page or in a dialog over its Board. */
export type Placement = 'Page' | 'Dialog'

export type ViewInputs = Readonly<{
  placement: Placement
  titleAttributes: ReadonlyArray<ChildAttribute>
}>

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: 'medium',
  timeStyle: 'short',
}

const timeView = (isoDateTime: string, h: HtmlBuilder<Message>): Html =>
  h.time(
    [h.Datetime(isoDateTime)],
    [
      Option.match(DateTime.make(isoDateTime), {
        onNone: () => isoDateTime,
        onSome: dateTime => DateTime.formatLocal(dateTime, DATE_FORMAT),
      }),
    ],
  )

const titleView = (
  inputs: ViewInputs,
  title: string,
  h: HtmlBuilder<Message>,
): Html =>
  Match.value(inputs.placement).pipe(
    Match.withReturnType<Html>(),
    Match.when('Page', () =>
      h.h1([...inputs.titleAttributes, h.Class(styles.title)], [title]),
    ),
    Match.when('Dialog', () =>
      h.h2([...inputs.titleAttributes, h.Class(styles.title)], [title]),
    ),
    Match.exhaustive,
  )

// ACTIONS MENU

const TASK_ACTION_TEXT: Readonly<Record<TaskAction, string>> = {
  ShowHistory: 'Show History',
  HideHistory: 'Hide History',
  DeleteTask: 'Delete Task',
}

const taskActions = (model: Model): ReadonlyArray<TaskAction> => [
  AsyncData.isIdle(model.historyDetail.data) ? 'ShowHistory' : 'HideHistory',
  'DeleteTask',
]

/** Less common things to do with a Task. Only on the Task page. */
const actionsMenuView = (model: Model, h: HtmlBuilder<Message>): Html =>
  h.submodel({
    slotId: 'task-actions',
    model: model.actionsMenu,
    view: ActionsMenu.view,
    viewInputs: {
      items: taskActions(model),
      itemToConfig: (taskAction, { isActive }) => ({
        className: isActive
          ? `${styles.actionsItem} ${styles.actionsItemActive}`
          : styles.actionsItem,
        content: h.span([], [TASK_ACTION_TEXT[taskAction]]),
      }),
      buttonContent: h.span([h.AriaHidden(true)], ['⋯']),
      buttonClassName: styles.actionsButton,
      buttonAttributes: childAttributes([h.AriaLabel('Task actions')]),
      itemsClassName: styles.actionsItems,
      anchor: { placement: 'bottom-end', gap: 4 },
    },
    toParentMessage: message => Message.GotActionsMenuMessage({ message }),
  })

/**
 * On its own page a Task shows its Task Reference and the actions Menu. A
 * dialog links to the Task page instead. Both can edit the Task.
 */
const headerView = (
  model: Model,
  inputs: ViewInputs,
  task: Task,
  h: HtmlBuilder<Message>,
): Html =>
  Match.value(inputs.placement).pipe(
    Match.withReturnType<Html>(),
    Match.when('Page', () =>
      h.header(
        [h.Class(styles.header)],
        [
          h.div(
            [],
            [
              h.p([h.Class(styles.reference)], [task.reference]),
              titleView(inputs, task.title, h),
            ],
          ),
          h.div(
            [h.Class(styles.headerActions)],
            [
              editTaskButtonView(Message.ClickedEditTask(), h),
              actionsMenuView(model, h),
            ],
          ),
        ],
      ),
    ),
    Match.when('Dialog', () =>
      h.header(
        [h.Class(styles.header)],
        [
          titleView(inputs, task.title, h),
          h.div(
            [h.Class(styles.headerActions)],
            [editTaskButtonView(Message.ClickedEditTask(), h)],
          ),
        ],
      ),
    ),
    Match.exhaustive,
  )

const labelView = (label: Label, h: HtmlBuilder<Message>): Html =>
  h.keyed('li')(
    label.id,
    [h.Class(styles.label)],
    [
      Option.match(Option.fromNullishOr(label.color), {
        onNone: () => h.empty,
        onSome: color =>
          h.span([
            h.Class(styles.labelSwatch),
            h.Style({ backgroundColor: color }),
            h.AriaHidden(true),
          ]),
      }),
      label.name,
    ],
  )

const labelsView = (
  labels: ReadonlyArray<Label>,
  h: HtmlBuilder<Message>,
): Html =>
  Array.match(labels, {
    onEmpty: () => h.span([h.Class(styles.none)], ['No Labels']),
    onNonEmpty: nonEmptyLabels =>
      h.ul(
        [h.Class(styles.labels)],
        Array.map(nonEmptyLabels, label => labelView(label, h)),
      ),
  })

const namedOrNone = <A extends Readonly<{ name: string }>>(
  maybeNamed: Option.Option<A>,
  noneText: string,
  h: HtmlBuilder<Message>,
): Html =>
  Option.match(maybeNamed, {
    onNone: () => h.span([h.Class(styles.none)], [noneText]),
    onSome: ({ name }) => h.span([], [name]),
  })

const estimateView = (task: Task, h: HtmlBuilder<Message>): Html =>
  Option.match(Option.fromNullishOr(task.estimate), {
    onNone: () => h.span([h.Class(styles.none)], ['No estimate']),
    onSome: estimate => h.span([], [estimateText(estimate)]),
  })

const fieldView = (
  term: string,
  definition: Html,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(styles.field)],
    [h.dt([h.Class(styles.term)], [term]), h.dd([], [definition])],
  )

// HISTORY

const historyEventView = (
  historyEvent: HistoryEvent,
  historyNames: HistoryNames,
  h: HtmlBuilder<Message>,
): Html =>
  h.keyed('li')(
    historyEvent.id,
    [h.Class(styles.historyEvent)],
    [
      h.span([], [describeHistoryEvent(historyEvent, historyNames)]),
      h.span(
        [h.Class(styles.historyTime)],
        [timeView(historyEvent.created_at, h)],
      ),
    ],
  )

const showOlderHistoryButton = (label: string, h: HtmlBuilder<Message>) =>
  Button.view(
    {
      onClick: Message.ClickedShowOlderHistory(),
      toView: attributes =>
        h.button(
          [...attributes.button, h.Class(styles.olderHistoryButton)],
          [label],
        ),
    },
    h,
  )

const olderHistoryView = (
  olderHistory: OlderHistory,
  h: HtmlBuilder<Message>,
): Html =>
  OlderHistory.match(olderHistory, {
    NoneLeft: () => h.empty,
    Available: () => showOlderHistoryButton('Show older History', h),
    Loading: () => statusView('Loading older History…', h),
    Failed: () =>
      h.div(
        [h.Class(styles.olderHistoryFailed), h.Role('alert')],
        [
          h.span([], ['Older History could not be loaded.']),
          showOlderHistoryButton('Try again', h),
        ],
      ),
  })

const loadedHistoryView = (
  historyEvents: ReadonlyArray<HistoryEvent>,
  historyNames: HistoryNames,
  olderHistory: OlderHistory,
  h: HtmlBuilder<Message>,
): Html =>
  Array.match(historyEvents, {
    onEmpty: () => statusView('No History yet.', h),
    onNonEmpty: nonEmptyHistoryEvents =>
      h.div(
        [],
        [
          h.ol(
            [h.Class(styles.history)],
            Array.map(nonEmptyHistoryEvents, historyEvent =>
              historyEventView(historyEvent, historyNames, h),
            ),
          ),
          olderHistoryView(olderHistory, h),
        ],
      ),
  })

/** History is only shown on the Task page, once a User asks for it. */
const historyView = (
  historyDetail: HistoryDetail,
  h: HtmlBuilder<Message>,
): Html =>
  AsyncData.matchDataSplitEmpty(historyDetail.data, {
    onIdle: () => h.empty,
    onLoading: () =>
      historySectionView(loadingView(historyDetail, 'Loading History…', h), h),
    onFailure: () =>
      historySectionView(
        failedView(
          {
            text: 'The History could not be loaded.',
            onRetry: Message.ClickedRetryFetchHistory(),
          },
          h,
        ),
        h,
      ),
    onData: ({ historyEvents, historyNames, olderHistory }) =>
      historySectionView(
        loadedHistoryView(historyEvents, historyNames, olderHistory, h),
        h,
      ),
  })

const historySectionView = (content: Html, h: HtmlBuilder<Message>): Html =>
  h.section(
    [h.Class(styles.section)],
    [h.h3([h.Class(styles.sectionTitle)], ['History']), content],
  )

// DELETE

const deleteErrorTexts: ErrorTextOverrides = {
  NotFound: () => 'This Task no longer exists.',
}

const deleteDialogPanelView = (
  model: Model,
  task: Task,
  render: Dialog.RenderInfo,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
  h.div([...render.backdrop, h.Class(formDialogStyles.backdrop)]),
  h.div(
    [...render.panel, h.Class(formDialogStyles.panel)],
    [
      h.h2(
        [...render.title, h.Class(formDialogStyles.title)],
        [`Delete ${task.reference}?`],
      ),
      h.div(
        [h.Class(styles.deleteConfirmation)],
        [
          submissionErrorView(model.deletion, h, deleteErrorTexts),
          h.p(
            [...render.description, h.Class(styles.deleteText)],
            [
              `"${task.title}" will disappear from every Board and list. Its History is kept.`,
            ],
          ),
          h.div(
            [h.Class(formDialogStyles.actions)],
            [
              h.button(
                [
                  ...render.closeButton,
                  h.Id(DELETE_CANCEL_BUTTON_ID),
                  h.Class(formStyles.secondaryButton),
                ],
                ['Cancel'],
              ),
              Button.view(
                {
                  onClick: Message.ClickedConfirmDelete(),
                  isDisabled: isSubmitting(model.deletion),
                  toView: attributes =>
                    h.button(
                      [...attributes.button, h.Class(styles.deleteButton)],
                      [isSubmitting(model.deletion) ? 'Deleting…' : 'Delete'],
                    ),
                },
                h,
              ),
            ],
          ),
        ],
      ),
    ],
  ),
]

/** Asks the User to confirm deleting the Task. Only on the Task page. */
const deleteDialogView = (
  model: Model,
  task: Task,
  h: HtmlBuilder<Message>,
): Html =>
  h.submodel({
    slotId: 'delete-task-dialog',
    model: model.deleteDialog,
    view: Dialog.view,
    viewInputs: {
      hasDescription: true,
      toView: (render: Dialog.RenderInfo) =>
        h.dialog(
          [...render.dialog],
          render.isVisible ? deleteDialogPanelView(model, task, render, h) : [],
        ),
    },
    toParentMessage: message => Message.GotDeleteDialogMessage({ message }),
  })

// TASK

const descriptionView = (description: string, h: HtmlBuilder<Message>) =>
  h.section(
    [h.Class(styles.section)],
    [
      h.h3([h.Class(styles.sectionTitle)], ['Description']),
      String.isNonEmpty(description)
        ? h.p([h.Class(styles.descriptionText)], [description])
        : h.p([h.Class(styles.none)], ['No description']),
    ],
  )

/**
 * The dialog shows what matters at a glance. The Task page adds the Author,
 * the times and the actions Menu.
 */
const loadedView = (
  model: Model,
  inputs: ViewInputs,
  taskDetails: TaskDetails,
  h: HtmlBuilder<Message>,
): Html => {
  const { task, labels, maybeAuthor, maybeAssignee, maybeProject } = taskDetails

  const glanceFields = [
    fieldView('Assignee', namedOrNone(maybeAssignee, 'No one', h), h),
    fieldView('Project', namedOrNone(maybeProject, 'No Project', h), h),
    fieldView('Estimate', estimateView(task, h), h),
    fieldView('Labels', labelsView(labels, h), h),
  ]

  return Match.value(inputs.placement).pipe(
    Match.withReturnType<Html>(),
    Match.when('Dialog', () =>
      h.article(
        [h.Class(styles.task)],
        [
          headerView(model, inputs, task, h),
          h.dl([h.Class(styles.fields)], glanceFields),
          descriptionView(task.description, h),
        ],
      ),
    ),
    Match.when('Page', () =>
      h.article(
        [h.Class(styles.task)],
        [
          headerView(model, inputs, task, h),
          h.dl(
            [h.Class(styles.fields)],
            [
              ...glanceFields,
              fieldView('Author', namedOrNone(maybeAuthor, 'Unknown', h), h),
              fieldView('Created', timeView(task.created_at, h), h),
              fieldView('Updated', timeView(task.updated_at, h), h),
            ],
          ),
          descriptionView(task.description, h),
          historyView(model.historyDetail, h),
          deleteDialogView(model, task, h),
        ],
      ),
    ),
    Match.exhaustive,
  )
}

const taskFailedView = (error: ApiError, h: HtmlBuilder<Message>): Html =>
  loadFailedView(
    error,
    {
      notFoundText: 'This Task does not exist.',
      failedText: 'The Task could not be loaded.',
      onRetry: Message.ClickedRetryFetchTask(),
    },
    h,
  )

/** A heading for the states without a Task, so a dialog always has a name. */
const placeholderView = (
  inputs: ViewInputs,
  status: Html,
  h: HtmlBuilder<Message>,
): Html => h.div([h.Class(styles.task)], [titleView(inputs, 'Task', h), status])

export const view = Submodel.defineView<Model, Message, ViewInputs>(
  (model, inputs, h) =>
    AsyncData.matchDataSplitEmpty(model.taskDetail.data, {
      onIdle: () => placeholderView(inputs, h.empty, h),
      onLoading: () =>
        placeholderView(
          inputs,
          loadingView(model.taskDetail, 'Loading Task…', h),
          h,
        ),
      onFailure: error => placeholderView(inputs, taskFailedView(error, h), h),
      onData: taskDetails => loadedView(model, inputs, taskDetails, h),
    }),
)
