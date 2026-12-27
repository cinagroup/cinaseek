import { useEffect, useRef, useState } from 'react'
import { Receipt } from '@phosphor-icons/react'
import { useTranslation } from '../../i18n'
import { isCinaSeekDesktopShell, isCinaSeekMobileShell } from '../../nativeShell'
import { loadReceipt } from './account'

export const RequestCharge = ({ generation }: { generation: string }) => {
  const { t } = useTranslation('token')
  const [value, setValue] = useState<string>()
  const [loading, setLoading] = useState(false)
  const inflight = useRef<AbortController | null>(null)
  useEffect(() => {
    const clear = () => {
      inflight.current?.abort()
      inflight.current = null
      setLoading(false)
      setValue(undefined)
    }
    document.addEventListener('visibilitychange', clear)
    // Native windows may stay visible behind the browser during an account switch.
    if (isCinaSeekDesktopShell() || isCinaSeekMobileShell()) window.addEventListener('blur', clear)
    return () => {
      document.removeEventListener('visibilitychange', clear)
      window.removeEventListener('blur', clear)
      inflight.current?.abort()
      inflight.current = null
    }
  }, [])
  const check = async () => {
    const ctl = new AbortController()
    inflight.current = ctl
    setLoading(true)
    setValue(undefined)
    const timer = setTimeout(() => ctl.abort(), 20000)
    try {
      const receipt = await loadReceipt(generation, ctl.signal)
      if (inflight.current === ctl && !ctl.signal.aborted)
        setValue(receipt.amount === null ? t('noCharge') : receipt.currency + ' ' + receipt.amount)
    } catch {
      if (inflight.current === ctl && !document.hidden) setValue(t('chargeError'))
    } finally {
      if (inflight.current === ctl) {
        inflight.current = null
        setLoading(false)
      }
      clearTimeout(timer)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-kumo-subtle">
      <button
        className="flex cursor-pointer items-center gap-1 hover:text-kumo-brand"
        title={generation}
        disabled={loading}
        onClick={() => void check()}
      >
        <Receipt size={14} /> CinaToken · {loading ? t('checking') : t('charge')}
      </button>
      {value && (
        <span role="status" className="tabular-nums">
          {value}
        </span>
      )}
    </div>
  )
}
