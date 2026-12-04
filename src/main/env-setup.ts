import { app } from 'electron'
import { resolveUserDataPath } from './user-data-path'

const userData = resolveUserDataPath(app.isPackaged, app.getPath('userData'), process.env.TOKEN_USAGE_USER_DATA)
if (userData !== app.getPath('userData')) {
  app.setPath('userData', userData)
}
