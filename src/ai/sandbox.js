const MAX_ASSET_BYTES = 4 * 1024 * 1024

const WORKER_SOURCE = `
(function () {
  var post = self.postMessage.bind(self)

  try { Object.defineProperty(self, 'fetch', { value: undefined, configurable: true }) } catch (e) {}
  try { Object.defineProperty(self, 'XMLHttpRequest', { value: undefined, configurable: true }) } catch (e) {}
  try { Object.defineProperty(self, 'WebSocket', { value: undefined, configurable: true }) } catch (e) {}
  try { Object.defineProperty(self, 'EventSource', { value: undefined, configurable: true }) } catch (e) {}
  try { Object.defineProperty(self, 'importScripts', { value: undefined, configurable: true }) } catch (e) {}

  var logs = []
  function fmtLog(value) {
    if (typeof value === 'string') return value
    if (typeof value === 'undefined') return 'undefined'
    try { return JSON.stringify(value) } catch (e) { return String(value) }
  }
  var safeConsole = {
    log: function () { logs.push(Array.prototype.map.call(arguments, fmtLog).join(' ')) },
    info: function () { logs.push(Array.prototype.map.call(arguments, fmtLog).join(' ')) },
    warn: function () { logs.push('[warn] ' + Array.prototype.map.call(arguments, fmtLog).join(' ')) },
    error: function () { logs.push('[error] ' + Array.prototype.map.call(arguments, fmtLog).join(' ')) }
  }

  function bytesToBase64(bytes) {
    var binary = ''
    var chunk = 0x8000
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
    }
    return btoa(binary)
  }

  function base64ToBytes(text) {
    var binary = atob(text)
    var bytes = new Uint8Array(binary.length)
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
  }

  function encodeWav(input, sampleRate) {
    sampleRate = Number(sampleRate) || 22050
    var channels
    if (Array.isArray(input) && input.length && (Array.isArray(input[0]) || ArrayBuffer.isView(input[0]))) {
      channels = input.map(function (channel) { return channel })
    } else {
      channels = [input || []]
    }
    var length = channels[0].length
    var numChannels = channels.length
    var bytesPerSample = 2
    var dataSize = length * numChannels * bytesPerSample
    var buffer = new ArrayBuffer(44 + dataSize)
    var view = new DataView(buffer)
    function writeString(offset, text) {
      for (var i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
    }
    writeString(0, 'RIFF')
    view.setUint32(4, 36 + dataSize, true)
    writeString(8, 'WAVE')
    writeString(12, 'fmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, numChannels, true)
    view.setUint32(24, sampleRate, true)
    view.setUint32(28, sampleRate * numChannels * bytesPerSample, true)
    view.setUint16(32, numChannels * bytesPerSample, true)
    view.setUint16(34, 16, true)
    writeString(36, 'data')
    view.setUint32(40, dataSize, true)
    var offset = 44
    for (var i = 0; i < length; i++) {
      for (var c = 0; c < numChannels; c++) {
        var sample = Number(channels[c][i]) || 0
        if (sample > 1) sample = 1
        if (sample < -1) sample = -1
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
        offset += 2
      }
    }
    return new Uint8Array(buffer)
  }

  function createCanvas(width, height) {
    if (typeof OffscreenCanvas === 'undefined') {
      throw new Error('当前浏览器不支持 OffscreenCanvas，可改为生成 SVG 文本（mime: image/svg+xml）')
    }
    return new OffscreenCanvas(Number(width) || 64, Number(height) || 64)
  }

  async function canvasToPng(canvas) {
    if (!canvas || typeof canvas.convertToBlob !== 'function') {
      throw new Error('OffscreenCanvas 不支持 convertToBlob')
    }
    var blob = await canvas.convertToBlob({ type: 'image/png' })
    return new Uint8Array(await blob.arrayBuffer())
  }

  async function toBytes(data) {
    if (data instanceof Uint8Array) return data
    if (data instanceof ArrayBuffer) return new Uint8Array(data)
    if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    if (typeof Blob !== 'undefined' && data instanceof Blob) return new Uint8Array(await data.arrayBuffer())
    if (typeof data === 'string') {
      if (data.indexOf('data:') === 0) {
        var comma = data.indexOf(',')
        var meta = data.slice(5, comma)
        var raw = data.slice(comma + 1)
        return meta.indexOf('base64') >= 0 ? base64ToBytes(raw) : new TextEncoder().encode(decodeURIComponent(raw))
      }
      return new TextEncoder().encode(data)
    }
    if (Array.isArray(data)) return new Uint8Array(data)
    throw new Error('无法识别的素材数据类型，请使用 Uint8Array / ArrayBuffer / Blob / 字符串')
  }

  function guessMime(name) {
    var lower = String(name || '').toLowerCase()
    if (/\\.wav$/.test(lower)) return 'audio/wav'
    if (/\\.mp3$/.test(lower)) return 'audio/mpeg'
    if (/\\.ogg$/.test(lower)) return 'audio/ogg'
    if (/\\.png$/.test(lower)) return 'image/png'
    if (/\\.svg$/.test(lower)) return 'image/svg+xml'
    if (/\\.jpe?g$/.test(lower)) return 'image/jpeg'
    if (/\\.webp$/.test(lower)) return 'image/webp'
    return 'application/octet-stream'
  }

  function sanitizeValue(value) {
    if (value === undefined) return null
    if (value && typeof value === 'object') {
      try {
        var copy = Array.isArray(value) ? value.slice() : Object.assign({}, value)
        if (!Array.isArray(copy)) delete copy.assets
        JSON.stringify(copy)
        return copy
      } catch (e) {
        return String(value)
      }
    }
    return value
  }

  var AsyncFunction = Object.getPrototypeOf(async function () {}).constructor

  self.onmessage = async function (event) {
    var payload = event.data || {}
    var pending = []
    function emit(name, mime, data) {
      pending.push({ name: String(name || 'asset'), mime: mime || '', data: data })
    }
    try {
      var fn = new AsyncFunction(
        'console',
        'encodeWav',
        'createCanvas',
        'canvasToPng',
        'emit',
        'toBase64',
        String(payload.code || '')
      )
      var result = await fn(safeConsole, encodeWav, createCanvas, canvasToPng, emit, bytesToBase64)
      if (result && Array.isArray(result.assets)) {
        result.assets.forEach(function (asset) { pending.push(asset || {}) })
      }
      var assets = []
      for (var i = 0; i < pending.length; i++) {
        var item = pending[i] || {}
        var bytes = await toBytes(item.data)
        if (bytes.length > ${MAX_ASSET_BYTES}) {
          throw new Error('素材 ' + (item.name || 'asset') + ' 超过 4MB 限制')
        }
        var mime = String(item.mime || '')
        if (!mime && typeof item.data === 'string' && item.data.indexOf('data:') === 0) {
          mime = item.data.slice(5, item.data.indexOf(';'))
        }
        if (!mime) mime = guessMime(item.name)
        assets.push({
          name: String(item.name || 'asset'),
          mime: mime,
          size: bytes.length,
          dataUrl: 'data:' + mime + ';base64,' + bytesToBase64(bytes)
        })
      }
      post({ type: 'done', value: sanitizeValue(result), logs: logs, assets: assets })
    } catch (error) {
      var message = error && error.stack ? String(error.stack) : String(error)
      post({ type: 'error', message: message, logs: logs })
    }
  }
})()
`

