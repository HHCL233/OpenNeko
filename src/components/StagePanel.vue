<template>
  <div class="stage-panel">
    <div class="stage-title">
      <a-space>
        <span class="stage-name">{{ sceneName }}</span>
      </a-space>
      <a-space>
        <a-tooltip v-if="isOfficialPlayer" :content="officialPlayerSrc ? '停止播放' : '播放'">
          <a-button type="text" size="mini" @click="toggleOfficialPlayer">
            <template #icon>
              <icon-pause v-if="officialPlayerSrc" />
              <icon-play-arrow v-else />
            </template>
          </a-button>
        </a-tooltip>
        <a-tooltip :content="isLandscape ? '切换为竖屏' : '切换为横屏'">
          <a-button type="text" size="mini" @click="toggleOrientation">
            <template #icon><icon-swap /></template>
          </a-button>
        </a-tooltip>
        <a-tooltip content="全屏预览">
          <a-button type="text" size="mini" @click="handleFullscreen">
            <template #icon><icon-fullscreen /></template>
          </a-button>
        </a-tooltip>
      </a-space>
    </div>
    <div ref="wrapRef" class="stage-wrap">
      <canvas
        ref="canvasRef"
        @pointerdown="handlePointerDown"
        @pointermove="handlePointerMove"
        @pointerup="handlePointerUp"
        @pointercancel="handlePointerUp"
        @pointerleave="handlePointerLeave"
      ></canvas>
      <div v-if="officialPlayerSrc" class="official-player-overlay">
        <iframe
          ref="officialPlayerFrameRef"
          :src="officialPlayerSrc"
          title="官方播放器"
          allow="autoplay; fullscreen; clipboard-read; clipboard-write; encrypted-media; microphone; camera; midi; accelerometer; gyroscope; magnetometer; vr; picture-in-picture; bluetooth"
        ></iframe>
      </div>
    </div>
    <div class="stage-footer">
      <span class="stage-size">
        {{ orientationLabel }} · {{ project.stageSize.width }} × {{ project.stageSize.height }}
      </span>
    </div>
  </div>
</template>

<script setup>
import { IconFullscreen, IconPause, IconPlayArrow, IconSwap } from '@arco-design/web-vue/es/icon'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { exportProject } from '../kitten/model'
import { playerMode } from '../store/player'
import { useStore } from '../store/store'

const store = useStore()
const canvasRef = ref()
const wrapRef = ref()
const project = computed(() => store.project)

const isOfficialPlayer = computed(() => playerMode.value === 'official')
const officialPlayerSrc = ref('')
const officialPlayerFrameRef = ref()
let officialPlayerBlobUrl = ''
let officialPlayerTimer = 0

function stopOfficialPlayer() {
  if (officialPlayerTimer) {
    clearInterval(officialPlayerTimer)
    officialPlayerTimer = 0
  }
  if (!officialPlayerSrc.value && !officialPlayerBlobUrl) return
  officialPlayerSrc.value = ''
  if (officialPlayerBlobUrl) {
    URL.revokeObjectURL(officialPlayerBlobUrl)
    officialPlayerBlobUrl = ''
  }
}

/** 同源 iframe：等官方播放器加载完作品后自动点击它的开始按钮，实现一键播放。 */
function startOfficialPlayerAutoPlay() {
  if (officialPlayerTimer) clearInterval(officialPlayerTimer)
  let attempts = 0
  officialPlayerTimer = setInterval(() => {
    attempts += 1
    const frame = officialPlayerFrameRef.value
    const start = frame?.contentDocument?.querySelector('[class*="CoverMask_start"]')
    if (start) {
      start.click()
      clearInterval(officialPlayerTimer)
      officialPlayerTimer = 0
    } else if (attempts >= 150) {
      clearInterval(officialPlayerTimer)
      officialPlayerTimer = 0
    }
  }, 100)
}

