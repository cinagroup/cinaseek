import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import type { AiChatAuthorInfo, AuthenticatedApi } from '@gadgets/workshop-shared/api'
import { isTokenModel, tokenModelPrefix } from '@gadgets/workshop-shared/cinatoken'
import { isCinaSeekDesktopShell, isCinaSeekMobileShell } from '../../nativeShell'
import { readAccount } from './account'
import { tokenAccountEnabled } from './navigation'

type ModelSource = Pick<AuthenticatedApi, 'listModels'>
type Models = AiChatAuthorInfo[]

/** A socket can outlive the browser's Access identity. Only show grants active on both transports. */
export async function currentPaidModels(models: Models, signal: AbortSignal): Promise<Models> {
  if (!models.some(model => isTokenModel(model.id))) return []
  const { account } = await readAccount(signal)
  if (account.status !== 'active' || !account.chat || account.keyUnavailable || account.expiresAt <= Date.now()) return []
  const prefix = await tokenModelPrefix(account.id)
  return models.filter(model => model.id.startsWith(prefix))
}

/** Refresh paid options on return while preserving the ordinary model choice. */
export function useCurrentModels(
  source: ModelSource,
  initial: Models,
  selection: string | null,
  clearSelection: () => void,
) {
  const [verified, setVerified] = useState<{ source: ModelSource; initial: Models; paid: Models }>()
  const onVerified = useEffectEvent((paid: Models) => {
    if (isTokenModel(selection) && !paid.some(model => model.id === selection)) clearSelection()
  })

  useEffect(() => {
    if (!tokenAccountEnabled) return
    let current: AbortController | undefined
    let frame: number | undefined
    const check = async (first: boolean) => {
      current?.abort()
      const controller = new AbortController()
      current = controller
      const timer = setTimeout(() => {
        controller.abort()
        setVerified(undefined)
        onVerified([])
      }, 10000)
      const clear = () => clearTimeout(timer)
      controller.signal.addEventListener('abort', clear, { once: true })
      let paid: Models = []
      try {
        const models = first ? initial : await source.listModels(true)
        if (controller.signal.aborted) return
        paid = await currentPaidModels(models, controller.signal)
      } catch {
        // On verification failure keep ordinary providers and discard the paid selection.
      } finally {
        clear()
        controller.signal.removeEventListener('abort', clear)
      }
      if (controller.signal.aborted) return
      setVerified({ source, initial, paid })
      onVerified(paid)
    }
    void check(true)
    const show = () => {
      if (document.visibilityState !== 'visible' || frame !== undefined) return
      // Hide the old grant even if the socket takes a long time to reconnect.
      current?.abort()
      setVerified(undefined)
      // A native return can send both visibilitychange and focus for one transition.
      frame = requestAnimationFrame(() => {
        frame = undefined
        void check(false)
      })
    }
    document.addEventListener('visibilitychange', show)
    if (isCinaSeekDesktopShell() || isCinaSeekMobileShell()) window.addEventListener('focus', show)
    return () => {
      current?.abort()
      if (frame !== undefined) cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', show)
      window.removeEventListener('focus', show)
    }
  }, [source, initial])

  // The underlying list stays stable so foreground updates cannot restore a model
  // from a previous message or reset a manually chosen ordinary provider.
  const models = useMemo(() => {
    if (!tokenAccountEnabled) return initial
    const paid = verified?.source === source && verified.initial === initial ? verified.paid : []
    return [...initial.filter(m => !isTokenModel(m.id)), ...paid]
  }, [source, initial, verified])
  return {
    models,
    selectedModel: isTokenModel(selection) && !models.some(m => m.id === selection) ? null : selection,
  }
}
