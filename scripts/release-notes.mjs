import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

function required(options, name) {
  const value = options.get(name)
  if (!value) {
    throw new Error(`missing required --${name}`)
  }
  return value
}

export function parseOptions(args) {
  const options = new Map()
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]
    const value = args[index + 1]
    if (!key?.startsWith('--') || !value) {
      throw new Error('options must be --name value pairs')
    }
    options.set(key.slice(2), value)
  }
  return options
}

export function releaseNotesPath(version) {
  if (!SEMVER.test(version)) {
    throw new Error('release notes version must be X.Y.Z')
  }
  return resolve('release-notes', `${version}.json`)
}

export async function readReleaseNotes(version) {
  const filePath = releaseNotesPath(version)
  let raw
  try {
    raw = await readFile(filePath, 'utf8')
  } catch {
    throw new Error(`release notes file is missing: ${filePath}`)
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error(`release notes file is not valid JSON: ${filePath}`)
  }
  if (parsed === null || typeof parsed !== 'object') {
    throw new Error(`release notes file must be a JSON object: ${filePath}`)
  }
  const short = typeof parsed.short === 'string' ? parsed.short.trim() : ''
  const full = typeof parsed.full === 'string' ? parsed.full.trim() : ''
  if (short.length === 0) {
    throw new Error(`release notes short text is required: ${filePath}`)
  }
  if (full.length === 0) {
    throw new Error(`release notes full text is required: ${filePath}`)
  }
  return { short, full, filePath }
}

if (process.argv[1]?.endsWith('release-notes.mjs')) {
  const [command, ...args] = process.argv.slice(2)
  const options = parseOptions(args)
  if (command === 'assert') {
    await readReleaseNotes(required(options, 'version'))
  } else if (command === 'print') {
    const notes = await readReleaseNotes(required(options, 'version'))
    const field = required(options, 'field')
    if (field !== 'short' && field !== 'full') {
      throw new Error('field must be short or full')
    }
    process.stdout.write(`${notes[field]}\n`)
  } else {
    throw new Error('usage: release-notes.mjs <assert|print> --version X.Y.Z [--field short|full]')
  }
}