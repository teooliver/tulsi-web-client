import { Schema } from 'effect'

import { Project, ProjectTask } from '../../../api/generated'
import { Remote, idle } from '../../../ui/remoteData'

// MODEL

/** A Project with its Tasks, newest first, without Deleted Tasks. */
export const ProjectDetails = Schema.Struct({
  project: Project,
  tasks: Schema.Array(ProjectTask),
})
export type ProjectDetails = typeof ProjectDetails.Type

/** The Project being shown, loaded by the id in its link. */
export const ProjectDetail = Remote(ProjectDetails)
export type ProjectDetail = Remote<ProjectDetails>

export const Model = Schema.Struct({
  projectDetail: ProjectDetail,
})
export type Model = typeof Model.Type

// INIT

export const init = (): Model => Model.make({ projectDetail: idle() })
