import {
  type Board,
  type Column,
  type Label,
  type Project,
  type ProjectTask,
  type Task,
  type TaskHistory,
  type User,
} from '../api/generated'
import { type BoardColumn } from '../domain/board'
import { type Session, makeSession } from '../domain/session'
import { type HistoryNames } from '../domain/taskHistory'

export const ada: User = {
  id: '6f1c3c1e-2f7a-4d55-9a53-0b4c8c3f2a10',
  name: 'Ada',
  email: 'ada@example.com',
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
}

export const grace: User = {
  id: '6f1c3c1e-2f7a-4d55-9a53-0b4c8c3f2a11',
  name: 'Grace',
  email: 'grace@example.com',
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
}

export const adaSession: Session = makeSession(ada)

const TO_DO_ID = '5d2a7c10-1b3e-4f6a-8c9d-0e1f2a3b4c01'
const BUGS_DONE_ID = '5d2a7c10-1b3e-4f6a-8c9d-0e1f2a3b4c04'

/** A Board whose Default Column is `toDo`. */
export const roadmap: Board = {
  id: '0b8e2f4a-6c1d-4e3b-9a7f-2d5c8e1f4a60',
  name: 'Roadmap',
  description: 'What we are building next',
  default_column_id: TO_DO_ID,
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
}

const roadmapColumn = (id: string, name: string, position: number): Column => ({
  id,
  board_id: roadmap.id,
  name,
  position,
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
})

const task = (
  id: string,
  referenceNumber: number,
  title: string,
  description: string,
): Task => ({
  id,
  reference: `LNCH-${referenceNumber}`,
  reference_number: referenceNumber,
  title,
  description,
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
})

export const writeSpec = task(
  '9c4e1a2b-3d5f-4a6b-8c7d-1e2f3a4b5c01',
  1,
  'Write the spec',
  'Agree on scope before building',
)
export const buildSidebar = task(
  '9c4e1a2b-3d5f-4a6b-8c7d-1e2f3a4b5c02',
  2,
  'Build the sidebar',
  '',
)

export const toDo: BoardColumn = {
  column: roadmapColumn(TO_DO_ID, 'To do', 0),
  tasks: [writeSpec, buildSidebar],
}
export const inProgress: BoardColumn = {
  column: roadmapColumn(
    '5d2a7c10-1b3e-4f6a-8c9d-0e1f2a3b4c02',
    'In progress',
    1,
  ),
  tasks: [],
}
export const done: BoardColumn = {
  column: roadmapColumn('5d2a7c10-1b3e-4f6a-8c9d-0e1f2a3b4c03', 'Done', 2),
  tasks: [],
}

/** A second Board, whose only Column is also named "Done". */
export const bugs: Board = {
  ...roadmap,
  id: '0b8e2f4a-6c1d-4e3b-9a7f-2d5c8e1f4a61',
  name: 'Bugs',
  default_column_id: BUGS_DONE_ID,
}
export const bugsDone: Column = {
  ...roadmapColumn(BUGS_DONE_ID, 'Done', 0),
  board_id: bugs.id,
}

export const launch: Project = {
  id: '3a7b9c1d-2e4f-4a6b-8c0d-1e2f3a4b5c60',
  name: 'Launch',
  prefix: 'LNCH',
  description: 'Everything for the first release',
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
}

export const urgent: Label = {
  id: '7e1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a70',
  name: 'Urgent',
  color: '#d33',
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
}

/** `writeSpec` with an Author, an Assignee and a Project. */
export const assignedWriteSpec: Task = {
  ...writeSpec,
  author: ada.id,
  assigned_to: grace.id,
  project_id: launch.id,
}

type HistoryEventFields = Readonly<{
  id: string
  eventType: TaskHistory['event_type']
  oldValue?: string | null
  newValue?: string | null
  userId?: string | null
  createdAt?: string
}>

/** A History Event of `writeSpec`, made by Ada unless `userId` says otherwise. */
export const historyEvent = ({
  id,
  eventType,
  oldValue = null,
  newValue = null,
  userId = ada.id,
  createdAt = '2026-11-25T10:00:00Z',
}: HistoryEventFields): TaskHistory => ({
  id,
  task_id: writeSpec.id,
  user_id: userId,
  event_type: eventType,
  old_value: oldValue,
  new_value: newValue,
  created_at: createdAt,
})

/** Every name `writeSpec`'s History refers to. */
export const roadmapHistoryNames: HistoryNames = {
  users: [ada, grace],
  projects: [launch],
  columns: [toDo.column, inProgress.column, done.column],
}

/** `writeSpec` as listed on Launch, in Roadmap's To do Column. */
export const writeSpecOnLaunch: ProjectTask = {
  ...writeSpec,
  project_id: launch.id,
  column_id: toDo.column.id,
  board_id: roadmap.id,
  board_name: roadmap.name,
  column_name: toDo.column.name,
}

/** `buildSidebar` as listed on Launch, in no Column. */
export const buildSidebarOnLaunch: ProjectTask = {
  ...buildSidebar,
  project_id: launch.id,
  board_id: null,
  board_name: null,
  column_name: null,
}
