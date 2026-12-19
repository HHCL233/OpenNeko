import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import xml from 'highlight.js/lib/languages/xml'
import { Marked } from 'marked'

;[
  ['javascript', javascript],
  ['json', json],
  ['xml', xml],
  ['bash', bash],
].forEach(([name, definition]) => {
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, definition)
})

const LANGUAGE_ALIASES = {
  js: 'javascript',
  jsx: 'javascript',
  ts: 'javascript',
  typescript: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsonc: 'json',
  html: 'xml',
  svg: 'xml',
  vue: 'xml',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
}

function normalizeLanguage(lang) {
  const lower = String(lang || '')
    .trim()
    .toLowerCase()
  if (!lower) return ''
  return LANGUAGE_ALIASES[lower] || lower
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    code({ text, lang }) {
      const language = normalizeLanguage(lang)
      let body = escapeHtml(text)
      let highlighted = false
      if (language && hljs.getLanguage(language)) {
        try {
          body = hljs.highlight(text, { language, ignoreIllegals: true }).value
          highlighted = true
        } catch (e) {
          highlighted = false
        }
      }
      const langClass = language ? ` language-${escapeHtml(language)}` : ''
      const codeClass = highlighted ? `hljs${langClass}` : langClass.trim()
      return `<pre class="kn-md-code"><code${codeClass ? ` class="${codeClass}"` : ''}>${body}</code></pre>\n`
    },
  },
})

let hookInstalled = false
function ensureSanitizeHook() {
  if (hookInstalled) return
  hookInstalled = true
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer')
    }
  })
}

/** 把 AI 回复的 Markdown 渲染为安全的 HTML 字符串（支持 GFM 表格/列表/代码块高亮）。 */
export function renderMarkdown(source) {
  ensureSanitizeHook()
  const text = String(source ?? '')
  if (!text.trim()) return ''
  let html = ''
  try {
    html = marked.parse(text)
  } catch (e) {
    html = escapeHtml(text).replace(/\n/g, '<br>')
  }
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target'],
    FORBID_TAGS: ['img', 'picture', 'video', 'audio', 'iframe', 'form', 'style'],
  })
}
