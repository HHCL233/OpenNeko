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
          <a-button type="text" size="mini" @click="openPreview">
            <template #icon><icon-fullscreen /></template>
          </a-button>
        </a-tooltip>
      </a-space>
    </div>
    <div ref="wrapRef" class="stage-wrap">
      <canvas
        ref="canvasRef"
        @pointerdown="handlePointerDown($event, 'main')"
        @pointermove="handlePointerMove($event, 'main')"
        @pointerup="handlePointerUp"
        @pointercancel="handlePointerUp"
        @pointerleave="handlePointerLeave('main')"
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
    <a-modal
      v-model:visible="previewVisible"
      :title="sceneName"
      :width="previewModalWidth"
      :footer="false"
      centered
    >
      <div
        class="stage-preview-wrap"
        :style="{ width: previewSize.width + 'px', height: previewSize.height + 'px' }"
      >
        <canvas
          v-show="!officialPlayerSrc"
          ref="previewCanvasRef"
          @pointerdown="handlePointerDown($event, 'preview')"
          @pointermove="handlePointerMove($event, 'preview')"
          @pointerup="handlePointerUp"
          @pointercancel="handlePointerUp"
          @pointerleave="handlePointerLeave('preview')"
        ></canvas>
        <div v-if="previewVisible && officialPlayerSrc" class="preview-player-overlay">
          <iframe
            ref="previewPlayerFrameRef"
            :src="officialPlayerSrc"
            title="官方播放器"
            allow="autoplay; fullscreen; clipboard-read; clipboard-write; encrypted-media; microphone; camera; midi; accelerometer; gyroscope; magnetometer; vr; picture-in-picture; bluetooth"
          ></iframe>
        </div>
      </div>
    </a-modal>
  </div>
</template>

<script setup>
import { IconFullscreen, IconPause, IconPlayArrow, IconSwap } from '@arco-design/web-vue/es/icon'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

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
let officialPlayerStopAutoPlay = null
let previewPlayerStopAutoPlay = null

/** 同源 iframe：等官方播放器加载完作品后自动点击它的开始按钮，实现一键播放。 */
function createAutoPlay(getFrame) {
  let attempts = 0
  const timer = setInterval(() => {
    attempts += 1
    const start = getFrame()?.contentDocument?.querySelector('[class*="CoverMask_start"]')
    if (start) {
      start.click()
      clearInterval(timer)
    } else if (attempts >= 150) {
      clearInterval(timer)
    }
  }, 100)
  return () => clearInterval(timer)
}

function stopOfficialPlayer() {
  if (officialPlayerStopAutoPlay) {
    officialPlayerStopAutoPlay()
    officialPlayerStopAutoPlay = null
  }
  if (!officialPlayerSrc.value && !officialPlayerBlobUrl) return
  officialPlayerSrc.value = ''
  if (officialPlayerBlobUrl) {
    URL.revokeObjectURL(officialPlayerBlobUrl)
    officialPlayerBlobUrl = ''
  }
}

function startOfficialPlayerAutoPlay() {
  if (officialPlayerStopAutoPlay) officialPlayerStopAutoPlay()
  officialPlayerStopAutoPlay = createAutoPlay(() => officialPlayerFrameRef.value)
}

function stopPreviewPlayerAutoPlay() {
  if (previewPlayerStopAutoPlay) {
    previewPlayerStopAutoPlay()
    previewPlayerStopAutoPlay = null
  }
}

