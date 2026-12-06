import { createContext } from 'react'

export const MobileNavigation = createContext(false)

export function inMobile(pathname: string) {
  return pathname === '/mobile' || pathname.startsWith('/mobile/')
}

export function mobilePath(href: string) {
  if (!href.startsWith('/') || href.startsWith('//')) return href
  const origin = 'https://promptandget.local'
  const target = new URL(href, origin)
  if (target.origin !== origin) return '/mobile/start'
  const { pathname, search, hash } = target
  return (inMobile(pathname) ? pathname : '/mobile' + (pathname === '/' ? '/start' : pathname)) + search + hash
}