function toggleOfficialPlayer() {
  if (officialPlayerSrc.value) {
    stopOfficialPlayer()
    return
  }
  store.saveCurrentWorkspace()
  const blob = new Blob([JSON.stringify(exportProject(store.project))], {
    type: 'application/json'
  })
  officialPlayerBlobUrl = URL.createObjectURL(blob)
  const params = new URLSearchParams({
    fileUrl: officialPlayerBlobUrl,
    toolType: 'KN',
    api_env: 'production'
  })
  officialPlayerSrc.value = `${import.meta.env.BASE_URL}player/official/index.html?${params.toString()}`
  startOfficialPlayerAutoPlay()
}

const display = ref({ width: 240, height: 384 })
const dpr = ref(1)

const imageCache = new Map()
function loadImage(url) {
  if (!url) return null
  if (imageCache.has(url)) return imageCache.get(url)
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = url
  imageCache.set(url, img)
  img.onload = () => render()
  return img
}

const sceneName = computed(() => {
  const scene = store.project.scenes.scenesDict[store.project.scenes.currentSceneId]
  return scene ? scene.screenName || scene.name || '屏幕' : '舞台'
})

const currentScene = computed(
  () => store.project.scenes.scenesDict[store.project.scenes.currentSceneId]
)

const isLandscape = computed(() => store.stageOrientation === 'landscape')
const orientationLabel = computed(() => (isLandscape.value ? '横屏' : '竖屏'))

function toggleOrientation() {
  stopOfficialPlayer()
  store.setStageOrientation(isLandscape.value ? 'portrait' : 'landscape')
}

function resize() {
  const wrap = wrapRef.value
  if (!wrap) return
  const availW = wrap.clientWidth - 4
  const availH = wrap.clientHeight - 4
  const stageW = project.value.stageSize.width
  const stageH = project.value.stageSize.height
  const scale = Math.min(availW / stageW, availH / stageH)
  display.value = {
    width: Math.max(80, Math.floor(stageW * scale)),
    height: Math.max(80, Math.floor(stageH * scale))
  }
  dpr.value = window.devicePixelRatio || 1
  render()
}

function stageToScreen(x, y) {
  const { width, height } = display.value
  return {
    x: width / 2 + (x / project.value.stageSize.width) * width,
    y: height / 2 - (y / project.value.stageSize.height) * height
  }
}

function displayPointFromEvent(event) {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  return {
    x: ((event.clientX - rect.left) / rect.width) * display.value.width,
    y: ((event.clientY - rect.top) / rect.height) * display.value.height
  }
}

function displayToStage(point) {
  return {
    x: ((point.x - display.value.width / 2) / display.value.width) *
      project.value.stageSize.width,
    y: ((display.value.height / 2 - point.y) / display.value.height) *
      project.value.stageSize.height
  }
}

function actorState(id) {
  const data = project.value.actors.actorsDict[id]
  if (!data) return null
  return {
    id,
    name: data.name,
    x: data.position ? data.position.x : 0,
    y: data.position ? data.position.y : 0,
    scale: data.scale || 100,
    rotation: data.rotation || 0,
    visible: data.visible !== false,
    styleId: data.currentStyleId
  }
}

function actorIds() {
  return currentScene.value ? currentScene.value.actorIds : []
}

const HANDLE_SIZE = 8
const ROTATE_HANDLE_OFFSET = 24

function actorBox(state, sxScale) {
  const style = project.value.styles.stylesDict[state.styleId]
  const img = style ? loadImage(style.url) : null
  const scale = ((state.scale === undefined ? 100 : state.scale) / 100) * sxScale
  if (img && img.naturalWidth) {
    return { img, width: img.naturalWidth * scale, height: img.naturalHeight * scale }
  }
  const size = 68 * scale
  return { img: null, width: size, height: size }
}

function sxScale() {
  return display.value.width / project.value.stageSize.width
}

