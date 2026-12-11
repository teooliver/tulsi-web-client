import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'

import { Dialog } from '@foldkit/ui'

import { ApiError } from '../../api/client'
import { Board, Project, User } from '../../api/generated'
import * as BoardPage from './board'
import * as BoardConfigPage from './boardConfig'
import * as EditProject from './editProject'
import * as NewBoard from './newBoard'
import * as NewProject from './newProject'
import * as TaskPage from './task'

// MESSAGE

export const Message = defineMessageUnion({
  ClickedSignOut: {},
  ClickedRetryFetchBoards: {},
  ClickedRetryFetchProjects: {},
  SucceededFetchCurrentUser: { user: User },
  FailedFetchCurrentUser: { error: ApiError },
  SucceededFetchBoards: { boards: Schema.Array(Board) },
  FailedFetchBoards: { error: ApiError },
  SucceededFetchProjects: { projects: Schema.Array(Project) },
  FailedFetchProjects: { error: ApiError },
  GotNewBoardMessage: { message: NewBoard.Message },
  GotNewProjectMessage: { message: NewProject.Message },
  ClickedEditProject: { project: Project },
  GotEditProjectMessage: { message: EditProject.Message },
  GotBoardPageMessage: { message: BoardPage.Message },
  GotBoardConfigPageMessage: { message: BoardConfigPage.Message },
  GotTaskPageMessage: { message: TaskPage.Message },
  GotTaskDialogMessage: { message: Dialog.Message },
  CompletedNavigateToBoard: {},
})
export type Message = typeof Message.Type

// OUT MESSAGE

export const OutMessage = defineMessageUnion({
  RequestedSignOut: {},
})
export type OutMessage = typeof OutMessage.Type
