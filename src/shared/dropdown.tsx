import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import './dropdown.css'

type Choice = { value: string; label: string; disabled?: boolean; depth?: number }
type Props = {
  label: string
  options: Choice[]
  name?: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  disabled?: boolean
  required?: boolean
}

export function Dropdown({ label, options, name, value, defaultValue, onChange, disabled, required }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLSpanElement>(null)
  const typing = useRef({ at: 0, text: '' })
  const [local, setLocal] = useState(defaultValue)
  const [expanded, setExpanded] = useState(false)
  const [active, setActive] = useState(0)
  const [invalid, setInvalid] = useState(false)
  const selected = Math.max(0, options.findIndex(o => o.value === (value ?? local)))
  const current = options[selected]
  const enabled = options.flatMap((o, i) => o.disabled ? [] : [i])
  const unavailable = disabled || !enabled.length
  const open = expanded && !unavailable
  function show() {
    setActive(enabled.includes(selected) ? selected : enabled[0])
    setExpanded(true)
  }
  function choose(i: number) {
    if (!enabled.includes(i)) return
    const next = options[i].value
    setInvalid(Boolean(required && !next))
    setLocal(next)
    setExpanded(false)
    button.current?.focus({ preventScroll: true })
    onChange?.(next)
  }
  useLayoutEffect(() => {
    const list = menu.current!
    const trigger = button.current!
    if (!open) {
      if (list.matches(':popover-open')) list.hidePopover()
      return
    }
    function place() {
      const rect = trigger.getBoundingClientRect()
      const width = Math.min(Math.max(rect.width, 224), window.innerWidth - 24)
      const below = window.innerHeight - rect.bottom
      const above = below < 260 && rect.top > below
      Object.assign(list.style, {
        width: width + 'px',
        left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)) + 'px',
        top: above ? 'auto' : rect.bottom + 6 + 'px',
        bottom: above ? window.innerHeight - rect.top + 6 + 'px' : 'auto',
        maxHeight: Math.min(340, (above ? rect.top : below) - 18) + 'px',
      })
    }
    function outside(event: Event) {
      if (!event.composedPath().includes(trigger) && !event.composedPath().includes(list)) setExpanded(false)
    }
    place()
    list.showPopover()
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])
  useLayoutEffect(() => {
    if (open) menu.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [open, active])
  function keyDown(event: KeyboardEvent) {
    const key = event.key
    if (key === 'Tab') { setExpanded(false); return }
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (key === 'Escape' && open) {
      event.stopPropagation()
      setExpanded(false)
    } else if (key === 'Enter' || key === ' ') {
      if (open) choose(active)
      else show()
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      const pos = enabled.indexOf(open ? active : selected)
      const next = key === 'Home' ? 0 : key === 'End' ? enabled.length - 1 : pos + (key === 'ArrowDown' ? 1 : -1)
      setActive(enabled[Math.max(0, Math.min(next, enabled.length - 1))])
      setExpanded(true)
    } else if (key.length === 1) {
      const now = Date.now()
      const text = (now - typing.current.at < 650 ? typing.current.text : '') + key.toLowerCase()
      typing.current = { at: now, text }
      const found = enabled.find(i => options[i].label.toLowerCase().startsWith(text))
      if (found !== undefined) { setActive(found); setExpanded(true) }
    } else return
    event.preventDefault()
  }
  return <span className="choice">
    <button type="button" ref={button} role="combobox" className="choice-trigger"
      aria-label={label} aria-expanded={open} aria-controls={id} aria-required={required}
      aria-invalid={invalid} aria-activedescendant={open ? id + '-' + active : undefined}
      disabled={unavailable} onClick={() => open ? setExpanded(false) : show()} onKeyDown={keyDown}>
      <span>{current?.label}</span><ChevronDown size={17} aria-hidden />
    </button>
    {name && <input type="hidden" name={name} value={current?.value ?? ''} disabled={unavailable} />}
    {required && <input className="choice-validation" tabIndex={-1} aria-hidden required disabled={disabled}
      value={current?.value ?? ''} onChange={() => {}} onInvalid={event => {
        event.preventDefault()
        setInvalid(true)
        button.current?.focus()
      }} />}
    {invalid && <small role="alert">Choose an option.</small>}
    <span ref={menu} id={id} role="listbox" aria-label={label} popover="manual" className="choice-menu"
      onMouseDown={e => e.preventDefault()} onClick={e => e.preventDefault()}>
      {options.map((o, i) => <span key={o.value} id={id + '-' + i} role="option" aria-selected={selected === i}
        aria-disabled={o.disabled} data-active={active === i} style={{ paddingInlineStart: 12 + (o.depth ?? 0) * 20 }}
        onClick={() => choose(i)}>
        {o.label}{selected === i && <Check size={17} aria-hidden />}
      </span>)}
    </span>
  </span>
}
