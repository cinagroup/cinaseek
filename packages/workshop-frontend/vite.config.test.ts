import type { ConfigEnv, UserConfig, UserConfigExport } from 'vite'
import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { shopContent } from './shopContent'

vi.mock('vite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vite')>()
  return {
    ...actual,
    loadEnv: () => ({
      VITE_BACKEND_HOST: 'backend.from-env.test:9999',
      VITE_FRONTEND_ERROR_REPORTING: 'true',
    }),
  }
})

import config from './vite.config'

async function resolveConfig(value: UserConfigExport): Promise<UserConfig> {
  if (typeof value !== 'function') return value
  const env: ConfigEnv = { command: 'build', mode: 'test', isSsrBuild: false, isPreview: false }
  return await value(env)
}

describe('Shop content packaging', () => {
  it('does not need a snapshot when disabled and verifies the whole pinned release when enabled', () => {
    expect(() => shopContent(false, 'not-present')).not.toThrow()
    expect(() => shopContent(true, 'shop-content')).not.toThrow()
    const dir = mkdtempSync(join(tmpdir(), 'seek-catalog-'))
    try {
      copyFileSync('shop-content/manifest.json', join(dir, 'manifest.json'))
      writeFileSync(join(dir, 'index.json'), '{}')
      expect(() => shopContent(true, dir)).toThrow(/checksum mismatch/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('Vite development proxy', () => {
  it('uses loaded environment values for the proxy and source maps', async () => {
    const resolved = await resolveConfig(config)
    expect(resolved.server?.proxy).toMatchObject({
      '/auth/login': 'http://backend.from-env.test:9999',
      '/api/session': 'http://backend.from-env.test:9999',
      '/api/token/': 'http://backend.from-env.test:9999',
      '/token-catalog/': 'http://backend.from-env.test:9999',
      '/api/shop/': 'http://backend.from-env.test:9999',
      '/api/client-errors': 'http://backend.from-env.test:9999',
      '/api/site-logo': 'http://backend.from-env.test:9999',
    })
    expect(resolved.build?.sourcemap).toBe('hidden')
  })
})
