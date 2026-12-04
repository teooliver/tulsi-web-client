import { type Board, type Column, type User } from '../api/generated'
import { type Session, makeSession } from '../domain/session'

export const ada: User = {
  id: '6f1c3c1e-2f7a-4d55-9a53-0b4c8c3f2a10',
  name: 'Ada',
  email: 'ada@example.com',
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
}

export const adaSession: Session = makeSession({ token: 'jwt', user: ada })

export const roadmap: Board = {
  id: '0b8e2f4a-6c1d-4e3b-9a7f-2d5c8e1f4a60',
  name: 'Roadmap',
  description: 'What we are building next',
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

export const toDo = roadmapColumn(
  '5d2a7c10-1b3e-4f6a-8c9d-0e1f2a3b4c01',
  'To do',
  0,
)
export const inProgress = roadmapColumn(
  '5d2a7c10-1b3e-4f6a-8c9d-0e1f2a3b4c02',
  'In progress',
  1,
)
export const done = roadmapColumn(
  '5d2a7c10-1b3e-4f6a-8c9d-0e1f2a3b4c03',
  'Done',
  2,
)
