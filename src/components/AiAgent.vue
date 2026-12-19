<template>
  <aside class="kn-ai-panel">
    <div class="kn-ai-header">
      <div class="kn-ai-brand">
        <icon-robot />
        <span class="kn-ai-title">AI 助手</span>
        <span v-if="aiState.isRunning" class="kn-ai-running">运行中</span>
      </div>
      <div class="kn-ai-header-actions">
        <a-tooltip content="新对话" mini>
          <a-button
            type="text"
            size="mini"
            :disabled="aiState.isRunning || !aiState.messages.length"
            @click="handleClear"
          >
            <template #icon><icon-plus /></template>
          </a-button>
        </a-tooltip>
        <a-tooltip :content="showConfig ? '返回对话' : '接口设置'" mini>
          <a-button
            type="text"
            size="mini"
            :class="{ 'is-active': showConfig }"
            @click="toggleConfig"
          >
            <template #icon><icon-settings /></template>
          </a-button>
        </a-tooltip>
        <a-button type="text" size="mini" title="关闭" @click="handleClose">
          <template #icon><icon-close /></template>
        </a-button>
      </div>
    </div>

    <div v-if="showConfig" class="kn-ai-config">
      <div class="kn-ai-config-title">OpenAI 兼容接口</div>
      <div class="kn-ai-field">
        <label>Base URL</label>
        <a-input v-model="draft.baseUrl" placeholder="https://api.openai.com/v1" allow-clear />
      </div>
      <div class="kn-ai-field">
        <label>API Key</label>
        <a-input-password
          v-model="draft.apiKey"
          placeholder="sk-...（本地接口可留空）"
          allow-clear
        />
      </div>
      <div class="kn-ai-field">
        <label>模型</label>
        <a-input v-model="draft.model" placeholder="gpt-4o-mini" allow-clear />
      </div>
      <div class="kn-ai-field">
        <label>思考（reasoning_effort）</label>
        <a-select v-model="draft.reasoningEffort" placeholder="默认（不发送）">
          <a-option
            v-for="item in REASONING_EFFORT_OPTIONS"
            :key="item.value"
            :value="item.value"
          >
            {{ item.label }}
          </a-option>
        </a-select>
      </div>
      <div class="kn-ai-config-note">
        使用 /chat/completions 接口，支持 OpenAI 格式的工具调用；reasoning_effort
        不设置时不发送该参数。配置只保存在当前浏览器。
      </div>
      <div class="kn-ai-config-actions">
        <a-button type="primary" size="small" @click="saveConfig">保存配置</a-button>
        <a-button size="small" @click="showConfig = false">返回对话</a-button>
      </div>
    </div>

    <template v-else>
      <div ref="scrollRef" class="kn-ai-messages">
        <div v-if="!aiState.messages.length" class="kn-ai-empty">
          <div class="kn-ai-empty-icon"><icon-robot /></div>
          <div class="kn-ai-empty-title">让 AI 帮你拼积木</div>
          <div class="kn-ai-empty-desc">
            AI 会像人一样查看作品、拼接积木、调整角色，并能在沙箱里合成声音和图片。
          </div>
          <div class="kn-ai-samples">
            <div
              v-for="sample in samples"
              :key="sample"
              class="kn-ai-sample"
              @click="useSample(sample)"
            >
              {{ sample }}
            </div>
          </div>
        </div>

        <template v-for="message in aiState.messages" :key="message.id">
          <div v-if="message.role === 'user'" class="kn-ai-msg is-user">
            <div class="kn-ai-bubble">{{ message.content }}</div>
          </div>

          <div
            v-else-if="message.role === 'assistant' && message.content"
            class="kn-ai-msg is-assistant"
          >
            <div class="kn-ai-avatar"><icon-robot /></div>
            <div class="kn-ai-bubble kn-ai-markdown" v-html="renderMarkdown(message.content)"></div>
          </div>

          <details
            v-else-if="message.role === 'tool'"
            class="kn-ai-tool"
            :class="`is-${message.status}`"
          >
            <summary class="kn-ai-tool-summary">
              <span class="kn-ai-tool-status">
                <icon-loading v-if="message.status === 'running'" class="kn-ai-spin" />
                <icon-exclamation-circle v-else-if="message.status === 'error'" />
                <icon-check v-else />
              </span>
              <span class="kn-ai-tool-name">{{ message.name }}</span>
              <span class="kn-ai-tool-args">{{ message.argsText }}</span>
            </summary>
            <pre class="kn-ai-tool-result">{{ formatResult(message) }}</pre>
          </details>

          <div v-else-if="message.role === 'error'" class="kn-ai-msg is-error">
            <div class="kn-ai-bubble">
              <icon-exclamation-circle />
              <span>{{ message.content }}</span>
            </div>
          </div>

          <div v-else-if="message.role === 'system'" class="kn-ai-system">
            {{ message.content }}
          </div>
        </template>

        <div v-if="aiState.isRunning" class="kn-ai-thinking">
          <icon-loading class="kn-ai-spin" />
          <span>{{ aiState.statusText || '正在思考…' }}</span>
        </div>
      </div>

      <div class="kn-ai-composer">
        <a-textarea
          v-model="draftText"
          class="kn-ai-textarea"
          :auto-size="{ minRows: 2, maxRows: 6 }"
          placeholder="描述你想让 AI 做什么…（Enter 发送，Shift+Enter 换行）"
          :disabled="aiState.isRunning"
          @keydown="handleKeydown"
        />
        <div class="kn-ai-composer-footer">
          <span class="kn-ai-tip">AI 编辑期间会锁定当前角色/函数的积木</span>
          <a-button
            v-if="aiState.isRunning"
            type="primary"
            status="danger"
            size="small"
            @click="handleStop"
          >
            <template #icon><icon-record-stop /></template>
            停止
          </a-button>
          <a-button v-else type="primary" size="small" :disabled="!canSend" @click="handleSend">
            <template #icon><icon-send /></template>
            发送
          </a-button>
        </div>
      </div>
    </template>
  </aside>
