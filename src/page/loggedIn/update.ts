import { Array, Match, Option, Result } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Dialog } from '@foldkit/ui'

import { type Api } from '../../api/client'
import { type Board, type Project, type Task } from '../../api/generated'
import {
  type BoardLayout,
  DEFAULT_BOARD_LAYOUT,
} from '../../domain/boardLayout'
import { type Session } from '../../domain/session'
import { type ShownTasks } from '../../domain/shownTasks'
import { type LoggedInRoute } from '../../route'
import { overlayFolds } from '../../ui/overlay'
import * as RemoteData from '../../ui/remoteData'
import * as BoardPage from './board'
import * as BoardConfigPage from './boardConfig'
import {
  FetchBoards,
  FetchProjects,
  NavigateToBoard,
  NavigateToBoards,
  ShowTasksInLink,
  WaitBeforeBoardsLoadingNotice,
  WaitBeforeProjectsLoadingNotice,
} from './command'
import * as EditProject from './editProject'
import * as EditTask from './editTask'
import { Message, OutMessage } from './message'
import { Model, init } from './model'
import * as NewBoard from './newBoard'
import * as NewProject from './newProject'
import * as ProjectPage from './project'
import * as TaskPage from './task'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>
type RouteReturn = Update.Return<Model, Message, Api>
type RouteStep = Update.Step<Model, Message, Api>

/** Boards already shown stay shown while they refresh. */
const fetchBoards = (model: Model): RouteReturn => {
  const boardList = RemoteData.reload(model.boardList)
  return {
    model: modifyFields(model, { boardList: () => boardList }),
    commands: [
      FetchBoards(),
      ...RemoteData.loadingNoticeWait(
        model.boardList,
        boardList,
        WaitBeforeBoardsLoadingNotice,
      ),
    ],
  }
}

/**
 * A created Board joins the shown Boards. Boards that are not shown yet are
 * fetched, so the list includes it.
 */
const addCreatedBoard =
  (board: Board): Update.Step<Model, Message, Api> =>
  model =>
    Option.isSome(RemoteData.getData(model.boardList))
      ? {
          model: modifyFields(model, {
            boardList: boardList =>
              RemoteData.mapData(boardList, Array.append(board)),
          }),
        }
      : fetchBoards(model)

const foldNewBoard = Update.foldChild({
  update: (newBoard: NewBoard.Model, message: NewBoard.Message) =>
    NewBoard.update(newBoard, message),
  read: (model: Model) => Option.some(model.newBoard),
  write: (model, nextNewBoard) =>
    modifyFields(model, { newBoard: () => nextNewBoard }),
  toParentMessage: message => Message.GotNewBoardMessage({ message }),
  foldOutMessage: NewBoard.OutMessage.match<Update.Step<Model, Message, Api>>({
    CreatedBoard: ({ board }) => addCreatedBoard(board),
  }),
})

/** Projects already shown stay shown while they refresh. */
const fetchProjects = (model: Model): RouteReturn => {
  const projectList = RemoteData.reload(model.projectList)
  return {
    model: modifyFields(model, { projectList: () => projectList }),
    commands: [
      FetchProjects(),
      ...RemoteData.loadingNoticeWait(
        model.projectList,
        projectList,
        WaitBeforeProjectsLoadingNotice,
      ),
    ],
  }
}

/**
 * A created Project joins the shown Projects. Projects that are not shown yet
 * are fetched, so the list includes it.
 */
const addCreatedProject =
  (project: Project): Update.Step<Model, Message, Api> =>
  model =>
    Option.isSome(RemoteData.getData(model.projectList))
      ? {
          model: modifyFields(model, {
            projectList: projectList =>
              RemoteData.mapData(projectList, Array.append(project)),
          }),
        }
      : fetchProjects(model)

