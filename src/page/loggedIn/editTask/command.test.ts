import { Effect, Option } from 'effect'
import { describe, expect, test } from 'vitest'

import { ApiError } from '../../../api/client'
import { type Label } from '../../../api/generated'
import { type FakeRoute, fakeApi } from '../../../testing/fakeApi'
import { grace, inProgress, urgent, writeSpec } from '../../../testing/fixture'
import { SaveTask } from './command'
import { Message } from './message'
import { FailedLabelChange } from './model'

const blocked: Label = {
  ...urgent,
  id: '7e1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a71',
  name: 'Blocked',
}

const taskPath = `/tasks/${writeSpec.id}`
const labelPath = (label: Label) => `${taskPath}/labels/${label.id}`

const saveAgainst = (
  args: Parameters<typeof SaveTask>[0],
  routes: Readonly<Record<string, FakeRoute>>,
  sentBodies: Array<unknown> = [],
  sentRequests: Array<string> = [],
) =>
  Effect.runPromise(
    SaveTask(args).effect.pipe(
      Effect.provide(fakeApi(routes, sentBodies, sentRequests)),
    ),
  )

const savedTask = {
  ...writeSpec,
  title: 'Write the full spec',
  assigned_to: null,
  column_id: inProgress.column.id,
}

describe('SaveTask', () => {
  test('sends only the changed fields, then attaches and detaches Labels', async () => {
    const sentBodies: Array<unknown> = []
    const sentRequests: Array<string> = []
    const message = await saveAgainst(
      {
        taskId: writeSpec.id,
        taskChanges: {
          title: 'Write the full spec',
          assigned_to: null,
          column_id: inProgress.column.id,
        },
        attachLabelIds: [urgent.id],
        detachLabelIds: [blocked.id],
      },
      {
        [taskPath]: { status: 200, body: savedTask },
        [labelPath(urgent)]: { status: 204, body: null },
        [labelPath(blocked)]: { status: 204, body: null },
      },
      sentBodies,
      sentRequests,
    )

    expect(message).toEqual(
      Message.SucceededSaveTask({
        taskId: writeSpec.id,
        maybeTask: Option.some(savedTask),
      }),
    )
    expect(sentBodies[0]).toEqual({
      title: 'Write the full spec',
      assigned_to: null,
      column_id: inProgress.column.id,
    })
    expect(sentRequests).toEqual([
      `PUT ${taskPath}`,
      `POST ${labelPath(urgent)}`,
      `DELETE ${labelPath(blocked)}`,
    ])
  })

  test('a save that only changes Labels sends no update', async () => {
    const sentRequests: Array<string> = []
    const message = await saveAgainst(
      {
        taskId: writeSpec.id,
        taskChanges: {},
        attachLabelIds: [urgent.id],
        detachLabelIds: [],
      },
      { [labelPath(urgent)]: { status: 204, body: null } },
      [],
      sentRequests,
    )

    expect(message).toEqual(
      Message.SucceededSaveTask({
        taskId: writeSpec.id,
        maybeTask: Option.none(),
      }),
    )
    expect(sentRequests).toEqual([`POST ${labelPath(urgent)}`])
  })

  test('a failed update saves nothing and changes no Labels', async () => {
    const sentRequests: Array<string> = []
    const message = await saveAgainst(
      {
        taskId: writeSpec.id,
        taskChanges: { assigned_to: grace.id },
        attachLabelIds: [urgent.id],
        detachLabelIds: [],
      },
      { [taskPath]: { status: 500, body: null } },
      [],
      sentRequests,
    )

    expect(message).toEqual(
      Message.FailedSaveTask({
        taskId: writeSpec.id,
        error: ApiError.ServerError(),
      }),
    )
    expect(sentRequests).toEqual([`PUT ${taskPath}`])
  })

  test('reports the Label changes that failed after the rest saved', async () => {
    const message = await saveAgainst(
      {
        taskId: writeSpec.id,
        taskChanges: { title: 'Write the full spec' },
        attachLabelIds: [urgent.id],
        detachLabelIds: [blocked.id],
      },
      {
        [taskPath]: { status: 200, body: savedTask },
        [labelPath(urgent)]: { status: 500, body: null },
        [labelPath(blocked)]: { status: 204, body: null },
      },
    )

    expect(message).toEqual(
      Message.PartlyFailedSaveTask({
        taskId: writeSpec.id,
        maybeTask: Option.some(savedTask),
        failedLabelChanges: [
          FailedLabelChange.make({
            labelId: urgent.id,
            labelChange: 'Attach',
            error: ApiError.ServerError(),
          }),
        ],
      }),
    )
  })

  test('detaching a Label that is no longer attached is not a failure', async () => {
    const message = await saveAgainst(
      {
        taskId: writeSpec.id,
        taskChanges: {},
        attachLabelIds: [],
        detachLabelIds: [blocked.id],
      },
      {},
    )

    expect(message).toEqual(
      Message.SucceededSaveTask({
        taskId: writeSpec.id,
        maybeTask: Option.none(),
      }),
    )
  })

  test('attaching a Label that no longer exists is a failure', async () => {
    const message = await saveAgainst(
      {
        taskId: writeSpec.id,
        taskChanges: {},
        attachLabelIds: [urgent.id],
        detachLabelIds: [],
      },
      {},
    )

    expect(message).toEqual(
      Message.PartlyFailedSaveTask({
        taskId: writeSpec.id,
        maybeTask: Option.none(),
        failedLabelChanges: [
          FailedLabelChange.make({
            labelId: urgent.id,
            labelChange: 'Attach',
            error: ApiError.NotFound(),
          }),
        ],
      }),
    )
  })
})
