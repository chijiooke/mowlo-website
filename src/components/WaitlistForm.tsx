'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useFormik } from 'formik'
import * as Yup from 'yup'
import { AnimatePresence, motion, useReducedMotion, type TargetAndTransition } from 'framer-motion'
import { Icon } from '@iconify/react'
import { getLenis } from '@/lib/scroll/SmoothScroll'
import { WAITLIST_MODE, isAppUrl, waitlistSource } from '@/lib/links'

/** The two markets Mowlo prints and delivers in. */
const COUNTRIES = [
  { code: 'NG', name: 'Nigeria', dial: '+234', flag: '🇳🇬', digits: 10 },
  { code: 'GH', name: 'Ghana', dial: '+233', flag: '🇬🇭', digits: 9 },
]

const country = (code: string) => COUNTRIES.find(c => c.code === code) ?? COUNTRIES[0]

/** Who's signing up. Email is only required from businesses. */
interface UserType {
  value: string
  label: string
  icon: string
  /** The icon's colour once picked. */
  color: string
  /** The icon's little move when picked. */
  play: TargetAndTransition
}

const USER_TYPES: UserType[] = [
  {
    value: 'business',
    label: 'I run a business',
    icon: 'lucide:store',
    // The shop hops, like a door swinging open.
    color: '#FFB938',
    play: { y: [0, -6, 0, -2, 0], scale: [1, 1.15, 1, 1.05, 1] },
  },
  {
    value: 'artist',
    label: 'I’m an artist',
    icon: 'lucide:palette',
    // The palette wiggles, like a brush mid-stroke.
    color: '#FF6B9A',
    play: { rotate: [0, -18, 14, -8, 0], scale: [1, 1.2, 1.1, 1.05, 1] },
  },
  {
    value: 'creator',
    label: 'I’m a creator',
    icon: 'lucide:sparkles',
    // The sparkles twirl and flare.
    color: '#7EE8D6',
    play: { rotate: [0, 200, 360], scale: [1, 1.35, 1] },
  },
]

interface Values {
  userType: string
  firstName: string
  lastName: string
  email: string
  country: string
  phone: string
  location: string
}

type WaitlistFormik = ReturnType<typeof useFormik<Values>>

const schema = Yup.object({
  firstName: Yup.string().trim().min(2, 'Tell us your first name').required('Enter your first name'),
  lastName: Yup.string().trim().min(2, 'Tell us your last name').required('Enter your last name'),
  userType: Yup.string()
    .oneOf(
      USER_TYPES.map(t => t.value),
      'Pick one',
    )
    .required('Pick the one that fits you best'),
  email: Yup.string()
    .trim()
    .email('That email looks off')
    .when('userType', {
      is: 'business',
      then: s => s.required('We need an email for business accounts'),
    }),
  country: Yup.string()
    .oneOf(
      COUNTRIES.map(c => c.code),
      'Pick your country',
    )
    .required('Pick your country'),
  // Local number length follows the country: 10 digits in NG, 9 in GH.
  phone: Yup.string()
    .required('Enter your phone number')
    .when('country', {
      is: 'GH',
      then: s => s.matches(/^\d{9}$/, 'Enter 9 digits (without the leading 0)'),
      otherwise: s => s.matches(/^\d{10}$/, 'Enter 10 digits (without the leading 0)'),
    }),
  location: Yup.string().trim().min(2, 'City or state is fine').required('Where are you based?'),
})

/** Opens the one shared dialog, tagging where the visitor came from. */
const WaitlistContext = createContext<(source?: string) => void>(() => {})

export const useWaitlist = () => useContext(WaitlistContext)

/** Goes to a web-app URL, or opens the waitlist while the app is pre-launch. */
export function useOpenApp() {
  const open = useWaitlist()
  return useCallback(
    (href: string) => (WAITLIST_MODE ? open(waitlistSource(href)) : window.location.assign(href)),
    [open],
  )
}

/** The dialog's headline and intro, by what the visitor was trying to do. */
const COPY: Record<string, { title: string; intro: string }> = {
  'apply-to-sell': {
    title: 'Selling opens soon.',
    intro: 'Join the waitlist and we’ll message you the day creator applications open. Nothing else, ever.',
  },
  print: {
    title: 'Printing opens soon.',
    intro: 'Join the waitlist and we’ll message you the day you can place your first order. Nothing else, ever.',
  },
  'use-mowlo': {
    title: 'We’re almost ready.',
    intro: 'Join the waitlist and we’ll message you the day Mowlo opens. Nothing else, ever.',
  },
}

