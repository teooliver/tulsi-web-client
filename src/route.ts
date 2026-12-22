import { Schema, pipe } from 'effect'
import { Route } from 'foldkit'
import { defineRouteUnion, literal, slash, string } from 'foldkit/route'

export const AppRoute = defineRouteUnion({
  Home: {},
  Boards: {},
  Board: { boardId: Schema.String },
  BoardConfig: { boardId: Schema.String },
  BoardTask: { boardId: Schema.String, taskIdOrReference: Schema.String },
  /** A Task, named by its Task Reference (`WEB-42`) or its id. */
  Task: { taskIdOrReference: Schema.String },
  Projects: {},
  Project: { projectId: Schema.String },
  LogIn: {},
  Register: {},
  NotFound: { path: Schema.String },
})
export type AppRoute = typeof AppRoute.Type

export const LoggedOutRoute = AppRoute.subset([
  'Home',
  'LogIn',
  'Register',
  'NotFound',
])
export type LoggedOutRoute = typeof LoggedOutRoute.Type
export const isLoggedOutRoute = Schema.is(LoggedOutRoute)

export const LoggedInRoute = AppRoute.subset([
  'Home',
  'Boards',
  'Board',
  'BoardConfig',
  'BoardTask',
  'Task',
  'Projects',
  'Project',
  'NotFound',
])
export type LoggedInRoute = typeof LoggedInRoute.Type
export const isLoggedInRoute = Schema.is(LoggedInRoute)

export const homeRouter = pipe(Route.root, Route.mapTo(AppRoute.Home))
export const boardsRouter = pipe(
  literal('boards'),
  Route.mapTo(AppRoute.Boards),
)
export const boardRouter = pipe(
  literal('boards'),
  slash(string('boardId')),
  Route.mapTo(AppRoute.Board),
)
export const boardConfigRouter = pipe(
  literal('boards'),
  slash(string('boardId')),
  slash(literal('config')),
  Route.mapTo(AppRoute.BoardConfig),
)
export const boardTaskRouter = pipe(
  literal('boards'),
  slash(string('boardId')),
  slash(literal('tasks')),
  slash(string('taskIdOrReference')),
  Route.mapTo(AppRoute.BoardTask),
)
export const taskRouter = pipe(
  literal('tasks'),
  slash(string('taskIdOrReference')),
  Route.mapTo(AppRoute.Task),
)
export const projectsRouter = pipe(
  literal('projects'),
  Route.mapTo(AppRoute.Projects),
)
export const projectRouter = pipe(
  literal('projects'),
  slash(string('projectId')),
  Route.mapTo(AppRoute.Project),
)
export const logInRouter = pipe(literal('log-in'), Route.mapTo(AppRoute.LogIn))
export const registerRouter = pipe(
  literal('register'),
  Route.mapTo(AppRoute.Register),
)

const routeParser = Route.oneOf(
  boardConfigRouter,
  boardTaskRouter,
  boardRouter,
  taskRouter,
  boardsRouter,
  projectRouter,
  projectsRouter,
  logInRouter,
  registerRouter,
  homeRouter,
)

export const urlToAppRoute = Route.parseUrlWithFallback(
  routeParser,
  AppRoute.NotFound,
)
