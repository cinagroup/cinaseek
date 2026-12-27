import { createHash } from 'node:crypto'
import { readShopRelease } from './shopRelease'
import type { Plugin } from 'vite'

const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

/** Serve files in the pinned release only on enabled instances, using the local snapshot. */
export const shopContent = (enabled: boolean, directory: string): Plugin => {
  const assets = new Map<string, Buffer>()
  let revision = ''
  const integrity: Record<string, string> = {}
  const locales: Record<string, string> = {}
  if (enabled) {
    const snapshot = readShopRelease(directory)
    revision = snapshot.revision
    for (const [name, bytes] of snapshot.files) {
      let file = name
      if (name.startsWith('locales/')) {
        const locale = name.slice('locales/'.length, -'.json'.length)
        file = locale + '.' + digest(bytes).slice(0, 20) + '.json'
        locales[locale] = file
      }
      if (file.endsWith('.json')) integrity[file] = 'sha256-' + Buffer.from(digest(bytes), 'hex').toString('base64')
      assets.set(`shop-content/${revision}/${file}`, bytes)
    }
  }
  return {
    name: 'cinaseek-shop-content',
    config: () => ({
      define: {
        'import.meta.env.SHOP_LOCALES': JSON.stringify(locales),
        'import.meta.env.SHOP_REVISION': JSON.stringify(revision),
        'import.meta.env.SHOP_INTEGRITY': JSON.stringify(integrity),
      },
    }),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0].slice(1) ?? ''
        const data = assets.get(name)
        if (!data || !['GET', 'HEAD'].includes(req.method ?? '')) return next()
        res.setHeader('Content-Type', name.endsWith('.json') ? 'application/json' : 'image/webp')
        res.end(data)
      })
    },
    generateBundle() {
      for (const [fileName, source] of assets) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
