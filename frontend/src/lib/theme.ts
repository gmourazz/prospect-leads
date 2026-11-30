import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

const KEY = 'prospect-theme'
const listeners = new Set<() => void>()

function read(): Theme {
  return (localStorage.getItem(KEY) as Theme | null) ?? 'dark'
}

let current: Theme = read()
document.documentElement.dataset.theme = current

export function setTheme(theme: Theme) {
  current = theme
  document.documentElement.dataset.theme = theme
  localStorage.setItem(KEY, theme)
  listeners.forEach((fn) => fn())
}

/** Tema global: a sidebar (desktop) e a barra do celular leem o mesmo valor. */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => current,
  )
  return [theme, setTheme]
}