const foldNewProject = Update.foldChild({
  update: (newProject: NewProject.Model, message: NewProject.Message) =>
    NewProject.update(newProject, message),
  read: (model: Model) => Option.some(model.newProject),
  write: (model, nextNewProject) =>
    modifyFields(model, { newProject: () => nextNewProject }),
  toParentMessage: message => Message.GotNewProjectMessage({ message }),
  foldOutMessage: NewProject.OutMessage.match<Update.Step<Model, Message, Api>>(
    {
      CreatedProject: ({ project }) => addCreatedProject(project),
    },
  ),
})

/** A saved Project replaces its old self, and a deleted one leaves the list. */
const changeShownProjects =
  (
    toNextProjects: (
      projects: ReadonlyArray<Project>,
    ) => ReadonlyArray<Project>,
  ): Update.Step<Model, Message, Api> =>
  model => ({
    model: modifyFields(model, {
      projectList: projectList =>
        RemoteData.mapData(projectList, toNextProjects),
    }),
  })

const foldEditProject = Update.foldChild({
  update: (editProject: EditProject.Model, message: EditProject.Message) =>
    EditProject.update(editProject, message),
  read: (model: Model) => Option.some(model.editProject),
  write: (model, nextEditProject) =>
    modifyFields(model, { editProject: () => nextEditProject }),
  toParentMessage: message => Message.GotEditProjectMessage({ message }),
  foldOutMessage: EditProject.OutMessage.match<
    Update.Step<Model, Message, Api>
  >({
    SavedProject: ({ project }) =>
      changeShownProjects(
        Array.map(shown => (shown.id === project.id ? project : shown)),
      ),
    DeletedProject: ({ projectId }) =>
      changeShownProjects(Array.filter(shown => shown.id !== projectId)),
  }),
})

// ROUTE

const shownBoardId = (route: LoggedInRoute): Option.Option<string> =>
  Match.value(route).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.tag('Board', 'BoardTask', ({ boardId }) => Option.some(boardId)),
    Match.orElse(() => Option.none()),
  )

/** The layout of the Board the route shows, or the default on other pages. */
const shownBoardLayout = (route: LoggedInRoute): BoardLayout =>
  Match.value(route).pipe(
    Match.withReturnType<BoardLayout>(),
    Match.tag('Board', 'BoardTask', ({ layout }) => layout),
    Match.orElse(() => DEFAULT_BOARD_LAYOUT),
  )

const shownTask = (route: LoggedInRoute): Option.Option<string> =>
  Match.value(route).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.tag('BoardTask', 'Task', ({ taskIdOrReference }) =>
      Option.some(taskIdOrReference),
    ),
    Match.orElse(() => Option.none()),
  )

const shownProjectId = (route: LoggedInRoute): Option.Option<string> =>
  route._tag === 'Project' ? Option.some(route.projectId) : Option.none()

/**
 * A Board or Task the previous route already showed is kept as it is. Opening
 * or closing a Task over its Board does not fetch the Board again.
 */
const wasShown = (
  maybeFromRoute: Option.Option<LoggedInRoute>,
  toShownId: (route: LoggedInRoute) => Option.Option<string>,
  id: string,
): boolean => Option.contains(Option.flatMap(maybeFromRoute, toShownId), id)

const loadBoard =
  (boardId: string, maybeFromRoute: Option.Option<LoggedInRoute>): RouteStep =>
  model =>
    wasShown(maybeFromRoute, shownBoardId, boardId)
      ? { model }
      : Update.foldChildInit(BoardPage.load(model.boardPage, boardId), {
          toParentModel: nextBoardPage =>
            modifyFields(model, { boardPage: () => nextBoardPage }),
          toParentMessage: message => Message.GotBoardPageMessage({ message }),
        })

const loadTask =
  (
    taskIdOrReference: string,
    maybeFromRoute: Option.Option<LoggedInRoute>,
  ): RouteStep =>
  model =>
    wasShown(maybeFromRoute, shownTask, taskIdOrReference)
      ? { model }
      : Update.foldChildInit(TaskPage.load(model.taskPage, taskIdOrReference), {
          toParentModel: nextTaskPage =>
            modifyFields(model, { taskPage: () => nextTaskPage }),
          toParentMessage: message => Message.GotTaskPageMessage({ message }),
        })

