import { app } from 'electron'
import { applyStartupChoice, readStartupEnabled, writeStartupEnabled } from '../lifecycle'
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
  })
}