function selectionControlState() {
  const id = store.selectedActorId
  if (!id || !actorIds().includes(id)) return null
  const data = project.value.actors.actorsDict[id]
  if (!data || data.locked) return null
  const state = actorState(id)
  return state && state.visible ? state : null
}

function selectionHandleAt(state, point) {
  const box = actorBox(state, sxScale())
  const center = stageToScreen(state.x, state.y)
  const rad = ((state.rotation || 0) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const toDisplay = (lx, ly) => ({
    x: center.x + lx * cos - ly * sin,
    y: center.y + lx * sin + ly * cos
  })
  const corners = [
    [-box.width / 2, -box.height / 2],
    [box.width / 2, -box.height / 2],
    [box.width / 2, box.height / 2],
    [-box.width / 2, box.height / 2]
  ]
  for (const [lx, ly] of corners) {
    const p = toDisplay(lx, ly)
    if (Math.hypot(point.x - p.x, point.y - p.y) <= 10) return 'scale'
  }
  const rotate = toDisplay(0, -box.height / 2 - ROTATE_HANDLE_OFFSET)
  if (Math.hypot(point.x - rotate.x, point.y - rotate.y) <= 12) return 'rotate'
  return null
}

function drawImageCover(ctx, img, w, h) {
  if (!img || !img.naturalWidth) return
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const dw = img.naturalWidth * scale
  const dh = img.naturalHeight * scale
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)
}

function drawBackdrop(ctx, styleId, width, height) {
  let drewBackdrop = false
  if (styleId) {
    const style = project.value.styles.stylesDict[styleId]
    if (style) {
      const img = loadImage(style.url)
      if (img && img.naturalWidth) {
        drawImageCover(ctx, img, width, height)
        drewBackdrop = true
      }
    }
  }
  if (!drewBackdrop) {
    ctx.fillStyle = '#f5f7fb'
    ctx.fillRect(0, 0, width, height)
  }
}

