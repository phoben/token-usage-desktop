const Database = require('better-sqlite3')

const database = new Database(':memory:')
const row = database.prepare('select 1 as ok').get()
database.close()

if (row === undefined || row.ok !== 1) {
  console.error('better-sqlite3 memory query failed')
  process.exit(1)
}

console.log('better-sqlite3 ok')
process.exit(0)