</template>

<script setup>
import { Message } from '@arco-design/web-vue'
import {
  IconCheck,
  IconClose,
  IconExclamationCircle,
  IconLoading,
  IconPlus,
  IconRecordStop,
  IconRobot,
  IconSend,
  IconSettings,
} from '@arco-design/web-vue/es/icon'
import { computed, nextTick, reactive, ref, watch } from 'vue'

import { aiState, clearConversation, sendMessage, stopAgent } from '../ai/agent'
import { renderMarkdown } from '../ai/markdown'
import {
  aiConfig,
  aiPanelOpen,
  isAiConfigured,
  REASONING_EFFORT_OPTIONS,
  saveAiConfig,
} from '../store/ai'

const samples = [
  '给「编程猫」做一个按下方向键移动的脚本',
  '让角色一直跟着鼠标走',
  '合成一段提示音并加到声音列表',
]

const showConfig = ref(false)
const draftText = ref('')
const scrollRef = ref()
const draft = reactive({
  baseUrl: aiConfig.baseUrl,
  apiKey: aiConfig.apiKey,
  model: aiConfig.model,
  reasoningEffort: aiConfig.reasoningEffort,
})

const canSend = computed(() => Boolean(draftText.value.trim()) && !aiState.isRunning)

function syncDraft() {
  draft.baseUrl = aiConfig.baseUrl
  draft.apiKey = aiConfig.apiKey
  draft.model = aiConfig.model
  draft.reasoningEffort = aiConfig.reasoningEffort
}

function toggleConfig() {
  if (!showConfig.value) syncDraft()
  showConfig.value = !showConfig.value
}

function saveConfig() {
  saveAiConfig(draft)
  Message.success('已保存 AI 接口配置')
  showConfig.value = false
}

