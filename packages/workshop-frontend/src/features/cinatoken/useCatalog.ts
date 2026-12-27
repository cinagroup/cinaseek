import { useEffect, useState } from 'react'
import { readCatalog, type Catalog } from './catalog'

let lastCatalog: { catalog: Catalog; time: number } | undefined
export const useCatalog = () => {
  const [catalog, setCatalog] = useState(lastCatalog?.catalog)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading')
  useEffect(() => {
    if (!attempt && lastCatalog && Date.now() - lastCatalog.time < 60_000) {
      setCatalog(lastCatalog.catalog)
      setStatus('ready')
      return
    }
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 12_000)
    let active = true
    setStatus('loading')
    void (async () => {
      try {
        const response = await fetch('/token-catalog/v1/models', {
          signal: controller.signal,
          credentials: 'omit',
          redirect: 'error',
          cache: attempt ? 'reload' : 'default',
        })
        if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json'))
          throw new Error()
        const data = readCatalog(await response.json())
        if (active) {
          lastCatalog = { catalog: data, time: Date.now() }
          setCatalog(data)
          setStatus('ready')
        }
      } catch {
        if (active) setStatus('error')
      } finally {
        clearTimeout(timeout)
      }
    })()
    return () => {
      active = false
      clearTimeout(timeout)
      controller.abort()
    }
  }, [attempt])
  return { catalog, status, refresh: () => setAttempt((v) => v + 1) }
}
