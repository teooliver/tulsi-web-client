import { Schema } from 'effect'
import { AsyncData } from 'foldkit'
import { taggedStruct } from 'foldkit/schema'

import { Dialog } from '@foldkit/ui'

import { Board, Project } from '../../api/generated'
import { Session } from '../../domain/session'
import { SignedInRoute } from '../../route'
import { ApiData } from '../../ui/remoteData'
import * as BoardPage from './board'
import * as BoardConfigPage from './boardConfig'
import * as EditProject from './editProject'
import * as NewBoard from './newBoard'
import * as NewProject from './newProject'
import * as TaskPage from './task'

// MODEL

export const BoardList = ApiData(Schema.Array(Board))
export type BoardList = ApiData<ReadonlyArray<Board>>

export const ProjectList = ApiData(Schema.Array(Project))
export type ProjectList = ApiData<ReadonlyArray<Project>>

export const Model = taggedStruct('SignedIn', {
  route: SignedInRoute,
  session: Session,
  boardList: BoardList.schema,
  newBoard: NewBoard.Model,
  projectList: ProjectList.schema,
  newProject: NewProject.Model,
  editProject: EditProject.Model,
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
    boardList: AsyncData.Idle(),
    newBoard: NewBoard.init(),
    projectList: AsyncData.Idle(),
    newProject: NewProject.init(),
    editProject: EditProject.init(),
    boardPage: BoardPage.init(),
    boardConfigPage: BoardConfigPage.init(),
    taskPage: TaskPage.init(),
    taskDialog: Dialog.init({ id: 'task-dialog' }),
  })
