'use client'

import { useSyncExternalStore } from 'react'
import { currentTheme, onThemeChange, type Theme } from '@/lib/theme'

/** The theme on screen; 'light' while the server renders. */
export const useTheme = (): Theme => useSyncExternalStore(onThemeChange, currentTheme, () => 'light')
