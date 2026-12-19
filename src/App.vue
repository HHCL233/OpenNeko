<template>
  <a-layout class="kn-app">
    <ProjectHeader />
    <a-layout class="kn-body" :class="{ 'ai-locked': store.aiLock.active }">
      <div class="kn-left" :style="{ width: leftWidth + 'px' }">
        <StagePanel />
        <SpritePanel />
      </div>
      <div
        class="kn-splitter"
        :class="{ active: resizing }"
        @pointerdown="startResize"
      ></div>
      <a-layout-content ref="editorContentRef" class="editor-content">
        <Workspace />
        <Search />
        <Toolbox />
        <Zoombox />
        <Trashcan />
        <Transition name="ai-lock">
          <div
            v-if="store.aiLock.active"
            ref="lockOverlayRef"
            class="kn-ai-lock-overlay"
            tabindex="-1"
            @keydown.stop.prevent
          >
            <div class="kn-ai-lock-pill">
              <icon-lock />
              <span>{{ store.aiLock.label || 'AI 正在编辑，暂时无法手动编辑' }}</span>
            </div>
          </div>
        </Transition>
      </a-layout-content>
      <Transition name="codespace-panel">
        <Codespace v-show="store.hasLayoutSider" />
      </Transition>
      <Transition name="codespace-panel">
        <AiAgent v-if="aiPanelOpen" />
      </Transition>
    </a-layout>
  </a-layout>
  <Screenshot />
  <Dialog />
  <FunctionEditor />
</template>

<script setup>
import './assets/categories'
import './assets/kitten-icons'
import './theme/codemao.theme'
import './theme/codemao.renderer'
import './theme/pop.less'

import { IconLock } from '@arco-design/web-vue/es/icon'
import * as Blockly from 'blockly'
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import AiAgent from './components/AiAgent.vue'
import Codespace from './components/Codespace.vue'
import Dialog from './components/Dialog.vue'
import FunctionEditor from './components/FunctionEditor.vue'
import ProjectHeader from './components/ProjectHeader.vue'
import Screenshot from './components/Screenshot.vue'
import Search from './components/Search.vue'
import SpritePanel from './components/SpritePanel.vue'
import StagePanel from './components/StagePanel.vue'
import Toolbox from './components/Toolbox.vue'
import Trashcan from './components/Trashcan.vue'
import Workspace from './components/Workspace.vue'
import Zoombox from './components/Zoombox.vue'
import { aiPanelOpen } from './store/ai'
import { useStore } from './store/store'

let usedLayoutSider = void 0
const store = useStore()

const LEFT_MIN = 240
const LEFT_MAX = 760
const LEFT_RESERVED = 360
const LEFT_WIDTH_KEY = 'kn-left-width'

function clampLeftWidth(width) {
  const max = Math.min(LEFT_MAX, Math.max(LEFT_MIN, window.innerWidth - LEFT_RESERVED))
  return Math.round(Math.min(Math.max(width, LEFT_MIN), max))
}

function initialLeftWidth() {
  const saved = Number(window.localStorage.getItem(LEFT_WIDTH_KEY))
  if (saved) return clampLeftWidth(saved)
  return clampLeftWidth(Math.min(380, Math.max(280, window.innerWidth * 0.24)))
}

const leftWidth = ref(initialLeftWidth())
const lockOverlayRef = ref(null)
const editorContentRef = ref(null)
const resizing = ref(false)
let dragStartX = 0
let dragStartWidth = 0
let resizeFrame = 0
let editorResizeObserver = null

function scheduleWorkspaceResize() {
  if (resizeFrame) return
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0
    if (store.workspaceSvg) Blockly.svgResize(store.workspaceSvg)
  })
}

function handleResizeMove(event) {
  leftWidth.value = clampLeftWidth(dragStartWidth + event.clientX - dragStartX)
  scheduleWorkspaceResize()
}

function stopResize() {
  if (!resizing.value) return
  resizing.value = false
  window.removeEventListener('pointermove', handleResizeMove)
  window.removeEventListener('pointerup', stopResize)
  window.localStorage.setItem(LEFT_WIDTH_KEY, String(leftWidth.value))
  if (store.workspaceSvg) Blockly.svgResize(store.workspaceSvg)
}

