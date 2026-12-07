import { Array, Match, Option } from 'effect'
import { Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Dialog } from '@foldkit/ui'

import { type Api, type ApiError } from '../../api/client'
import { type Board, type Project } from '../../api/generated'
import { type AccessToken, type Session } from '../../domain/session'
import { type SignedInRoute } from '../../route'
import * as BoardPage from './board'
import * as BoardConfigPage from './boardConfig'
import {
  FetchBoards,
  FetchCurrentUser,
  FetchProjects,
  NavigateToBoard,
} from './command'
import { Message, OutMessage } from './message'
import { BoardList, Model, ProjectList, init } from './model'
import * as NewBoard from './newBoard'
import * as NewProject from './newProject'
import * as TaskPage from './task'

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, Api>
type RouteReturn = Update.Return<Model, Message, Api>
type RouteStep = Update.Step<Model, Message, Api>

/** Confirms a restored Session is still accepted by the API. */
export const verifySession = (model: Model) => [
  FetchCurrentUser({ token: model.session.token }),
]

const fetchBoards = (model: Model): RouteReturn => ({
  model: modifyFields(model, { boardList: () => BoardList.Loading() }),
  commands: [FetchBoards({ token: model.session.token })],
})

/**
 * A created Board joins the shown Boards. Boards that are not shown yet are
 * fetched, so the list includes it.
 */
const addCreatedBoard =
  (board: Board): Update.Step<Model, Message, Api> =>
  model =>
    Match.value(model.boardList).pipe(
      Match.withReturnType<RouteReturn>(),
      Match.tag('Loaded', ({ boards }) => ({
        model: modifyFields(model, {
          boardList: () =>
            BoardList.Loaded({ boards: Array.append(boards, board) }),
        }),
      })),
      Match.orElse(() => fetchBoards(model)),
    )

const foldNewBoard = (token: AccessToken) =>
  Update.foldChild({
    update: (newBoard: NewBoard.Model, message: NewBoard.Message) =>
      NewBoard.update(newBoard, message, token),
    read: (model: Model) => Option.some(model.newBoard),
    write: (model, nextNewBoard) =>
      modifyFields(model, { newBoard: () => nextNewBoard }),
    toParentMessage: message => Message.GotNewBoardMessage({ message }),
    foldOutMessage: NewBoard.OutMessage.match<Update.Step<Model, Message, Api>>(
      {
        CreatedBoard: ({ board }) => addCreatedBoard(board),
        ExpiredSession: () => stepModel => ({ model: stepModel }),
      },
    ),
    toParentOutMessage: NewBoard.OutMessage.match<OutMessage | undefined>({
      CreatedBoard: () => undefined,
      ExpiredSession: () => OutMessage.ExpiredSession(),
    }),
  })

const fetchProjects = (model: Model): RouteReturn => ({
  model: modifyFields(model, { projectList: () => ProjectList.Loading() }),
  commands: [FetchProjects({ token: model.session.token })],
})

/**
 * A created Project joins the shown Projects. Projects that are not shown yet
 * are fetched, so the list includes it.
 */
const addCreatedProject =
  (project: Project): Update.Step<Model, Message, Api> =>
  model =>
    Match.value(model.projectList).pipe(
      Match.withReturnType<RouteReturn>(),
      Match.tag('Loaded', ({ projects }) => ({
        model: modifyFields(model, {
          projectList: () =>
            ProjectList.Loaded({ projects: Array.append(projects, project) }),
        }),
      })),
      Match.orElse(() => fetchProjects(model)),
    )

const foldNewProject = (token: AccessToken) =>
  Update.foldChild({
    update: (newProject: NewProject.Model, message: NewProject.Message) =>
      NewProject.update(newProject, message, token),
    read: (model: Model) => Option.some(model.newProject),
    write: (model, nextNewProject) =>
      modifyFields(model, { newProject: () => nextNewProject }),
    toParentMessage: message => Message.GotNewProjectMessage({ message }),
    foldOutMessage: NewProject.OutMessage.match<
      Update.Step<Model, Message, Api>
    >({
      CreatedProject: ({ project }) => addCreatedProject(project),
      ExpiredSession: () => stepModel => ({ model: stepModel }),
    }),
    toParentOutMessage: NewProject.OutMessage.match<OutMessage | undefined>({
      CreatedProject: () => undefined,
      ExpiredSession: () => OutMessage.ExpiredSession(),
    }),
  })

// ROUTE

const shownBoardId = (route: SignedInRoute): Option.Option<string> =>
  Match.value(route).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.tag('Board', 'BoardTask', ({ boardId }) => Option.some(boardId)),
    Match.orElse(() => Option.none()),
  )

const shownTaskId = (route: SignedInRoute): Option.Option<string> =>
  Match.value(route).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.tag('BoardTask', 'Task', ({ taskId }) => Option.some(taskId)),
    Match.orElse(() => Option.none()),
  )