const foldProjectPageLoad =
  (
    load: (
      projectPage: ProjectPage.Model,
    ) => Update.Return<ProjectPage.Model, ProjectPage.Message, Api>,
  ): RouteStep =>
  model =>
    Update.foldChildInit(load(model.projectPage), {
      toParentModel: nextProjectPage =>
        modifyFields(model, { projectPage: () => nextProjectPage }),
      toParentMessage: message => Message.GotProjectPageMessage({ message }),
    })

const loadProject = (projectId: string, shownTasks: ShownTasks): RouteStep =>
  foldProjectPageLoad(projectPage =>
    ProjectPage.load(projectPage, projectId, shownTasks),
  )

/**
 * The Boards to pick from are fetched on arriving at a Project, not again for
 * each page, search or choice there.
 */
const loadProjectBoards = (
  projectId: string,
  maybeFromRoute: Option.Option<LoggedInRoute>,
): RouteStep =>
  wasShown(maybeFromRoute, shownProjectId, projectId)
    ? model => ({ model })
    : foldProjectPageLoad(ProjectPage.loadBoards)

const loadRoute =
  (route: LoggedInRoute, maybeFromRoute: Option.Option<LoggedInRoute>) =>
  (model: Model): RouteReturn =>
    Match.value(route).pipe(
      Match.withReturnType<RouteReturn>(),
      Match.tag('Boards', () => fetchBoards(model)),
      Match.tag('Projects', () => fetchProjects(model)),
      Match.tag('Project', ({ projectId, ...shownTasks }) =>
        Update.combine(model, [
          loadProject(projectId, shownTasks),
          loadProjectBoards(projectId, maybeFromRoute),
        ]),
      ),
      Match.tag('Board', ({ boardId }) =>
        loadBoard(boardId, maybeFromRoute)(model),
      ),
      Match.tag('BoardConfig', ({ boardId }) =>
        Update.foldChildInit(
          BoardConfigPage.load(model.boardConfigPage, boardId),
          {
            toParentModel: nextBoardConfigPage =>
              modifyFields(model, {
                boardConfigPage: () => nextBoardConfigPage,
              }),
            toParentMessage: message =>
              Message.GotBoardConfigPageMessage({ message }),
          },
        ),
      ),
      Match.tag('BoardTask', ({ boardId, taskIdOrReference }) =>
        Update.combine(model, [
          loadBoard(boardId, maybeFromRoute),
          loadTask(taskIdOrReference, maybeFromRoute),
        ]),
      ),
      Match.tag('Task', ({ taskIdOrReference }) =>
        loadTask(taskIdOrReference, maybeFromRoute)(model),
      ),
      Match.orElse(() => ({ model })),
    )

// TASK DIALOG

/** A person closed the dialog, so the URL goes back to the Board as it was. */
const navigateToShownBoard: Update.Step<Model, Message> = stepModel =>
  Match.value(stepModel.route).pipe(
    Match.withReturnType<Update.Return<Model, Message>>(),
    Match.tag('BoardTask', ({ boardId, layout }) => ({
      model: stepModel,
      commands: [NavigateToBoard({ boardId, layout })],
    })),
    Match.orElse(() => ({ model: stepModel })),
  )

const foldTaskDialogs = overlayFolds(Dialog, {
  read: (model: Model) => model.taskDialog,
  write: (model: Model, nextTaskDialog: Dialog.Model): Model =>
    modifyFields(model, { taskDialog: () => nextTaskDialog }),
  toParentMessage: (message: Dialog.Message): Message =>
    Message.GotTaskDialogMessage({ message }),
  onClosed: navigateToShownBoard,
})

/** The Task dialog is open exactly while the route is a Task on its Board. */
const syncTaskDialog = (route: LoggedInRoute): Update.Step<Model, Message> =>
  route._tag === 'BoardTask' ? foldTaskDialogs.open : foldTaskDialogs.close

