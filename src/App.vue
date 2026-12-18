<template>
  <a-layout class="kn-app">
    <ProjectHeader />
    <a-layout class="kn-body">
      <div class="kn-left" :style="{ width: leftWidth + 'px' }">
        <StagePanel />
        <SpritePanel />
      </div>
      <div
        class="kn-splitter"
        :class="{ active: resizing }"
        @pointerdown="startResize"
      ></div>
      <a-layout-content class="editor-content">
        <Workspace />
        <Search />
        <Toolbox />
        <Zoombox />
        <Trashcan />
      </a-layout-content>
      <Transition name="codespace-panel">
        <Codespace v-show="store.hasLayoutSider" />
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

import * as Blockly from 'blockly'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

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
const resizing = ref(false)
let dragStartX = 0
let dragStartWidth = 0
let resizeFrame = 0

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
    store.$state,
    (state) => {
      if (state.hasLayoutSider !== usedLayoutSider) {
        usedLayoutSider = state.hasLayoutSider
        resizeWorkspace()
      }
    },
    { deep: true }
  )
  resizeWorkspace()
})

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', handleResizeMove)
  window.removeEventListener('pointerup', stopResize)
  if (resizeFrame) cancelAnimationFrame(resizeFrame)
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
