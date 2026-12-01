/**
 * Mowlo waitlist → Google Sheet.
 *
 * The website's /api/waitlist route POSTs each signup here as JSON; this
 * appends it as a row. A repeat signup (same email, or same phone when no
 * email was given) updates that person's row instead of adding a duplicate.
 *
 * SETUP (one time)
 *  1. Create a Google Sheet. Extensions → Apps Script. Replace Code.gs with this file.
 *  2. Project Settings (gear) → Script properties → Add property:
 *       WAITLIST_SECRET = <a long random string, e.g. `openssl rand -hex 32`>
 *  3. Deploy → New deployment → type "Web app".
 *       Execute as: Me        Who has access: Anyone
 *     Authorise when asked, then copy the Web app URL (ends in /exec).
 *  4. On the website (Vercel env vars and .env.local):
 *       WAITLIST_SHEET_URL    = the /exec URL
 *       WAITLIST_SHEET_SECRET = the same secret as step 2
 *     Redeploy the site.
 *
 * Editing this script later: Deploy → Manage deployments → edit (pencil) →
 * Version: "New version". That keeps the same URL; "New deployment" makes a new one.
 */

const SHEET_NAME = 'Waitlist'
const HEADERS = [
  'Submitted At',
  'User Type',
  'First Name',
  'Last Name',
  'Email',
  'Phone',
  'Country',
  'City',
  'Source',
  'Page',
  'User Agent',
  'Signups',
]
const EMAIL_COL = HEADERS.indexOf('Email') + 1
const PHONE_COL = HEADERS.indexOf('Phone') + 1
const USER_TYPES = ['business', 'artist', 'creator']
const SIGNUPS_COL = HEADERS.indexOf('Signups') + 1

function doPost(e) {
  let body
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}')
  } catch (err) {
    return json({ ok: false, error: 'bad-json' })
  }

  const secret = PropertiesService.getScriptProperties().getProperty('WAITLIST_SECRET')
  if (!secret || body.secret !== secret) return json({ ok: false, error: 'unauthorised' })

  const userType = clean(body.userType)
  if (USER_TYPES.indexOf(userType) === -1) return json({ ok: false, error: 'bad-user-type' })

  // Email is only mandatory for businesses.
  const email = clean(body.email).toLowerCase()
  const phone = clean(body.phone)
  if ((userType === 'business' || email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ ok: false, error: 'bad-email' })
  }
  if (!email && !phone) return json({ ok: false, error: 'no-contact' })

  const lock = LockService.getScriptLock()
  lock.waitLock(10000) // two signups at once must not land on the same row
  try {
    const sheet = getSheet()
    const row = [
      new Date(),
      userType,
      clean(body.firstName),
      clean(body.lastName),
      email,
      phone,
      clean(body.country),
      clean(body.city),
      clean(body.source),
      clean(body.page),
      clean(body.userAgent),
    ]

    const existing = email ? findRow(sheet, EMAIL_COL, email) : findRow(sheet, PHONE_COL, phone)
    if (existing) {
      const count = Number(sheet.getRange(existing, SIGNUPS_COL).getValue()) || 1
      sheet.getRange(existing, 1, 1, HEADERS.length).setValues([row.concat(count + 1)])
      return json({ ok: true, duplicate: true })
    }

    sheet.appendRow(row.concat(1))
    return json({ ok: true, duplicate: false })
  } finally {
    lock.releaseLock()
  }
}

/** Opening the /exec URL in a browser just confirms the deployment is live. */
function doGet() {
  return json({ ok: true, service: 'mowlo-waitlist' })
}

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  let sheet = ss.getSheetByName(SHEET_NAME)
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME)
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS)
    sheet.setFrozenRows(1)
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold')
    // Phone numbers like +234... would otherwise be read as formulas/numbers.
    sheet.getRange(1, PHONE_COL, sheet.getMaxRows(), 1).setNumberFormat('@')
  }
  return sheet
}

/** The sheet row whose `col` matches `value` (case-insensitive), or 0. */
function findRow(sheet, col, value) {
  const last = sheet.getLastRow()
  if (last < 2) return 0
  const cells = sheet.getRange(2, col, last - 1, 1).getValues()
  const want = String(value).replace(/^'/, '').toLowerCase()
  for (let i = 0; i < cells.length; i++) {
    if (String(cells[i][0]).replace(/^'/, '').toLowerCase() === want) return i + 2
  }
  return 0
}

/** Strips leading = + - @ so a signup can't plant a formula in the sheet. */
function clean(v) {
  return String(v == null ? '' : v).trim().slice(0, 500).replace(/^[=+\-@]+/, function (m) {
    return "'" + m
  })
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}
