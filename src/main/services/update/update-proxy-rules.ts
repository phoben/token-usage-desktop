export function proxyRulesFromUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return null
  }
  try {
    const url = new URL(trimmed)
    const hostport = url.port.length > 0 ? `${url.hostname}:${url.port}` : url.hostname
    if (url.protocol === 'socks5:' || url.protocol === 'socks4:') {
      return `socks5=${hostport}`
    }
    return `http=${hostport};https=${hostport}`
  } catch {
    return null
  }
}

export function readProxyEnv(): string | null {
  const candidates = [
    process.env.HTTPS_PROXY,
    process.env.https_proxy,
    process.env.HTTP_PROXY,
    process.env.http_proxy,
    process.env.ALL_PROXY,
    process.env.all_proxy,
  ]
  for (const candidate of candidates) {
    if (candidate === undefined || candidate.trim().length === 0) {
      continue
    }
    const rules = proxyRulesFromUrl(candidate)
    if (rules !== null) {
      return rules
    }
  }
  return null
}
