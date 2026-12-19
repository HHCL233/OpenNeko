import { reactive, ref } from 'vue'

const STORAGE_KEY = 'kn-ai-config'

export const DEFAULT_AI_CONFIG = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  reasoningEffort: '',
}

export const REASONING_EFFORT_OPTIONS = [
  { value: '', label: '默认（不发送）' },
  { value: 'none', label: '关闭思考（none）' },
  { value: 'minimal', label: '最低（minimal）' },
  { value: 'low', label: '低（low）' },
  { value: 'medium', label: '中（medium）' },
  { value: 'high', label: '高（high）' },
]

const REASONING_EFFORT_VALUES = new Set(REASONING_EFFORT_OPTIONS.map((item) => item.value))

function normalizeReasoningEffort(value) {
  const text = String(value ?? '')
    .trim()
    .toLowerCase()
  return REASONING_EFFORT_VALUES.has(text) ? text : ''
}

function loadConfig() {
  if (typeof window === 'undefined') return { ...DEFAULT_AI_CONFIG }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_AI_CONFIG }
    const parsed = JSON.parse(raw) || {}
    return {
      baseUrl: String(parsed.baseUrl || DEFAULT_AI_CONFIG.baseUrl),
      apiKey: String(parsed.apiKey || ''),
      model: String(parsed.model || DEFAULT_AI_CONFIG.model),
      reasoningEffort: normalizeReasoningEffort(parsed.reasoningEffort),
    }
  } catch (e) {
    return { ...DEFAULT_AI_CONFIG }
  }
}

/** AI 助手侧边栏是否打开。 */
export const aiPanelOpen = ref(false)

/** OpenAI 兼容接口配置，保存在浏览器 localStorage。 */
export const aiConfig = reactive(loadConfig())

export function saveAiConfig(next) {
  aiConfig.baseUrl = String(next?.baseUrl ?? '').trim() || DEFAULT_AI_CONFIG.baseUrl
  aiConfig.apiKey = String(next?.apiKey ?? '').trim()
  aiConfig.model = String(next?.model ?? '').trim() || DEFAULT_AI_CONFIG.model
  aiConfig.reasoningEffort = normalizeReasoningEffort(next?.reasoningEffort)
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...aiConfig }))
  } catch (e) {
    /* ignore */
  }
  return { ...aiConfig }
}

export function isAiConfigured() {
  return Boolean(aiConfig.baseUrl && aiConfig.model)
}
