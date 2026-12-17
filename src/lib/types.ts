import type { ISODate } from './dates'

export type ID = string

/** Fields every synced record carries. */
export interface Base {
  id: ID
  createdAt: number
  updatedAt: number
  /** Device that made the last change (tie-breaker for sync). */
  dev?: string
  /** Local revision: bumped on every local edit, used to send only changes when syncing. */
  lrev?: number
  deleted?: boolean
}

export type CaseStatus = 'active' | 'on_hold' | 'closed'

export interface Contact {
  id: ID
  name: string
  role?: string
  org?: string
  phone?: string
  email?: string
}

export interface Case extends Base {
  name: string
  caption?: string
  status: CaseStatus
  caseType?: string
  client?: string
  carrier?: string
  claimNo?: string
  adjuster?: string
  fileNo?: string
  court?: string
  caseNo?: string
  judge?: string
  partner?: string
  plaintiffCounsel?: string
  /** Client/matter ID in Tabs3, for the billing spreadsheet. Falls back to the file number. */
  billingId?: string
  /** Set when you log "Answer filed"; used to recalculate disclosure deadlines. */
  answeredOn?: ISODate
  notes?: string
  contacts?: Contact[]
}

export type TaskKind = 'task' | 'followup' | 'deadline' | 'summary'
export type TaskStatus = 'open' | 'in_progress' | 'waiting' | 'done'
export type Priority = 'high' | 'normal' | 'low'

export interface FollowUpLog {
  date: ISODate
  note?: string
}

export interface Task extends Base {
  caseId?: ID
  title: string
  kind: TaskKind
  category?: string
  status: TaskStatus
  priority: Priority
  /** Actual due date (court or rule deadline). */
  due?: ISODate
  /** Deadline the assigning attorney gave you (often earlier than the court date). */
  givenDue?: ISODate
  /** Preferred turn-in date (5 business days before the deadline), or a summary's 10-business-day goal. */
  target?: ISODate
  /** True when the turn-in date was worked out automatically, so it moves with the deadline. */
  targetAuto?: boolean
  /** Business days between follow-up nudges for this item (defaults to the setting). */
  followUpEvery?: number
  dueTime?: string
  assignedBy?: string
  assignedOn?: ISODate
  /** Extra one-off reminders, local 'YYYY-MM-DDTHH:MM'. */
  remind?: string[]
  notes?: string
  /** How the date was computed, with the rule citation. */
  rule?: string
  /** Where the task came from (workflow, scheduling order, etc.). */
  source?: string
  // Follow-ups on letters/emails
  waitingOn?: string
  sentOn?: ISODate
  sentVia?: 'letter' | 'email' | 'letter+email' | 'call' | 'other'
  nextFollowUp?: ISODate
  followUps?: FollowUpLog[]
  eventId?: ID
  /** QPO: when you finished it and handed it up for the OK. */
  finishedOn?: ISODate
  /** QPO: when the supervising attorney gave the green light, and who. */
  approvedOn?: ISODate
  approvedBy?: string
  /** Which checklist step this is (e.g. 'answer', 'ids', 'mil'), so later workflows update it instead of duplicating. */
  wfKey?: string
  completedAt?: number
  completedOn?: ISODate
}

export type EventKind = 'deposition' | 'meeting' | 'hearing' | 'trial' | 'conference' | 'case_eval' | 'facilitation' | 'other'

export interface CaseEvent extends Base {
  caseId?: ID
  title: string
  kind: EventKind
  date: ISODate
  time?: string
  location?: string
  notes?: string
  source?: string
}

export interface TimeEntry extends Base {
  caseId?: ID
  taskId?: ID
  date: ISODate
  hours: number
  taskCode?: string
  activityCode?: string
  narrative: string
  /** Drafted automatically when you finished something; it needs hours before it counts or exports. */
  draft?: boolean
  /** Which narrative template it came from (e.g. 'answer', 'qpo_send'). */
  tplKey?: string
  /** Pre-bill review: the day you checked it. Cleared if the entry changes afterward. */
  reviewedOn?: ISODate
  /** When it went into a Tabs3 spreadsheet, and which export it was part of. */
  exportedOn?: ISODate
  exportBatch?: string
  /** Billing warnings you looked at and decided were fine (warning ids). */
  okFlags?: string[]
  /** Work that ran over several days: each day is its own entry, and they share this id. */
  linkId?: string
}

