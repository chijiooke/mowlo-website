import { NextRequest, NextResponse } from 'next/server'

/**
 * Signups land in a Google Sheet through an Apps Script web app
 * (scripts/waitlist-apps-script.gs). The secret stops anyone who finds the
 * script URL from writing to the sheet directly.
 */
const SHEET_URL = process.env.WAITLIST_SHEET_URL
const SHEET_SECRET = process.env.WAITLIST_SHEET_SECRET

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Local number length differs by market, so the dial code drives validation. */
const COUNTRIES: Record<string, { name: string; dial: string; digits: number }> = {
  NG: { name: 'Nigeria', dial: '+234', digits: 10 },
  GH: { name: 'Ghana', dial: '+233', digits: 9 },
}

const USER_TYPES = ['business', 'artist', 'creator']

/** POST /api/waitlist — capture a signup for the mobile app launch. */
export async function POST(req: NextRequest) {
  try {
    const { userType, firstName, lastName, email, country, phone, location, source } = await req.json()

    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
    const first = str(firstName)
    const last = str(lastName)
    const mail = str(email)
    const tel = str(phone)
    const city = str(location)
    const market = COUNTRIES[str(country)]
    const type = str(userType)

    if (!USER_TYPES.includes(type)) {
      return NextResponse.json({ error: 'Tell us whether you’re a business, artist or creator' }, { status: 400 })
    }

    if (first.length < 2) {
      return NextResponse.json({ error: 'A first name is required' }, { status: 400 })
    }
    if (last.length < 2) {
      return NextResponse.json({ error: 'A last name is required' }, { status: 400 })
    }
    // Email is only mandatory for businesses; anyone else may leave it blank.
    if ((type === 'business' || mail) && !EMAIL.test(mail)) {
      return NextResponse.json({ error: 'A valid email is required' }, { status: 400 })
    }
    if (!market) {
      return NextResponse.json({ error: 'Select a country we deliver to' }, { status: 400 })
    }
    if (!new RegExp(`^\\d{${market.digits}}$`).test(tel)) {
      return NextResponse.json(
        { error: `A valid ${market.digits}-digit ${market.name} phone number is required` },
        { status: 400 },
      )
    }
    if (city.length < 2) {
      return NextResponse.json({ error: 'A city is required' }, { status: 400 })
    }

    if (!SHEET_URL || !SHEET_SECRET) {
      // Not configured yet — don't fail the visitor, but make it visible in logs.
      console.warn('[waitlist] WAITLIST_SHEET_URL / WAITLIST_SHEET_SECRET unset; signup not persisted')
      return NextResponse.json({ success: true, persisted: false }, { status: 200 })
    }

    // Apps Script answers a POST with a 302 to the result; fetch follows it.
    const res = await fetch(SHEET_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: SHEET_SECRET,
        userType: type,
        firstName: first,
        lastName: last,
        email: mail.toLowerCase(),
        phone: `${market.dial}${tel}`,
        country: market.name,
        city,
        source: typeof source === 'string' ? source.slice(0, 40) : 'mobile-app',
        page: req.headers.get('referer') ?? '',
        userAgent: req.headers.get('user-agent') ?? '',
      }),
      cache: 'no-store',
    })
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
    if (!res.ok || !data?.ok) throw new Error(`Sheet rejected signup: ${res.status} ${data?.error ?? ''}`)

    return NextResponse.json({ success: true, persisted: true }, { status: 200 })
  } catch (err) {
    console.error('[waitlist] Sheet error', err)
    return NextResponse.json({ error: 'Could not save signup' }, { status: 500 })
  }
}