function drawActorStates(ctx, states, sxScale, interactive) {
  states.forEach((state) => {
    if (!state || state.id === undefined || !state.visible) return
    const { img, width: boxW, height: boxH } = actorBox(state, sxScale)
    const p = stageToScreen(state.x, state.y)
    const scale = ((state.scale === undefined ? 100 : state.scale) / 100) * sxScale
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(((state.rotation || 0) * Math.PI) / 180)
    if (img) {
      ctx.drawImage(img, -boxW / 2, -boxH / 2, boxW, boxH)
    } else {
      ctx.fillStyle = '#8ea2ff'
      ctx.beginPath()
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 12)
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.font = `${Math.max(10, 12 * scale)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(state.name || '角色', 0, 0)
    }
    ctx.restore()

    const actorData = project.value.actors.actorsDict[state.id]
    if (
      interactive &&
      store.selectedActorId === state.id &&
      actorData &&
      !actorData.locked
    ) {
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(((state.rotation || 0) * Math.PI) / 180)
      ctx.strokeStyle = '#4062f6'
      ctx.lineWidth = 2
      ctx.setLineDash([5, 4])
      ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH)
      ctx.setLineDash([])
      ctx.fillStyle = '#fff'
      ctx.lineWidth = 1.5
      const hs = HANDLE_SIZE / 2
      const corners = [
        [-boxW / 2, -boxH / 2],
        [boxW / 2, -boxH / 2],
        [boxW / 2, boxH / 2],
        [-boxW / 2, boxH / 2]
      ]
      corners.forEach(([cx, cy]) => {
        ctx.beginPath()
        ctx.rect(cx - hs, cy - hs, HANDLE_SIZE, HANDLE_SIZE)
        ctx.fill()
        ctx.stroke()
      })
      const rotateY = -boxH / 2 - ROTATE_HANDLE_OFFSET
      ctx.beginPath()
      ctx.moveTo(0, -boxH / 2)
      ctx.lineTo(0, rotateY)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(0, rotateY, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
  })
}

function render() {
  const canvas = canvasRef.value
  if (!canvas) return
  const { width, height } = display.value
  const ratio = dpr.value
  if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
    canvas.width = width * ratio
    canvas.height = height * ratio
    canvas.style.width = width + 'px'
    canvas.style.height = height + 'px'
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const sxScale = width / project.value.stageSize.width
  const scene = project.value.scenes.scenesDict[project.value.scenes.currentSceneId]
  drawBackdrop(ctx, scene?.currentStyleId, width, height)
  const states = actorIds()
    .map((id) => actorState(id))
    .filter(Boolean)
  drawActorStates(ctx, states, sxScale, true)
}

function hitTest(stagePoint) {
  const ids = [...actorIds()].reverse()
  for (const id of ids) {
    const state = actorState(id)
    if (!state || !state.visible) continue
    const { width: w, height: h } = actorBox(state, 1)
    let dx = stagePoint.x - state.x
    let dy = stagePoint.y - state.y
    const rad = ((state.rotation || 0) * Math.PI) / 180
    if (rad) {
      const cos = Math.cos(rad)
      const sin = Math.sin(rad)
      const lx = dx * cos - dy * sin
      const ly = dx * sin + dy * cos
      dx = lx
      dy = ly
    }
    if (Math.abs(dx) <= w / 2 && Math.abs(dy) <= h / 2) {
      return id
    }
  }
  return null
}

let dragging = null
let transformGesture = null
let activePointerId = null

function normalizeRotation(deg) {
  const value = ((((deg + 180) % 360) + 360) % 360) - 180
  return Math.round(value * 10) / 10
}

function updateCursor(displayPoint) {
  const canvas = canvasRef.value
  if (!canvas) return
  const state = selectionControlState()
  if (state) {
    const handle = selectionHandleAt(state, displayPoint)
    if (handle === 'rotate') {
      canvas.style.cursor = 'grab'
      return
    }
    if (handle === 'scale') {
      canvas.style.cursor = 'nwse-resize'
      return
    }
  }
  const point = displayToStage(displayPoint)
  canvas.style.cursor = hitTest(point) ? 'move' : 'default'
}

function handlePointerDown(event) {
  const canvas = canvasRef.value
  if (canvas && event.pointerId !== undefined) {
    activePointerId = event.pointerId
    if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId)
  }
  const displayPoint = displayPointFromEvent(event)
  const point = displayToStage(displayPoint)
  const controlState = selectionControlState()
  if (controlState) {
    const handle = selectionHandleAt(controlState, displayPoint)
    if (handle) {
      const center = stageToScreen(controlState.x, controlState.y)
      if (handle === 'rotate') {
        transformGesture = {
          mode: 'rotate',
          actorId: controlState.id,
          center,
          lastAngle: Math.atan2(displayPoint.y - center.y, displayPoint.x - center.x),
          rotation: controlState.rotation || 0
        }
        canvasRef.value.style.cursor = 'grabbing'
      } else {
        transformGesture = {
          mode: 'scale',
          actorId: controlState.id,
          center,
          startScale: controlState.scale || 100,
          startDist: Math.hypot(displayPoint.x - center.x, displayPoint.y - center.y)
        }
      }
      return
    }
  }
  const actorId = hitTest(point)
  if (actorId) {
    store.selectActor(actorId)
    const data = project.value.actors.actorsDict[actorId]
    if (data && !data.locked) {
      dragging = {
        id: actorId,
        offsetX: point.x - data.position.x,
        offsetY: point.y - data.position.y
      }
      canvasRef.value.style.cursor = 'move'
    }
  } else {
    store.selectScene(project.value.scenes.currentSceneId)
  }
}

function applyTransformGesture(displayPoint) {
  const gesture = transformGesture
  const data = project.value.actors.actorsDict[gesture.actorId]
  if (!data) {
    transformGesture = null
    return
  }
  if (gesture.mode === 'scale') {
    if (gesture.startDist <= 0) return
    const dist = Math.hypot(displayPoint.x - gesture.center.x, displayPoint.y - gesture.center.y)
    const scale = Math.max(1, gesture.startScale * (dist / gesture.startDist))
    data.scale = Math.round(scale * 10) / 10
  } else if (gesture.mode === 'rotate') {
    const angle = Math.atan2(displayPoint.y - gesture.center.y, displayPoint.x - gesture.center.x)
    let delta = angle - gesture.lastAngle
    while (delta > Math.PI) delta -= Math.PI * 2
    while (delta < -Math.PI) delta += Math.PI * 2
    gesture.lastAngle = angle
    gesture.rotation += (delta * 180) / Math.PI
    data.rotation = normalizeRotation(gesture.rotation)
  }
  store.touchStage()
}

function handlePointerMove(event) {
  if (activePointerId !== null && event.pointerId !== activePointerId) return
  const displayPoint = displayPointFromEvent(event)
  const point = displayToStage(displayPoint)
  if (transformGesture) {
    applyTransformGesture(displayPoint)
    return
  }
  if (dragging) {
    const data = project.value.actors.actorsDict[dragging.id]
    if (data) {
      data.position.x = point.x - dragging.offsetX
      data.position.y = point.y - dragging.offsetY
      store.touchStage()
    }
    return
  }
  updateCursor(displayPoint)
}

function handlePointerUp(event) {
  if (event && activePointerId !== null && event.pointerId !== activePointerId) return
  const pointerId = activePointerId
  activePointerId = null
  const canvas = canvasRef.value
  if (pointerId !== null && canvas && canvas.hasPointerCapture && canvas.hasPointerCapture(pointerId)) {
    canvas.releasePointerCapture(pointerId)
  }
  dragging = null
  transformGesture = null
  if (canvas) canvas.style.cursor = 'default'
}

function handlePointerLeave() {
  if (activePointerId !== null) return
  handlePointerUp()
}

function handleFullscreen() {
  const canvas = canvasRef.value
  if (!canvas) return
  if (canvas.requestFullscreen) canvas.requestFullscreen()
}

let resizeObserver = null
onMounted(() => {
  if (typeof window !== 'undefined') {
    window.__kittenStore = store
  }
  resizeObserver = new ResizeObserver(() => resize())
  if (wrapRef.value) resizeObserver.observe(wrapRef.value)
  resize()
})

onBeforeUnmount(() => {
  stopOfficialPlayer()
  if (resizeObserver) resizeObserver.disconnect()
})

watch(
  () => [store.stageVersion, store.project.stageSize, store.project.scenes.currentSceneId],
  () => {
    resize()
  }
)

watch(playerMode, (value) => {
  if (value !== 'official') stopOfficialPlayer()
})

watch(
  () => store.project,
  () => {
    stopOfficialPlayer()
  }
)
</script>

<style lang="less">
.stage-panel {
  display: flex;
  flex-direction: column;

  flex: 1;
  min-height: 0;
  padding: 10px;

  background: var(--color-bg-2);
}

.stage-title {
  display: flex;
  align-items: center;
  justify-content: space-between;

  margin-bottom: 8px;

  .stage-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--color-text-1);
  }
}

.stage-wrap {
  position: relative;

  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;

  min-height: 0;
  padding: 2px;

  background: var(--color-fill-2);
  border-radius: 10px;
}

.stage-wrap canvas {
  touch-action: none;
  border-radius: 8px;
}

.official-player-overlay {
  position: absolute;
  inset: 2px;
  z-index: 10;

  overflow: hidden;

  background: #000;
  border-radius: 8px;

  iframe {
    display: block;

    width: 100%;
    height: 100%;

    border: 0;
  }
}

.stage-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;

  margin-top: 10px;

  .stage-size {
    font-size: 12px;
    color: var(--color-text-3);
  }
}
</style>
