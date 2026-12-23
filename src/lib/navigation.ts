import { useLocation, useNavigate, useSearchParams } from 'react-router'

/** Goes to the screen the user came from, or to `fallback` when the app was opened right here. */
export function useGoBack(fallback: string) {
  const { key } = useLocation()
  const navigate = useNavigate()
  return () => void (key === 'default' ? navigate(fallback) : navigate(-1))
}

/** The opened item of a list, kept in the address. On a phone, "back" then closes the item. */
export function useOpened(param: string) {
  const [params, setParams] = useSearchParams()
  const { state } = useLocation() as { state: { fromList?: boolean } | null }
  const navigate = useNavigate()
  const id = params.get(param)
  const go = (next: string | null, options: { replace?: boolean; state?: unknown }) =>
    setParams((p) => {
      if (next === null) p.delete(param)
      else p.set(param, next)
      return p
    }, options)
  return {
    id,
    open: (next: string) => go(next, id === null ? { state: { fromList: true } } : { replace: true, state }),
    close: () => (state?.fromList ? void navigate(-1) : go(null, { replace: true })),
  }
}
