import { useEffect } from 'react'
import { useAccessibility } from '../accessibility-context'

export function KeyboardNavigation() {
  const { settings, currentPath } = useAccessibility()
  useEffect(() => {
    if (!settings.showNavNumbers) return
    let prefix = ''
    let timer: number | undefined
    let highlight: number | undefined
    let highlighted: HTMLElement | undefined
    function activate(target: HTMLElement) {
      highlighted?.removeAttribute('data-nav-active')
      highlighted = target
      target.dataset.navActive = 'true'
      window.clearTimeout(highlight)
      highlight = window.setTimeout(() => target.removeAttribute('data-nav-active'), 900)
      target.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
      if (target.matches('a,button')) {
        target.click()
        return
      }
      const child = target.dataset.navAction !== 'focus-only' && target.querySelector<HTMLElement>(
        'input:not([type=hidden]):not(:disabled), textarea:not(:disabled), select:not(:disabled), button:not(:disabled), a[href]',
      )
      if (child) child.focus({ preventScroll: true })
      else {
        target.tabIndex = -1
        target.focus({ preventScroll: true })
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.repeat || event.defaultPrevented) return
      if (document.querySelector('dialog[open], [aria-modal=true]')) return
      const editing = document.activeElement instanceof HTMLElement &&
        (document.activeElement.matches('input,textarea,select') || document.activeElement.isContentEditable)
      if (editing) {
        if (event.key === 'Escape' && document.activeElement instanceof HTMLElement) document.activeElement.blur()
        return
      }
      if (!/^\d$/.test(event.key)) return
      const all = [...document.querySelectorAll<HTMLElement>('[data-nav-key]')].filter(el => el.getClientRects().length > 0 && !el.closest('[inert]') && !el.matches(':disabled'))
      const code = prefix + event.key
      const exact = all.find(el => el.dataset.navKey === code)
      const more = all.some(el => el.dataset.navKey !== code && el.dataset.navKey?.startsWith(code))
      window.clearTimeout(timer)
      prefix = ''
      if (!exact && !more) return
      event.preventDefault()
      if (more) {
        prefix = code
        timer = window.setTimeout(() => { prefix = ''; if (exact) activate(exact) }, 330)
      } else if (exact) activate(exact)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer)
      window.clearTimeout(highlight)
      highlighted?.removeAttribute('data-nav-active')
    }
  }, [settings.showNavNumbers, currentPath])
  return null
}