/** A carrier's cap on hours for a kind of work (from its billing guidelines). */
export interface HourLimit {
  id: string
  /** Carrier as typed on the case ("Travelers"); blank = every carrier. */
  carrier: string
  /** What it covers, in your words ("Answer / simple pleading"). */
  label: string
  /** Entries with this UTBMS task code count toward it. */
  taskCode?: string
  activityCode?: string
  /** Entries whose narrative has any of these words count toward it. */
  words?: string[]
  maxHours: number
  /** 'entry' caps a single entry; 'task' adds up every entry tied to the same task. */
  per: 'entry' | 'task'
}

/** Your version of a narrative template: wording plus UTBMS codes. */
export interface NarrativeTemplate {
  narrative: string
  taskCode?: string
  activityCode?: string
}

export interface DB {
  cases: Case[]
  tasks: Task[]
  events: CaseEvent[]
  time: TimeEntry[]
}

export type Collection = keyof DB

export interface Peer {
  id: string
  name: string
  /** Highest of their revisions we've received. */
  seenRev: number
  /** Highest of our revisions they've confirmed. */
  ackedRev: number
  lastSync?: number
}

/** What the task list sorts by: your preferred turn-in dates, or the deadlines themselves. */
export type TaskSort = 'turnin' | 'deadline'

export interface Settings {
  userName: string
  followUpBusinessDays: number
  /** Preferred turn-in: this many business days before a calculated deadline. */
  turnInBusinessDays: number
  /** First nudge on the signed QPO, in business days after it's sent. */
  qpoFollowUpBusinessDays: number
  summaryTargetDays: number
  summaryHardDays: number
  /** Calendar days before a deadline to remind (0 = day of). */
  deadlineReminderDays: number[]
  morningTime: string
  extraClosed: ISODate[]
  people: string[]
  categories: string[]
  notifications: boolean
  aiEnabled: boolean
  theme: 'system' | 'light' | 'dark'
  weekStartsMonday: boolean
  /** Which checklist items you usually do for each supervising attorney. */
  usualTasks?: Record<string, string[]>
  /** Task list order: turn-in dates first (default) or deadlines. */
  taskSort?: TaskSort
  // ---------- billing ----------
  /** Your Tabs3 timekeeper number, for the billing spreadsheet. */
  timekeeperId?: string
  /** Tabs3 transaction code for fees (firm-specific; optional). */
  tabs3TransactionCode?: string
  /** Draft a time entry when you finish a task, send the QPO or send a follow-up. */
  autoDraftTime?: boolean
  /** ALL CAPS, the way the firm bills: task and key-date names, time entries, timers, drafted entries. On unless turned off. */
  billingCaps?: boolean
  /** End-of-day time nudge, 'HH:MM' on business days ('' = off). */
  endOfDayTime?: string
  /** Words carriers reject in narratives. Undefined = the built-in list. */
  restrictedWords?: string[]
  hourLimits?: HourLimit[]
  /** Your edits to the narrative templates, by template key. */
  templates?: Record<string, NarrativeTemplate>
}

export const DEFAULT_CATEGORIES = [
  'Pleading/Motion',
  'Discovery',
  'Deposition',
  'Expert work',
  'Research/Memo',
  'Client/Adjuster report',
  'Correspondence',
  'Trial prep',
  'Admin',
]

export const DEFAULT_SETTINGS: Settings = {
  userName: 'Scott Stevens',
  followUpBusinessDays: 5,
  turnInBusinessDays: 5,
  qpoFollowUpBusinessDays: 3,
  summaryTargetDays: 10,
  summaryHardDays: 30,
  deadlineReminderDays: [7, 2, 0],
  morningTime: '08:30',
  extraClosed: [],
  people: [],
  categories: DEFAULT_CATEGORIES,
  notifications: true,
  aiEnabled: true,
  theme: 'system',
  weekStartsMonday: true,
  taskSort: 'turnin',
  timekeeperId: '',
  tabs3TransactionCode: '',
  autoDraftTime: true,
  billingCaps: true,
  endOfDayTime: '16:45',
  hourLimits: [],
  templates: {},
}

export const EVENT_KIND_LABEL: Record<EventKind, string> = {
  deposition: 'Deposition',
  meeting: 'Meeting',
  hearing: 'Hearing',
  trial: 'Trial',
  conference: 'Conference',
  case_eval: 'Case evaluation',
  facilitation: 'Facilitation',
  other: 'Event',
}

export const TASK_KIND_LABEL: Record<TaskKind, string> = {
  task: 'Task',
  followup: 'Follow-up',
  deadline: 'Deadline',
  summary: 'Summary',
}

export const STATUS_LABEL: Record<TaskStatus, string> = {
  open: 'Not started',
  in_progress: 'In progress',
  waiting: 'Waiting on others',
  done: 'Completed',
}

export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  active: 'Active',
  on_hold: 'On hold',
  closed: 'Closed',
}
