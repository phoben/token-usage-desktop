export type ProtoField = {
  readonly fieldNumber: number
  readonly wireType: 0 | 1 | 2 | 5
  readonly varint?: number
  readonly bytes?: Uint8Array
}

/**
 * 轻量只读 Protobuf wire 解码器（使用 BigInt 解析 varint，避免 32 位位运算截断）。
 */
export function decodeProtoFields(buffer: Uint8Array): readonly ProtoField[] {
  const fields: ProtoField[] = []
  let pos = 0
  const length = buffer.length
  while (pos < length) {
    const tagResult = decodeVarint(buffer, pos)
    if (tagResult === null) {
      return fields
    }
    const tag = tagResult.value
    pos = tagResult.nextPos
    const fieldNumber = Number(tag >> 3n)
    const wireTypeNum = Number(tag & 7n)
    if (fieldNumber <= 0 || !Number.isSafeInteger(fieldNumber)) {
      return fields
    }
    if (wireTypeNum === 0) {
      const valueResult = decodeVarint(buffer, pos)
      if (valueResult === null) {
        return fields
      }
      pos = valueResult.nextPos
      const asNumber =
        valueResult.value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(valueResult.value) : undefined
      fields.push({
        fieldNumber,
        wireType: 0,
        ...(asNumber === undefined ? {} : { varint: asNumber }),
      })
      continue
    }
    if (wireTypeNum === 1) {
      if (pos + 8 > length) {
        return fields
      }
      pos += 8
      fields.push({ fieldNumber, wireType: 1 })
      continue
    }
    if (wireTypeNum === 2) {
      const lenResult = decodeVarint(buffer, pos)
      if (lenResult === null) {
        return fields
      }
      pos = lenResult.nextPos
      if (lenResult.value < 0n || lenResult.value > BigInt(length - pos)) {
        return fields
      }
      const byteLength = Number(lenResult.value)
      const slice = buffer.subarray(pos, pos + byteLength)
      pos += byteLength
      fields.push({ fieldNumber, wireType: 2, bytes: slice })
      continue
    }
    if (wireTypeNum === 5) {
      if (pos + 4 > length) {
        return fields
      }
      pos += 4
      fields.push({ fieldNumber, wireType: 5 })
      continue
    }
    return fields
  }
  return fields
}

function decodeVarint(
  buffer: Uint8Array,
  startPos: number,
): { readonly value: bigint; readonly nextPos: number } | null {
  let result = 0n
  let shift = 0n
  let pos = startPos
  while (pos < buffer.length) {
    const byte = buffer[pos]
    if (byte === undefined) {
      return null
    }
    pos += 1
    result |= BigInt(byte & 0x7f) << shift
    if ((byte & 0x80) === 0) {
      return { value: result, nextPos: pos }
    }
    shift += 7n
    if (shift > 70n) {
      return null
    }
  }
  return null
}

/**
 * 解析 google.protobuf.Timestamp（field 1 = seconds, field 2 = nanos）为 Unix 毫秒。
 */
export function decodeProtobufTimestampMs(bytes: Uint8Array): number | null {
  const fields = decodeProtoFields(bytes)
  let seconds: number | undefined
  let nanos = 0
  for (const field of fields) {
    if (field.fieldNumber === 1 && field.wireType === 0 && field.varint !== undefined) {
      seconds = field.varint
    } else if (field.fieldNumber === 2 && field.wireType === 0 && field.varint !== undefined) {
      nanos = field.varint
    }
  }
  if (seconds === undefined || seconds <= 0 || nanos < 0) {
    return null
  }
  return seconds * 1000 + Math.floor(nanos / 1_000_000)
}

export function decodeUtf8(bytes: Uint8Array | undefined): string | null {
  if (bytes === undefined || bytes.length === 0) {
    return null
  }
  const text = Buffer.from(bytes).toString('utf8').trim()
  return text.length === 0 ? null : text
}