const enterRoute = (
  model: Model,
  route: LoggedInRoute,
  maybeFromRoute: Option.Option<LoggedInRoute>,
): RouteReturn =>
  Update.combine(modifyFields(model, { route: () => route }), [
    loadRoute(route, maybeFromRoute),
    syncTaskDialog(route),
  ])

/** Moves to a route and loads the data that route shows. */
export const changeRoute = (model: Model, route: LoggedInRoute): RouteReturn =>
  enterRoute(model, route, Option.some(model.route))

export const boot = (route: LoggedInRoute, session: Session): RouteReturn =>
  enterRoute(init(route, session), route, Option.none())

// EDIT TASK

const openEditTask =
  (task: Task, labelIds: ReadonlyArray<string>): RouteStep =>
  model =>
    Update.foldChildInit(EditTask.open(model.editTask, task, labelIds), {
      toParentModel: nextEditTask =>
        modifyFields(model, { editTask: () => nextEditTask }),
      toParentMessage: message => Message.GotEditTaskMessage({ message }),
    })

const foldTaskPage = Update.foldChild({
  update: (taskPage: TaskPage.Model, message: TaskPage.Message) =>
    TaskPage.update(taskPage, message),
  read: (model: Model) => Option.some(model.taskPage),
  write: (model, nextTaskPage) =>
    modifyFields(model, { taskPage: () => nextTaskPage }),
  toParentMessage: message => Message.GotTaskPageMessage({ message }),
  foldOutMessage: TaskPage.OutMessage.match<RouteStep>({
    RequestedEditTask: ({ task, labelIds }) => openEditTask(task, labelIds),
    DeletedTask: ({ taskId, maybeBoardId }) =>
      goToBoardWithoutTask(taskId, maybeBoardId),
  }),
})

/**
 * After a Task is deleted, takes it off the shown Board and goes to the Board
 * it was on, or to the Boards page when it was on none.
 */
const goToBoardWithoutTask =
  (taskId: string, maybeBoardId: Option.Option<string>): RouteStep =>
  model => ({
    model: modifyFields(model, {
      boardPage: boardPage => BoardPage.hideDeletedTask(boardPage, taskId),
    }),
    commands: [
      Option.match(maybeBoardId, {
        onNone: () => NavigateToBoards(),
        onSome: boardId =>
          NavigateToBoard({ boardId, layout: shownBoardLayout(model.route) }),
      }),
    ],
  })

/** The shown Task and Board show a saved Task's new values. */
const showSavedTask =
  (taskId: string, maybeTask: Option.Option<Task>): RouteStep =>
  model =>
    Update.foldChildInit(TaskPage.refresh(model.taskPage, taskId), {
      toParentModel: nextTaskPage =>
        modifyFields(model, {
          taskPage: () => nextTaskPage,
          boardPage: boardPage =>
            Option.match(maybeTask, {
              onNone: () => boardPage,
              onSome: task => BoardPage.showSavedTask(boardPage, task),
            }),
        }),
      toParentMessage: message => Message.GotTaskPageMessage({ message }),
    })

const foldEditTask = Update.foldChild({
  update: (editTask: EditTask.Model, message: EditTask.Message) =>
    EditTask.update(editTask, message),
  read: (model: Model) => Option.some(model.editTask),
  write: (model, nextEditTask) =>
    modifyFields(model, { editTask: () => nextEditTask }),
  toParentMessage: message => Message.GotEditTaskMessage({ message }),
  foldOutMessage: EditTask.OutMessage.match<RouteStep>({
    SavedTask: ({ taskId, maybeTask }) => showSavedTask(taskId, maybeTask),
  }),
})

const showTasksInLink =
  (projectId: string, shownTasks: ShownTasks): RouteStep =>
  model => ({ model, commands: [ShowTasksInLink({ projectId, shownTasks })] })

