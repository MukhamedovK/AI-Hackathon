import { useSyncExternalStore } from 'react'
import { translations } from './translations.js'

const storageKey = 'marketwatch-admin-preferences'
const languages = ['uz', 'en', 'ru']
const themes = ['light', 'dark']
const listeners = new Set()

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    return {
      language: languages.includes(saved?.language) ? saved.language : 'uz',
      theme: themes.includes(saved?.theme) ? saved.theme : 'light',
    }
  } catch {
    return { language: 'uz', theme: 'light' }
  }
}

let preferences = readPreferences()
function apply() {
  if (typeof document === 'undefined') return
  document.documentElement.lang = preferences.language
  document.documentElement.dataset.theme = preferences.theme
}
apply()

export function setPreferences(update) {
  preferences = { ...preferences, ...update }
  apply()
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences))
  } catch {
    // Changes still apply in the current tab when storage is unavailable.
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const getSnapshot = () => preferences

function format(language, message, values) {
  const template = translations.get(message)?.[language] ?? message
  return template.replace(/\{(\d+)\}/g, (_, index) => String(values[index] ?? ''))
}

export function translate(message, ...values) {
  return typeof message === 'string' ? format(preferences.language, message, values) : message
}

export function usePreferences() {
  const state = useSyncExternalStore(subscribe, getSnapshot)
  return { ...state, t: (message, ...values) => typeof message === 'string' ? format(state.language, message, values) : message }
}