/**
 * A Board or Task the previous route already showed is kept as it is. Opening
 * or closing a Task over its Board does not fetch the Board again.
 */
const wasShown = (
  maybeFromRoute: Option.Option<SignedInRoute>,
  toShownId: (route: SignedInRoute) => Option.Option<string>,
  id: string,
): boolean => Option.contains(Option.flatMap(maybeFromRoute, toShownId), id)

const loadBoard =
  (boardId: string, maybeFromRoute: Option.Option<SignedInRoute>): RouteStep =>
  model =>
    wasShown(maybeFromRoute, shownBoardId, boardId)
      ? { model }
      : Update.foldChildInit(
          BoardPage.load(model.boardPage, boardId, model.session.token),
          {
            toParentModel: nextBoardPage =>
              modifyFields(model, { boardPage: () => nextBoardPage }),
            toParentMessage: message =>
              Message.GotBoardPageMessage({ message }),
          },
        )

const loadTask =
  (taskId: string, maybeFromRoute: Option.Option<SignedInRoute>): RouteStep =>
  model =>
    wasShown(maybeFromRoute, shownTaskId, taskId)
      ? { model }
      : Update.foldChildInit(
          TaskPage.load(model.taskPage, taskId, model.session.token),
          {
            toParentModel: nextTaskPage =>
              modifyFields(model, { taskPage: () => nextTaskPage }),
            toParentMessage: message => Message.GotTaskPageMessage({ message }),
          },
        )

