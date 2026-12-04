export function eventIdParts(value: string): { toolId: string; sourceId: string; eventKey: string } {
  const parts = value.split('\u0000')
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    throw new Error('归属记录无效')
  }
  const toolId = parts[0]
  const sourceId = parts[1]
  const eventKey = parts[2]
  if (toolId === undefined || sourceId === undefined || eventKey === undefined) {
    throw new Error('归属记录无效')
  }
  return { toolId, sourceId, eventKey }
}
