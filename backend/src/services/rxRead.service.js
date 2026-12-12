import Anthropic from '@anthropic-ai/sdk'
import os from 'node:os'
import { createWorker } from 'tesseract.js'
import { PrivateFile } from '../models/partners/index.js'
import { Medicine } from '../models/catalog/index.js'
import { env } from '../config/env.js'
import { getSetting } from './settings.service.js'

/**
 * Reads an uploaded prescription photo and matches each medicine to the
 * catalogue. Two readers:
 *  - Claude (vision) when ANTHROPIC_API_KEY is set: reads handwriting well, paid per photo.
 *  - Tesseract OCR otherwise: free, runs on this server, good on printed
 *    prescriptions, weak on handwriting. Images only (no PDFs).
 * The result is only a suggestion: the pharmacist sees it pre-filled in the
 * Build quote screen and confirms every item, and the customer approves the
 * quote. With the `medicine.rxAutoRead` setting off nothing is read.
 */

const MAX_QTY = 20 // same cap as an order line (validation/medicineSchemas.js)
const MATCHED = 0.75
const SUGGESTED = 0.4

let client
const anthropic = () =>
  (client ??= new Anthropic({
    apiKey: env.rx.anthropicApiKey,
    timeout: 60_000,
    maxRetries: 2,
  }))

export async function rxReadEnabled() {
  return (await getSetting('medicine.rxAutoRead')) !== false
}

/* ------------------------------------------------------------ free OCR (Tesseract) */

const FORMS = {
  tab: 'tablet',
  tabs: 'tablet',
  tablet: 'tablet',
  cap: 'capsule',
  caps: 'capsule',
  capsule: 'capsule',
  syp: 'syrup',
  syr: 'syrup',
  syrup: 'syrup',
  susp: 'syrup',
  inj: 'injection',
  injection: 'injection',
  oint: 'ointment',
  cream: 'cream',
  gel: 'gel',
  drop: 'drops',
  drops: 'drops',
  inh: 'inhaler',
}
// Words on a prescription that are never a medicine name.
const NOT_MEDICINE =
  /^(dr|doctor|patient|name|age|sex|male|female|date|clinic|hospital|address|phone|mobile|ph|reg|regd|mbbs|md|ms|rx|sig|diagnosis|dx|advice|adv|complaints?|c\/o|follow|review|signature|weight|wt|bp|pulse|temp|history|investigations?|tests?|before|after|food|meals?|daily|morning|night|days?|weeks?)$/i
const STRENGTH = /(\d+(?:\.\d+)?)\s*(mg|mcg|µg|g|gm|ml|iu|%)/i
const DOSAGE =
  /\b(\d(?:\.\d)?\s*-\s*\d(?:\.\d)?\s*-\s*\d(?:\.\d)?(?:\s*-\s*\d(?:\.\d)?)?|OD|BD|BID|TDS|TID|QID|QDS|HS|SOS|STAT)\b/i
const DAYS = /(?:x|for|×)?\s*(\d{1,3})\s*(?:days?|d)\b/i
const WEEKS = /(?:x|for|×)?\s*(\d{1,2})\s*(?:weeks?|wks?)\b/i
const UNITS = /\b(\d{1,3})\s*(?:tabs?|caps?|tablets?|capsules?|nos?)\b/i

