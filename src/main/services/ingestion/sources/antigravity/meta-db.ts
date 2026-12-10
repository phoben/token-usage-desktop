import Database from 'better-sqlite3'
import { decodeLocalFileUri, type AntigravityRawWorkspace } from './identity'
import { conversationContextFromTranscriptPath } from './paths'
import { decodeProtoFields, decodeProtobufTimestampMs, decodeUtf8 } from './proto'

export type AntigravityStepTiming = {
  readonly idx: number
  readonly stepType: number
  readonly createdMs: number | null
  readonly completedMs: number | null
}

export type AntigravityDbSnapshot = {
  readonly workspace: AntigravityRawWorkspace | null
  readonly stepTimings: readonly AntigravityStepTiming[]
}

/**
 * 单次只读打开伴生 `conversations/<id>.db`，提取工作区元数据和步级起止时间戳。
 * 绝不读取 `step_payload` 或会话正文；异常时优雅降级返回 null。
 */
export function readAntigravityDbSnapshot(dbPath: string): AntigravityDbSnapshot | null {
  let db: Database.Database
  try {
    db = new Database(dbPath, { readonly: true, fileMustExist: true, timeout: 8_000 })
  } catch {
    return null
  }
  try {
    const workspace = readTrajectoryWorkspace(db)
    const stepTimings = readStepTimings(db)
    return { workspace, stepTimings }
  } catch {
    return null
  } finally {
    try {
      db.close()
    } catch {
      // 忽略只读关闭异常。
    }
  }
}

/**
 * 供扫描排除逻辑快速读取 Antigravity 会话所属的本地工作区路径。
 * 非 Antigravity `transcript.jsonl` 路径立即返回 null，零额外 I/O。
 */
export function readAntigravityWorkspacePath(filePath: string): string | null {
  const { companionDbPath } = conversationContextFromTranscriptPath(filePath)
  if (companionDbPath === null) {
    return null
  }
  let db: Database.Database
  try {
    db = new Database(companionDbPath, { readonly: true, fileMustExist: true, timeout: 8_000 })
  } catch {
    return null
  }
  try {
    const workspace = readTrajectoryWorkspace(db)
    if (workspace === null) {
      return null
    }
    return (
      decodeLocalFileUri(workspace.workspaceUri) ??
      decodeLocalFileUri(workspace.gitRootUri) ??
      decodeLocalFileUri(workspace.cwdUri)
    )
  } catch {
    return null
  } finally {
    try {
      db.close()
    } catch {
      // ignore
    }
  }
}

function readTrajectoryWorkspace(db: Database.Database): AntigravityRawWorkspace | null {
  const row = db
    .prepare("SELECT data FROM trajectory_metadata_blob WHERE id = 'main'")
    .get() as { data: Buffer | Uint8Array | null } | undefined
  if (row?.data === undefined || row.data === null) {
    return null
  }
  return parseTrajectoryMetadataBlob(row.data)
}

export function parseTrajectoryMetadataBlob(blob: Uint8Array): AntigravityRawWorkspace | null {
  const fields = decodeProtoFields(blob)
  const workspaces: {
    readonly workspaceUri: string | null
    readonly gitRootUri: string | null
    readonly repoUrl: string | null
    readonly branch: string | null
  }[] = []
  let cwdUri: string | null = null

  for (const field of fields) {
    if (field.fieldNumber === 1 && field.wireType === 2 && field.bytes !== undefined) {
      const ws = parseWorkspaceInfo(field.bytes)
      if (ws !== null) {
        workspaces.push(ws)
      }
    } else if (field.fieldNumber === 7 && field.wireType === 2) {
      cwdUri = decodeUtf8(field.bytes)
    }
  }

  const preferred =
    workspaces.find((ws) => ws.repoUrl !== null) ??
    workspaces.find((ws) => ws.workspaceUri !== null || ws.gitRootUri !== null) ??
    null

  if (preferred === null && cwdUri === null) {
    return null
  }

  return {
    workspaceUri: preferred?.workspaceUri ?? null,
    gitRootUri: preferred?.gitRootUri ?? null,
    repoUrl: preferred?.repoUrl ?? null,
    branch: preferred?.branch ?? null,
    cwdUri,
  }
}

function parseWorkspaceInfo(bytes: Uint8Array): {
  readonly workspaceUri: string | null
  readonly gitRootUri: string | null
  readonly repoUrl: string | null
  readonly branch: string | null
} | null {
  const fields = decodeProtoFields(bytes)
  let workspaceUri: string | null = null
  let gitRootUri: string | null = null
  let repoUrl: string | null = null
  let branch: string | null = null

  for (const field of fields) {
    if (field.wireType !== 2 || field.bytes === undefined) {
      continue
    }
    if (field.fieldNumber === 1) {
      workspaceUri = decodeUtf8(field.bytes)
    } else if (field.fieldNumber === 2) {
      gitRootUri = decodeUtf8(field.bytes)
    } else if (field.fieldNumber === 3) {
      repoUrl = parseRepositoryUrl(field.bytes)
    } else if (field.fieldNumber === 4) {
      branch = decodeUtf8(field.bytes)
    }
  }

  if (workspaceUri === null && gitRootUri === null && repoUrl === null && branch === null) {
    return null
  }
  return { workspaceUri, gitRootUri, repoUrl, branch }
}

function parseRepositoryUrl(bytes: Uint8Array): string | null {
  for (const field of decodeProtoFields(bytes)) {
    if (field.fieldNumber === 2 && field.wireType === 2) {
      return decodeUtf8(field.bytes)
    }
  }
  return null
}

function readStepTimings(db: Database.Database): AntigravityStepTiming[] {
  const rows = db.prepare('SELECT idx, step_type, metadata FROM steps ORDER BY idx').all() as {
    idx: number
    step_type: number
    metadata: Buffer | Uint8Array | null
  }[]
  const timings: AntigravityStepTiming[] = []
  for (const row of rows) {
    if (!Number.isInteger(row.idx) || !Number.isInteger(row.step_type)) {
      continue
    }
    const parsed = row.metadata === null ? { createdMs: null, completedMs: null } : parseStepMetadataTimes(row.metadata)
    timings.push({
      idx: row.idx,
      stepType: row.step_type,
      createdMs: parsed.createdMs,
      completedMs: parsed.completedMs,
    })
  }
  return timings
}

export function parseStepMetadataTimes(bytes: Uint8Array): {
  readonly createdMs: number | null
  readonly completedMs: number | null
} {
  let createdMs: number | null = null
  let field8Ms: number | null = null
  let field7Ms: number | null = null
  let field32Ms: number | null = null

  for (const field of decodeProtoFields(bytes)) {
    if (field.wireType !== 2 || field.bytes === undefined) {
      continue
    }
    if (field.fieldNumber === 1) {
      createdMs = decodeProtobufTimestampMs(field.bytes)
    } else if (field.fieldNumber === 8) {
      field8Ms = decodeProtobufTimestampMs(field.bytes)
    } else if (field.fieldNumber === 7) {
      field7Ms = decodeProtobufTimestampMs(field.bytes)
    } else if (field.fieldNumber === 32) {
      field32Ms = decodeProtobufTimestampMs(field.bytes)
    }
  }

  return {
    createdMs,
    completedMs: field8Ms ?? field7Ms ?? field32Ms,
  }
}
