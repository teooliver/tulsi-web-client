import { Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

import { Menu } from '@foldkit/ui'

import { ApiError } from '../../../api/client'
import {
  TaskHistory as HistoryEvent,
  Label,
  Project,
  Task,
  User,
} from '../../../api/generated'
import { HistoryNames } from '../../../domain/taskHistory'
import { ForKey, idle } from '../../../ui/remoteData'

// MODEL

/**
 * A Task with the Users, Project and Labels it refers to. An Author, Assignee
 * or Project is absent when the Task has none or it no longer exists.
 */
export const TaskDetails = Schema.Struct({
  task: Task,
  labels: Schema.Array(Label),
  maybeAuthor: Schema.Option(User),
  maybeAssignee: Schema.Option(User),
  maybeProject: Schema.Option(Project),
})
export type TaskDetails = typeof TaskDetails.Type

/** The Task being shown, loaded by the id or Task Reference in its link. */
export const TaskDetail = ForKey(TaskDetails)
export type TaskDetail = ForKey<TaskDetails>

/** Whether there are History Events older than the ones shown. */
export const OlderHistory = defineTaggedUnion({
  NoneLeft: {},
  Available: {},
  Loading: {},
  Failed: { error: ApiError },
})
export type OlderHistory = typeof OlderHistory.Type

/** A Task's History, newest History Event first. */
export const LoadedHistory = Schema.Struct({
  historyEvents: Schema.Array(HistoryEvent),
  historyNames: HistoryNames,
  olderHistory: OlderHistory,
})
export type LoadedHistory = typeof LoadedHistory.Type

/**
 * The shown Task's History, loaded by the Task's id. History is only fetched
 * when a User asks for it on the Task page, so Idle also means hidden.
 */
export const HistoryDetail = ForKey(LoadedHistory)
export type HistoryDetail = ForKey<LoadedHistory>

/** What the Task page's actions Menu can do. */
export const TaskAction = Schema.Literals(['ShowHistory', 'HideHistory'])
export type TaskAction = typeof TaskAction.Type

export const ActionsMenu = Menu.create<TaskAction>()

export const Model = Schema.Struct({
  taskDetail: TaskDetail,
  historyDetail: HistoryDetail,
  actionsMenu: Menu.Model,
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model =>
  Model.make({
    taskDetail: idle(),
    historyDetail: idle(),
    actionsMenu: Menu.init({ id: 'task-actions' }),
  })
