<template>
  <div class="stage-panel">
    <div class="stage-title">
      <a-space>
        <span class="stage-name">{{ sceneName }}</span>
      </a-space>
      <a-space>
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
        @pointerleave="handlePointerUp"
      ></canvas>
    </div>
    <div class="stage-footer">
      <span class="stage-size">
        {{ orientationLabel }} · {{ project.stageSize.width }} × {{ project.stageSize.height }}
      </span>
    </div>
  </div>
</template>

<script setup>
import { IconFullscreen, IconSwap } from '@arco-design/web-vue/es/icon'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { engine } from '../kitten/engine'
import { useStore } from '../store/store'

const store = useStore()
const canvasRef = ref()
const wrapRef = ref()
const project = computed(() => store.project)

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
  return scene ? scene.name || '舞台' : '舞台'
})

const currentScene = computed(() => store.project.scenes.scenesDict[store.project.scenes.currentSceneId])

const isLandscape = computed(() => store.stageOrientation === 'landscape')
const orientationLabel = computed(() => (isLandscape.value ? '横屏' : '竖屏'))

function toggleOrientation() {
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
    height: Math.max(80, Math.floor(stageH * scale)),
  }
  dpr.value = window.devicePixelRatio || 1
  render()
}

function stageToScreen(x, y) {
  const { width, height } = display.value
  return {
    x: width / 2 + (x / project.value.stageSize.width) * width,
    y: height / 2 - (y / project.value.stageSize.height) * height,
  }
}

function screenToStage(clientX, clientY) {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  const px = ((clientX - rect.left) / rect.width) * display.value.width
  const py = ((clientY - rect.top) / rect.height) * display.value.height
  return {
    x: ((px - display.value.width / 2) / display.value.width) * project.value.stageSize.width,
    y: ((display.value.height / 2 - py) / display.value.height) * project.value.stageSize.height,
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
    bubble: null,
  }
}

function actorIds() {
  if (store.running) return engine.actorOrder
  return currentScene.value ? currentScene.value.actorIds : []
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
  const w = Math.min(maxWidth, Math.max(...lines.map((l) => ctx.measureText(l).width))) + padding * 2
  const h = lines.length * lineHeight + padding * 1.4
  let bx = sx - w / 2
  let by = sy - 40 * scale - h
  ctx.fillStyle = state.bubble.type === 'think' ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.98)'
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

  // 背景
  const scene = currentScene.value
  const stageW = project.value.stageSize.width
  const sxScale = width / stageW

  let drewBackdrop = false
  if (scene && scene.currentStyleId) {
    const style = project.value.styles.stylesDict[scene.currentStyleId]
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

  // 画笔
  ctx.save()
  ctx.lineCap = 'round'
  ;(store.running ? engine.penStrokes : []).forEach((s) => {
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

  // 角色
  const ids = actorIds()
  ids.forEach((id) => {
    const state = actorState(id)
    if (!state || !state.visible) return
    const style = project.value.styles.stylesDict[state.styleId]
    const img = style ? loadImage(style.url) : null
    const p = stageToScreen(state.x, state.y)
    const scale = (state.scale / 100) * sxScale
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(((state.rotation || 0) * Math.PI) / 180)
    ctx.globalAlpha = state.opacity === undefined ? 1 - (state.effects[1] || 0) / 100 : state.opacity
    ctx.filter = filterFor(state.effects)
    if (img && img.naturalWidth) {
      const dw = img.naturalWidth * scale
      const dh = img.naturalHeight * scale
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh)
    } else {
      const size = 68 * scale
      ctx.fillStyle = '#8ea2ff'
      ctx.beginPath()
      ctx.roundRect(-size / 2, -size / 2, size, size, 12)
      ctx.fill()
      ctx.filter = 'none'
      ctx.fillStyle = '#fff'
      ctx.font = `${Math.max(10, 12 * scale)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(state.name || '角色', 0, 0)
    }
    ctx.restore()

    if (!store.running && store.selectedActorId === id) {
      const borderW = Math.max(36, 60 * scale)
      const borderH = Math.max(36, 60 * scale)
      ctx.save()
      ctx.strokeStyle = '#4062f6'
      ctx.lineWidth = 2
      ctx.setLineDash([5, 4])
      ctx.strokeRect(p.x - borderW / 2, p.y - borderH / 2, borderW, borderH)
      ctx.restore()
    }

    if (state.bubble && state.bubble.text) {
      bubble(ctx, state, p.x, p.y, scale)
    }
  })

  // 鼠标点击反馈
  if (store.running && engine.mouse.clickFlash > 0) {
    // 保留扩展位
  }
}

function hitTest(stagePoint) {
  const ids = [...actorIds()].reverse()
  for (const id of ids) {
    const state = actorState(id)
    if (!state || !state.visible) continue
    const style = project.value.styles.stylesDict[state.styleId]
    const img = style ? loadImage(style.url) : null
    let w = 80
    let h = 80
    if (img && img.naturalWidth) {
      w = img.naturalWidth * (state.scale / 100)
      h = img.naturalHeight * (state.scale / 100)
    } else {
      w = 80 * (state.scale / 100)
      h = 80 * (state.scale / 100)
    }
    if (Math.abs(stagePoint.x - state.x) <= w / 2 && Math.abs(stagePoint.y - state.y) <= h / 2) {
      return id
    }
  }
  return null
}

let dragging = null

function handlePointerDown(event) {
  const point = screenToStage(event.clientX, event.clientY)
  const actorId = hitTest(point)
  if (store.running) {
    engine.pointerDown(point.x, point.y, actorId)
    const state = actorId ? engine.actors[actorId] : null
    if (state && state.draggable) {
      dragging = { id: actorId, offsetX: point.x - state.x, offsetY: point.y - state.y }
    }
    return
  }
  if (actorId) {
    store.selectActor(actorId)
    const data = project.value.actors.actorsDict[actorId]
    if (data && !data.locked) {
      dragging = {
        id: actorId,
        offsetX: point.x - data.position.x,
        offsetY: point.y - data.position.y,
      }
    }
  } else {
    store.selectScene(project.value.scenes.currentSceneId)
  }
}

function handlePointerMove(event) {
  const point = screenToStage(event.clientX, event.clientY)
  if (store.running) {
    engine.pointerMove(point.x, point.y)
    if (dragging && engine.actors[dragging.id]) {
      engine.actors[dragging.id].x = point.x - dragging.offsetX
      engine.actors[dragging.id].y = point.y - dragging.offsetY
    }
    return
  }
  if (dragging) {
    const data = project.value.actors.actorsDict[dragging.id]
    if (data) {
      data.position.x = point.x - dragging.offsetX
      data.position.y = point.y - dragging.offsetY
      store.touchStage()
    }
  }
}

function handlePointerUp() {
  dragging = null
  if (store.running) engine.pointerUp()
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
  engine.onUpdate(render)
  resizeObserver = new ResizeObserver(() => resize())
  if (wrapRef.value) resizeObserver.observe(wrapRef.value)
  resize()
  window.addEventListener('keydown', handleKeyDown)
  window.addEventListener('keyup', handleKeyUp)
})

onBeforeUnmount(() => {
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
  () => [store.stageVersion, store.project.stageSize, store.project.scenes.currentSceneId, store.running],
  () => {
    resize()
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
  box-shadow: 0 6px 20px rgb(0 0 0 / 12%);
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
