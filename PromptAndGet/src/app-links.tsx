import { useContext } from 'react'
import { MobileNavigation, mobilePath } from './app-navigation'
import type { ComponentProps } from 'react'

export function AppLink({ href, ...props }: ComponentProps<'a'>) {
  const mobile = useContext(MobileNavigation)
  return <a href={mobile && href ? mobilePath(href) : href} {...props} />
}
