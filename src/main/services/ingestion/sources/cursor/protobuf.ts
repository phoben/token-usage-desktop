export type ProtobufFieldValue = bigint | Buffer

export function parseProtobufFields(buffer: Buffer): Map<number, ProtobufFieldValue[]> {
  const fields = new Map<number, ProtobufFieldValue[]>()
  let offset = 0
  while (offset < buffer.length) {
    const tag = readVarint(buffer, offset)
    if (tag === null) {
      break
    }
    offset = tag.next
    const fieldNumber = Number(tag.value >> 3n)
    const wireType = Number(tag.value & 7n)
    if (wireType === 2) {
      const length = readVarint(buffer, offset)
      if (length === null) {
        break
      }
      offset = length.next
      const end = offset + Number(length.value)
      if (end > buffer.length) {
        break
      }
      pushField(fields, fieldNumber, buffer.subarray(offset, end))
      offset = end
      continue
    }
    if (wireType === 0) {
      const value = readVarint(buffer, offset)
      if (value === null) {
        break
      }
      offset = value.next
      pushField(fields, fieldNumber, value.value)
      continue
    }
    break
  }
  return fields
}

function pushField(fields: Map<number, ProtobufFieldValue[]>, fieldNumber: number, value: ProtobufFieldValue): void {
  const list = fields.get(fieldNumber)
  if (list === undefined) {
    fields.set(fieldNumber, [value])
    return
  }
  list.push(value)
}

function readVarint(buffer: Buffer, offset: number): { value: bigint; next: number } | null {
  let result = 0n
  let shift = 0n
  let position = offset
  while (position < buffer.length) {
    const byte = BigInt(buffer[position]!)
    position += 1
    result |= (byte & 0x7fn) << shift
    if ((byte & 0x80n) === 0n) {
      return { value: result, next: position }
    }
    shift += 7n
    if (shift > 63n) {
      return null
    }
  }
  return null
}

export function blobIdHex(raw: Buffer): string {
  return Buffer.from(raw).toString('hex')
}

export function turnTimestampsMs(rootFields: Map<number, ProtobufFieldValue[]>): readonly number[] {
  const chunks = rootFields.get(14)
  if (chunks === undefined) {
    return []
  }
  const stamps: number[] = []
  for (const chunk of chunks) {
    if (!Buffer.isBuffer(chunk)) {
      continue
    }
    const inner = parseProtobufFields(chunk)
    const ts = inner.get(2)?.[0]
    if (typeof ts === 'bigint') {
      const ms = Number(ts)
      if (Number.isFinite(ms) && ms > 0) {
        stamps.push(ms)
      }
    }
  }
  return stamps
}

export function conversationStartedMs(rootFields: Map<number, ProtobufFieldValue[]>): number | null {
  const value = rootFields.get(26)?.[0]
  if (typeof value !== 'bigint') {
    return null
  }
  const ms = Number(value)
  return Number.isFinite(ms) && ms > 0 ? ms : null
}