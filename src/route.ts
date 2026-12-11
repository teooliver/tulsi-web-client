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
  SignIn: {},
  Register: {},
  NotFound: { path: Schema.String },
})
export type AppRoute = typeof AppRoute.Type

export const SignedOutRoute = AppRoute.subset([
  'SignIn',
  'Register',
  'NotFound',
])
export type SignedOutRoute = typeof SignedOutRoute.Type

export const SignedInRoute = AppRoute.subset([
  'Home',
  'Boards',
  'Board',
  'BoardConfig',
  'BoardTask',
  'Task',
  'Projects',
  'NotFound',
])
export type SignedInRoute = typeof SignedInRoute.Type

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
export const signInRouter = pipe(
  literal('sign-in'),
  Route.mapTo(AppRoute.SignIn),
)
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
  projectsRouter,
  signInRouter,
  registerRouter,
  homeRouter,
)

export const urlToAppRoute = Route.parseUrlWithFallback(
  routeParser,
  AppRoute.NotFound,
)
