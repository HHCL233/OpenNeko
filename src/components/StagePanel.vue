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

import { engine } from '../kitten/engine'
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
  const blob = new Blob([JSON.stringify(store.project)], { type: 'application/json' })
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

const engineTick = ref(0)

const sceneName = computed(() => {
  engineTick.value
  const p = store.project
  const sceneId =
    store.running && engine.currentSceneId ? engine.currentSceneId : p.scenes.currentSceneId
  const scene = p.scenes.scenesDict[sceneId]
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

function filterFor(effects = {}) {
  const parts = []
  if (effects[0]) parts.push(`hue-rotate(${effects[0]}deg)`)
  if (effects[2]) parts.push(`brightness(${1 + effects[2] / 100})`)
  if (effects[6]) parts.push('grayscale(1)')
  if (effects[3]) parts.push(`blur(${Math.min(6, effects[3] / 20)}px)`)
  return parts.length ? parts.join(' ') : 'none'
}

function actorState(id) {
  if (store.running) return engine.actors[id]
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
    styleId: data.currentStyleId,
    effects: {},
    opacity: 1,
    bubble: null
  }
}

function actorIds() {
  if (store.running) return engine.actorOrder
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
  if (store.running || !id || !actorIds().includes(id)) return null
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

function bubble(ctx, state, sx, sy, scale) {
  const text = state.bubble.text
  if (!text) return
  ctx.save()
  ctx.filter = 'none'
  ctx.font = '13px sans-serif'
  const padding = 10
  const maxWidth = 220
  const words = String(text).split('')
  const lines = []
  let line = ''
  words.forEach((ch) => {
    if (ctx.measureText(line + ch).width > maxWidth) {
      lines.push(line)
      line = ch
    } else line += ch
  })
  if (line) lines.push(line)
  const lineHeight = 18
  const w =
    Math.min(maxWidth, Math.max(...lines.map((l) => ctx.measureText(l).width))) + padding * 2
  const h = lines.length * lineHeight + padding * 1.4
  let bx = sx - w / 2
  let by = sy - 40 * scale - h
  ctx.fillStyle =
    state.bubble.type === 'think' ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.98)'
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'
  ctx.lineWidth = 1
  const r = 10
  ctx.beginPath()
  ctx.moveTo(bx + r, by)
  ctx.arcTo(bx + w, by, bx + w, by + h, r)
  ctx.arcTo(bx + w, by + h, bx, by + h, r)
  ctx.arcTo(bx, by + h, bx, by, r)
  ctx.arcTo(bx, by, bx + w, by, r)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#1d2129'
  ctx.textAlign = 'center'
  lines.forEach((l, i) => {
    ctx.fillText(l, bx + w / 2, by + padding + lineHeight * (i + 0.8))
  })
  ctx.restore()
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

function drawPenStrokes(ctx, strokes, sxScale) {
  if (!strokes || !strokes.length) return
  ctx.save()
  ctx.lineCap = 'round'
  strokes.forEach((s) => {
    const p1 = stageToScreen(s.x1, s.y1)
    const p2 = stageToScreen(s.x2, s.y2)
    ctx.strokeStyle = s.color
    ctx.lineWidth = Math.max(1, s.size * sxScale)
    ctx.beginPath()
    ctx.moveTo(p1.x, p1.y)
    ctx.lineTo(p2.x, p2.y)
    ctx.stroke()
  })
  ctx.restore()
}

function drawActorStates(ctx, states, sxScale, interactive) {
  states.forEach((state) => {
    if (!state || state.id === undefined || !state.visible) return
    const effects = state.effects || {}
    const { img, width: boxW, height: boxH } = actorBox(state, sxScale)
    const p = stageToScreen(state.x, state.y)
    const scale = ((state.scale === undefined ? 100 : state.scale) / 100) * sxScale
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(((state.rotation || 0) * Math.PI) / 180)
    const prevAlpha = ctx.globalAlpha
    const actorAlpha =
      state.opacity === undefined ? 1 - (effects[1] || 0) / 100 : state.opacity
    ctx.globalAlpha = prevAlpha * actorAlpha
    ctx.filter = filterFor(effects)
    if (img) {
      ctx.drawImage(img, -boxW / 2, -boxH / 2, boxW, boxH)
    } else {
      ctx.fillStyle = '#8ea2ff'
      ctx.beginPath()
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 12)
      ctx.fill()
      ctx.filter = 'none'
      ctx.fillStyle = '#fff'
      ctx.font = `${Math.max(10, 12 * scale)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(state.name || '角色', 0, 0)
    }
    ctx.restore()

    const actorData = project.value.actors.actorsDict[state.id]
    if (
      !store.running &&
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

    if (state.bubble && state.bubble.text) {
      bubble(ctx, state, p.x, p.y, scale)
    }
  })
}

function easeOutQuad(t) {
  return 1 - (1 - t) * (1 - t)
}

function easeOutBounce(t) {
  const n1 = 7.5625
  const d1 = 2.75
  if (t < 1 / d1) return n1 * t * t
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375
  return n1 * (t -= 2.625 / d1) * t + 0.984375
}

function renderTransition(ctx, width, height, tr, t, sxScale) {
  const fromScene = project.value.scenes.scenesDict[tr.fromSceneId]
  const toScene =
    project.value.scenes.scenesDict[tr.toSceneId] ||
    project.value.scenes.scenesDict[engine.currentSceneId]
  const fromStates = tr.fromActors || []
  const toStates = engine.actorOrder.map((id) => engine.actors[id]).filter(Boolean)

  const drawScene = (scene, states, pen, styleId, opts) => {
    ctx.save()
    ctx.translate(opts.x || 0, opts.y || 0)
    if (opts.scale && opts.scale !== 1) {
      ctx.translate(width / 2, height / 2)
      ctx.scale(opts.scale, opts.scale)
      ctx.translate(-width / 2, -height / 2)
    }
    ctx.globalAlpha = opts.alpha === undefined ? 1 : opts.alpha
    drawBackdrop(ctx, styleId, width, height)
    drawPenStrokes(ctx, pen, sxScale)
    drawActorStates(ctx, states, sxScale, false)
    ctx.restore()
  }

  const dirs = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  }
  const v = dirs[tr.direction] || dirs.left
  const dx = width * v.x
  const dy = height * v.y

  ctx.fillStyle = '#f5f7fb'
  ctx.fillRect(0, 0, width, height)

  if (tr.type === 'slide') {
    const out = easeOutQuad(Math.min(1, t * 2))
    const inn = easeOutQuad(Math.max(0, (t - 0.5) * 2))
    drawScene(fromScene, fromStates, tr.fromPen, tr.fromBg ?? fromScene?.currentStyleId, {
      x: dx * out,
      y: dy * out
    })
    drawScene(toScene, toStates, engine.penStrokes, toScene?.currentStyleId, {
      x: -dx * (1 - inn),
      y: -dy * (1 - inn)
    })
  } else if (tr.type === 'bounce') {
    const p = easeOutBounce(t)
    drawScene(fromScene, fromStates, tr.fromPen, tr.fromBg ?? fromScene?.currentStyleId, {})
    drawScene(toScene, toStates, engine.penStrokes, toScene?.currentStyleId, {
      x: -dx * (1 - p),
      y: -dy * (1 - p)
    })
  } else if (tr.type === 'fade_in_out') {
    if (t < 0.5) {
      drawScene(fromScene, fromStates, tr.fromPen, tr.fromBg ?? fromScene?.currentStyleId, {
        alpha: 1 - t * 2
      })
    } else {
      drawScene(toScene, toStates, engine.penStrokes, toScene?.currentStyleId, {
        alpha: (t - 0.5) * 2
      })
    }
  } else if (tr.type === 'distort') {
    const wobble = Math.sin(t * Math.PI) * width * 0.05
    drawScene(fromScene, fromStates, tr.fromPen, tr.fromBg ?? fromScene?.currentStyleId, {
      alpha: 1 - t * 0.7,
      x: wobble * 0.4,
      y: -wobble * 0.2
    })
    drawScene(toScene, toStates, engine.penStrokes, toScene?.currentStyleId, {
      alpha: t,
      x: wobble,
      y: wobble * 0.4,
      scale: 1 + Math.sin(t * Math.PI) * 0.08
    })
  } else {
    drawScene(toScene, toStates, engine.penStrokes, toScene?.currentStyleId, {})
  }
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

  const stageW = project.value.stageSize.width
  const sxScale = width / stageW

  // 切屏转场
  if (store.running && engine.transition) {
    renderTransition(ctx, width, height, engine.transition, engine.transitionProgress(), sxScale)
    return
  }

  const activeSceneId =
    store.running && engine.currentSceneId ? engine.currentSceneId : project.value.scenes.currentSceneId
  const scene = project.value.scenes.scenesDict[activeSceneId]

  drawBackdrop(ctx, scene?.currentStyleId, width, height)
  drawPenStrokes(ctx, store.running ? engine.penStrokes : [], sxScale)

  const states = actorIds()
    .map((id) => actorState(id))
    .filter(Boolean)
  drawActorStates(ctx, states, sxScale, !store.running)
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
  if (store.running) {
    const actorId = hitTest(point)
    engine.pointerDown(point.x, point.y, actorId)
    const state = actorId ? engine.actors[actorId] : null
    if (state && state.draggable) {
      dragging = { id: actorId, offsetX: point.x - state.x, offsetY: point.y - state.y }
    }
    return
  }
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
  if (store.running) {
    engine.pointerMove(point.x, point.y)
    if (dragging && engine.actors[dragging.id]) {
      engine.actors[dragging.id].x = point.x - dragging.offsetX
      engine.actors[dragging.id].y = point.y - dragging.offsetY
    }
    return
  }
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
  if (store.running) engine.pointerUp()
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
  store.runtimeApi = engine
  if (typeof window !== 'undefined') {
    window.__kittenEngine = engine
    window.__kittenStore = store
  }
  engine.onUpdate(() => {
    engineTick.value++
    render()
  })
  resizeObserver = new ResizeObserver(() => resize())
  if (wrapRef.value) resizeObserver.observe(wrapRef.value)
  resize()
  window.addEventListener('keydown', handleKeyDown)
  window.addEventListener('keyup', handleKeyUp)
})

onBeforeUnmount(() => {
  stopOfficialPlayer()
  if (resizeObserver) resizeObserver.disconnect()
  window.removeEventListener('keydown', handleKeyDown)
  window.removeEventListener('keyup', handleKeyUp)
})

function handleKeyDown(e) {
  if (!store.running) return
  engine.keyDown(e.keyCode)
}

function handleKeyUp(e) {
  if (!store.running) return
  engine.keyUp(e.keyCode)
}

watch(
  () => [
    store.stageVersion,
    store.project.stageSize,
    store.project.scenes.currentSceneId,
    store.running
  ],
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