const loadRoute =
  (route: SignedInRoute, maybeFromRoute: Option.Option<SignedInRoute>) =>
  (model: Model): RouteReturn =>
    Match.value(route).pipe(
      Match.withReturnType<RouteReturn>(),
      Match.tag('Boards', () => fetchBoards(model)),
      Match.tag('Projects', () => fetchProjects(model)),
      Match.tag('Board', ({ boardId }) =>
        loadBoard(boardId, maybeFromRoute)(model),
      ),
      Match.tag('BoardConfig', ({ boardId }) =>
        Update.foldChildInit(
          BoardConfigPage.load(
            model.boardConfigPage,
            boardId,
            model.session.token,
          ),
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
      Match.tag('BoardTask', ({ boardId, taskId }) =>
        Update.combine(model, [
          loadBoard(boardId, maybeFromRoute),
          loadTask(taskId, maybeFromRoute),
        ]),
      ),
      Match.tag('Task', ({ taskId }) =>
        loadTask(taskId, maybeFromRoute)(model),
      ),
      Match.orElse(() => ({ model })),
    )

// TASK DIALOG

const readTaskDialog = (model: Model) => Option.some(model.taskDialog)
const writeTaskDialog = (model: Model, nextTaskDialog: Dialog.Model): Model =>
  modifyFields(model, { taskDialog: () => nextTaskDialog })
const toGotTaskDialogMessage = (message: Dialog.Message): Message =>
  Message.GotTaskDialogMessage({ message })

/** The route opened or closed the dialog, so there is nothing more to do. */
const foldRoutedTaskDialogOutMessage = Dialog.OutMessage.match<
  Update.Step<Model, Message>
>({
  Opened: () => stepModel => ({ model: stepModel }),
  Closed: () => stepModel => ({ model: stepModel }),
})

const foldTaskDialogOpen = Update.foldChildStep({
  update: Dialog.open,
  read: readTaskDialog,
  write: writeTaskDialog,
  toParentMessage: toGotTaskDialogMessage,
  foldOutMessage: foldRoutedTaskDialogOutMessage,
})

const foldTaskDialogClose = Update.foldChildStep({
  update: Dialog.close,
  read: readTaskDialog,
  write: writeTaskDialog,
  toParentMessage: toGotTaskDialogMessage,
  foldOutMessage: foldRoutedTaskDialogOutMessage,
})

/** The Task dialog is open exactly while the route is a Task on its Board. */
const syncTaskDialog = (route: SignedInRoute): Update.Step<Model, Message> =>
  route._tag === 'BoardTask' ? foldTaskDialogOpen : foldTaskDialogClose

/** A person closed the dialog, so the URL goes back to the Board. */
const foldTaskDialogOutMessage = Dialog.OutMessage.match<
  Update.Step<Model, Message>
>({
  Opened: () => stepModel => ({ model: stepModel }),
  Closed: () => stepModel =>
    Match.value(stepModel.route).pipe(
      Match.withReturnType<Update.Return<Model, Message>>(),
      Match.tag('BoardTask', ({ boardId }) => ({
        model: stepModel,
        commands: [NavigateToBoard({ boardId })],
      })),
      Match.orElse(() => ({ model: stepModel })),
    ),
})

const foldTaskDialog = Update.foldChild({
  update: Dialog.update,
  read: readTaskDialog,
  write: writeTaskDialog,
  toParentMessage: toGotTaskDialogMessage,
  foldOutMessage: foldTaskDialogOutMessage,
})

const enterRoute = (
  model: Model,
  route: SignedInRoute,
  maybeFromRoute: Option.Option<SignedInRoute>,
): RouteReturn =>
  Update.combine(modifyFields(model, { route: () => route }), [
    loadRoute(route, maybeFromRoute),
    syncTaskDialog(route),
  ])

/** Moves to a route and loads the data that route shows. */
export const changeRoute = (model: Model, route: SignedInRoute): RouteReturn =>
  enterRoute(model, route, Option.some(model.route))

export const boot = (route: SignedInRoute, session: Session): RouteReturn =>
  enterRoute(init(route, session), route, Option.none())

const foldTaskPage = (token: AccessToken) =>
  Update.foldChild({
    update: (taskPage: TaskPage.Model, message: TaskPage.Message) =>
      TaskPage.update(taskPage, message, token),
    read: (model: Model) => Option.some(model.taskPage),
    write: (model, nextTaskPage) =>
      modifyFields(model, { taskPage: () => nextTaskPage }),
    toParentMessage: message => Message.GotTaskPageMessage({ message }),
    toParentOutMessage: TaskPage.OutMessage.match<OutMessage>({
      ExpiredSession: () => OutMessage.ExpiredSession(),
    }),
  })

const foldBoardPage = (token: AccessToken) =>
  Update.foldChild({
    update: (boardPage: BoardPage.Model, message: BoardPage.Message) =>
      BoardPage.update(boardPage, message, token),
    read: (model: Model) => Option.some(model.boardPage),
    write: (model, nextBoardPage) =>
      modifyFields(model, { boardPage: () => nextBoardPage }),
    toParentMessage: message => Message.GotBoardPageMessage({ message }),
    toParentOutMessage: BoardPage.OutMessage.match<OutMessage>({
      ExpiredSession: () => OutMessage.ExpiredSession(),
    }),
  })

const foldBoardConfigPage = (token: AccessToken) =>
  Update.foldChild({
    update: (
      boardConfigPage: BoardConfigPage.Model,
      message: BoardConfigPage.Message,
    ) => BoardConfigPage.update(boardConfigPage, message, token),
    read: (model: Model) => Option.some(model.boardConfigPage),
    write: (model, nextBoardConfigPage) =>
      modifyFields(model, { boardConfigPage: () => nextBoardConfigPage }),
    toParentMessage: message => Message.GotBoardConfigPageMessage({ message }),
    toParentOutMessage: BoardConfigPage.OutMessage.match<OutMessage>({
      ExpiredSession: () => OutMessage.ExpiredSession(),
    }),
  })

/** A 401 from any authorized request ends the Session. */
const handleApiError = (
  model: Model,
  error: ApiError,
  onOtherError: () => UpdateReturn,
): UpdateReturn =>
  Match.value(error).pipe(
    Match.withReturnType<UpdateReturn>(),
    Match.tag('Unauthorized', () => ({
      model,
      outMessage: OutMessage.ExpiredSession(),
    })),
    Match.orElse(onOtherError),
  )

export const update = (model: Model, message: Message) =>
  Message.match<UpdateReturn>(message, {
    ClickedSignOut: () => ({
      model,
      outMessage: OutMessage.RequestedSignOut(),
    }),

    ClickedRetryFetchBoards: () => fetchBoards(model),

    ClickedRetryFetchProjects: () => fetchProjects(model),

    SucceededFetchCurrentUser: ({ user }) => ({
      model: modifyFields(model, {
        session: session => modifyFields(session, { user: () => user }),
      }),
    }),

    FailedFetchCurrentUser: ({ error }) =>
      handleApiError(model, error, () => ({ model })),

    SucceededFetchBoards: ({ boards }) => ({
      model: modifyFields(model, {
        boardList: () => BoardList.Loaded({ boards }),
      }),
    }),

    FailedFetchBoards: ({ error }) =>
      handleApiError(model, error, () => ({
        model: modifyFields(model, {
          boardList: () => BoardList.Failed({ error }),
        }),
      })),

    SucceededFetchProjects: ({ projects }) => ({
      model: modifyFields(model, {
        projectList: () => ProjectList.Loaded({ projects }),
      }),
    }),

    FailedFetchProjects: ({ error }) =>
      handleApiError(model, error, () => ({
        model: modifyFields(model, {
          projectList: () => ProjectList.Failed({ error }),
        }),
      })),

    GotNewBoardMessage: ({ message }) =>
      foldNewBoard(model.session.token)(model, message),

    GotNewProjectMessage: ({ message }) =>
      foldNewProject(model.session.token)(model, message),

    GotBoardPageMessage: ({ message }) =>
      foldBoardPage(model.session.token)(model, message),

    GotBoardConfigPageMessage: ({ message }) =>
      foldBoardConfigPage(model.session.token)(model, message),

    GotTaskPageMessage: ({ message }) =>
      foldTaskPage(model.session.token)(model, message),

    GotTaskDialogMessage: ({ message }) => foldTaskDialog(model, message),

    CompletedNavigateToBoard: () => ({ model }),
  })
