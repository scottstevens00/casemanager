// Billing checks for insurance-defense time entries: the things carriers reject.
// Runs while you type (Log time) and again in pre-bill review. Pure functions, no store access.

import type { HourLimit, TimeEntry } from './types'
import { codeLabel, suggestCodes } from './utbms'

export type FlagKind = 'blank' | 'missing_code' | 'vague' | 'block' | 'restricted' | 'admin' | 'internal' | 'mismatch' | 'cap' | 'duplicate'

export interface Flag {
  /** Stable id, so "it's fine" sticks to this warning on this entry (e.g. 'block', 'cap:<limitId>'). */
  id: string
  kind: FlagKind
  /** Short label for chips. */
  label: string
  /** What's wrong and how to fix it. */
  text: string
}

export const FLAG_LABEL: Record<FlagKind, string> = {
  blank: 'Fill in blank',
  missing_code: 'Missing code',
  vague: 'Too vague',
  block: 'Block billing',
  restricted: 'Restricted wording',
  admin: 'Admin work',
  internal: 'Internal conference',
  mismatch: 'Code mismatch',
  cap: 'Over limit',
  duplicate: 'Possible duplicate',
}

/** Wording carriers commonly reject. Editable in Settings. */
export const DEFAULT_RESTRICTED_WORDS = [
  'phone call',
  'telephone call',
  'attention to',
  'work on',
  'worked on',
  'various',
  'miscellaneous',
  'misc',
  'handle',
  'deal with',
  'touch base',
  'review file',
  'file review',
  'update file',
]

/** Clerical tasks carriers don't pay for. */
const ADMIN_PATTERNS: [RegExp, string][] = [
  [/\be-?fil(e|ed|es|ing)\b|\bfiling\b|\bfiled? (with|in) (the )?court\b/i, 'filing'],
  [/\bcalendar(ed|ing)?\b(?! (call|conference))/i, 'calendaring'],
  [/\bschedul(e|ed|es|ing)\b(?! (order|conference))/i, 'scheduling'],
  [/\borganiz(e|ed|es|ing)\b/i, 'organizing'],
  [/\b(bates|label(l)?ing)\b/i, 'labeling'],
  [/\b(fax|faxed|faxing)\b/i, 'faxing'],
  [/\b(copying|(make|made|making|print|printed|printing) (copies|copy))\b/i, 'copying'],
  [/\b(download|downloaded|downloading|save[ds]? to|saving to|upload(ed|ing)?)\b/i, 'downloading/saving files'],
  [/\b(billing|invoice|invoicing|conflict check|open(ed|ing)? (the |a )?(new )?file)\b/i, 'firm administration'],
]

// Clause-leading verbs grouped by the kind of work. Two different groups in one entry = block billing.
const VERB_GROUP: Record<string, string> = {}
const group = (g: string, verbs: string) => verbs.split(' ').forEach((v) => (VERB_GROUP[v] = g))
group('write', 'draft drafted drafting revise revised revising edit edited editing finalize finalized finalizing outline outlined summarize summarized summarizing write wrote writing prepare prepared preparing')
group('review', 'review reviewed reviewing analyze analyzed analyzing read study studied evaluate evaluated evaluating examine examined')
group('research', 'research researched researching')
group('plan', 'plan planned planning')
group('attend', 'attend attended attending appear appeared appearing travel traveled travelling traveling')
group('communicate', 'correspond corresponded corresponding confer conferred conferring conference call called calling telephone telephoned email emailed emailing communicate communicated discuss discussed discussing meet met meeting respond responded responding letter')
group('clerical', 'efile efiled efiling file filed serve served organize organized compile compiled obtain obtained request requested index indexed')

