// @vitest-environment jsdom
/* eslint-disable react/react-in-jsx-scope */

import { act } from 'react'
import { TooltipProvider, Toasty } from '@cloudflare/kumo'
import { afterEach, expect, it, vi } from 'vitest'
import type { AiChatAuthorInfo, AiChatMessage } from '@gadgets/workshop-shared/api'
import { tokenModelPrefix } from '@gadgets/workshop-shared/cinatoken'
import { flushFrames, makeOverseer, makeTestRoot } from './action-test-harness'
import ChatInterface from './ChatInterface'

vi.mock('./features/cinatoken/navigation', () => ({
  tokenAccountEnabled: true, tokenEnabled: true, tokenSite: 'https://token.seek.example',
}))
vi.mock('./AuthContext', () => {
  const context = { authenticatedApi: { listGatekeeperVendors: async () => [] }, currentUser: null }
  return { useAuthenticatedApi: () => context, useOptionalAuthenticatedApi: () => null }
})
vi.mock('./features/chat/composer/ChatComposer', () => ({
  ChatComposer: ({ models, selectedModel, onModelChange }: {
    models: AiChatAuthorInfo[]
    selectedModel: string | null
    onModelChange: (id: string) => void
  }) => (
    <div data-selection={selectedModel ?? ''}>
      {models.map(model => (
        <button key={model.id} data-model={model.id} onClick={() => onModelChange(model.id)}>{model.name}</button>
      ))}
    </div>
  ),
}))

const root = makeTestRoot()
const scrollTo = HTMLElement.prototype.scrollTo
const id = '12345678-1234-4234-a234-123456789abc'
const operation = '66554433-2211-4321-8000-123456789abc'
const selected = () => document.querySelector('[data-selection]')?.getAttribute('data-selection')
const paidOption = () => document.querySelector<HTMLButtonElement>('[data-model^="cinatoken:"]')
const showCharge = () => document.querySelector<HTMLButtonElement>('[title="gen-' + operation + '"]')!.click()
const show = async () => act(async () => {
  window.dispatchEvent(new Event('focus'))
  flushFrames()
})
const account = {
  status: 'active', id, expiresAt: Date.now() + 60_000, chat: true, workspace: 'Test',
  currency: 'USD', type: 'personal', budget: 'finite', remaining: null, spent: null,
  wallet: null, resetAt: null, csrf: 'a'.repeat(64),
}

afterEach(() => {
  root.cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  if (!scrollTo) Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo')
})

it('keeps a restored turn unselected and clears the charge and paid choice on a native account change', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 CinaSeekDesktop/1.0')
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  if (!scrollTo) HTMLElement.prototype.scrollTo = () => {}
  const { overseer } = makeOverseer()
  const paid = { type: 'agent', name: 'Paid', id: await tokenModelPrefix(id) + 'text' } as const
  const message: AiChatMessage = {
    type: 'message', chatId: 1, sequence: 0, timestamp: new Date(), author: paid,
    message: 'Completed turn', tokenGenerationId: 'gen-' + operation,
  }
  Object.assign(overseer, {
    listChats: async () => [{ id: 1, title: 'Test', started: new Date(), lastActive: new Date() }],
    getChatHistory: async () => ({ messages: [message] }),
    listModels: async () => [paid, { ...paid, name: 'Local', id: 'local' }],
    subscribeToChat: () => ({ [Symbol.dispose]: () => {} }),
    onRpcBroken: () => {},
  })
  let linked = true
  let resolveLate!: (response: Response) => void
  const late = new Promise<Response>(resolve => { resolveLate = resolve })
  const receipt = () => Response.json({ id, operation, basis: 'settled', amount: '0.000014', currency: 'USD' })
  let reads = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url => {
    if (url === '/api/token/v1/status') return Response.json(linked ? account : { status: 'unlinked', csrf: account.csrf })
    if (url === '/api/token/v1/receipt') return ++reads === 1 ? receipt() : late
    throw new Error('Unexpected request')
  })
  await root.render(
    <TooltipProvider>
      <Toasty>
        <ChatInterface
          workspaceId="workspace" overseer={overseer} selectedChatId={1} onNavigateToChat={() => {}}
          pendingConsoleLogCount={0} consoleLogPreview="" consoleLogSeverity="info"
          onConsumeConsoleLogs={() => ''} onDiscardConsoleLogs={() => {}}
          onOpenGadget={() => {}} outputOfWorkpiece={() => undefined}
        />
      </Toasty>
    </TooltipProvider>,
  )
  await vi.waitFor(() => expect(paidOption()).toBeTruthy())
  expect(selected()).toBe('')
  await act(async () => paidOption()!.click())
  expect(selected()).toBe(paid.id)
  await act(async () => showCharge())
  expect(document.body.textContent).toContain('USD 0.000014')
  act(() => { window.dispatchEvent(new Event('blur')) })
  expect(document.body.textContent).not.toContain('USD 0.000014')
  await show()
  await vi.waitFor(() => expect(selected()).toBe(paid.id))
  await act(async () => showCharge())
  expect(reads).toBe(2)
  act(() => { window.dispatchEvent(new Event('blur')) })
  linked = false
  await show()
  await act(async () => resolveLate(receipt()))
  expect(document.body.textContent).not.toContain('USD 0.000014')
  expect(paidOption()).toBeNull()
  expect(selected()).toBe('')
  expect(document.querySelector('[data-model="local"]')).toBeTruthy()
  linked = true
  await show()
  await vi.waitFor(() => expect(paidOption()).toBeTruthy())
  expect(selected()).toBe('')
})
