import { useCallback, useEffect, useRef, useState } from 'react'
import { isUpdateSnapshot } from '@shared/contracts/update-channels'
import type { UpdateSnapshot } from '@shared/contracts/update-state'
import { updateActionLabel, updateHasAvailable, updateHint, updateIsBusy } from './update-settings'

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
  hasAvailable: boolean
  actionLabel: string | null
  hint: string | null
  busy: boolean
  confirmOpen: boolean
  noticeOpen: boolean
  closeConfirm: () => void
  dismissNotice: () => void
  runAction: () => void
  openUpdate: () => void
  confirmInstall: () => void
} {
  const [snapshot, setSnapshot] = useState<UpdateSnapshot>(disabledSnapshot)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null)
  const hadAvailableRef = useRef(false)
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

  const hasAvailable = updateHasAvailable(snapshot)

  useEffect(() => {
    if (!hasAvailable || snapshot.available === null) {
      hadAvailableRef.current = false
      return
    }
    if (snapshot.available.version === dismissedVersion) {
      return
    }
    if (snapshot.status === 'available' || (snapshot.status === 'error' && snapshot.error !== 'check')) {
      if (!hadAvailableRef.current) {
        hadAvailableRef.current = true
        setNoticeOpen(true)
      }
    }
  }, [dismissedVersion, hasAvailable, snapshot.available, snapshot.error, snapshot.status])

  const openUpdate = useCallback(() => {
    if (!hasAvailable) {
      return
    }
    setNoticeOpen(false)
    setConfirmOpen(true)
  }, [hasAvailable])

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
    setNoticeOpen(false)
    void api.install()
  }, [api])

  const closeConfirm = useCallback(() => {
    if (updateIsBusy(snapshot.status)) {
      return
    }
    setConfirmOpen(false)
  }, [snapshot.status])

  const dismissNotice = useCallback(() => {
    if (updateIsBusy(snapshot.status)) {
      return
    }
    if (snapshot.available !== null) {
      setDismissedVersion(snapshot.available.version)
    }
    setNoticeOpen(false)
  }, [snapshot.available, snapshot.status])

  return {
    snapshot,
    hasAvailable,
    actionLabel: updateActionLabel(snapshot),
    hint: updateHint(snapshot),
    busy: updateIsBusy(snapshot.status),
    confirmOpen,
    noticeOpen,
    closeConfirm,
    dismissNotice,
    runAction,
    openUpdate,
    confirmInstall,
  }
}

function readUpdateApi(): {
  state: () => Promise<unknown>
  check: (source: 'manual' | 'automatic') => Promise<void>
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