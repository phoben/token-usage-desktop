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
  resolve: {
    conditions: ['node'],
    mainFields: ['module', 'jsnext:main', 'jsnext'],
    alias: {
      '@shared': path.resolve('src/shared'),
    },
  },
  build: {
    outDir: 'out/claude-refresh-check',
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
    lib: {
      entry: path.resolve('src/main/claude-refresh-check.ts'),
      formats: ['cjs'],
      fileName: () => 'index.cjs',
    },
    rollupOptions: {
      external,
    },
  },
})
