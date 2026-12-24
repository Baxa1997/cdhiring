import '@fontsource-variable/manrope'
import './index.css'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { Toaster } from 'sonner'
import { AccessError, isDemo } from '@/api/client'
import { database } from '@/demo/client'
import { recheckAccess } from '@/layout/session'
import { App } from './App'

// Starts the demo database while the login page is being read.
if (isDemo) database().catch(() => {})

// The other side of a hire works on the same data, so open pages refresh regularly.
const onError = (e: Error) => { if (e instanceof AccessError) void recheckAccess(client) }
const client: QueryClient = new QueryClient({ queryCache: new QueryCache({ onError }), mutationCache: new MutationCache({ onError }), defaultOptions: { queries: { retry: 1, refetchInterval: 30_000 } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      {/* With transitions, a page could be drawn halfway through while the session ends. */}
      <BrowserRouter useTransitions={false}>
        <App />
      </BrowserRouter>
      <Toaster position="bottom-right" richColors offset={{ bottom: 'var(--toast-bottom)', right: 24 }} mobileOffset={{ bottom: 'var(--toast-bottom)', left: 16, right: 16 }} />
    </QueryClientProvider>
  </StrictMode>,
)
