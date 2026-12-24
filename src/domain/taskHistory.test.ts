import { describe, expect, test } from 'vitest'

import {
  done,
  grace,
  historyEvent,
  inProgress,
  launch,
  roadmapHistoryNames,
  toDo,
} from '../testing/fixture'
import { describeHistoryEvent } from './taskHistory'

const describeWith = (fields: Parameters<typeof historyEvent>[0]) =>
  describeHistoryEvent(historyEvent(fields), roadmapHistoryNames)

const DELETED_ID = '00000000-0000-4000-8000-000000000000'

describe('describeHistoryEvent', () => {
  test.each([
    [
      'creating a Task',
      { eventType: 'TaskCreated', newValue: 'Write the spec' },
      'Ada created this Task',
    ],
    ['deleting a Task', { eventType: 'TaskDeleted' }, 'Ada deleted this Task'],
    [
      'changing the title',
      {
        eventType: 'TitleChanged',
        oldValue: 'Spec',
        newValue: 'Write the spec',
      },
      'Ada changed the title from "Spec" to "Write the spec"',
    ],
    [
      'adding a description',
      { eventType: 'DescriptionChanged', oldValue: '', newValue: 'Scope it' },
      'Ada added a description',
    ],
    [
      'changing the description',
      { eventType: 'DescriptionChanged', oldValue: 'Old', newValue: 'New' },
      'Ada changed the description',
    ],
    [
      'removing the description',
      { eventType: 'DescriptionChanged', oldValue: 'Old', newValue: '' },
      'Ada removed the description',
    ],
    [
      'a Move',
      {
        eventType: 'ColumnChanged',
        oldValue: toDo.column.id,
        newValue: inProgress.column.id,
      },
      'Ada moved this Task from To do to In progress',
    ],
    [
      'placing a Task in its first Column',
      { eventType: 'ColumnChanged', newValue: done.column.id },
      'Ada moved this Task to Done',
    ],
    [
      'taking a Task out of its Column',
      { eventType: 'ColumnChanged', oldValue: done.column.id },
      'Ada took this Task out of Done',
    ],
    [
      'assigning a Task',
      { eventType: 'AssignmentChanged', newValue: grace.id },
      'Ada assigned this Task to Grace',
    ],
    [
      'removing the Assignee',
      { eventType: 'AssignmentChanged', oldValue: grace.id },
      'Ada removed Grace as Assignee',
    ],
    [
      'adding a Task to a Project',
      { eventType: 'ProjectChanged', newValue: launch.id },
      'Ada added this Task to Launch',
    ],
    [
      'removing a Task from a Project',
      { eventType: 'ProjectChanged', oldValue: launch.id },
      'Ada removed this Task from Launch',
    ],
    [
      'setting the estimate',
      { eventType: 'EstimateChanged', newValue: '3' },
      'Ada set the estimate to 3',
    ],
    [
      'changing the estimate',
      { eventType: 'EstimateChanged', oldValue: '3', newValue: '5' },
      'Ada changed the estimate from 3 to 5',
    ],
    [
      'clearing the estimate',
      { eventType: 'EstimateChanged', oldValue: '5' },
      'Ada cleared the estimate',
    ],
  ] as const)('describes %s', (_case, fields, sentence) => {
    expect(describeWith({ id: 'event', ...fields })).toBe(sentence)
  })

  test('names what has been deleted since the change', () => {
    expect(
      describeWith({
        id: 'event',
        eventType: 'ColumnChanged',
        oldValue: DELETED_ID,
        newValue: toDo.column.id,
        userId: null,
      }),
    ).toBe('A deleted User moved this Task from a deleted Column to To do')
    expect(
      describeWith({
        id: 'event',
        eventType: 'AssignmentChanged',
        newValue: DELETED_ID,
        userId: DELETED_ID,
      }),
    ).toBe('A deleted User assigned this Task to a deleted User')
  })
})
