import { AsyncData } from 'foldkit'
import { Command, given, message, model, story } from 'foldkit/story'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { launch, writeSpecOnLaunch } from '../../../testing/fixture'
import * as RemoteData from '../../../ui/remoteData'
import { FetchProject, WaitBeforeProjectLoadingNotice } from './command'
import { Message } from './message'
import { type Model, ProjectDetails, init } from './model'
import { load, update as projectUpdate } from './update'

const update = (model: Model, message: Message) => projectUpdate(model, message)

const launchDetails = ProjectDetails.make({
  project: launch,
  tasks: [writeSpecOnLaunch],
})

const loadingLaunch = load(init(), launch.id).model

const loadedLaunch = {
  projectDetail: RemoteData.loaded(launch.id, launchDetails),
}

describe('project page', () => {
  test('loading a Project fetches it with its Tasks', () => {
    const load_ = load(init(), launch.id)
    expect(load_.model.projectDetail).toEqual(RemoteData.loading(launch.id))
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchProject.name,
      WaitBeforeProjectLoadingNotice.name,
    ])
  })

  test('loading the shown Project again keeps it while it refreshes', () => {
    const load_ = load(loadedLaunch, launch.id)
    expect(load_.model.projectDetail.data).toEqual(
      AsyncData.Refreshing({ data: launchDetails }),
    )
    expect(load_.commands?.map(command => command.name)).toEqual([
      FetchProject.name,
    ])
  })

  test('loading another Project drops the shown one', () => {
    const load_ = load(loadedLaunch, 'another-project')
    expect(load_.model.projectDetail).toEqual(
      RemoteData.loading('another-project'),
    )
  })

  test('the loading message shows once the Project has taken long enough', () => {
    story(
      update,
      given(loadingLaunch),
      message(
        Message.CompletedWaitBeforeProjectLoadingNotice({
          projectId: launch.id,
        }),
      ),
      model(model => {
        expect(model.projectDetail.loadingNotice).toEqual(
          RemoteData.LoadingNotice.Shown(),
        )
      }),
    )
  })

  test('a fetched Project is shown', () => {
    story(
      update,
      given(loadingLaunch),
      message(
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: launchDetails,
        }),
      ),
      model(model => {
        expect(model.projectDetail).toEqual(
          RemoteData.loaded(launch.id, launchDetails),
        )
      }),
    )
  })

  test('a Project fetched after moving on to another Project is ignored', () => {
    story(
      update,
      given(load(init(), 'another-project').model),
      message(
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: launchDetails,
        }),
      ),
      model(model => {
        expect(model.projectDetail).toEqual(
          RemoteData.loading('another-project'),
        )
      }),
    )
  })

  test('a failed fetch can be retried', () => {
    story(
      update,
      given(loadingLaunch),
      message(
        Message.FailedFetchProject({
          projectId: launch.id,
          error: ApiError.NetworkError(),
        }),
      ),
      model(model => {
        expect(model.projectDetail).toEqual(
          RemoteData.failed(launch.id, ApiError.NetworkError()),
        )
      }),
      message(Message.ClickedRetryFetchProject()),
      model(model => {
        expect(model.projectDetail).toEqual(RemoteData.loading(launch.id))
      }),
      Command.expectExact(FetchProject, WaitBeforeProjectLoadingNotice),
      Command.resolve(
        FetchProject,
        Message.SucceededFetchProject({
          projectId: launch.id,
          projectDetails: launchDetails,
        }),
      ),
      Command.resolve(
        WaitBeforeProjectLoadingNotice,
        Message.CompletedWaitBeforeProjectLoadingNotice({
          projectId: launch.id,
        }),
      ),
      model(model => {
        expect(model.projectDetail).toEqual(
          RemoteData.loaded(launch.id, launchDetails),
        )
      }),
    )
  })
})