function useSample(sample) {
  draftText.value = sample
}

function handleClear() {
  clearConversation()
  Message.success('已开始新对话')
}

function handleStop() {
  stopAgent()
}

function handleClose() {
  if (aiState.isRunning) stopAgent()
  aiPanelOpen.value = false
}

function handleSend() {
  if (!canSend.value) return
  if (!isAiConfigured()) {
    syncDraft()
    showConfig.value = true
    Message.warning('请先配置 AI 接口（Base URL 与模型）')
    return
  }
  const text = draftText.value.trim()
  draftText.value = ''
  sendMessage(text).catch((error) => {
    Message.error((error && error.message) || '发送失败')
  })
}

function handleKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  handleSend()
}

function formatResult(message) {
  if (message.status === 'running') return '执行中…'
  if (!message.result) return message.content || ''
  let text
  try {
    text = JSON.stringify(message.result, null, 2)
  } catch (e) {
    text = String(message.result)
  }
  if (text.length > 4000) text = `${text.slice(0, 4000)}\n…（已截断）`
  return text
}

function scrollToBottom() {
  nextTick(() => {
    const el = scrollRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

watch(
  () => {
    const last = aiState.messages[aiState.messages.length - 1]
    return `${aiState.messages.length}:${aiState.isRunning}:${aiState.statusText}:${
      last?.id || ''
    }:${last?.status || ''}:${last?.content || ''}`
  },
  scrollToBottom,
  { flush: 'post' }
)
</script>

<style lang="less">
.kn-ai-panel {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;

  width: 360px;
  min-width: 300px;
  max-width: 42%;
  height: 100%;

  background: var(--color-bg-2);
  border-left: 1px solid var(--color-border-2);
}

.kn-ai-header {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;

  height: 44px;
  padding: 0 8px 0 14px;

  border-bottom: 1px solid var(--color-border-2);
}

.kn-ai-brand {
  display: flex;
  gap: 8px;
  align-items: center;

  font-size: 14px;
  color: rgb(var(--primary-6));

  .kn-ai-title {
    font-weight: 600;
    color: var(--color-text-1);
  }
}

.kn-ai-running {
  padding: 1px 7px;

  font-size: 11px;
  font-weight: 500;
  color: rgb(var(--primary-6));

  background: rgba(var(--primary-6), 0.12);
  border-radius: 999px;
}

.kn-ai-header-actions {
  display: flex;
  gap: 2px;
  align-items: center;

  .is-active {
    color: rgb(var(--primary-6));
    background: var(--color-fill-2);
  }
}

.kn-ai-config {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;

  padding: 16px;
  overflow-y: auto;
}

.kn-ai-config-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-1);
}

.kn-ai-field {
  display: flex;
  flex-direction: column;
  gap: 6px;

  label {
    font-size: 12px;
    color: var(--color-text-3);
  }
}

.kn-ai-config-note {
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-text-4);
}

.kn-ai-config-actions {
  display: flex;
  gap: 8px;
  margin-top: 2px;
}

.kn-ai-messages {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;

  min-height: 0;
  padding: 12px;
  overflow-y: auto;
}

.kn-ai-empty {
  display: flex;
  flex-direction: column;
  align-items: center;

  padding: 28px 10px 8px;
  color: var(--color-text-3);
  text-align: center;
}

.kn-ai-empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;

  width: 46px;
  height: 46px;

  font-size: 24px;
  color: rgb(var(--primary-6));

  background: rgba(var(--primary-6), 0.1);
  border-radius: 50%;
}

.kn-ai-empty-title {
  margin-top: 12px;
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-1);
}

.kn-ai-empty-desc {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-text-3);
}

.kn-ai-samples {
  display: flex;
  flex-direction: column;
  gap: 8px;

  width: 100%;
  margin-top: 16px;
}

