import { fmtMDY, todayISO } from './dates'
import { saveFile } from './platform'
import { taskListXlsx } from './reports'
import { store } from './store'
import { toast } from './ui'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Every task (Open and Completed tabs) as a spreadsheet to send with the weekly email. */
export async function downloadTaskList() {
  const who = store.settings.userName
  await saveFile(`Task List - ${who} - ${fmtMDY(todayISO()).replace(/\//g, '-')}.xlsx`, taskListXlsx(store.list('tasks'), store.list('cases'), who), XLSX)
  toast('Task list downloaded — attach it to your weekly email')
}
