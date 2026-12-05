const CONTROL_SELECTOR = 'button, a[href], input:not([type=hidden]), textarea, select, summary, [contenteditable=true], [role=button], [role=radio], [role=tab], label[data-nav-file=true]'

function available(element: HTMLElement) {
  return element.getClientRects().length > 0 && !element.closest('[inert], [hidden], [aria-hidden=true], [data-nav-overlay=true]')
    && !element.matches(':disabled, [aria-disabled=true]') && getComputedStyle(element).visibility === 'visible'
}

export function navSections() {
  return [...document.querySelectorAll<HTMLElement>('[data-nav-key]')].filter(available)
    .sort((left, right) => Number(left.dataset.navKey) - Number(right.dataset.navKey))
}

export function navControls(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)].filter(element => available(element)
    && !element.classList.contains('sr-only') && element.getAttribute('tabindex') !== '-1')
}

export function isEditing(element: Element | null): boolean {
  return element instanceof HTMLElement && (element.isContentEditable || element.matches(
    'textarea, select, input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=file],[type=reset])',
  ))
}

export function activateControl(element: HTMLElement) {
  if (element instanceof HTMLSelectElement) {
    element.focus()
    try {
      if (typeof element.showPicker === 'function') { element.showPicker(); return }
    } catch { /* Gestures and delayed numeric shortcuts may lack trusted browser activation. */ }
    const options = [...element.options].filter(option => !option.disabled && !option.closest('optgroup:disabled'))
    if (options.length) {
      const index = options.findIndex(option => option.value === element.value)
      element.value = options[(index + 1) % options.length].value
      element.dispatchEvent(new Event('change', { bubbles: true }))
    }
  } else if (isEditing(element)) {
    element.focus({ preventScroll: true })
  } else {
    element.focus({ preventScroll: true })
    element.click()
  }
}
