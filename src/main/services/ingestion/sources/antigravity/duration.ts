import { known, unknownMetric } from '../../../usage/metric'
import { turnKey, type CanonicalTurnDuration } from '../../../usage/turn-duration'
import type { AntigravityStepTiming } from './meta-db'
import { antigravityToolId } from './parse'

const STEP_TYPE_USER_INPUT = 14
const STEP_TYPE_PLANNER_RESPONSE = 15
const STEP_TYPE_CHECKPOINT = 23

export type ExtractTurnDurationInput = {
  readonly conversationId: string
  readonly sessionKey: string | null
  readonly sourceId: string
  readonly stepTimings: readonly AntigravityStepTiming[]
  readonly stepModels: ReadonlyMap<number, string>
  readonly usageStepIndices: ReadonlySet<number>
  readonly fallbackEndedAt: string | null
}

/**
 * 从伴生 `.db` 步级时间戳推算轮次耗时：
 * - 以 `step_type = 14` (USER_INPUT) 切分轮次；无 USER_INPUT 的子代理会话整段视为 1 轮
 * - 每轮耗时 = max(completedMs) - min(createdMs)
 * - `.db` 缺失或无有效时间戳但存在用量事件时，输出一条 unknownMetric（绝不写 0）
 */
export function extractAntigravityTurnDurations(input: ExtractTurnDurationInput): CanonicalTurnDuration[] {
  const { conversationId, sessionKey, sourceId, stepTimings, stepModels, usageStepIndices, fallbackEndedAt } = input
  if (sessionKey === null || sessionKey.length === 0) {
    return []
  }

  const slices = partitionTurnSlices(stepTimings)
  const records: CanonicalTurnDuration[] = []

  for (const slice of slices) {
    const hasModelWork = slice.steps.some(
      (step) =>
        step.stepType === STEP_TYPE_PLANNER_RESPONSE ||
        step.stepType === STEP_TYPE_CHECKPOINT ||
        usageStepIndices.has(step.idx),
    )
    if (!hasModelWork) {
      continue
    }

    let minStart: number | null = null
    let maxEnd: number | null = null
    for (const step of slice.steps) {
      if (step.createdMs !== null && (minStart === null || step.createdMs < minStart)) {
        minStart = step.createdMs
      }
      if (step.completedMs !== null && (maxEnd === null || step.completedMs > maxEnd)) {
        maxEnd = step.completedMs
      }
    }

    if (minStart === null || maxEnd === null || maxEnd < minStart) {
      continue
    }

    const models = new Set<string>()
    for (const step of slice.steps) {
      const model = stepModels.get(step.idx)
      if (model !== undefined) {
        models.add(model)
      }
    }
    const model = models.size === 1 ? ([...models][0] ?? null) : null

    records.push({
      toolId: antigravityToolId,
      sourceId,
      turnKey: turnKey(antigravityToolId, `${conversationId}\0${String(slice.startIdx)}`),
      sessionKey,
      endedAt: new Date(maxEnd).toISOString(),
      model,
      revision: 1,
      duration: known(maxEnd - minStart),
    })
  }

  if (records.length === 0 && usageStepIndices.size > 0 && fallbackEndedAt !== null) {
    records.push({
      toolId: antigravityToolId,
      sourceId,
      turnKey: turnKey(antigravityToolId, `${sessionKey}\0session-missing-duration`),
      sessionKey,
      endedAt: fallbackEndedAt,
      model: null,
      revision: 1,
      duration: unknownMetric,
    })
  }

  return records
}

type TurnSlice = {
  readonly startIdx: number
  readonly steps: readonly AntigravityStepTiming[]
}

function partitionTurnSlices(stepTimings: readonly AntigravityStepTiming[]): TurnSlice[] {
  if (stepTimings.length === 0) {
    return []
  }
  const slices: TurnSlice[] = []
  let currentStartIdx: number | null = null
  let currentSteps: AntigravityStepTiming[] = []

  for (const step of stepTimings) {
    if (step.stepType === STEP_TYPE_USER_INPUT) {
      if (currentSteps.length > 0 && currentStartIdx !== null) {
        slices.push({ startIdx: currentStartIdx, steps: currentSteps })
      }
      currentStartIdx = step.idx
      currentSteps = [step]
      continue
    }
    if (currentStartIdx === null) {
      currentStartIdx = step.idx
    }
    currentSteps.push(step)
  }

  if (currentSteps.length > 0 && currentStartIdx !== null) {
    slices.push({ startIdx: currentStartIdx, steps: currentSteps })
  }
  return slices
}