.kn-ai-sample {
  padding: 8px 12px;

  font-size: 12px;
  color: var(--color-text-2);
  text-align: left;

  cursor: pointer;
  background: var(--color-fill-1);
  border: 1px solid var(--color-border-2);
  border-radius: var(--border-radius-medium);
  transition:
    color 0.15s,
    border-color 0.15s,
    background-color 0.15s;

  &:hover {
    color: rgb(var(--primary-6));
    border-color: rgb(var(--primary-4));
    background: rgba(var(--primary-6), 0.06);
  }
}

.kn-ai-msg {
  display: flex;
  gap: 8px;
  max-width: 100%;

  &.is-user {
    justify-content: flex-end;
  }

  &.is-assistant {
    align-items: flex-start;
  }

  &.is-error {
    .kn-ai-bubble {
      display: flex;
      gap: 6px;
      align-items: flex-start;

      color: rgb(var(--danger-6));

      background: rgba(var(--danger-6), 0.08);
      border: 1px solid rgba(var(--danger-6), 0.24);
    }
  }
}

.kn-ai-bubble {
  padding: 8px 11px;

  font-size: 13px;
  line-height: 1.6;
  color: var(--color-text-1);
  white-space: pre-wrap;
  overflow-wrap: anywhere;

  background: var(--color-fill-2);
  border-radius: var(--border-radius-medium);
}

.kn-ai-msg.is-user .kn-ai-bubble {
  color: var(--color-white);
  background: rgb(var(--primary-6));
}

.kn-ai-markdown {
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;

  > :first-child {
    margin-top: 0;
  }

  > :last-child {
    margin-bottom: 0;
  }

  p {
    margin: 0 0 8px;
    line-height: 1.65;
  }

  h1,
  h2,
  h3,
  h4,
  h5,
  h6 {
    margin: 10px 0 6px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--color-text-1);
  }

  h1 {
    font-size: 16px;
  }

  h2 {
    font-size: 15px;
  }

  h3 {
    font-size: 14px;
  }

  h4,
  h5,
  h6 {
    font-size: 13px;
  }

  ul,
  ol {
    margin: 4px 0 8px;
    padding-left: 20px;
  }

  li {
    margin: 2px 0;
    line-height: 1.6;
  }

  li > ul,
  li > ol {
    margin: 2px 0;
  }

  a {
    color: rgb(var(--primary-6));
    text-decoration: underline;
    text-underline-offset: 2px;
    word-break: break-all;
  }

  strong {
    font-weight: 600;
  }

  del {
    color: var(--color-text-3);
  }

  hr {
    margin: 10px 0;
    border: none;
    border-top: 1px solid var(--color-border-2);
  }

  blockquote {
    margin: 6px 0;
    padding: 4px 10px;

    color: var(--color-text-2);

    background: var(--color-fill-1);
    border-left: 3px solid rgb(var(--primary-4));
    border-radius: 0 var(--border-radius-small) var(--border-radius-small) 0;
  }

  code {
    font-family: JetBrainsMono, ui-monospace, monospace;
  }

  :not(pre) > code {
    padding: 1px 5px;

    font-size: 12px;
    color: rgb(var(--primary-6));

    background: rgba(var(--primary-6), 0.08);
    border-radius: 4px;
  }

  pre.kn-md-code {
    margin: 8px 0;
    padding: 9px 11px;
    overflow-x: auto;

    background: var(--color-fill-1);
    border: 1px solid var(--color-border-2);
    border-radius: var(--border-radius-medium);
  }

  pre.kn-md-code code {
    display: block;

    padding: 0;

    font-size: 12px;
    line-height: 1.55;
    color: var(--color-text-1);
    white-space: pre;

    background: transparent;
  }

  pre.kn-md-code code.hljs {
    padding: 0;
    color: inherit;
    background: transparent;
  }

  .hljs-comment,
  .hljs-quote {
    font-style: italic;
    color: var(--color-text-4);
  }

  .hljs-keyword,
  .hljs-selector-tag,
  .hljs-literal,
  .hljs-section,
  .hljs-doctag,
  .hljs-name {
    color: rgb(var(--primary-6));
  }

  .hljs-string,
  .hljs-regexp,
  .hljs-addition,
  .hljs-attribute,
  .hljs-meta .hljs-string {
    color: rgb(var(--success-6));
  }

  .hljs-number,
  .hljs-symbol,
  .hljs-bullet,
  .hljs-link {
    color: rgb(var(--warning-6));
  }

  .hljs-title,
  .hljs-variable,
  .hljs-template-variable,
  .hljs-attr,
  .hljs-property {
    color: rgb(var(--primary-5));
  }

  .hljs-built_in,
  .hljs-type,
  .hljs-class .hljs-title {
    color: rgb(var(--danger-6));
  }

  table {
    display: block;

    max-width: 100%;
    margin: 8px 0;
    overflow-x: auto;

    font-size: 12px;
    border-collapse: collapse;
  }

  th,
  td {
    padding: 5px 8px;
    text-align: left;
    vertical-align: top;
    border: 1px solid var(--color-border-2);
  }

  th {
    font-weight: 600;
    background: var(--color-fill-1);
  }

  tr:nth-child(even) td {
    background: rgba(127, 127, 127, 0.05);
  }
}

