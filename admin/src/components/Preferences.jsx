import { Moon, Sun } from 'lucide-react'
import { setPreferences, usePreferences } from '../data/preferences.js'

export function Preferences() {
  const { language, theme, t } = usePreferences()
  const dark = theme === 'dark'
  const Icon = dark ? Sun : Moon
  const toggleLabel = t(dark ? 'Yorug‘ rejim' : 'Tungi rejim')
  return <div className="preferences">
    <select className="select select-sm" aria-label={t('Til')} value={language}
      onChange={(event) => setPreferences({ language: event.target.value })}>
      <option value="uz" lang="uz">O‘zbekcha</option>
      <option value="en" lang="en">English</option>
      <option value="ru" lang="ru">Русский</option>
    </select>
    <button type="button" className="btn btn-ghost btn-sm btn-square" title={toggleLabel}
      aria-label={toggleLabel} onClick={() => setPreferences({ theme: dark ? 'light' : 'dark' })}>
      <Icon size={18} aria-hidden="true" />
    </button>
  </div>
}
