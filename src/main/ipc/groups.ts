import { ipcMain } from 'electron'
import type { ProjectGroupLayoutPatch } from '../../shared/contracts/project-groups'
import { groupChannels } from '../../shared/contracts/group-channels'

export type GroupSource = {
  createGroup(name: string): Promise<string>
  deleteGroup(groupId: string): Promise<void>
  applyLayout(patch: ProjectGroupLayoutPatch): Promise<void>
}

export function createGroupChannelHandlers(
  source: GroupSource,
): Readonly<Record<string, (payload: unknown) => unknown | Promise<unknown>>> {
  return {
    [groupChannels.create]: (payload: unknown): Promise<string> => {
      if (typeof payload !== 'object' || payload === null || !('name' in payload) || typeof (payload as { name: unknown }).name !== 'string') {
        return Promise.reject(new Error('分组名称无效'))
      }
      return source.createGroup((payload as { name: string }).name)
    },
    [groupChannels.delete]: (payload: unknown): Promise<void> => {
      if (typeof payload !== 'object' || payload === null || !('groupId' in payload) || typeof (payload as { groupId: unknown }).groupId !== 'string') {
        return Promise.reject(new Error('分组无效'))
      }
      return source.deleteGroup((payload as { groupId: string }).groupId)
    },
    [groupChannels.applyLayout]: (payload: unknown): Promise<void> => source.applyLayout(parseLayout(payload)),
  }
}

export function registerGroupIpc(source: GroupSource): void {
  const handlers = createGroupChannelHandlers(source)
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, (_event, payload: unknown) => handler(payload))
  }
}

function parseLayout(value: unknown): ProjectGroupLayoutPatch {
  if (typeof value !== 'object' || value === null || !('groups' in value) || !Array.isArray((value as { groups: unknown }).groups)) {
    throw new Error('分组布局无效')
  }
  const groups = (value as { groups: unknown[] }).groups
  if (groups.length === 0 || groups.length > 50) {
    throw new Error('分组布局无效')
  }
  const parsed = groups.map((item) => {
    if (typeof item !== 'object' || item === null || !('groupId' in item) || !('projectIds' in item)) {
      throw new Error('分组布局无效')
    }
    const row = item as { groupId: unknown; projectIds: unknown }
    if (typeof row.groupId !== 'string' || row.groupId.length === 0) {
      throw new Error('分组无效')
    }
    if (!Array.isArray(row.projectIds) || row.projectIds.length > 500) {
      throw new Error('分组布局无效')
    }
    if (!row.projectIds.every((id) => typeof id === 'string' && id.length > 0)) {
      throw new Error('目标项目无效')
    }
    return { groupId: row.groupId, projectIds: row.projectIds }
  })
  return { groups: parsed }
}