function startResize(event) {
  if (event.button !== 0) return
  event.preventDefault()
  resizing.value = true
  dragStartX = event.clientX
  dragStartWidth = leftWidth.value
  window.addEventListener('pointermove', handleResizeMove)
  window.addEventListener('pointerup', stopResize)
}

function resizeWorkspace() {
  for (let i = 0; i < 5; i++) {
    setTimeout(() => {
      if (store.workspaceSvg) Blockly.svgResize(store.workspaceSvg)
    }, 100 * i)
  }
}

onMounted(() => {
  watch(
    () => store.aiLock.active,
    (active) => {
      if (!active) return
      nextTick(() => {
        if (lockOverlayRef.value) lockOverlayRef.value.focus()
      })
    }
  )
  watch(
    store.$state,
    (state) => {
      if (state.hasLayoutSider !== usedLayoutSider) {
        usedLayoutSider = state.hasLayoutSider
        resizeWorkspace()
      }
    },
    { deep: true }
  )
  // AI 侧边栏开关会改变编辑区宽度，需同步 Blockly 工作区与舞台尺寸
  watch(aiPanelOpen, () => {
    resizeWorkspace()
  })
  const editorEl =
    editorContentRef.value && (editorContentRef.value.$el || editorContentRef.value)
  if (
    typeof ResizeObserver !== 'undefined' &&
    editorEl &&
    editorEl instanceof Element
  ) {
    editorResizeObserver = new ResizeObserver(() => {
      scheduleWorkspaceResize()
    })
    editorResizeObserver.observe(editorEl)
  }
  resizeWorkspace()
})

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', handleResizeMove)
  window.removeEventListener('pointerup', stopResize)
  if (resizeFrame) cancelAnimationFrame(resizeFrame)
  if (editorResizeObserver) editorResizeObserver.disconnect()
  editorResizeObserver = null
})
</script>

<style>
html,
body,
#app {
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;

  background: var(--color-bg-1);
  border: 0;
}

::selection {
  background: #1ba2e333;
}

body::-webkit-scrollbar {
  display: none;
}

.kn-app {
  width: 100%;
  height: 100%;
}

.kn-body {
  display: flex;
  flex: 1;
  flex-direction: row;
  min-height: 0;
  overflow: hidden;
}

.kn-left {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;

  width: clamp(280px, 24vw, 380px);
  min-width: 0;
  min-height: 0;

  background: var(--color-bg-2);
  border-right: 1px solid var(--color-border-2);
}

.kn-splitter {
  z-index: 10;
  flex: 0 0 6px;

  width: 6px;

  cursor: col-resize;

  background: var(--color-bg-2);
  transition: background-color 0.15s;

  &:hover,
  &.active {
    background: rgb(var(--primary-5));
  }
}

.editor-content {
  position: relative;

  overflow: hidden;
  flex: 1;

  min-width: 0;
}

.kn-body.ai-locked {
  .kn-left,
  .kn-splitter {
    pointer-events: none;
    user-select: none;
  }
}

.kn-ai-lock-overlay {
  position: absolute;
  inset: 0;
  z-index: 80;

  cursor: not-allowed;
  outline: none;
  background: rgba(var(--primary-6), 0.04);
}

.kn-ai-lock-pill {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);

  display: flex;
  gap: 8px;
  align-items: center;

  padding: 8px 14px;

  font-size: 13px;
  color: var(--color-text-1);
  white-space: nowrap;

  background: var(--color-bg-popup);
  border: 1px solid rgb(var(--primary-4));
  border-radius: 999px;
  box-shadow: 0 4px 16px rgb(0 0 0 / 12%);

  pointer-events: none;
}

.ai-lock-enter-active,
.ai-lock-leave-active {
  transition: opacity 0.15s ease;
}

.ai-lock-enter-from,
.ai-lock-leave-to {
  opacity: 0;
}

.codespace-panel-enter-active,
.codespace-panel-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.codespace-panel-enter-from,
.codespace-panel-leave-to {
  opacity: 0;
  transform: translateX(24px);
}
</style>
