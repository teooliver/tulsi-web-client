import { Schema } from 'effect'

import { Project, ProjectTask } from '../../../api/generated'
import {
  ALL_TASKS,
  ShownTasks,
  isSameShownTasks,
} from '../../../domain/shownTasks'
import { Remote, idle } from '../../../ui/remoteData'
import { BoardWithColumns } from '../taskForm'

// MODEL

/**
 * A Project with the page of its Tasks that `shownTasks` names, newest first,
 * without Deleted Tasks. `totalTasks` counts the matching Tasks on every page.
 */
export const ProjectDetails = Schema.Struct({
  project: Project,
  shownTasks: ShownTasks,
  tasks: Schema.Array(ProjectTask),
  totalTasks: Schema.Int,
})
export type ProjectDetails = typeof ProjectDetails.Type

/** The Project being shown, loaded by the id in its link. */
export const ProjectDetail = Remote(ProjectDetails)
export type ProjectDetail = Remote<ProjectDetails>

/** The Boards to pick from, with their Columns. */
export const BoardChoices = Remote(Schema.Array(BoardWithColumns))

/**
 * `shownTasks` is what the page should show. The loaded Tasks stay shown until
 * those arrive, so `projectDetail` can differ from it. `searchText` is what the
 * search box holds, which becomes the search when the User submits it.
 */
export const Model = Schema.Struct({
  shownTasks: ShownTasks,
  searchText: Schema.String,
  projectDetail: ProjectDetail,
  boardChoices: BoardChoices,
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model =>
  Model.make({
    shownTasks: ALL_TASKS,
    searchText: '',
    projectDetail: idle(),
    boardChoices: idle(),
  })

/** Whether the shown Tasks are the ones the page should show. */
export const isUpToDate = (model: Model, shown: ProjectDetails): boolean =>
  isSameShownTasks(shown.shownTasks, model.shownTasks)
