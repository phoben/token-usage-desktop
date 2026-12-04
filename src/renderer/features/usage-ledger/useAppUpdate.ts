import { useCallback, useEffect, useState } from 'react'
import { isUpdateSnapshot } from '@shared/contracts/update-channels'
import type { UpdateSnapshot } from '@shared/contracts/update-state'
import { updateActionLabel, updateHint, updateIsBusy } from './update-settings'

const disabledSnapshot: UpdateSnapshot = {
  enabled: false,
  currentVersion: '0.0.0',
  status: 'disabled',
  available: null,
  progress: { downloadedBytes: 0, contentLength: null },
  error: null,
  lastManualCheck: null,
}

export function useAppUpdate(): {
  snapshot: UpdateSnapshot
  actionLabel: string | null
  hint: string | null
  busy: boolean
  confirmOpen: boolean
  closeConfirm: () => void
  runAction: () => void
  confirmInstall: () => void
} {
  const [snapshot, setSnapshot] = useState<UpdateSnapshot>(disabledSnapshot)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const api = readUpdateApi()

  useEffect(() => {
    if (api === null) {
      return
    }
    void api.state().then((value) => {
      if (isUpdateSnapshot(value)) {
        setSnapshot(value)
      }
    })
    return api.onChanged((value) => {
      setSnapshot(value)
    })
  }, [api])

  const runAction = useCallback(() => {
    if (api === null || !snapshot.enabled) {
      return
    }
    if (snapshot.status === 'available' || (snapshot.status === 'error' && snapshot.available !== null && snapshot.error !== 'check')) {
      setConfirmOpen(true)
      return
    }
    if (updateIsBusy(snapshot.status)) {
      return
    }
    void api.check('manual')
  }, [api, snapshot])

  const confirmInstall = useCallback(() => {
    if (api === null) {
      return
    }
    setConfirmOpen(false)
    void api.install()
  }, [api])

  const closeConfirm = useCallback(() => {
    if (updateIsBusy(snapshot.status)) {
      return
    }
    setConfirmOpen(false)
  }, [snapshot.status])

  return {
    snapshot,
    actionLabel: updateActionLabel(snapshot),
    hint: updateHint(snapshot),
    busy: updateIsBusy(snapshot.status),
    confirmOpen,
    closeConfirm,
    runAction,
    confirmInstall,
  }
}

function readUpdateApi(): {
  state: () => Promise<unknown>
  check: (source: 'manual') => Promise<void>
  install: () => Promise<void>
  onChanged: (listener: (snapshot: UpdateSnapshot) => void) => () => void
} | null {
  if (!('api' in window)) {
    return null
  }
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('update' in candidate)) {
    return null
  }
  const update = (candidate as { update?: unknown }).update
  if (typeof update !== 'object' || update === null) {
    return null
  }
  const state = (update as { state?: unknown }).state
  const check = (update as { check?: unknown }).check
  const install = (update as { install?: unknown }).install
  const onChanged = (update as { onChanged?: unknown }).onChanged
  if (typeof state !== 'function' || typeof check !== 'function' || typeof install !== 'function' || typeof onChanged !== 'function') {
    return null
  }
  return {
    state: () => state() as Promise<unknown>,
    check: (source) => check(source) as Promise<void>,
    install: () => install() as Promise<void>,
    onChanged: (listener) => onChanged(listener) as () => void,
  }
}