const DEFAULT_COPY = {
  title: 'Be the first to know.',
  intro: 'Join our waitlist and we’ll message you the day the app drops. Nothing else, ever.',
}

/**
 * Holds the single modal for the whole site. Every CTA is a trigger, so one
 * dialog in the tree beats a dozen copies of it.
 */
export function WaitlistProvider({ children }: { children: React.ReactNode }) {
  const [source, setSource] = useState<string | null>(null)
  const open = useCallback((from = 'site') => setSource(from), [])
  const close = useCallback(() => setSource(null), [])
  const value = useMemo(() => open, [open])

  // While the app is pre-launch, any link into it (nav, footer, every "Apply
  // to sell" and "Start printing") opens the waitlist instead. One listener
  // here catches them all, including links added later.
  useEffect(() => {
    if (!WAITLIST_MODE) return
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || !isAppUrl(a.href)) return
      e.preventDefault()
      setSource(waitlistSource(a.href))
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  return (
    <WaitlistContext.Provider value={value}>
      {children}
      <WaitlistModal open={source !== null} onClose={close} source={source ?? 'site'} />
    </WaitlistContext.Provider>
  )
}

interface CTAProps {
  source?: string
  /** Lets the button borrow whichever button style its surroundings use. */
  className?: string
  label?: string
}

/** A button that opens the shared waitlist dialog. */
export function WaitlistCTA({ source = 'mobile-app', className = 'btn-wl', label = 'Download the app →' }: CTAProps) {
  const open = useWaitlist()

  return (
    <button type="button" className={className} onClick={() => open(source)}>
      {label}
    </button>
  )
}

function WaitlistModal({ open, onClose, source }: { open: boolean; onClose: () => void; source: string }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)
  // The first name of whoever just joined; null while the form is showing.
  const [joined, setJoined] = useState<string | null>(null)

  useEffect(() => setMounted(true), [])

  // Every opening starts at the form again.
  useEffect(() => {
    if (open) setJoined(null)
  }, [open])

  // Once they're in, the dialog closes itself after a moment.
  useEffect(() => {
    if (joined === null) return
    const t = window.setTimeout(onClose, 7000)
    return () => window.clearTimeout(t)
  }, [joined, onClose])

  useEffect(() => {
    if (!open) return

    // Send focus back where it came from, or a keyboard user is dropped at the
    // top of the document when the dialog closes.
    const opener = document.activeElement as HTMLElement | null

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      if (e.key !== 'Tab') return

      // Keep tabbing inside the dialog.
      const items = panelRef.current?.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]')
      if (!items?.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    // Lenis drives the page scroll itself and ignores overflow: hidden.
    getLenis()?.stop()
    closeRef.current?.focus()

    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      getLenis()?.start()
      opener?.focus?.()
    }
  }, [open, onClose])

  if (!mounted) return null

  // Portalled: a fixed overlay inside the blurred nav would be positioned
  // against the nav rather than the viewport.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="wl-modal"
          data-lenis-prevent
          role="dialog"
          aria-modal="true"
          aria-labelledby="wl-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            ref={panelRef}
            className="wl-panel"
            initial={{ scale: 0.94, y: 24 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.94, y: 24 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            onClick={e => e.stopPropagation()}
          >
            <button ref={closeRef} type="button" className="wl-close" onClick={onClose} aria-label="Close">
              <Icon icon="lucide:x" width={20} />
            </button>

            <AnimatePresence mode="wait" initial={false}>
              {joined === null ? (
                <motion.div key="form" exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
                  <h2 id="wl-modal-title" className="wl-title">
                    {(COPY[source] ?? DEFAULT_COPY).title}
                  </h2>
                  <p className="wl-intro">{(COPY[source] ?? DEFAULT_COPY).intro}</p>

                  <WaitlistForm source={source} onDone={setJoined} />
                </motion.div>
              ) : (
                <Success key="done" name={joined} onClose={onClose} />
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

interface WaitlistFormProps {
  source?: string
  /** Called with the visitor's first name once they're on the list. */
  onDone?: (firstName: string) => void
}

export function WaitlistForm({ source = 'mobile-app', onDone }: WaitlistFormProps) {
  const formik = useFormik<Values>({
    initialValues: {
      userType: '',
      firstName: '',
      lastName: '',
      email: '',
      country: 'NG',
      phone: '',
      location: '',
    },
    validationSchema: schema,
    onSubmit: async (values, { setStatus, resetForm }) => {
      setStatus(undefined)
      try {
        const res = await fetch('/api/waitlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...values, source }),
        })
        if (!res.ok) throw new Error()
        if (onDone) {
          onDone(values.firstName.trim())
          return
        }
        setStatus('ok')
        resetForm()
      } catch {
        setStatus('error')
      }
    },
  })

  const selected = country(formik.values.country)
  const isBusiness = formik.values.userType === 'business'

  return (
    <form onSubmit={formik.handleSubmit} noValidate>
      <div className="wl">
        <TypePicker formik={formik} />

        {/* The rest of the form waits until they've said who they are. */}
        <AnimatePresence initial={false}>
          {formik.values.userType && (
            <motion.div
              key="rest"
              className="wl wl-rest"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              <Field
                formik={formik}
                name="firstName"
                label="First name"
                placeholder="Enter first name"
                autoComplete="given-name"
                span={6}
              />
              <Field
                formik={formik}
                name="lastName"
                label="Last name"
                placeholder="Enter last name"
                autoComplete="family-name"
                span={6}
              />

              <Field
                formik={formik}
                name="email"
                label={isBusiness ? 'Email' : 'Email (optional)'}
                type="email"
                placeholder="Enter email address"
                autoComplete="email"
              />

              <Field
                formik={formik}
                name="phone"
                label="Phone number"
                placeholder="Enter phone number"
                autoComplete="tel"
                prefix={`${selected.flag} ${selected.dial}`}
              />

              <Field
                formik={formik}
                name="location"
                label="City"
                placeholder="Enter city"
                autoComplete="address-level2"
                span={6}
              />
              <Select formik={formik} name="country" label="Country" autoComplete="country" span={6}>
                {COUNTRIES.map(c => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </Select>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Always there, so the form reads as one that carries on; it wakes up
            once a type is picked. */}
        <div className="wl-actions">
          <button
            type="submit"
            className="btn-wl"
            disabled={!formik.values.userType || formik.isSubmitting}
            title={formik.values.userType ? undefined : 'Pick one above to continue'}
          >
            {formik.isSubmitting ? 'Adding you…' : 'Join waitlist →'}
          </button>

          <div id="waitlist-msg" className="wl-msg" aria-live="polite">
            <AnimatePresence mode="wait">
              {formik.status === 'ok' && (
                <Message key="ok" tone="var(--teal)" icon="lucide:check">
                  You&apos;re on the list. We&apos;ll message you the day it drops.
                </Message>
              )}
              {formik.status === 'error' && (
                <Message key="error" tone="var(--pink)" icon="lucide:wifi-off">
                  Couldn&apos;t save that. Check your connection and try again.
                </Message>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </form>
  )
}

/** "Which sounds like you?" as three tappable chips — a radio group underneath. */
function TypePicker({ formik }: { formik: WaitlistFormik }) {
  const error = formik.touched.userType && formik.errors.userType ? formik.errors.userType : undefined

  return (
    <fieldset className="wl-row col-12 wl-types" aria-describedby={error ? 'waitlist-userType-err' : undefined}>
      <legend className="wl-label">Which sounds like you?</legend>
      <div className="wl-chips">
        {USER_TYPES.map(t => (
          <label key={t.value} className={`wl-chip${formik.values.userType === t.value ? ' is-on' : ''}`}>
            <input
              type="radio"
              name="userType"
              value={t.value}
              checked={formik.values.userType === t.value}
              onChange={() => {
                formik.setFieldValue('userType', t.value)
                formik.setFieldTouched('userType', true, false)
              }}
              className="sr-only"
            />
            <ChipIcon type={t} on={formik.values.userType === t.value} />
            {t.label}
          </label>
        ))}
      </div>
      {error && (
        <p id="waitlist-userType-err" className="wl-field-err">
          {error}
        </p>
      )}
    </fieldset>
  )
}

/** A chip's icon: plain until picked, then it takes its colour and plays its move. */
function ChipIcon({ type, on }: { type: UserType; on: boolean }) {
  const reduce = useReducedMotion()

  return (
    <motion.span
      className="wl-chip-icon"
      aria-hidden="true"
      animate={on && !reduce ? type.play : { y: 0, rotate: 0, scale: 1 }}
      transition={{ duration: 0.6, ease: 'easeOut' }}
      style={{ color: on ? type.color : undefined }}
    >
      <Icon icon={type.icon} width={16} />
    </motion.span>
  )
}

interface FieldProps {
  formik: WaitlistFormik
  name: keyof Values
  label: string
  placeholder: string
  type?: string
  autoComplete?: string
  /** Renders a fixed leading chip — used for the dialling code. */
  prefix?: string
  /** Columns out of 12. Full width unless told otherwise. */
  span?: 6 | 12
}

function Field({ formik, name, label, placeholder, type = 'text', autoComplete, prefix, span = 12 }: FieldProps) {
  const error = formik.touched[name] && formik.errors[name] ? formik.errors[name] : undefined
  const id = `waitlist-${name}`
  const isPhone = name === 'phone'

  return (
    <div className={`wl-row col-${span}`}>
      <label htmlFor={id} className="wl-label">
        {label}
        {/* Spoken, not just seen — otherwise the dial code is invisible to SR users. */}
        {prefix && <span className="sr-only"> ({prefix.replace(/[^\d+]/g, '')})</span>}
      </label>
      <div className="wl-field">
        {prefix && (
          <span className="wl-prefix" aria-hidden="true">
            {prefix}
          </span>
        )}
        <input
          id={id}
          name={name}
          type={type}
          placeholder={placeholder}
          autoComplete={autoComplete}
          inputMode={isPhone ? 'numeric' : undefined}
          maxLength={isPhone ? country(formik.values.country).digits : undefined}
          className={`wl-input${prefix ? ' has-prefix' : ''}${error ? ' wl-err' : ''}`}
          value={formik.values[name]}
          onChange={e => formik.setFieldValue(name, isPhone ? e.target.value.replace(/\D/g, '') : e.target.value)}
          onBlur={formik.handleBlur}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-err` : undefined}
        />
      </div>
      {error && (
        <p id={`${id}-err`} className="wl-field-err">
          {error}
        </p>
      )}
    </div>
  )
}

interface SelectProps {
  formik: WaitlistFormik
  name: keyof Values
  label: string
  autoComplete?: string
  /** Columns out of 12. Full width unless told otherwise. */
  span?: 6 | 12
  children: React.ReactNode
}

function Select({ formik, name, label, autoComplete, span = 12, children }: SelectProps) {
  const error = formik.touched[name] && formik.errors[name] ? formik.errors[name] : undefined
  const id = `waitlist-${name}`

  return (
    <div className={`wl-row col-${span}`}>
      <label htmlFor={id} className="wl-label">
        {label}
      </label>
      <div className="wl-field wl-select-wrap">
        <select
          id={id}
          name={name}
          autoComplete={autoComplete}
          className={`wl-input wl-select${error ? ' wl-err' : ''}`}
          value={formik.values[name]}
          onChange={formik.handleChange}
          onBlur={formik.handleBlur}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-err` : undefined}
        >
          {children}
        </select>
        <Icon icon="lucide:chevron-down" width={16} className="wl-select-chevron" aria-hidden="true" />
      </div>
      {error && (
        <p id={`${id}-err`} className="wl-field-err">
          {error}
        </p>
      )}
    </div>
  )
}

/** What replaces the form once someone's on the list. */
function Success({ name, onClose }: { name: string; onClose: () => void }) {
  const doneRef = useRef<HTMLButtonElement>(null)

  useEffect(() => doneRef.current?.focus(), [])

  return (
    <motion.div
      className="wl-done"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
      role="status"
    >
      <motion.div
        className="wl-done-badge"
        initial={{ scale: 0, rotate: -25 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{
          type: 'spring',
          stiffness: 320,
          damping: 14,
          delay: 0.08,
        }}
        aria-hidden="true"
      >
        <Icon icon="lucide:chef-hat" width={38} />
        <motion.span
          className="wl-done-tick"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{
            type: 'spring',
            stiffness: 420,
            damping: 16,
            delay: 0.32,
          }}
        >
          <Icon icon="lucide:check" width={14} strokeWidth={3} />
        </motion.span>
      </motion.div>

      <h2 id="wl-modal-title" className="wl-title">
        You&apos;re in{name ? `, ${name}` : ''}!
      </h2>
      <p className="wl-done-body">
        We&apos;re cooking something nice for you. You&apos;ll be the first to know the moment it&apos;s ready.
      </p>

      <button ref={doneRef} type="button" className="btn-wl wl-done-btn" onClick={onClose}>
        Can&apos;t wait →
      </button>
    </motion.div>
  )
}

function Message({ children, tone, icon }: { children: React.ReactNode; tone: string; icon?: string }) {
  return (
    <motion.p
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.2 }}
      style={{ color: tone, display: 'flex', alignItems: 'center', gap: 6 }}
    >
      {icon && <Icon icon={icon} width={15} />}
      {children}
    </motion.p>
  )
}