const WORD = /[a-z']+/g
const WORD_ANY = /[A-Za-z']+/

function clauseVerbs(text: string): string[] {
  // "Prepare for deposition" is planning, not writing.
  const t = text
    .toLowerCase()
    .replace(/\bprepar(e|ed|ing) for\b/g, 'plan')
    .replace(/\be-(file|filed|filing)\b/g, 'e$1')
  const clauses = t.split(/;|\.\s|\n|,\s*(?:and\s+)?|\s+and\s+|\s+then\s+|\s*\/\s*/)
  const groups: string[] = []
  for (const c of clauses) {
    const first = c.trim().match(WORD)?.[0]
    if (first && VERB_GROUP[first]) groups.push(VERB_GROUP[first])
  }
  return groups
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

function wordSet(s: string) {
  return new Set(norm(s).split(' ').filter((w) => w.length > 2))
}

function similarity(a: string, b: string) {
  const A = wordSet(a)
  const B = wordSet(b)
  if (!A.size || !B.size) return 0
  let n = 0
  for (const w of A) if (B.has(w)) n++
  return n / (A.size + B.size - n)
}

const ACTIVITY_FAMILY: Record<string, string> = {
  A101: 'plan',
  A102: 'research',
  A103: 'write',
  A104: 'review',
  A105: 'communicate',
  A106: 'communicate',
  A107: 'communicate',
  A108: 'communicate',
  A109: 'attend',
}

const phase = (code?: string) => code?.slice(0, 2)

const PHASE_NAME: Record<string, string> = { L1: 'case assessment (L100)', L2: 'pleadings and motions (L200)', L3: 'discovery (L300)', L4: 'trial prep (L400)', L5: 'appeal (L500)' }

// Which UTBMS phases a narrative could belong to. A code outside all of them is a likely mistake.
const PHASE_HINTS: [string, RegExp][] = [
  ['L1', /expert|consultant|memo|memorandum|analy[sz]|strateg|evaluat|report to|investigat|statute of limitations|notice of intent|settlement|case evaluation|facilitation|mediation|budget|medical records|chart/i],
  ['L2', /\banswer\b(?! to (interrog|request|discovery))|complaint|affirmative defenses|pleading|motion|brief|summary disposition|scheduling conference|status conference|protective order|\bqpo\b|stipulat|meritorious defense|affidavit of merit/i],
  ['L3', /depos|\bdep\b|interrog|requests? (to|for) (produce|production|admit|admission)|\brfp|\brfa|discovery|subpoena|records|document production|disclosures|witness list|expert (report|disclosure)/i],
  ['L4', /trial|limine|jury|voir dire|exhibit list/i],
  ['L5', /appeal|appellate/i],
]

function phaseHints(text: string): Set<string> {
  return new Set(PHASE_HINTS.filter(([, re]) => re.test(text)).map(([p]) => p))
}

/** True when a carrier name on a case matches a limit's carrier (blank limit carrier = all). */
export function carrierMatches(limitCarrier: string, caseCarrier?: string) {
  const l = norm(limitCarrier)
  if (!l) return true
  const c = norm(caseCarrier || '')
  return !!c && (c.includes(l) || l.includes(c))
}

export function limitCovers(limit: HourLimit, e: Pick<TimeEntry, 'taskCode' | 'activityCode' | 'narrative'>) {
  const hasRule = !!limit.taskCode || !!limit.activityCode || !!limit.words?.length
  if (!hasRule) return false
  if (limit.taskCode && limit.taskCode !== e.taskCode) return false
  if (limit.activityCode && limit.activityCode !== e.activityCode) return false
  if (limit.words?.length) {
    const t = ` ${norm(e.narrative || '')} `
    if (!limit.words.some((w) => norm(w) && t.includes(` ${norm(w)} `))) return false
  }
  return true
}

export interface CheckContext {
  /** The case's carrier, for carrier-specific limits. */
  carrier?: string
  /** Other entries to compare against for duplicates and running totals (may include this one). */
  others?: TimeEntry[]
  restrictedWords?: string[]
  hourLimits?: HourLimit[]
  /** People in the firm (assigning attorneys), to spot internal conferences. */
  people?: string[]
}

/** Every billing warning for one entry, minus the ones you've marked fine. */
export function checkEntry(e: Partial<TimeEntry>, ctx: CheckContext = {}): Flag[] {
  const out: Flag[] = []
  const add = (id: string, kind: FlagKind, text: string) => out.push({ id, kind, label: FLAG_LABEL[kind], text })
  const text = (e.narrative || '').trim()
  const lower = ` ${text.toLowerCase()} `
  const hours = e.hours || 0

  if (/\[[^\]]*\]/.test(text)) add('blank', 'blank', 'Replace the bracketed part with the specifics.')

  if (!e.taskCode || !e.activityCode)
    add('missing_code', 'missing_code', `Add ${!e.taskCode && !e.activityCode ? 'UTBMS task and activity codes' : !e.taskCode ? 'a UTBMS task code' : 'an activity code'} — carriers reject uncoded entries.`)

  const words = text.match(/[A-Za-z0-9']+/g) || []
  const generic = /^(research|review|reviewed|draft|drafted|prepare|work|correspondence|email|emails|call|calls|conference|meeting|analysis|analyze|attention|file|documents?)( (of |re:? |to |on )?(the )?(file|documents?|case|matter|issues?|emails?|correspondence|records?|research))?\.?$/i
  if (text && (words.length < 4 || generic.test(text)))
    add('vague', 'vague', 'Say what you worked on and why (e.g. "Review ER records re: timing of catheter insertion").')

  const groups = [...new Set(clauseVerbs(text))]
  if (groups.length > 1) add('block', 'block', 'Several tasks in one entry. Split it into separate entries, each with its own time and code.')

  const restricted = (ctx.restrictedWords ?? DEFAULT_RESTRICTED_WORDS).filter((w) => {
    const n = norm(w)
    return n && ` ${norm(text)} `.includes(` ${n} `)
  })
  if (restricted.length) add('restricted', 'restricted', `Carriers reject "${restricted.join('", "')}". Describe the substance instead (e.g. "Confer with opposing counsel re: …").`)

  const admin = ADMIN_PATTERNS.filter(([re]) => re.test(text)).map(([, what]) => what)
  if (admin.length) add('admin', 'admin', `Looks like ${admin.join(' / ')}, which carriers treat as non-billable admin work.`)

  // Only firm people count; roles like "Plaintiff's counsel" or "Adjuster" are outside the firm.
  const people = (ctx.people || [])
    .filter((p) => !/counsel|plaintiff|defense|defendant|adjuster|carrier|court|client|insured|'s\b/i.test(p))
    .map((p) => p.trim().split(/\s+/)[0])
    .filter((p) => p.length > 2)
  const withPerson = people.some((p) => new RegExp(`\\b(with|to|from)\\s+${p}\\b`, 'i').test(text))
  const internal =
    e.activityCode === 'A105' ||
    /\b(confer|conference|meet|meeting|discuss|discussion|call|email)\w*\b[^.;]*\b(partner|supervising attorney|associate|paralegal|legal assistant|staff|team|in-?firm|internal)\b/i.test(lower) ||
    withPerson
  if (internal)
    add('internal', 'internal', hours > 0.2 ? `Internal conference over 0.2 hours (${hours.toFixed(1)}) — many carriers cap these at 0.2 or won't pay them.` : "Internal conferences are often not paid — make sure this carrier allows them.")

  if (text) {
    const hints = phaseHints(text)
    const ph = phase(e.taskCode)
    if (ph && hints.size && !hints.has(ph)) {
      const sug = suggestCodes(text).taskCode
      const like = sug && hints.has(phase(sug)!) ? `${sug} ${codeLabel(sug)}` : [...hints].map((h) => PHASE_NAME[h]).join(' or ')
      add('mismatch', 'mismatch', `Narrative reads like ${like}, but it's coded ${e.taskCode} ${codeLabel(e.taskCode)}.`)
    }
    else {
      const lead = clauseVerbs(text)[0]
      const fam = e.activityCode ? ACTIVITY_FAMILY[e.activityCode] : undefined
      const loose = (a?: string, b?: string) => a === b || a === 'plan' || b === 'plan' || (a === 'write' && b === 'communicate') || (a === 'communicate' && b === 'write') || a === 'clerical'
      if (lead && fam && !loose(lead, fam)) {
        const want = Object.entries(ACTIVITY_FAMILY).find(([, f]) => f === lead)?.[0]
        add('mismatch', 'mismatch', `Narrative starts with "${(text.match(WORD_ANY) || [''])[0]}" but the activity is ${e.activityCode} ${codeLabel(e.activityCode)}${want ? ` — maybe ${want} ${codeLabel(want)}` : ''}.`)
      }
    }
  }

  const others = (ctx.others || []).filter((o) => o.id !== e.id && !o.deleted && !o.draft)
  if (text && e.date) {
    const dup = others.find(
      (o) =>
        o.caseId === e.caseId &&
        o.date === e.date &&
        (norm(o.narrative) === norm(text) || similarity(o.narrative, text) >= 0.8 || (!!e.taskId && o.taskId === e.taskId && o.hours === hours && o.taskCode === e.taskCode)),
    )
    if (dup) add('duplicate', 'duplicate', `Looks like another entry the same day: "${dup.narrative.slice(0, 70)}${dup.narrative.length > 70 ? '…' : ''}" (${dup.hours.toFixed(1)}).`)
  }

  for (const lim of ctx.hourLimits || []) {
    if (!carrierMatches(lim.carrier, ctx.carrier) || !limitCovers(lim, { taskCode: e.taskCode, activityCode: e.activityCode, narrative: text })) continue
    let total = hours
    let scope = 'this entry'
    if (lim.per === 'task' && e.taskId) {
      // Running total up to this entry, so only the entry that goes over (and later ones) get flagged.
      const before = (o: TimeEntry) => o.date < e.date! || (o.date === e.date && (!e.createdAt || o.createdAt < e.createdAt))
      total += others.filter((o) => o.taskId === e.taskId && limitCovers(lim, o) && before(o)).reduce((s, o) => s + o.hours, 0)
      scope = 'this task so far'
    }
    total = Math.round(total * 10) / 10
    if (total > lim.maxHours)
      add(`cap:${lim.id}`, 'cap', `${lim.carrier || 'Carrier'} limit for ${lim.label}: ${lim.maxHours.toFixed(1)} hrs. ${scope === 'this entry' ? 'This entry' : 'This task so far'} is ${total.toFixed(1)}.`)
  }

  const ok = new Set(e.okFlags || [])
  return out.filter((f) => !ok.has(f.id))
}

/** Matter-level warnings for a set of entries (pre-bill): internal conferences over 10% of the bill. */
export function matterFlags(entries: TimeEntry[]): string[] {
  const live = entries.filter((e) => !e.deleted && !e.draft)
  const total = live.reduce((s, e) => s + e.hours, 0)
  const internal = live.filter((e) => e.activityCode === 'A105').reduce((s, e) => s + e.hours, 0)
  const out: string[] = []
  if (total > 0 && internal / total > 0.1)
    out.push(`Internal conferences are ${Math.round((internal / total) * 100)}% of this matter's time (${internal.toFixed(1)} of ${total.toFixed(1)} hrs). Many carriers cap them at 10%.`)
  return out
}

/** Starting points from a published insurance-defense billing guide. Replace with your carriers' real numbers. */
export function starterLimits(newId: () => string): HourLimit[] {
  return [
    { id: newId(), carrier: '', label: 'Answer / simple pleading', taskCode: 'L210', maxHours: 2, per: 'task' },
    { id: newId(), carrier: '', label: 'Standard motion', taskCode: 'L250', maxHours: 5, per: 'task' },
    { id: newId(), carrier: '', label: 'Summary disposition motion', taskCode: 'L240', maxHours: 15, per: 'task' },
    { id: newId(), carrier: '', label: 'Deposition prep', taskCode: 'L330', activityCode: 'A101', maxHours: 3, per: 'task' },
    { id: newId(), carrier: '', label: 'Internal conference', activityCode: 'A105', maxHours: 0.2, per: 'entry' },
  ]
}
