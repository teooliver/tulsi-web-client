import { Schema } from 'effect'
import { defineTaggedUnion, taggedStruct } from 'foldkit/schema'

import { Dialog } from '@foldkit/ui'

import { ApiError } from '../../api/client'
import { Board, Project } from '../../api/generated'
import { Session } from '../../domain/session'
import { SignedInRoute } from '../../route'
import * as BoardPage from './board'
import * as BoardConfigPage from './boardConfig'
import * as NewBoard from './newBoard'
import * as NewProject from './newProject'
import * as TaskPage from './task'

// MODEL

export const BoardList = defineTaggedUnion({
  NotAsked: {},
  Loading: {},
  Failed: { error: ApiError },
  Loaded: { boards: Schema.Array(Board) },
})
export type BoardList = typeof BoardList.Type

export const ProjectList = defineTaggedUnion({
  NotAsked: {},
  Loading: {},
  Failed: { error: ApiError },
  Loaded: { projects: Schema.Array(Project) },
})
export type ProjectList = typeof ProjectList.Type

export const Model = taggedStruct('SignedIn', {
  route: SignedInRoute,
  session: Session,
  boardList: BoardList,
  newBoard: NewBoard.Model,
  projectList: ProjectList,
  newProject: NewProject.Model,
  boardPage: BoardPage.Model,
  boardConfigPage: BoardConfigPage.Model,
  taskPage: TaskPage.Model,
  taskDialog: Dialog.Model,
})
export type Model = typeof Model.Type

// INIT

export const init = (route: SignedInRoute, session: Session): Model =>
  Model({
    route,
    session,
    boardList: BoardList.NotAsked(),
    newBoard: NewBoard.init(),
    projectList: ProjectList.NotAsked(),
    newProject: NewProject.init(),
    boardPage: BoardPage.init(),
    boardConfigPage: BoardConfigPage.init(),
    taskPage: TaskPage.init(),
    taskDialog: Dialog.init({ id: 'task-dialog' }),
  })
