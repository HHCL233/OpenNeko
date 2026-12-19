function normalizeEndpoint(baseUrl) {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '')
  if (!base) throw new Error('未配置 API 地址')
  if (/\/chat\/completions$/.test(base)) return base
  return `${base}/chat/completions`
}

function contentToText(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part.text === 'string') return part.text
        return ''
      })
      .join('')
  }
  if (content === null || content === undefined) return ''
  return String(content)
}

/**
 * 调用 OpenAI 格式的 Chat Completions 接口（非流式），返回助手消息。
 */
export async function requestChatCompletion({ messages, tools, signal, config }) {
  const endpoint = normalizeEndpoint(config.baseUrl)
  const headers = { 'Content-Type': 'application/json' }
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`
  const body = {
    model: config.model,
    messages,
    ...(tools && tools.length ? { tools, tool_choice: 'auto' } : {}),
  }
  const reasoningEffort = String(config.reasoningEffort || '').trim()
  if (reasoningEffort) body.reasoning_effort = reasoningEffort
  let response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    })
  } catch (e) {
    if (e && e.name === 'AbortError') throw e
    throw new Error(`请求失败：${(e && e.message) || e}`)
  }
  const text = await response.text()
  if (!response.ok) {
    let detail = text
    try {
      const parsed = JSON.parse(text)
      detail = parsed?.error?.message || parsed?.message || text
    } catch (e) {
      /* ignore */
    }
    throw new Error(`API 错误（${response.status}）：${String(detail || '').slice(0, 600)}`)
  }
  let data
  try {
    data = JSON.parse(text)
  } catch (e) {
    throw new Error('API 返回的不是有效 JSON')
  }
  const message = data?.choices?.[0]?.message
  if (!message) {
    const detail = data?.error?.message || data?.message || '没有返回消息内容'
    throw new Error(`API 响应异常：${detail}`)
  }
  const toolCalls = (message.tool_calls || [])
    .filter((call) => call && call.function)
    .map((call) => ({
      id: call.id || `call_${Math.random().toString(36).slice(2, 10)}`,
      type: 'function',
      function: {
        name: call.function.name || '',
        arguments:
          typeof call.function.arguments === 'string'
            ? call.function.arguments
            : JSON.stringify(call.function.arguments || {}),
      },
    }))
  return { content: contentToText(message.content), toolCalls }
}
