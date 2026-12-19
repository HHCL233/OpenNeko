const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

/**
 * 生成与 KittenN 一致的 20 位随机 id。
 */
export function uid(length = 20) {
  let out = ''
  const cryptoObj = typeof crypto !== 'undefined' ? crypto : null
  if (cryptoObj && cryptoObj.getRandomValues) {
    const buf = new Uint8Array(length)
    cryptoObj.getRandomValues(buf)
    for (let i = 0; i < length; i++) out += CHARS[buf[i] % CHARS.length]
    return out
  }
  for (let i = 0; i < length; i++) out += CHARS[Math.floor(Math.random() * CHARS.length)]
  return out
}

export function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  const hex = (n) => n.toString(16).padStart(2, '0')
  const b = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b)
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256)
  return (
    Array.from(b.slice(0, 4), hex).join('') +
    '-' +
    Array.from(b.slice(4, 6), hex).join('') +
    '-' +
    Array.from(b.slice(6, 8), hex).join('') +
    '-' +
    Array.from(b.slice(8, 10), hex).join('') +
    '-' +
    Array.from(b.slice(10, 16), hex).join('')
  )
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function deepClone(value) {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value)
    } catch (e) {
      // Vue reactive Proxy 不能被 structuredClone，退回 JSON 克隆
    }
  }
  return JSON.parse(JSON.stringify(value))
}
