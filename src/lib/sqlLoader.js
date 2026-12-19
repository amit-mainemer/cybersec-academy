import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'

let cached
export default function loadSql() {
  cached = cached || initSqlJs({ locateFile: () => wasmUrl })
  return cached
}