const foldProjectPage = Update.foldChild({
  update: (projectPage: ProjectPage.Model, message: ProjectPage.Message) =>
    ProjectPage.update(projectPage, message),
  read: (model: Model) => Option.some(model.projectPage),
  write: (model, nextProjectPage) =>
    modifyFields(model, { projectPage: () => nextProjectPage }),
  toParentMessage: message => Message.GotProjectPageMessage({ message }),
  foldOutMessage: ProjectPage.OutMessage.match<RouteStep>({
    ChangedShownTasks: ({ projectId, shownTasks }) =>
      showTasksInLink(projectId, shownTasks),
  }),
})

const foldBoardPage = Update.foldChild({
  update: (boardPage: BoardPage.Model, message: BoardPage.Message) =>
    BoardPage.update(boardPage, message),
  read: (model: Model) => Option.some(model.boardPage),
  write: (model, nextBoardPage) =>
    modifyFields(model, { boardPage: () => nextBoardPage }),
  toParentMessage: message => Message.GotBoardPageMessage({ message }),
})

const foldBoardConfigPage = Update.foldChild({
  update: (
    boardConfigPage: BoardConfigPage.Model,
    message: BoardConfigPage.Message,
  ) => BoardConfigPage.update(boardConfigPage, message),
  read: (model: Model) => Option.some(model.boardConfigPage),
  write: (model, nextBoardConfigPage) =>
    modifyFields(model, { boardConfigPage: () => nextBoardConfigPage }),
  toParentMessage: message => Message.GotBoardConfigPageMessage({ message }),
})

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedLogOut: () => ({
      model,
      outMessage: OutMessage.RequestedLogOut(),
    }),

    ClickedRetryFetchBoards: () => fetchBoards(model),

    ClickedRetryFetchProjects: () => fetchProjects(model),

    SucceededFetchBoards: ({ boards }) => ({
      model: modifyFields(model, {
        boardList: boardList =>
          RemoteData.settle(boardList, Result.succeed(boards)),
      }),
    }),

    FailedFetchBoards: ({ error }) => ({
      model: modifyFields(model, {
        boardList: boardList =>
          RemoteData.settle(boardList, Result.fail(error)),
      }),
    }),

    CompletedWaitBeforeBoardsLoadingNotice: () => ({
      model: modifyFields(model, { boardList: RemoteData.showLoadingNotice }),
    }),

    SucceededFetchProjects: ({ projects }) => ({
      model: modifyFields(model, {
        projectList: projectList =>
          RemoteData.settle(projectList, Result.succeed(projects)),
      }),
    }),

    FailedFetchProjects: ({ error }) => ({
      model: modifyFields(model, {
        projectList: projectList =>
          RemoteData.settle(projectList, Result.fail(error)),
      }),
    }),

    CompletedWaitBeforeProjectsLoadingNotice: () => ({
      model: modifyFields(model, { projectList: RemoteData.showLoadingNotice }),
    }),

    GotNewBoardMessage: ({ message }) => foldNewBoard(model, message),

    GotNewProjectMessage: ({ message }) => foldNewProject(model, message),

    ClickedEditProject: ({ project }) =>
      Update.foldChildInit(EditProject.open(model.editProject, project), {
        toParentModel: nextEditProject =>
          modifyFields(model, { editProject: () => nextEditProject }),
        toParentMessage: message => Message.GotEditProjectMessage({ message }),
      }),

    GotEditProjectMessage: ({ message }) => foldEditProject(model, message),

    GotProjectPageMessage: ({ message }) => foldProjectPage(model, message),

    GotBoardPageMessage: ({ message }) => foldBoardPage(model, message),

    GotBoardConfigPageMessage: ({ message }) =>
      foldBoardConfigPage(model, message),

    GotTaskPageMessage: ({ message }) => foldTaskPage(model, message),

    GotTaskDialogMessage: ({ message }) => foldTaskDialogs.fold(model, message),

    GotEditTaskMessage: ({ message }) => foldEditTask(model, message),

    CompletedNavigateToBoard: () => ({ model }),

    CompletedNavigateToBoards: () => ({ model }),

    CompletedShowTasksInLink: () => ({ model }),
  })
