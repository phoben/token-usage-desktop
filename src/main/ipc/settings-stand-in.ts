import { app } from 'electron'
import { applyStartupChoice, readStartupEnabled, writeStartupEnabled } from '../lifecycle'
import { readExcludedDirectories, writeExcludedDirectories } from '../excluded-directories'
import { readScanMode, writeScanMode } from '../scan-mode'
import { registerSettingsIpc } from './settings'

export function registerStandInSettings(calls: boolean[]): void {
  const userData = app.getPath('userData')
  registerSettingsIpc({
    readStartup: () => readStartupEnabled(userData),
    setStartup(enabled) {
      return applyStartupChoice(enabled, {
        write: (value) => {
          writeStartupEnabled(userData, value)
        },
        register: (value) => {
          calls.push(value)
        },
      })
    },
    readScanMode: () => readScanMode(userData),
    setScanMode(mode) {
      return writeScanMode(userData, mode)
    },
    readExcludedDirectories: () => readExcludedDirectories(userData),
    setExcludedDirectories(directories) {
      return writeExcludedDirectories(userData, directories)
    },
    chooseExcludedDirectories() {
      return Promise.resolve([])
    },
  })
}