.kn-ai-avatar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;

  width: 24px;
  height: 24px;
  margin-top: 1px;

  font-size: 14px;
  color: rgb(var(--primary-6));

  background: rgba(var(--primary-6), 0.1);
  border-radius: 50%;
}

.kn-ai-tool {
  font-size: 12px;

  color: var(--color-text-2);

  background: var(--color-fill-1);
  border: 1px solid var(--color-border-2);
  border-radius: var(--border-radius-medium);

  &.is-error {
    border-color: rgba(var(--danger-6), 0.35);

    .kn-ai-tool-status {
      color: rgb(var(--danger-6));
    }
  }

  &[open] .kn-ai-tool-result {
    display: block;
  }
}

.kn-ai-tool-summary {
  display: flex;
  gap: 6px;
  align-items: center;

  padding: 6px 9px;

  cursor: pointer;
  list-style: none;

  &::-webkit-details-marker {
    display: none;
  }
}

.kn-ai-tool-status {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;

  color: rgb(var(--success-6));
}

.kn-ai-tool-name {
  flex: 0 0 auto;

  font-family: JetBrainsMono, ui-monospace, monospace;
  font-weight: 600;
  color: var(--color-text-1);
}

.kn-ai-tool-args {
  overflow: hidden;
  flex: 1;

  color: var(--color-text-3);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.kn-ai-tool-result {
  display: none;

  max-height: 240px;
  margin: 0;
  padding: 8px 10px;
  overflow: auto;

  font-family: JetBrainsMono, ui-monospace, monospace;
  font-size: 11px;
  line-height: 1.5;
  color: var(--color-text-2);
  white-space: pre-wrap;
  overflow-wrap: anywhere;

  background: var(--color-bg-1);
  border-top: 1px solid var(--color-border-2);
}

.kn-ai-system {
  align-self: center;

  padding: 2px 10px;

  font-size: 11px;
  color: var(--color-text-4);

  background: var(--color-fill-2);
  border-radius: 999px;
}

.kn-ai-thinking {
  display: flex;
  gap: 6px;
  align-items: center;

  padding-left: 32px;

  font-size: 12px;
  color: var(--color-text-3);
}

.kn-ai-spin {
  animation: kn-ai-spin 0.9s linear infinite;
}

@keyframes kn-ai-spin {
  to {
    transform: rotate(360deg);
  }
}

.kn-ai-composer {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 8px;

  padding: 10px 12px 12px;

  border-top: 1px solid var(--color-border-2);
}

.kn-ai-textarea {
  resize: none;
}

.kn-ai-composer-footer {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.kn-ai-tip {
  font-size: 11px;
  line-height: 1.4;
  color: var(--color-text-4);
}
</style>
