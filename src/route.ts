import { Option, Schema, SchemaTransformation, pipe } from 'effect'
import { Route } from 'foldkit'
import { defineRouteUnion, literal, query, slash, string } from 'foldkit/route'

import { FIRST_PAGE, PageNumber, parsePageNumber } from './domain/paging'

export const AppRoute = defineRouteUnion({
  Home: {},
  Boards: {},
  Board: { boardId: Schema.String },
  BoardConfig: { boardId: Schema.String },
  BoardTask: { boardId: Schema.String, taskIdOrReference: Schema.String },
  /** A Task, named by its Task Reference (`WEB-42`) or its id. */
  Task: { taskIdOrReference: Schema.String },
  Projects: {},
  /** A Project, showing one page of its Tasks, or of those matching `search`
   * when it isn't empty. */
  Project: {
    projectId: Schema.String,
    search: Schema.String,
    page: PageNumber,
  },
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
/**
 * The search and page in `?q=login&page=2`. A missing or blank search finds
 * every Task, and a missing or invalid page is the first page. Links we build
 * leave both out.
 */
const ProjectQuery = Schema.Struct({
  q: Schema.optionalKey(Schema.String),
  page: Schema.optionalKey(Schema.String),
}).pipe(
  Schema.decodeTo(
    Schema.Struct({ search: Schema.String, page: PageNumber }),
    SchemaTransformation.transform({
      decode: ({
        q = '',
        page,
      }: {
        readonly q?: string
        readonly page?: string
      }) => ({
        search: q.trim(),
        page: Option.getOrElse(
          Option.flatMap(Option.fromUndefinedOr(page), parsePageNumber),
          () => FIRST_PAGE,
        ),
      }),
      encode: ({
        search,
        page,
      }: {
        readonly search: string
        readonly page: number
      }) => ({
        ...(search === '' ? {} : { q: search }),
        ...(page === FIRST_PAGE ? {} : { page: `${page}` }),
      }),
    }),
  ),
)

export const projectRouter = pipe(
  literal('projects'),
  slash(string('projectId')),
  query(ProjectQuery),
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
