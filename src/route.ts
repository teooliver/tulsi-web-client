import { Option, Schema, SchemaTransformation, pipe } from 'effect'
import { Route } from 'foldkit'
import { defineRouteUnion, literal, query, slash, string } from 'foldkit/route'

import { isId } from './domain/id'
import { FIRST_PAGE, parsePageNumber } from './domain/paging'
import { ANY, ShownTasks } from './domain/shownTasks'

export const AppRoute = defineRouteUnion({
  Home: {},
  Boards: {},
  Board: { boardId: Schema.String },
  BoardConfig: { boardId: Schema.String },
  BoardTask: { boardId: Schema.String, taskIdOrReference: Schema.String },
  /** A Task, named by its Task Reference (`WEB-42`) or its id. */
  Task: { taskIdOrReference: Schema.String },
  Projects: {},
  /** A Project, showing some of its Tasks. */
  Project: { projectId: Schema.String, ...ShownTasks.fields },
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
 * Which Tasks a Project's link shows, as in
 * `?q=login&board=<id>&column=<id>&page=2`. A missing or blank search finds
 * every Task, a missing or invalid Board or Column leaves none out, and a
 * missing or invalid page is the first page. Links we build leave these out.
 */
const ProjectQuery = Schema.Struct({
  q: Schema.optionalKey(Schema.String),
  board: Schema.optionalKey(Schema.String),
  column: Schema.optionalKey(Schema.String),
  page: Schema.optionalKey(Schema.String),
}).pipe(
  Schema.decodeTo(
    ShownTasks,
    SchemaTransformation.transform({
      decode: ({
        q = '',
        board = ANY,
        column = ANY,
        page,
      }: {
        readonly q?: string
        readonly board?: string
        readonly column?: string
        readonly page?: string
      }) => ({
        search: q.trim(),
        boardId: isId(board) ? board : ANY,
        columnId: isId(column) ? column : ANY,
        page: Option.getOrElse(
          Option.flatMap(Option.fromUndefinedOr(page), parsePageNumber),
          () => FIRST_PAGE,
        ),
      }),
      encode: ({ search, boardId, columnId, page }: ShownTasks) => ({
        ...(search === '' ? {} : { q: search }),
        ...(boardId === ANY ? {} : { board: boardId }),
        ...(columnId === ANY ? {} : { column: columnId }),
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
