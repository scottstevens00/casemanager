import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { turnInDate } from './lib/actions'
import { initBackup } from './lib/backup'
import { initNativeNotifications, startReminderLoop } from './lib/notify'
import { isNative } from './lib/platform'
import { store } from './lib/store'
import { capsExistingEntries, capsExistingNames } from './lib/caps'
import { loadTimer } from './lib/timer'
import { initLaunchActions } from './lib/launch'
import { initialRoute } from './lib/ui'
import './styles.css'

async function boot() {
  await store.load()
  // One-time: give open calculated deadlines a preferred turn-in date.
  if (!store.meta.migrations?.includes('turnin-v1')) {
    for (const t of store.list('tasks')) {
      if (t.status !== 'done' && t.due && !t.target && (t.kind === 'deadline' || (t.kind === 'task' && !!t.rule))) store.save('tasks', { id: t.id, target: turnInDate(t.due), targetAuto: true })
    }
    store.updateMeta({ migrations: [...(store.meta.migrations || []), 'turnin-v1'] })
  }
  if (!store.meta.migrations?.includes('caps-v1')) {
    capsExistingEntries()
    store.updateMeta({ migrations: [...(store.meta.migrations || []), 'caps-v1'] })
  }
  if (!store.meta.migrations?.includes('caps-names-v1')) {
    capsExistingNames()
    store.updateMeta({ migrations: [...(store.meta.migrations || []), 'caps-names-v1'] })
  }
  if (store.meta.deviceName === 'This device') store.updateMeta({ deviceName: isNative() ? 'Phone' : 'Work PC' })
  await loadTimer()
  initialRoute()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  if (!isNative()) initLaunchActions()
  if (isNative()) {
    await initNativeNotifications()
    const { App: CapApp } = await import('@capacitor/app')
    void CapApp.addListener('backButton', ({ canGoBack }) => {
      const open = document.querySelectorAll('.backdrop')
      if (open.length) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      } else if (canGoBack && location.hash && location.hash !== '#/today') history.back()
      else void CapApp.minimizeApp()
    })
  } else {
    startReminderLoop()
    await initBackup()
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW failed', e))
      navigator.serviceWorker.addEventListener('message', (e) => {
        if (e.data?.type === 'navigate' && e.data.url) location.hash = e.data.url.replace(/^.*#/, '#')
      })
    }
  }
}

void boot()
