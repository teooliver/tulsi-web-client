import { Array, String } from 'effect'
import { Html, HtmlBuilder } from 'foldkit/html'

import { type Project } from '../../../api/generated'
import { failedView, statusView } from '../../../ui/notice'
import { Message } from '../message'
import { type Model, ProjectList } from '../model'
import * as NewProject from '../newProject'
import styles from './projects.module.css'

// VIEW

const projectView = (project: Project, h: HtmlBuilder<Message>): Html =>
  h.keyed('li')(
    project.id,
    [h.Class(styles.project)],
    [
      h.h2([h.Class(styles.projectName)], [project.name]),
      String.isNonEmpty(project.description)
        ? h.p([h.Class(styles.projectDescription)], [project.description])
        : h.empty,
    ],
  )

const projectsView = (
  projects: ReadonlyArray<Project>,
  h: HtmlBuilder<Message>,
): Html =>
  Array.match(projects, {
    onEmpty: () => statusView('You have no Projects yet.', h),
    onNonEmpty: projects =>
      h.ul(
        [h.Class(styles.list), h.AriaLabel('Projects')],
        Array.map(projects, project => projectView(project, h)),
      ),
  })

export const view = (model: Model, h: HtmlBuilder<Message>): Html =>
  h.section(
    [],
    [
      h.div(
        [h.Class(styles.header)],
        [
          h.h1([h.Class(styles.title)], ['Projects']),
          h.submodel({
            slotId: 'new-project',
            model: model.newProject,
            view: NewProject.view,
            toParentMessage: message =>
              Message.GotNewProjectMessage({ message }),
          }),
        ],
      ),
      ProjectList.match(model.projectList, {
        NotAsked: () => h.empty,
        Loading: () => statusView('Loading Projects…', h),
        Failed: () =>
          failedView(
            {
              text: 'The Projects could not be loaded.',
              onRetry: Message.ClickedRetryFetchProjects(),
            },
            h,
          ),
        Loaded: ({ projects }) => projectsView(projects, h),
      }),
    ],
  )
