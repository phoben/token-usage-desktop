import path from 'node:path'
import { builtinModules } from 'node:module'
import { defineConfig } from 'vite'

const external = [
  'electron',
  'better-sqlite3',
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
]

export default defineConfig({
  ssr: {
    noExternal: ['@noble/hashes'],
  },
  define: {
    __TOKEN_USAGE_UPDATER_PUBLIC_KEY__: JSON.stringify(process.env.TOKEN_USAGE_UPDATER_PUBLIC_KEY ?? ''),
  },
  resolve: {
    conditions: ['node'],
    mainFields: ['module', 'jsnext:main', 'jsnext'],
    alias: {
      '@shared': path.resolve('src/shared'),
    },
  },
  build: {
    ssr: true,
    outDir: 'out/main',
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
    rollupOptions: {
      input: {
        index: path.resolve('src/main/index.ts'),
        'parse-worker': path.resolve('src/main/services/ingestion/parse-worker.ts'),
        'ledger-worker': path.resolve('src/main/services/ledger/ledger-worker.ts'),
      },
      output: {
        format: 'es',
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name].js',
      },
      external,
    },
  },
})
