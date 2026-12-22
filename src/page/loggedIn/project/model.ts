import { Schema } from 'effect'

import { Project, ProjectTask } from '../../../api/generated'
import { FIRST_PAGE, PageNumber } from '../../../domain/paging'
import { Remote, idle } from '../../../ui/remoteData'

// MODEL

/**
 * A Project with one page of its Tasks, newest first, without Deleted Tasks.
 * When `search` isn't empty, only the Tasks matching it. `totalTasks` counts
 * the Tasks on every page.
 */
export const ProjectDetails = Schema.Struct({
  project: Project,
  search: Schema.String,
  page: PageNumber,
  tasks: Schema.Array(ProjectTask),
  totalTasks: Schema.Int,
})
export type ProjectDetails = typeof ProjectDetails.Type

/** The Project being shown, loaded by the id in its link. */
export const ProjectDetail = Remote(ProjectDetails)
export type ProjectDetail = Remote<ProjectDetails>

/**
 * `search` and `page` are what the page should show. The loaded Tasks stay
 * shown until those arrive, so `projectDetail` can differ from them.
 * `searchText` is what the search box holds, which becomes `search` once the
 * User stops typing.
 */
export const Model = Schema.Struct({
  search: Schema.String,
  page: PageNumber,
  searchText: Schema.String,
  projectDetail: ProjectDetail,
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model =>
  Model.make({
    search: '',
    page: FIRST_PAGE,
    searchText: '',
    projectDetail: idle(),
  })

/** Whether the shown Tasks are the ones the page should show. */
export const isUpToDate = (model: Model, shown: ProjectDetails): boolean =>
  shown.search === model.search && shown.page === model.page
