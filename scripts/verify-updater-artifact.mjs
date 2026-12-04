import { readFile } from 'node:fs/promises'
import { verifyUpdaterSignature } from '../src/main/services/update/verify-signature.ts'

const args = process.argv.slice(2)
if (args.length !== 3) {
  console.error('usage: verify-updater-artifact.mjs <public-key> <artifact> <signature-file>')
  process.exit(2)
}

const [publicKey, artifactPath, signaturePath] = args
const artifact = await readFile(artifactPath)
const signatureMaterial = await readFile(signaturePath, 'utf8')
verifyUpdaterSignature(publicKey, artifact, signatureMaterial)
console.log('verified')