/** One OCR text line → the same fields Claude returns (or null if it can't be a medicine). */
export function parseOcrLine(raw, ocrConfidence = 100) {
  let line = raw
    .replace(/[|_~`'"“”]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  line = line.replace(/^(?:\d{1,2}\s*[.)\]]|[-•*]|rx\b\.?)\s*/i, '') // "1." "2)" "-" "Rx"
  if (line.length < 4) return null
  const tokens = line.split(' ')
  const lead = tokens[0].toLowerCase().replace(/\.$/, '')
  const form = FORMS[lead] || ''
  if (form) tokens.shift()
  const nameWords = []
  for (const t of tokens) {
    const w = t.replace(/[^A-Za-z0-9-]/g, '')
    if (!w || /^\d/.test(w) || DOSAGE.test(w) || /^(mg|ml|mcg|g|x|for)$/i.test(w)) break
    nameWords.push(w)
    if (nameWords.length === 3) break
  }
  const name = nameWords.join(' ')
  if (!/[a-z]{3,}/i.test(name) || NOT_MEDICINE.test(nameWords[0] || '')) return null
  const strength = line.match(STRENGTH)
  const dosage = line.match(DOSAGE)
  const days = line.match(DAYS)
  const weeks = line.match(WEEKS)
  const units = line.match(UNITS)
  return {
    name,
    strength: strength ? `${strength[1]} ${strength[2].toLowerCase()}` : '',
    form:
      form ||
      Object.values(FORMS).find((f) => new RegExp(`\\b${f}`, 'i').test(line)) ||
      '',
    dosage: dosage ? dosage[1].replace(/\s+/g, '').toUpperCase() : '',
    days: days ? Number(days[1]) : weeks ? Number(weeks[1]) * 7 : 0,
    quantity: units ? Number(units[1]) : 0,
    legible: ocrConfidence >= 70,
    // A form prefix, strength or dosage means it's very likely a medicine line, not a heading.
    likely: Boolean(form || strength || dosage),
  }
}

/** Reads the photo with Tesseract and returns the Claude-shaped result. */
async function readWithOcr(file) {
  if (file.contentType === 'application/pdf')
    throw new Error('free OCR reads images only')
  // English data (~10 MB) is downloaded once and cached in the temp folder (writable on every host).
  const worker = await createWorker('eng', 1, { cachePath: os.tmpdir() })
  try {
    const { data } = await worker.recognize(file.data)
    const conf = Number(data.confidence) || 0
    const medicines = String(data.text || '')
      .split(/\r?\n/)
      .map((l) => parseOcrLine(l, conf))
      .filter(Boolean)
    const doctor =
      (String(data.text || '').match(
        /\bDr\.?\s+([A-Z][A-Za-z.]+(?:\s+[A-Z][A-Za-z.]+){0,2})/
      ) || [])[1] || ''
    return { is_prescription: true, doctor, date: '', medicines, ocr: true }
  } finally {
    await worker.terminate()
  }
}

/* ------------------------------------------------------------ reading */

const SCHEMA = {
  type: 'object',
  properties: {
    is_prescription: {
      type: 'boolean',
      description: 'True if the image is a medical prescription.',
    },
    doctor: { type: 'string', description: "Doctor's name, or empty." },
    date: { type: 'string', description: 'Date written on the prescription, or empty.' },
    medicines: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description:
              'Brand or generic name exactly as written, without strength or form.',
          },
          strength: {
            type: 'string',
            description: 'e.g. 650 mg, 500mg, 10 ml; empty if not written.',
          },
          form: {
            type: 'string',
            description: 'tablet, capsule, syrup, injection, cream, drops… or empty.',
          },
          dosage: {
            type: 'string',
            description:
              'Frequency as written, e.g. 1-0-1, BD, TDS, SOS; empty if not written.',
          },
          days: { type: 'integer', description: 'Duration in days; 0 if not written.' },
          quantity: {
            type: 'integer',
            description:
              'Total units if explicitly written (e.g. "10 tabs"); 0 otherwise.',
          },
          legible: {
            type: 'boolean',
            description: 'False if you had to guess the name.',
          },
        },
        required: ['name', 'strength', 'form', 'dosage', 'days', 'quantity', 'legible'],
        additionalProperties: false,
      },
    },
  },
  required: ['is_prescription', 'doctor', 'date', 'medicines'],
  additionalProperties: false,
}

const PROMPT = `This is a photo of a medical prescription uploaded by a patient in India to order medicines from a pharmacy.
List every medicine prescribed. Copy names as written (Indian brand names are common); do not invent or substitute medicines, and skip lines that are advice, tests or diagnoses.
If a name is hard to read, give your best reading and set legible to false. If the image is not a prescription, set is_prescription to false and return no medicines.`

async function readImage(file) {
  const data = file.data.toString('base64')
  const media =
    file.contentType === 'application/pdf'
      ? {
          type: 'document',
          source: { type: 'base64', media_type: 'application/pdf', data },
        }
      : { type: 'image', source: { type: 'base64', media_type: file.contentType, data } }

  const res = await anthropic().beta.messages.create({
    model: env.rx.model,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: [media, { type: 'text', text: PROMPT }] }],
  })
  if (res.stop_reason === 'refusal')
    throw new Error(`refused (${res.stop_details?.category || 'unknown'})`)
  if (res.stop_reason === 'max_tokens') throw new Error('output cut off')
  const text = res.content.find((b) => b.type === 'text')?.text
  if (!text) throw new Error('no text in response')
  return JSON.parse(text)
}

/* ------------------------------------------------------------ matching */

const norm = (s = '') =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim()
const words = (s) => norm(s).split(' ').filter(Boolean)
const numbers = (s = '') => (String(s).match(/\d+(\.\d+)?/g) || []).map(Number)
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Doses per day from "1-0-1", "1-1-1-1", "BD", "TDS", "OD"… (null if unknown). */
export function perDay(dosage = '') {
  const d = dosage.trim().toUpperCase()
  const dashed = d.match(/^(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?)){1,3}$/)
  if (dashed) return d.split('-').reduce((n, x) => n + Number(x), 0) || null
  const words = { OD: 1, QD: 1, HS: 1, BD: 2, BID: 2, TDS: 3, TID: 3, QID: 4, QDS: 4 }
  for (const [k, v] of Object.entries(words))
    if (new RegExp(`\\b${k}\\b`).test(d)) return v
  return null
}

/** Packs to sell: units needed (written, or doses × days) ÷ units per pack, at least 1, at most the cap. */
export function suggestQty(line, pack = '') {
  const units =
    line.quantity > 0
      ? line.quantity
      : perDay(line.dosage) && line.days > 0
        ? perDay(line.dosage) * line.days
        : 0
  if (!units) return 1
  const perPack = Math.max(...numbers(pack), 0)
  const packs =
    perPack > 1 && /tab|cap|strip/i.test(pack) ? Math.ceil(units / perPack) : 1
  return Math.min(MAX_QTY, Math.max(1, packs))
}

/** Letters two words share from the start ("voglibose" / "voglimac" → 5). */
const sharedPrefix = (a = '', b = '') => {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i
}
/** Close enough to be the same word despite a typo or a brand/generic stem (≥ 5 shared letters, or 4 for short words). */
export const nearWord = (a, b) => {
  const n = sharedPrefix(a, b)
  return n >= Math.min(5, Math.max(4, Math.min(a.length, b.length) - 1))
}
// The most a guess (not an exact brand match) may score: always "suggested", never auto-added.
const GUESS_CAP = 0.7

/** How well a catalogue medicine fits a prescription line, 0..1. */
export function score(line, med) {
  const want = words(line.name)
  if (!want.length) return 0
  const exact = score_(line, med, want)
  // Prescriptions often give the generic (salt) name; the catalogue a brand. Try the composition
  // (kept in maker / about) and a near brand name, as suggestions only.
  const salts = words(`${med.maker || ''} ${med.about || ''}`)
  const viaSalt = salts.some((w) => w.length >= 5 && nearWord(want[0], w)) ? 0.5 : 0
  const viaNear = nearWord(want[0], words(med.name)[0] || '') ? 0.45 : 0
  return Math.max(
    exact,
    Math.min(GUESS_CAP, Math.max(viaSalt, viaNear) + (exact > 0.2 ? 0.1 : 0))
  )
}

function score_(line, med, want) {
  const have = words(`${med.name} ${med.pack}`)
  const name = words(med.name)
  let s = 0
  if (name[0] === want[0]) s += 0.55
  else if (name[0]?.startsWith(want[0]) || want[0].startsWith(name[0] || '~')) s += 0.4
  const rest = want.slice(1)
  if (rest.length) s += 0.15 * (rest.filter((w) => have.includes(w)).length / rest.length)
  else s += 0.15
  const strength = numbers(line.strength)
  if (strength.length)
    s += numbers(`${med.name} ${med.pack}`).some((n) => strength.includes(n))
      ? 0.25
      : -0.1
  else s += 0.1
  if (line.form && have.some((w) => w.startsWith(norm(line.form).slice(0, 3)))) s += 0.05
  if (line.legible === false) s -= 0.15
  return Math.max(0, Math.min(1, s))
}

/** Each prescription line → the best catalogue match (and alternatives). */
export async function matchRxLines(lines = []) {
  const out = []
  for (const line of lines) {
    const first = words(line.name)[0]
    const base = {
      text: [line.name, line.strength, line.form].filter(Boolean).join(' '),
      strength: line.strength || '',
      dosage: line.dosage || '',
      days: line.days || 0,
    }
    if (!first || first.length < 3) {
      out.push({ ...base, qty: 1, confidence: 0, status: 'unmatched', alternatives: [] })
      continue
    }
    const stem = escape(first.slice(0, Math.min(5, Math.max(4, first.length - 1))))
    const meds = await Medicine.find({
      active: true,
      $or: [
        { name: { $regex: `^${stem}`, $options: 'i' } },
        { maker: { $regex: stem, $options: 'i' } },
        { about: { $regex: stem, $options: 'i' } },
      ],
    })
      .select('code name pack maker about')
      .limit(30)
      .lean()
    const ranked = meds.map((m) => ({ m, s: score(line, m) })).sort((a, b) => b.s - a.s)
    const best = ranked[0]
    const status =
      !best || best.s < SUGGESTED
        ? 'unmatched'
        : best.s >= MATCHED && ranked[1]?.s !== best.s
          ? 'matched'
          : 'suggested'
    out.push({
      ...base,
      qty: suggestQty(line, best?.m.pack),
      confidence: Math.round((best?.s || 0) * 100) / 100,
      status,
      medicine: status === 'unmatched' ? undefined : best.m.code,
      name: status === 'unmatched' ? undefined : best.m.name,
      pack: status === 'unmatched' ? undefined : best.m.pack,
      alternatives: ranked
        .slice(1, 4)
        .filter((r) => r.s >= SUGGESTED)
        .map((r) => r.m.code),
    })
  }
  return out
}

/* ------------------------------------------------------------ pipeline */

/**
 * Reads and matches one uploaded prescription, saves the result on the file and
 * on any order already placed with it. Never throws: on any failure the order
 * just falls back to the manual flow. Logs no prescription contents.
 */
export async function processPrescription(fileId) {
  try {
    if (!(await rxReadEnabled())) {
      await PrivateFile.updateOne(
        { _id: fileId },
        { extraction: { status: 'off', at: new Date() } }
      )
      return
    }
    await PrivateFile.updateOne(
      { _id: fileId },
      { extraction: { status: 'pending', at: new Date() } }
    )
    const file = await PrivateFile.findById(fileId).select('+data contentType')
    if (!file) return
    const read = env.rx.anthropicApiKey ? await readImage(file) : await readWithOcr(file)
    let lines = read.is_prescription
      ? await matchRxLines((read.medicines || []).slice(0, 40))
      : []
    // OCR picks up headings and addresses too: keep only lines found in the catalogue or that look like a medicine.
    if (read.ocr)
      lines = lines
        .filter((l, i) => l.status !== 'unmatched' || read.medicines[i]?.likely)
        .slice(0, 30)
    const extraction = {
      status: 'done',
      isPrescription: Boolean(read.is_prescription),
      doctor: read.doctor || '',
      date: read.date || '',
      lines,
      at: new Date(),
    }
    await PrivateFile.updateOne({ _id: fileId }, { extraction })
    const { attachRxExtraction } = await import('./medicine.service.js')
    await attachRxExtraction(fileId, extraction)
    console.info(
      `[rx] read ${fileId}: ${lines.length} lines, ${lines.filter((l) => l.status === 'matched').length} matched`
    )
  } catch (e) {
    console.error(`[rx] read ${fileId} failed:`, e?.message || e)
    await PrivateFile.updateOne(
      { _id: fileId },
      { extraction: { status: 'failed', at: new Date() } }
    ).catch(() => {})
    const { attachRxExtraction } = await import('./medicine.service.js')
    await attachRxExtraction(fileId, { status: 'failed' }).catch(() => {})
  }
}