function startPreviewPlayerAutoPlay() {
  stopPreviewPlayerAutoPlay()
  previewPlayerStopAutoPlay = createAutoPlay(() => previewPlayerFrameRef.value)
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
  img.onload = () => {
    render()
    renderPreview()
  }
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

function stageToDisplay(x, y, width, height) {
  return {
    x: width / 2 + (x / project.value.stageSize.width) * width,
    y: height / 2 - (y / project.value.stageSize.height) * height
  }
}

function stageToScreen(x, y, width, height) {
  return stageToDisplay(x, y, width, height)
}

function displayPointFromEvent(event, canvas, width, height) {
  const rect = canvas.getBoundingClientRect()
  return {
    x: ((event.clientX - rect.left) / rect.width) * width,
    y: ((event.clientY - rect.top) / rect.height) * height
  }
}

function displayToStage(point, width, height) {
  return {
    x: ((point.x - width / 2) / width) * project.value.stageSize.width,
    y: ((height / 2 - point.y) / height) * project.value.stageSize.height
  }
}

function currentView(target) {
  if (target === 'preview') {
    return {
      canvas: previewCanvasRef.value,
      width: previewSize.value.width,
      height: previewSize.value.height
    }
  }
  return {
    canvas: canvasRef.value,
    width: display.value.width,
    height: display.value.height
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

function sxScale(width) {
  return width / project.value.stageSize.width
}

function selectionControlState() {
  const id = store.selectedActorId
  if (!id || !actorIds().includes(id)) return null
  const data = project.value.actors.actorsDict[id]
  if (!data || data.locked) return null
  const state = actorState(id)
  return state && state.visible ? state : null
}

function selectionHandleAt(state, point, width, height) {
  const box = actorBox(state, sxScale(width))
  const center = stageToScreen(state.x, state.y, width, height)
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

function drawActorStates(ctx, states, sxScale, interactive, width, height) {
  states.forEach((state) => {
    if (!state || state.id === undefined || !state.visible) return
    const { img, width: boxW, height: boxH } = actorBox(state, sxScale)
    const p = stageToDisplay(state.x, state.y, width, height)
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

function paintStage(canvas, width, height, ratio, interactive) {
  if (!canvas) return
  if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
    canvas.width = width * ratio
    canvas.height = height * ratio
  }
  canvas.style.width = width + 'px'
  canvas.style.height = height + 'px'
  const ctx = canvas.getContext('2d')
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const sxScale = width / project.value.stageSize.width
  const scene = project.value.scenes.scenesDict[project.value.scenes.currentSceneId]
  drawBackdrop(ctx, scene?.currentStyleId, width, height)
  const states = actorIds()
    .map((id) => actorState(id))
    .filter(Boolean)
  drawActorStates(ctx, states, sxScale, interactive, width, height)
}

function render() {
  paintStage(canvasRef.value, display.value.width, display.value.height, dpr.value, true)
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
let activeCanvas = null

function normalizeRotation(deg) {
  const value = ((((deg + 180) % 360) + 360) % 360) - 180
  return Math.round(value * 10) / 10
}

function updateCursor(displayPoint, view) {
  const { canvas, width, height } = view
  if (!canvas) return
  const state = selectionControlState()
  if (state) {
    const handle = selectionHandleAt(state, displayPoint, width, height)
    if (handle === 'rotate') {
      canvas.style.cursor = 'grab'
      return
    }
    if (handle === 'scale') {
      canvas.style.cursor = 'nwse-resize'
      return
    }
  }
  const point = displayToStage(displayPoint, width, height)
  canvas.style.cursor = hitTest(point) ? 'move' : 'default'
}

function handlePointerDown(event, target) {
  const view = currentView(target)
  const { canvas, width, height } = view
  if (canvas && event.pointerId !== undefined) {
    activePointerId = event.pointerId
    activeCanvas = canvas
    if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId)
  }
  const displayPoint = displayPointFromEvent(event, canvas, width, height)
  const point = displayToStage(displayPoint, width, height)
  const controlState = selectionControlState()
  if (controlState) {
    const handle = selectionHandleAt(controlState, displayPoint, width, height)
    if (handle) {
      const center = stageToScreen(controlState.x, controlState.y, width, height)
      if (handle === 'rotate') {
        transformGesture = {
          mode: 'rotate',
          actorId: controlState.id,
          center,
          lastAngle: Math.atan2(displayPoint.y - center.y, displayPoint.x - center.x),
          rotation: controlState.rotation || 0
        }
        canvas.style.cursor = 'grabbing'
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
      canvas.style.cursor = 'move'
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

function handlePointerMove(event, target) {
  if (activePointerId !== null && event.pointerId !== activePointerId) return
  const view = currentView(target)
  const { canvas, width, height } = view
  const displayPoint = displayPointFromEvent(event, canvas, width, height)
  const point = displayToStage(displayPoint, width, height)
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
  updateCursor(displayPoint, view)
}

function handlePointerUp(event) {
  if (event && activePointerId !== null && event.pointerId !== activePointerId) return
  const pointerId = activePointerId
  activePointerId = null
  const canvas = activeCanvas
  activeCanvas = null
  if (pointerId !== null && canvas && canvas.hasPointerCapture && canvas.hasPointerCapture(pointerId)) {
    canvas.releasePointerCapture(pointerId)
  }
  dragging = null
  transformGesture = null
  if (canvas) canvas.style.cursor = 'default'
}

function handlePointerLeave(target) {
  if (activePointerId !== null) return
  const { canvas } = currentView(target)
  if (canvas) canvas.style.cursor = 'default'
}

const previewVisible = ref(false)
const previewCanvasRef = ref()
const previewPlayerFrameRef = ref()
const previewSize = ref({ width: 240, height: 384 })
const previewModalWidth = computed(() => previewSize.value.width + 48)

function computePreviewSize() {
  const stageW = project.value.stageSize.width
  const stageH = project.value.stageSize.height
  const maxW = Math.min(960, Math.max(200, window.innerWidth - 120))
  const maxH = Math.max(200, window.innerHeight - 220)
  const scale = Math.min(maxW / stageW, maxH / stageH)
  previewSize.value = {
    width: Math.max(80, Math.floor(stageW * scale)),
    height: Math.max(80, Math.floor(stageH * scale))
  }
}

function renderPreview() {
  if (!previewVisible.value) return
  paintStage(
    previewCanvasRef.value,
    previewSize.value.width,
    previewSize.value.height,
    window.devicePixelRatio || 1,
    true
  )
}

function openPreview() {
  computePreviewSize()
  previewVisible.value = true
}

function handlePreviewOpen() {
  computePreviewSize()
  nextTick(() => {
    if (officialPlayerSrc.value) startPreviewPlayerAutoPlay()
    renderPreview()
  })
}

function handlePreviewClose() {
  stopPreviewPlayerAutoPlay()
}

watch(previewVisible, (value) => {
  if (value) handlePreviewOpen()
  else handlePreviewClose()
})

function handleWindowResize() {
  if (!previewVisible.value) return
  computePreviewSize()
  nextTick(() => requestAnimationFrame(renderPreview))
}

let resizeObserver = null
onMounted(() => {
  if (typeof window !== 'undefined') {
    window.__kittenStore = store
  }
  resizeObserver = new ResizeObserver(() => resize())
  if (wrapRef.value) resizeObserver.observe(wrapRef.value)
  window.addEventListener('resize', handleWindowResize)
  resize()
})

onBeforeUnmount(() => {
  stopPreviewPlayerAutoPlay()
  stopOfficialPlayer()
  if (resizeObserver) resizeObserver.disconnect()
  window.removeEventListener('resize', handleWindowResize)
})

watch(officialPlayerSrc, (value) => {
  if (!previewVisible.value) return
  if (!value) {
    stopPreviewPlayerAutoPlay()
    return
  }
  nextTick(() => {
    startPreviewPlayerAutoPlay()
    requestAnimationFrame(renderPreview)
  })
})

watch(
  () => [store.stageVersion, store.project.stageSize, store.project.scenes.currentSceneId],
  () => {
    resize()
    renderPreview()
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

.stage-preview-wrap {
  position: relative;

  display: flex;
  align-items: center;
  justify-content: center;

  margin: 0 auto;

  canvas {
    display: block;

    border-radius: 8px;
    touch-action: none;
  }
}

.preview-player-overlay {
  position: absolute;
  inset: 0;
  z-index: 1;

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
</style>
