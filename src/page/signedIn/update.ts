import { Array, Match, Option } from 'effect'
import { AsyncData, Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'

import { Dialog } from '@foldkit/ui'

import { type Api } from '../../api/client'
import { type Board, type Project } from '../../api/generated'
import { type AccessToken, type Session } from '../../domain/session'
import { type SignedInRoute } from '../../route'
import { overlayFolds } from '../../ui/overlay'
import * as BoardPage from './board'
import * as BoardConfigPage from './boardConfig'
import {
  FetchBoards,
  FetchCurrentUser,
  FetchProjects,
  NavigateToBoard,
} from './command'
import * as EditProject from './editProject'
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
    AsyncData.hasData(model.boardList)
      ? {
          model: modifyFields(model, {
            boardList: AsyncData.map(Array.append(board)),
          }),
        }
      : fetchBoards(model)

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
      },
    ),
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
    AsyncData.hasData(model.projectList)
      ? {
          model: modifyFields(model, {
            projectList: AsyncData.map(Array.append(project)),
          }),
        }
      : fetchProjects(model)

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
    }),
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
      projectList: AsyncData.map(toNextProjects),
    }),
  })

const foldEditProject = (token: AccessToken) =>
  Update.foldChild({
    update: (editProject: EditProject.Model, message: EditProject.Message) =>
      EditProject.update(editProject, message, token),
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

const shownBoardId = (route: SignedInRoute): Option.Option<string> =>
  Match.value(route).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.tag('Board', 'BoardTask', ({ boardId }) => Option.some(boardId)),
    Match.orElse(() => Option.none()),
  )

const shownTask = (route: SignedInRoute): Option.Option<string> =>
  Match.value(route).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.tag('BoardTask', 'Task', ({ taskIdOrReference }) =>
      Option.some(taskIdOrReference),
    ),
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
  (
    taskIdOrReference: string,
    maybeFromRoute: Option.Option<SignedInRoute>,
  ): RouteStep =>
  model =>
    wasShown(maybeFromRoute, shownTask, taskIdOrReference)
      ? { model }
      : Update.foldChildInit(
          TaskPage.load(model.taskPage, taskIdOrReference, model.session.token),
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

/** A person closed the dialog, so the URL goes back to the Board. */
const navigateToShownBoard: Update.Step<Model, Message> = stepModel =>
  Match.value(stepModel.route).pipe(
    Match.withReturnType<Update.Return<Model, Message>>(),
    Match.tag('BoardTask', ({ boardId }) => ({
      model: stepModel,
      commands: [NavigateToBoard({ boardId })],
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
const syncTaskDialog = (route: SignedInRoute): Update.Step<Model, Message> =>
  route._tag === 'BoardTask' ? foldTaskDialogs.open : foldTaskDialogs.close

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
  })

const foldBoardPage = (token: AccessToken) =>
  Update.foldChild({
    update: (boardPage: BoardPage.Model, message: BoardPage.Message) =>
      BoardPage.update(boardPage, message, token),
    read: (model: Model) => Option.some(model.boardPage),
    write: (model, nextBoardPage) =>
      modifyFields(model, { boardPage: () => nextBoardPage }),
    toParentMessage: message => Message.GotBoardPageMessage({ message }),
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
  })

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

    FailedFetchCurrentUser: () => ({ model }),

    SucceededFetchBoards: ({ boards }) => ({
      model: modifyFields(model, {
        boardList: () => BoardList.Success({ data: boards }),
      }),
    }),

    FailedFetchBoards: ({ error }) => ({
      model: modifyFields(model, {
        boardList: () => BoardList.Failure({ error }),
      }),
    }),

    SucceededFetchProjects: ({ projects }) => ({
      model: modifyFields(model, {
        projectList: () => ProjectList.Success({ data: projects }),
      }),
    }),

    FailedFetchProjects: ({ error }) => ({
      model: modifyFields(model, {
        projectList: () => ProjectList.Failure({ error }),
      }),
    }),

    GotNewBoardMessage: ({ message }) =>
      foldNewBoard(model.session.token)(model, message),

    GotNewProjectMessage: ({ message }) =>
      foldNewProject(model.session.token)(model, message),

    ClickedEditProject: ({ project }) =>
      Update.foldChildInit(
        EditProject.open(model.editProject, project, model.session.token),
        {
          toParentModel: nextEditProject =>
            modifyFields(model, { editProject: () => nextEditProject }),
          toParentMessage: message =>
            Message.GotEditProjectMessage({ message }),
        },
      ),

    GotEditProjectMessage: ({ message }) =>
      foldEditProject(model.session.token)(model, message),

    GotBoardPageMessage: ({ message }) =>
      foldBoardPage(model.session.token)(model, message),

    GotBoardConfigPageMessage: ({ message }) =>
      foldBoardConfigPage(model.session.token)(model, message),

    GotTaskPageMessage: ({ message }) =>
      foldTaskPage(model.session.token)(model, message),

    GotTaskDialogMessage: ({ message }) => foldTaskDialogs.fold(model, message),

    CompletedNavigateToBoard: () => ({ model }),
  })
