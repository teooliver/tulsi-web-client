import { Schema } from 'effect'

import { Project, ProjectTask } from '../../../api/generated'
import { FIRST_PAGE, PageNumber } from '../../../domain/paging'
import { Remote, idle } from '../../../ui/remoteData'

// MODEL

/**
 * A Project with one page of its Tasks, newest first, without Deleted Tasks.
 * `totalTasks` counts the Tasks on every page.
 */
export const ProjectDetails = Schema.Struct({
  project: Project,
  page: PageNumber,
  tasks: Schema.Array(ProjectTask),
  totalTasks: Schema.Int,
})
export type ProjectDetails = typeof ProjectDetails.Type

/** The Project being shown, loaded by the id in its link. */
export const ProjectDetail = Remote(ProjectDetails)
export type ProjectDetail = Remote<ProjectDetails>

/**
 * `page` is the page in the link. The loaded page stays shown until that one
 * arrives, so it can differ from the page in `projectDetail`.
 */
export const Model = Schema.Struct({
  page: PageNumber,
  projectDetail: ProjectDetail,
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model =>
  Model.make({ page: FIRST_PAGE, projectDetail: idle() })
