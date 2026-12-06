import { session } from 'electron'
import { readProxyEnv } from './update-proxy-rules'

export { proxyRulesFromUrl, readProxyEnv } from './update-proxy-rules'

export async function configureUpdateSessionProxy(): Promise<void> {
  const proxyRules = readProxyEnv()
  if (proxyRules !== null) {
    await session.defaultSession.setProxy({ mode: 'fixed_servers', proxyRules })
    return
  }
  await session.defaultSession.setProxy({ mode: 'system' })
}