/**
 * 在独立 Web Worker 沙箱中运行 JavaScript（无 DOM、无网络）。
 * 返回 { ok, value, logs, assets, error }，assets 每项含 dataUrl。
 */
export function runSandbox(code, { timeoutMs = 20000 } = {}) {
  return new Promise((resolve) => {
    let worker = null
    let objectUrl = ''
    let finished = false
    const timer = setTimeout(() => {
      finish({ ok: false, error: `沙箱执行超时（${Math.round(timeoutMs / 1000)} 秒）`, logs: [] })
    }, timeoutMs)

    function finish(result) {
      if (finished) return
      finished = true
      clearTimeout(timer)
      if (worker) {
        worker.onmessage = null
        worker.onerror = null
        worker.terminate()
      }
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl)
        } catch (e) {
          /* ignore */
        }
      }
      resolve(result)
    }

    try {
      const blob = new Blob([WORKER_SOURCE], { type: 'text/javascript' })
      objectUrl = URL.createObjectURL(blob)
      worker = new Worker(objectUrl)
    } catch (e) {
      finish({ ok: false, error: `无法创建沙箱：${(e && e.message) || e}`, logs: [] })
      return
    }

    worker.onmessage = (event) => {
      const data = event.data || {}
      if (data.type === 'done') {
        finish({
          ok: true,
          value: data.value ?? null,
          logs: data.logs || [],
          assets: data.assets || [],
        })
      } else {
        finish({ ok: false, error: data.message || '沙箱执行失败', logs: data.logs || [] })
      }
    }
    worker.onerror = (event) => {
      finish({ ok: false, error: event.message || '沙箱运行出错', logs: [] })
    }
    worker.postMessage({ code: String(code ?? '') })
  })
}
