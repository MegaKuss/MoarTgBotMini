/* Simple logger with optional Telegram notifier hook.
 * Intentionally tiny: good enough for a reference repo.
 */

export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'LOG'

let notifier: ((level: LogLevel, text: string) => Promise<void> | void) | null = null

export function setNotifier(fn: (level: LogLevel, text: string) => Promise<void> | void) {
  notifier = fn
}

async function emit(level: LogLevel, text: string) {
  const line = `[${level}] ${text}`
  if (level === 'ERROR') console.error(line)
  else if (level === 'WARN') console.warn(line)
  else console.log(line)
  try { if (notifier) await notifier(level, text) } catch {}
}

export const logger = {
  log: (t: string) => emit('LOG', t),
  info: (t: string) => emit('INFO', t),
  warn: (t: string) => emit('WARN', t),
  error: (t: string) => emit('ERROR', t),
}

export default logger
