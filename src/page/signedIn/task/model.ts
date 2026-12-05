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

export const TaskDetail = defineTaggedUnion({
  NotAsked: {},
  Loading: { taskId: Schema.String },
  Failed: { taskId: Schema.String, error: ApiError },
  Loaded: { taskDetails: TaskDetails },
})
export type TaskDetail = typeof TaskDetail.Type

/** Whether there are History Events older than the ones shown. */
export const OlderHistory = defineTaggedUnion({
  NoneLeft: {},
  Available: {},
  Loading: {},
  Failed: { error: ApiError },
})
export type OlderHistory = typeof OlderHistory.Type

/**
 * A Task's History, newest History Event first. History is only fetched when
 * a User asks for it on the Task page, so `NotAsked` also means hidden.
 */
export const HistoryDetail = defineTaggedUnion({
  NotAsked: {},
  Loading: { taskId: Schema.String },
  Failed: { taskId: Schema.String, error: ApiError },
  Loaded: {
    taskId: Schema.String,
    historyEvents: Schema.Array(HistoryEvent),
    historyNames: HistoryNames,
    olderHistory: OlderHistory,
  },
})
export type HistoryDetail = typeof HistoryDetail.Type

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
    taskDetail: TaskDetail.NotAsked(),
    historyDetail: HistoryDetail.NotAsked(),
    actionsMenu: Menu.init({ id: 'task-actions' }),
  })
