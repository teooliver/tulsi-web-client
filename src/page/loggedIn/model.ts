import { Schema } from 'effect'
import { taggedStruct } from 'foldkit/schema'

import { Dialog } from '@foldkit/ui'

import { Board, Project } from '../../api/generated'
import { Session } from '../../domain/session'
import { LoggedInRoute } from '../../route'
import * as RemoteData from '../../ui/remoteData'
import * as BoardPage from './board'
import * as BoardConfigPage from './boardConfig'
import * as EditProject from './editProject'
import * as EditTask from './editTask'
import * as NewBoard from './newBoard'
import * as NewProject from './newProject'
import * as ProjectPage from './project'
import * as TaskPage from './task'

// MODEL

export const BoardList = RemoteData.Remote(Schema.Array(Board))
export type BoardList = RemoteData.Remote<ReadonlyArray<Board>>

export const ProjectList = RemoteData.Remote(Schema.Array(Project))
export type ProjectList = RemoteData.Remote<ReadonlyArray<Project>>

export const Model = taggedStruct('LoggedIn', {
  route: LoggedInRoute,
  session: Session,
  boardList: BoardList,
  newBoard: NewBoard.Model,
  projectList: ProjectList,
  newProject: NewProject.Model,
  editProject: EditProject.Model,
  projectPage: ProjectPage.Model,
  boardPage: BoardPage.Model,
  boardConfigPage: BoardConfigPage.Model,
  taskPage: TaskPage.Model,
  taskDialog: Dialog.Model,
  editTask: EditTask.Model,
})
export type Model = typeof Model.Type

// INIT

export const init = (route: LoggedInRoute, session: Session): Model =>
  Model({
    route,
    session,
    boardList: RemoteData.idle(),
    newBoard: NewBoard.init(),
    projectList: RemoteData.idle(),
    newProject: NewProject.init(),
    editProject: EditProject.init(),
    projectPage: ProjectPage.init(),
    boardPage: BoardPage.init(),
    boardConfigPage: BoardConfigPage.init(),
    taskPage: TaskPage.init(),
    taskDialog: Dialog.init({ id: 'task-dialog' }),
    editTask: EditTask.init(),
  })
