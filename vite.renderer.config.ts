import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function devBrowserApiPlugin(): Plugin {
  return {
    name: 'dev-browser-api',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (process.env.TOKEN_USAGE_DEV_BROWSER !== '1') {
          return html
        }
        return html.replace(
          '<script type="module" src="./main.tsx"></script>',
          '<script type="module" src="./dev/browser-api-shim.ts"></script>\n    <script type="module" src="./main.tsx"></script>',
        )
      },
    },
  }
}

export default defineConfig(() => {
  const devBrowser = process.env.TOKEN_USAGE_DEV_BROWSER === '1'
  return {
    root: path.resolve('src/renderer'),
    base: './',
    plugins: [react(), tailwindcss(), ...(devBrowser ? [devBrowserApiPlugin()] : [])],
    define: devBrowser
      ? {
          'import.meta.env.VITE_DEV_BROWSER_BRIDGE_PORT': JSON.stringify(
            process.env.TOKEN_USAGE_DEV_BROWSER_PORT ?? '5174',
          ),
        }
      : {},
    resolve: {
      alias: {
        '@shared': path.resolve('src/shared'),
      },
      dedupe: ['dayjs'],
    },
    optimizeDeps: {
      include: ['dayjs', 'dayjs/plugin/advancedFormat', 'dayjs/plugin/customParseFormat', 'dayjs/plugin/localeData', 'dayjs/plugin/weekday', 'dayjs/plugin/weekOfYear', 'dayjs/plugin/weekYear'],
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
    },
    build: {
      outDir: path.resolve('out/renderer'),
      emptyOutDir: true,
      sourcemap: true,
    },
  }
})
