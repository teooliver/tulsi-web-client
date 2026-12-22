import { Array, String } from 'effect'
import { AsyncData } from 'foldkit'
import { Html, HtmlBuilder } from 'foldkit/html'

import { Button } from '@foldkit/ui'

import { type Project } from '../../../api/generated'
import { FIRST_PAGE } from '../../../domain/paging'
import { projectRouter } from '../../../route'
import { failedView, loadingView, statusView } from '../../../ui/notice'
import * as EditProject from '../editProject'
import { Message } from '../message'
import { type Model } from '../model'
import * as NewProject from '../newProject'
import styles from './projects.module.css'

// VIEW

const projectView = (project: Project, h: HtmlBuilder<Message>): Html =>
  h.keyed('li')(
    project.id,
    [h.Class(styles.project)],
    [
      h.div(
        [h.Class(styles.projectHeader)],
        [
          h.h2(
            [h.Class(styles.projectName)],
            [
              h.a(
                [
                  h.Href(
                    projectRouter({
                      projectId: project.id,
                      search: '',
                      page: FIRST_PAGE,
                    }),
                  ),
                  h.Class(styles.projectLink),
                ],
                [project.name],
              ),
            ],
          ),
          Button.view(
            {
              onClick: Message.ClickedEditProject({ project }),
              toView: attributes =>
                h.button(
                  [
                    ...attributes.button,
                    h.Class(styles.editButton),
                    h.AriaLabel(`Edit ${project.name}`),
                  ],
                  ['Edit'],
                ),
            },
            h,
          ),
        ],
      ),
      h.p([h.Class(styles.projectPrefix)], [project.prefix]),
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
      AsyncData.matchDataSplitEmpty(model.projectList.data, {
        onIdle: () => h.empty,
        onLoading: () => loadingView(model.projectList, 'Loading Projects…', h),
        onFailure: () =>
          failedView(
            {
              text: 'The Projects could not be loaded.',
              onRetry: Message.ClickedRetryFetchProjects(),
            },
            h,
          ),
        onData: data => projectsView(data, h),
      }),
      h.submodel({
        slotId: 'edit-project',
        model: model.editProject,
        view: EditProject.view,
        toParentMessage: message => Message.GotEditProjectMessage({ message }),
      }),
    ],
  )
