/* eslint-disable no-unused-vars */
/**
 * KittenN 兼容的积木运行时。
 * 直接解释 nekoBlockJsonList 结构，不依赖 Blockly。
 */

const FRAME =
  typeof requestAnimationFrame === 'function'
    ? () => new Promise((resolve) => requestAnimationFrame(() => resolve()))
    : () => new Promise((resolve) => setTimeout(resolve, 16))

const ABORT = { aborted: true }

function num(value, def = 0) {
  if (value === undefined || value === null || value === '') return def
  const n = Number(value)
  return Number.isFinite(n) ? n : def
}

function str(value, def = '') {
  if (value === undefined || value === null) return def
  return String(value)
}

function bool(value, def = false) {
  if (value === undefined || value === null) return def
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  return !!value
}

function shadowField(node, inputName, fieldName, def = '') {
  const raw = node && node.shadows && node.shadows[inputName]
  if (!raw) return def
  const m = String(raw).match(/<field[^>]*name="[^"]*"[^>]*>([^<]*)<\/field>/)
  if (m) return m[1]
  return def
}

function field(node, name, def = '') {
  if (!node || !node.fields) return def
  const v = node.fields[name]
  return v === undefined ? def : v
}

function child(node, name) {
  return node && node.inputs ? node.inputs[name] : undefined
}

function traverseVarName(node) {
  const param = child(node, 'value')
  const fromInput = param && param.fields && param.fields.TEXT
  if (typeof fromInput === 'string' && fromInput) return fromInput
  const raw = node && node.shadows && node.shadows.value
  if (raw) {
    const m = String(raw).match(
      /<field[^>]*name=["']TEXT["'][^>]*>([^<]*)<\/field>/
    )
    if (m) return m[1]
  }
  const legacy = node && node.fields && node.fields.TEXT
  return legacy ? String(legacy) : 'i'
}

function statement(node, name) {
  return node && node.statements ? node.statements[name] : undefined
}

function hashHue(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return 0
  const r = parseInt(m[1].slice(0, 2), 16)
  const g = parseInt(m[1].slice(2, 4), 16)
  const b = parseInt(m[1].slice(4, 6), 16)
  return [r / 255, g / 255, b / 255]
}

export class RuntimeEngine {
  constructor() {
    this.project = null
    this.generation = 0
    this.listeners = new Set()
    this.actors = {}
    this.actorOrder = []
    this.variables = {}
    this.lists = {}
    this.images = new Map()
    this.penStrokes = []
    this.penLayer = []
    this._backdropCanvases = new Map()
    this.mouse = { x: 0, y: 0, down: false, clickActor: null, clickFlash: 0 }
    this.keys = new Set()
    this.broadcastHandlers = {}
    this.tapHandlers = {}
    this.keyHandlers = []
    this.timerStart = 0
    this.timerPaused = false
    this.timerValue = 0
    this.sceneHandlers = []
    this.cloneHandlers = {}
    this.cloneCounts = {}
    this.cloneCounter = 0
    this.answer = ''
    this.stageSize = { width: 562, height: 900 }
    this.layers = { peak: [], bottom: [] }
    this.running = false
    this.currentSceneId = null
    this.transitionSetting = { direction: 'up', type: 'slide' }
    this.transition = null
  }

  onUpdate(fn) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  notify() {
    this.listeners.forEach((fn) => {
      try {
        fn()
      } catch (e) {
        /* ignore */
      }
    })
  }

  getImage(styleId) {
    if (!styleId) return null
    const style = this.project && this.project.styles.stylesDict[styleId]
    if (!style) return null
    if (this.images.has(styleId)) return this.images.get(styleId)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = style.url
    img.onload = () => this.notify()
    this.images.set(styleId, img)
    return img
  }

  actorSize(actor) {
    const img = this.getImage(actor.styleId)
    if (img && img.naturalWidth) {
      return { w: img.naturalWidth * (actor.scale / 100), h: img.naturalHeight * (actor.scale / 100) }
    }
    return { w: 80 * (actor.scale / 100), h: 80 * (actor.scale / 100) }
  }

  start(project) {
    this.stop()
    this.project = project
    this.generation++
    this.running = true
    this.stageSize = { ...project.stageSize }
    this.variables = {}
    this.lists = {}
    Object.values(project.variables.variablesDict || {}).forEach((v) => {
      // private_list / list 是列表（角色列表 / 全局列表），其余是普通变量
      if (v.type === 'private_list' || v.type === 'list') {
        this.lists[v.id] = Array.isArray(v.value) ? [...v.value] : []
      } else {
        this.variables[v.id] = v.value === undefined ? 0 : v.value
      }
    })
    this.currentSceneId =
      project.scenes.currentSceneId || project.scenes.sortList?.[0] || null
    this.transitionSetting = { direction: 'up', type: 'slide' }
    this.transition = null
    this.swipeHandlers = []
    this.swipeStart = null
    this.penStrokes = []
    this.penLayer = []
    this._backdropCanvases = new Map()
    this.broadcastHandlers = {}
    this.tapHandlers = {}
    this.keyHandlers = []
    this.sceneHandlers = []
    this.cloneHandlers = {}
    this.cloneCounts = {}
    this.cloneCounter = 0
    this.mouse = { x: 0, y: 0, down: false, clickActor: null, clickFlash: 0 }
    this.keys = new Set()
    this.timerStart = performance.now()
    this.timerPaused = false
    this.timerValue = 0
    this.answer = ''

    this.loadScene(this.currentSceneId, { start: true })
    this.notify()
  }

  currentScene() {
    if (!this.project || !this.currentSceneId) return null
    return this.project.scenes.scenesDict[this.currentSceneId] || null
  }

  /** 载入某个屏幕的角色与事件，并触发「当当前屏幕开始运行」。 */
  loadScene(sceneId, { start = false } = {}) {
    const project = this.project
    if (!project) return
    const scene = project.scenes.scenesDict[sceneId]
    if (!scene) return
    this.currentSceneId = sceneId
    this.actors = {}
    this.actorOrder = []
    ;(scene.actorIds || []).forEach((id) => {
      const a = project.actors.actorsDict[id]
      if (!a) return
      this.actors[id] = {
        id,
        name: a.name,
        x: a.position ? a.position.x : 0,
        y: a.position ? a.position.y : 0,
        scale: typeof a.scale === 'number' ? a.scale : 100,
        rotation: typeof a.rotation === 'number' ? a.rotation : 0,
        visible: a.visible !== false,
        styleId: a.currentStyleId,
        draggable: false,
        effects: {},
        opacity: 1,
        bubble: null,
        drag: false,
        isClone: false,
        sourceId: id,
        cloneIndex: 0,
        disposed: false,
      }
      this.actorOrder.push(id)
    })
    this.penStrokes = []
    this.penLayer = []
    this.broadcastHandlers = {}
    this.tapHandlers = {}
    this.keyHandlers = []
    this.swipeHandlers = []
    this.cloneHandlers = {}
    this.cloneCounts = {}

    const all = []
    Object.values(this.actors).forEach((actor) => {
      const data = project.actors.actorsDict[actor.id]
      ;(data?.nekoBlockJsonList || []).forEach((node) => all.push({ node, actor }))
    })
    ;(scene.nekoBlockJsonList || []).forEach((node) => all.push({ node, actor: null }))

    const starts = []
    const activations = []
    all.forEach(({ node, actor }) => {
      this.registerEvents(node, actor)
      if (node.type === 'start_on_click') {
        starts.push({ node, actor })
      } else if (node.type === 'on_running_group_activated') {
        activations.push({ node: node.next, actor })
      } else if (node.type === 'start_as_a_mirror' && actor) {
        if (!this.cloneHandlers[actor.id]) this.cloneHandlers[actor.id] = []
        this.cloneHandlers[actor.id].push({
          node: statement(node, 'DO'),
          actor,
        })
      }
    })

    if (start) {
      starts.forEach(({ node, actor }) => {
        this.spawn(node, this.createContext(actor))
      })
      activations.forEach(({ node, actor }) => {
        if (node) this.spawn(node, this.createContext(actor))
      })
    } else {
      activations.forEach(({ node, actor }) => {
        if (node) this.spawn(node, this.createContext(actor))
      })
    }
  }

  resolveScreenId(value) {
    const project = this.project
    if (!project) return null
    const list = project.scenes.sortList || []
    if (typeof value === 'number' && Number.isFinite(value)) {
      const idx = Math.round(value) - 1
      const id = list[idx]
      if (!id) {
        console.warn('[kitten] NO_SCREEN_ID', value)
        return null
      }
      return id
    }
    if (typeof value !== 'string') {
      console.warn('[kitten] SUPPORTED_VALUE_TYPE', value)
      return null
    }
    if (value === 'next' || value === 'prev') {
      const cur = list.indexOf(this.currentSceneId)
      if (cur < 0) return list[0] || null
      const idx = value === 'next' ? Math.min(list.length - 1, cur + 1) : Math.max(0, cur - 1)
      return list[idx] || null
    }
    if (project.scenes.scenesDict[value]) return value
    const byName = list.find((id) => project.scenes.scenesDict[id]?.screenName === value)
    if (byName) return byName
    console.warn('[kitten] NO_SCREEN_NAME', value)
    return null
  }

  resolveTransition(fromId, toId) {
    const setting = this.transitionSetting || { direction: 'up', type: 'slide' }
    let type = String(setting.type || 'none')
    let direction = String(setting.direction || 'up')
    // KittenN 中 slide/bounce 以 <type>_<direction> 形式提交给场景管理器。
    if (type === 'slide' || type === 'bounce') {
      const combined = `${type}_${direction}`
      if (/^(slide|bounce)_(up|down|left|right)$/.test(combined)) type = combined
    }
    if (type === 'none') return { type: 'none', direction, duration: 0 }
    const explicit = /^(slide|bounce)_(up|down|left|right)$/.exec(type)
    if (explicit) {
      type = explicit[1]
      direction = explicit[2]
    }
    const modern = /^(slide|bounce)_(h|v)$/.test(type)
    let dir = direction
    if (modern) {
      const list = this.project?.scenes?.sortList || []
      const diff = list.indexOf(toId) - list.indexOf(fromId)
      const forward = diff >= 0
      if (type.startsWith('slide')) {
        dir = type === 'slide_h' ? (forward ? 'left' : 'right') : forward ? 'up' : 'down'
        type = 'slide'
      } else {
        dir = type === 'bounce_h' ? (forward ? 'left' : 'right') : forward ? 'up' : 'down'
        type = 'bounce'
      }
    }
    const duration = type === 'bounce' ? 1 : type === 'slide' ? 1 : type === 'fade_in_out' ? 0.5 : type === 'distort' ? 0.6 : 0
    return { type, direction: dir, duration }
  }

  /** 切换运行屏幕，支持 id / 屏幕名 / next / prev / 序号(从 1 开始)。 */
  async switchScreen(value) {
    if (!this.running) return false
    const targetId = this.resolveScreenId(value)
    if (!targetId) return false
    if (targetId === this.currentSceneId) return true
    const fromId = this.currentSceneId
    const fromScene = this.project.scenes.scenesDict[fromId]
    const fromActors = Object.values(this.actors).map((a) => ({ ...a }))
    const fromPen = [...this.penStrokes]
    const transition = this.resolveTransition(fromId, targetId)

    // 中止旧屏幕的所有脚本，并把事件/广播作用域切到新屏幕。
    this.generation++
    this.transition = transition.type === 'none'
      ? null
      : {
          type: transition.type,
          direction: transition.direction,
          fromSceneId: fromId,
          toSceneId: targetId,
          fromActors,
          fromPen,
          fromBg: fromScene?.currentStyleId,
          start: performance.now(),
          duration: transition.duration * 1000,
        }
    this.loadScene(targetId)
    this.notify()
    if (this.transition) this.animateTransition()
    return true
  }

  animateTransition() {
    if (typeof requestAnimationFrame !== 'function') {
      this.transition = null
      return
    }
    const tick = () => {
      if (!this.running || !this.transition) return
      const t = (performance.now() - this.transition.start) / Math.max(1, this.transition.duration)
      this.notify()
      if (t >= 1) {
        this.transition = null
        this.notify()
      } else {
        requestAnimationFrame(tick)
      }
    }
    requestAnimationFrame(tick)
  }

  transitionProgress() {
    if (!this.transition) return 1
    return Math.max(0, Math.min(1, (performance.now() - this.transition.start) / Math.max(1, this.transition.duration)))
  }

  stop() {
    this.generation++
    this.running = false
    this.transition = null
    this.broadcastHandlers = {}
    this.tapHandlers = {}
    this.keyHandlers = []
    this.swipeHandlers = []
    this.swipeStart = null
    this.cloneHandlers = {}
    this.cloneCounts = {}
    this.notify()
  }

  registerEvents(node, actor) {
    if (!node) return
    if (node.type === 'self_listen' || node.type === 'self_listen_with_param') {
      const name = this.readMessage(node)
      if (!this.broadcastHandlers[name]) this.broadcastHandlers[name] = []
      this.broadcastHandlers[name].push({ node: statement(node, 'DO'), actor, param: child(node, 'param') })
    } else if (node.type === 'sprite_on_tap') {
      const target = field(node, 'sprite', '--self')
      const actorId = target === '--self' ? (actor ? actor.id : '--screen') : target
      if (!this.tapHandlers[actorId]) this.tapHandlers[actorId] = []
      this.tapHandlers[actorId].push({ node: node.next, actor })
    } else if (node.type === 'on_keydown') {
      this.keyHandlers.push({
        type: field(node, 'type', 'down'),
        key: field(node, 'key', '65'),
        node: node.next,
        actor,
      })
    } else if (node.type === 'on_swipe' || node.type === 'on_screen_swipe') {
      this.swipeHandlers.push({
        direction: field(node, 'type', field(node, 'direction', 'up')),
        node: node.next,
        actor,
      })
    }
    if (node.next) this.registerEvents(node.next, actor)
  }

  readMessage(node) {
    const v = this.evalValue(child(node, 'message'), null)
    if (v) return String(v)
    return shadowField(node, 'message', 'message', 'Hi')
  }

  async readMessageAsync(node, ctx) {
    const v = await this.evalValueAsync(child(node, 'message'), ctx)
    if (v) return String(v)
    return shadowField(node, 'message', 'message', 'Hi')
  }

  /* ------------------------------ 克隆体 ------------------------------ */

  createClone(source) {
    if (!source || source.disposed) return null
    const sourceId = source.sourceId || source.id
    const index = (this.cloneCounts[sourceId] || 0) + 1
    this.cloneCounts[sourceId] = index
    const id = `${sourceId}#clone${++this.cloneCounter}`
    const clone = {
      id,
      name: source.name,
      x: source.x,
      y: source.y,
      scale: source.scale,
      rotation: source.rotation,
      visible: source.visible,
      styleId: source.styleId,
      draggable: false,
      effects: { ...(source.effects || {}) },
      opacity: source.opacity === undefined ? 1 : source.opacity,
      bubble: null,
      drag: false,
      penDown: source.penDown,
      penColor: source.penColor,
      penSize: source.penSize,
      isClone: true,
      sourceId,
      cloneIndex: index,
      disposed: false,
    }
    this.actors[id] = clone
    const at = this.actorOrder.indexOf(source.id)
    if (at >= 0) this.actorOrder.splice(at + 1, 0, id)
    else this.actorOrder.push(id)

    // 克隆体继承原角色的广播/点击/按键脚本。
    const data = this.project && this.project.actors.actorsDict[sourceId]
    if (data) {
      ;(data.nekoBlockJsonList || []).forEach((node) =>
        this.registerEvents(node, clone)
      )
    }
    // 触发「当克隆体启动」。
    ;(this.cloneHandlers[sourceId] || []).forEach(({ node }) => {
      if (node) this.spawn(node, this.createContext(clone))
    })
    this.notify()
    return clone
  }

  disposeClone(actor) {
    if (!actor || !actor.isClone) return
    actor.disposed = true
    delete this.actors[actor.id]
    this.actorOrder = this.actorOrder.filter((id) => id !== actor.id)
    const prune = (handlers) => {
      Object.keys(handlers).forEach((key) => {
        handlers[key] = handlers[key].filter((h) => h.actor !== actor)
        if (!handlers[key].length) delete handlers[key]
      })
    }
    prune(this.broadcastHandlers)
    prune(this.tapHandlers)
    this.keyHandlers = this.keyHandlers.filter((h) => h.actor !== actor)
    this.notify()
  }

  cloneSourceId(target, actor) {
    if (!target || target === '--self') {
      return actor ? actor.sourceId || actor.id : ''
    }
    return target
  }

  findClone(sourceId, index) {
    return Object.values(this.actors).find(
      (a) => a.isClone && a.sourceId === sourceId && a.cloneIndex === index
    )
  }

  cloneProperty(clone, attribute) {
    if (!clone) return 0
    const round = (v) => Math.round(v * 100) / 100
    switch (attribute) {
      case 'x':
        return round(clone.x)
      case 'y':
        return round(clone.y)
      case 'style_index': {
        const data =
          this.project && this.project.actors.actorsDict[clone.sourceId]
        const styles = (data && data.styles) || []
        const i = styles.indexOf(clone.styleId)
        return i >= 0 ? i + 1 : 1
      }
      case 'scale':
        return round(clone.scale)
      case 'width':
        return round(this.actorSize(clone).w)
      case 'height':
        return round(this.actorSize(clone).h)
      case 'direction':
        return round(clone.rotation)
      default:
        return round((clone.effects && clone.effects[attribute]) || 0)
    }
  }

  createContext(actor, extra = {}) {
    return {
      actor,
      ...extra,
    }
  }

  spawn(node, ctx) {
    if (!node) return Promise.resolve()
    const gen = this.generation
    const run = async () => {
      try {
        await this.execStack(node, ctx, gen)
      } catch (e) {
        if (e !== ABORT) console.warn('[kitten] script error', e)
      }
    }
    return run()
  }

  aborted(gen, actor) {
    return (
      !this.running ||
      gen !== this.generation ||
      !!(actor && actor.disposed)
    )
  }

  /* ------------------------------ 执行 ------------------------------ */

  async execStack(node, ctx, gen) {
    let cur = node
    while (cur) {
      if (this.aborted(gen, ctx.actor)) throw ABORT
      const result = await this.execBlock(cur, ctx, gen)
      if (result === 'break') return 'break'
      if (result === 'restart') return 'restart'
      cur = cur.next
    }
    return null
  }

  async execBlock(node, ctx, gen) {
    const actor = ctx.actor
    const type = node.type
    switch (type) {
      /* 克隆体 */
      case 'mirror': {
        const target = field(node, 'sprite', '--self')
        const source = this.resolveActor(target, actor)
        if (source) this.createClone(source)
        return
      }
      case 'dispose_clone': {
        this.disposeClone(actor)
        return
      }
      /* 控制 */
      case 'wait': {
        const seconds = Math.max(0, num(await this.evalValueAsync(child(node, 'time'), ctx)))
        await this.sleep(seconds, gen, ctx.actor)
        return
      }
      case 'wait_until': {
        let guard = 0
        while (!bool(await this.evalValueAsync(child(node, 'condition'), ctx))) {
          if (this.aborted(gen, ctx.actor)) throw ABORT
          await FRAME()
          guard++
          if (guard > 60 * 60 * 10) return
        }
        return
      }
      case 'repeat_n_times': {
        const times = Math.floor(num(await this.evalValueAsync(child(node, 'times'), ctx)))
        for (let i = 0; i < times; i++) {
          if (this.aborted(gen, ctx.actor)) throw ABORT
          const r = await this.execStack(statement(node, 'DO'), ctx, gen)
          if (r === 'break') break
          await FRAME()
        }
        return
      }
      case 'repeat_forever': {
        for (;;) {
          if (this.aborted(gen, ctx.actor)) throw ABORT
          const r = await this.execStack(statement(node, 'DO'), ctx, gen)
          if (r === 'break') break
          await FRAME()
        }
        return
      }
      case 'repeat_forever_until': {
        for (;;) {
          if (this.aborted(gen, ctx.actor)) throw ABORT
          if (bool(await this.evalValueAsync(child(node, 'condition'), ctx))) break
          const r = await this.execStack(statement(node, 'DO'), ctx, gen)
          if (r === 'break') break
          await FRAME()
        }
        return
      }
      case 'traverse_number': {
        const from = Math.floor(num(await this.evalValueAsync(child(node, 'from'), ctx)))
        const to = Math.floor(num(await this.evalValueAsync(child(node, 'to'), ctx)))
        const hasBy = !!child(node, 'by')
        const rawBy = hasBy
          ? num(await this.evalValueAsync(child(node, 'by'), ctx), 1)
          : 1
        const by = rawBy === 0 ? 1 : rawBy
        const name = traverseVarName(node)
        const prevLoops = ctx.loopVars
        const loops = { ...(prevLoops || {}) }
        const hadPrev = Object.prototype.hasOwnProperty.call(loops, name)
        const prevLoopValue = loops[name]
        const prevLoopVar = ctx.loopVar
        ctx.loopVars = loops
        try {
          for (let i = from; by > 0 ? i <= to : i >= to; i += by) {
            if (this.aborted(gen, ctx.actor)) throw ABORT
            loops[name] = String(i)
            ctx.loopVar = String(i)
            const r = await this.execStack(statement(node, 'DO'), ctx, gen)
            if (r === 'break') break
            await FRAME()
          }
        } finally {
          if (hadPrev) loops[name] = prevLoopValue
          else delete loops[name]
          if (prevLoops === undefined) delete ctx.loopVars
          else ctx.loopVars = prevLoops
          ctx.loopVar = prevLoopVar
        }
        return
      }
      case 'break':
      case 'destruct':
        return 'break'
      case 'controls_if': {
        if (bool(await this.evalValueAsync(child(node, 'IF0'), ctx))) {
          return this.execStack(statement(node, 'DO0'), ctx, gen)
        }
        const elseStack = statement(node, 'ELSE') || statement(node, 'ELSE0')
        if (elseStack) return this.execStack(elseStack, ctx, gen)
        return
      }
      case 'stop':
        if (field(node, 'scope', '0') === '0') {
          this.stopAll()
        }
        return
      case 'restart':
        this.restart()
        return 'restart'
      case 'terminate':
        return 'break'

      /* 事件 */
      case 'self_broadcast':
      case 'self_broadcast_and_wait': {
        const name = await this.readMessageAsync(node, ctx)
        await this.fireBroadcast(name, null, type === 'self_broadcast_and_wait', gen)
        return
      }
      case 'self_broadcast_with_param': {
        const name = await this.readMessageAsync(node, ctx)
        const param = await this.evalValueAsync(child(node, 'param'), ctx)
        await this.fireBroadcast(name, param, false, gen)
        return
      }

      /* 动作 */
      case 'self_go_forward':
        this.moveActor(actor, num(await this.evalValueAsync(child(node, 'steps'), ctx)))
        this.notify()
        return
      case 'self_move_to':
        this.setActorXY(actor, num(await this.evalValueAsync(child(node, 'x'), ctx)), num(await this.evalValueAsync(child(node, 'y'), ctx)))
        this.notify()
        return
      case 'self_move_specify': {
        const target = field(node, 'sprite', '--self')
        if (target === '--mouse') this.setActorXY(actor, this.mouse.x, this.mouse.y)
        else if (target === '--random') this.setActorXY(actor, (Math.random() - 0.5) * this.stageSize.width, (Math.random() - 0.5) * this.stageSize.height)
        else {
          const other = this.resolveActor(target, actor)
          if (actor && other) this.setActorXY(actor, other.x, other.y)
        }
        this.notify()
        return
      }
      case 'self_set_position': {
        const coord = field(node, 'coordinate', 'x')
        const value = num(await this.evalValueAsync(child(node, 'value'), ctx))
        if (coord === 'y') actor.y = value
        else actor.x = value
        this.notify()
        return
      }
      case 'self_set_position_x':
        actor.x = num(await this.evalValueAsync(child(node, 'value'), ctx))
        this.notify()
        return
      case 'self_set_position_y':
        actor.y = num(await this.evalValueAsync(child(node, 'value'), ctx))
        this.notify()
        return
      case 'self_change_coordinate': {
        const coord = field(node, 'coordinate', 'x')
        const inc = field(node, 'increase', 'increase')
        const value = num(await this.evalValueAsync(child(node, 'value'), ctx)) * (inc === 'decrease' ? -1 : 1)
        if (coord === 'y') actor.y += value
        else actor.x += value
        this.notify()
        return
      }
      case 'self_change_coordinate_x': {
        const inc = field(node, 'increase', 'increase')
        actor.x += num(await this.evalValueAsync(child(node, 'value'), ctx)) * (inc === 'decrease' ? -1 : 1)
        this.notify()
        return
      }
      case 'self_change_coordinate_y': {
        const inc = field(node, 'increase', 'increase')
        actor.y += num(await this.evalValueAsync(child(node, 'value'), ctx)) * (inc === 'decrease' ? -1 : 1)
        this.notify()
        return
      }
      case 'self_glide_to':
      case 'self_glide_coordinate': {
        const seconds = Math.max(0.01, num(await this.evalValueAsync(child(node, 'time'), ctx), 1))
        let tx = actor ? actor.x : 0
        let ty = actor ? actor.y : 0
        if (type === 'self_glide_to') {
          tx = num(await this.evalValueAsync(child(node, 'x'), ctx))
          ty = num(await this.evalValueAsync(child(node, 'y'), ctx))
        } else {
          const coord = field(node, 'coordinate', 'x')
          const inc = field(node, 'increase', 'increase')
          const value = num(await this.evalValueAsync(child(node, 'value'), ctx)) * (inc === 'decrease' ? -1 : 1)
          if (coord === 'y') ty += value
          else tx += value
        }
        if (actor) await this.tween(actor, tx, ty, seconds, gen)
        return
      }
      case 'self_rotate': {
        if (!actor) return
        const deg = num(await this.evalValueAsync(child(node, 'degrees'), ctx))
        if (actor.rotationType === '2') return
        actor.rotation = (actor.rotation + deg) % 360
        this.notify()
        return
      }
      case 'self_set_rotation_type':
        if (actor) actor.rotationType = field(node, 'rotation_type', '0')
        return
      case 'self_point_towards':
        if (actor) actor.rotation = num(await this.evalValueAsync(child(node, 'degrees'), ctx))
        this.notify()
        return
      case 'self_face_to': {
        const target = field(node, 'sprite', '--self')
        if (actor && target === '--mouse') {
          actor.rotation = Math.atan2(this.mouse.x - actor.x, this.mouse.y - actor.y) * (180 / Math.PI)
        } else if (actor) {
          const other = this.resolveActor(target, actor)
          if (other) actor.rotation = Math.atan2(other.x - actor.x, other.y - actor.y) * (180 / Math.PI)
        }
        this.notify()
        return
      }
      case 'self_bounce_off_edge':
        if (actor) {
          const half = this.stageSize.width / 2
          const halfH = this.stageSize.height / 2
          if (actor.x > half || actor.x < -half) actor.rotation = 180 - actor.rotation
          if (actor.y > halfH || actor.y < -halfH) actor.rotation = -actor.rotation
        }
        this.notify()
        return
      case 'self_set_draggable':
        if (actor) actor.draggable = field(node, 'draggable', '1') === '1'
        return

      /* 外观 */
      case 'self_appear':
        if (actor) actor.visible = field(node, 'value', 'appear') === 'appear'
        this.notify()
        return
      case 'self_gradually_show_hide': {
        if (!actor) return
        const seconds = Math.max(0.01, num(await this.evalValueAsync(child(node, 'time'), ctx), 1))
        const show = field(node, 'show_hide', 'show') === 'show'
        await this.fadeActor(actor, show ? 1 : 0, seconds, gen)
        if (!show) actor.visible = false
        return
      }
      case 'set_scale':
        if (actor) actor.scale = num(await this.evalValueAsync(child(node, 'scale'), ctx), 100)
        this.notify()
        return
      case 'self_change_scale': {
        if (!actor) return
        const inc = field(node, 'increase', 'increase')
        actor.scale += num(await this.evalValueAsync(child(node, 'scale'), ctx)) * (inc === 'decrease' ? -1 : 1)
        this.notify()
        return
      }
      case 'set_width_height_scale': {
        if (!actor) return
        const dim = field(node, 'type', 'width')
        const value = num(await this.evalValueAsync(child(node, 'value'), ctx))
        const size = this.actorSize(actor)
        if (dim === 'height') actor.scale = size.h > 0 ? (value / (size.h / (actor.scale / 100))) * 100 : actor.scale
        else actor.scale = size.w > 0 ? (value / (size.w / (actor.scale / 100))) * 100 : actor.scale
        this.notify()
        return
      }
      case 'add_width_height_scale': {
        if (!actor) return
        const dim = field(node, 'type', 'width')
        const inc = field(node, 'increase', 'increase')
        const value = num(await this.evalValueAsync(child(node, 'value'), ctx)) * (inc === 'decrease' ? -1 : 1)
        const size = this.actorSize(actor)
        if (dim === 'height') actor.scale = size.h > 0 ? ((size.h + value) / (size.h / (actor.scale / 100))) * 100 : actor.scale
        else actor.scale = size.w > 0 ? ((size.w + value) / (size.w / (actor.scale / 100))) * 100 : actor.scale
        this.notify()
        return
      }
      case 'self_set_effect':
        if (actor) actor.effects[field(node, 'scope', '0')] = num(await this.evalValueAsync(child(node, 'value'), ctx))
        this.notify()
        return
      case 'self_change_effect': {
        if (!actor) return
        const scope = field(node, 'scope', '0')
        const inc = field(node, 'increase', 'increase')
        actor.effects[scope] = (actor.effects[scope] || 0) + num(await this.evalValueAsync(child(node, 'value'), ctx)) * (inc === 'decrease' ? -1 : 1)
        this.notify()
        return
      }
      case 'clear_all_effects':
        if (actor) actor.effects = {}
        this.notify()
        return
      case 'set_top_bottom_layer': {
        if (!actor) return
        const layer = field(node, 'layer', 'peak')
        this.actorOrder = this.actorOrder.filter((id) => id !== actor.id)
        if (layer === 'bottom') this.actorOrder.unshift(actor.id)
        else if (layer === 'next_layer') this.actorOrder.splice(Math.max(0, this.actorOrder.indexOf(actor.id) - 1), 0, actor.id)
        else this.actorOrder.push(actor.id)
        this.notify()
        return
      }
      case 'set_sprite_style': {
        if (!actor) return
        const styleId = String(await this.evalValueAsync(child(node, 'style_id'), ctx) || shadowField(node, 'style_id', 'style_id', ''))
        const data = this.project.actors.actorsDict[actor.id]
        if (styleId && this.project.styles.stylesDict[styleId]) {
          actor.styleId = styleId
          if (data) data.currentStyleId = styleId
        }
        this.notify()
        return
      }
      case 'self_prev_next_style': {
        if (!actor) return
        const data = this.project.actors.actorsDict[actor.id]
        if (!data || !data.styles || !data.styles.length) return
        const idx = Math.max(0, data.styles.indexOf(actor.styleId))
        const next = field(node, 'prev_next', 'next') === 'next'
        const target = data.styles[(idx + (next ? 1 : -1) + data.styles.length) % data.styles.length]
        actor.styleId = target
        data.currentStyleId = target
        this.notify()
        return
      }
      case 'self_dialog_wait':
      case 'self_dialog': {
        if (!actor) return
        const text = str(await this.evalValueAsync(child(node, 'text'), ctx))
        actor.bubble = {
          text,
          type: field(node, 'type', 'talk'),
          time: type === 'self_dialog' ? Math.max(0.3, num(await this.evalValueAsync(child(node, 'time'), ctx), 1)) : 2,
        }
        this.notify()
        if (type === 'self_dialog') await this.sleep(actor.bubble.time, gen, ctx.actor)
        else await this.sleep(2, gen, ctx.actor)
        if (actor.bubble) actor.bubble = null
        this.notify()
        return
      }
      case 'close_self_dialog':
        if (actor) actor.bubble = null
        this.notify()
        return
      case 'self_ask': {
        const text = str(await this.evalValueAsync(child(node, 'text'), ctx))
        this.answer = typeof window !== 'undefined' ? window.prompt(text, '') || '' : ''
        return
      }
      case 'self_stress_animation':
      case 'self_appear_animation': {
        if (!actor) return
        const base = actor.scale
        for (let i = 0; i < 8; i++) {
          if (this.aborted(gen, ctx.actor)) throw ABORT
          actor.scale = base * (1 + (i % 2 ? -0.08 : 0.12))
          this.notify()
          await FRAME()
        }
        actor.scale = base
        this.notify()
        return
      }

      /* 变量 / 列表 */
      case 'variables_set': {
        const id = field(node, 'variable', '?')
        this.variables[id] = await this.evalValueAsync(child(node, 'value'), ctx)
        return
      }
      case 'change_variables': {
        const id = field(node, 'variable', '?')
        const delta = num(await this.evalValueAsync(child(node, 'value'), ctx))
        const down = field(node, 'method', 'increase') === 'decrease'
        this.variables[id] = num(this.variables[id]) + (down ? -delta : delta)
        return
      }
      case 'list_append': {
        const list = await this.evalValueAsync(child(node, 'list'), ctx)
        if (Array.isArray(list)) list.push(await this.evalValueAsync(child(node, 'list_item_value'), ctx))
        return
      }
      case 'list_insert_value': {
        const list = await this.evalValueAsync(child(node, 'list'), ctx)
        if (!Array.isArray(list)) return
        const index = Math.max(0, Math.floor(num(await this.evalValueAsync(child(node, 'list_index'), ctx), 1)) - 1)
        list.splice(index, 0, await this.evalValueAsync(child(node, 'list_item_value'), ctx))
        return
      }
      case 'replace_list_item': {
        const list = await this.evalValueAsync(child(node, 'list'), ctx)
        if (!Array.isArray(list) || !list.length) return
        const value = await this.evalValueAsync(child(node, 'list_item_value'), ctx)
        if (field(node, 'item', 'any') === 'last') list[list.length - 1] = value
        else {
          const index = Math.floor(num(await this.evalValueAsync(child(node, 'list_index'), ctx), 1)) - 1
          if (index >= 0 && index < list.length) list[index] = value
        }
        return
      }
      case 'delete_list_item': {
        const list = await this.evalValueAsync(child(node, 'list'), ctx)
        if (!Array.isArray(list) || !list.length) return
        const mode = field(node, 'item', 'any')
        if (mode === 'all') list.length = 0
        else if (mode === 'last') list.pop()
        else {
          const index = Math.floor(num(await this.evalValueAsync(child(node, 'list_index'), ctx), 1)) - 1
          if (index >= 0 && index < list.length) list.splice(index, 1)
        }
        return
      }
      case 'list_copy': {
        const source = await this.evalValueAsync(child(node, 'list'), ctx)
        const target = await this.evalValueAsync(child(node, 'target_list'), ctx)
        if (Array.isArray(source) && Array.isArray(target)) {
          target.length = 0
          source.forEach((v) => target.push(v))
        }
        return
      }
      case 'show_hide_variables':
      case 'show_hide_list':
        return

      /* 画笔 */
      case 'self_pen_down':
        if (actor) actor.penDown = true
        return
      case 'self_pen_up':
        if (actor) actor.penDown = false
        return
      case 'clear_drawing':
        this.penStrokes = []
        this.notify()
        return
      case 'self_set_pen_size':
        if (actor) actor.penSize = num(await this.evalValueAsync(child(node, 'size'), ctx), 4)
        return
      case 'self_change_pen_size': {
        if (!actor) return
        const inc = field(node, 'increase', 'increase')
        actor.penSize = (actor.penSize || 4) + num(await this.evalValueAsync(child(node, 'steps'), ctx)) * (inc === 'decrease' ? -1 : 1)
        return
      }
      case 'self_set_pen_color':
        if (actor) actor.penColor = field(node, 'color', '#ffb029')
        return
      case 'set_pen_layer':
        if (actor) actor.penLayer = field(node, 'layer', 'peak')
        return

      /* 声音 */
      case 'play_audio':
      case 'play_audio_and_wait': {
        const id = String(await this.evalValueAsync(child(node, 'audio_id'), ctx) || shadowField(node, 'audio_id', 'audio_id', 'all_audio'))
        await this.playAudio(id, type === 'play_audio_and_wait', gen)
        return
      }
      case 'stop_audio':
        this.stopAudio()
        return
      case 'play_words_audio': {
        const text = str(await this.evalValueAsync(child(node, 'text'), ctx))
        this.speak(text)
        return
      }

      /* 侦测 / 其他副作用 */
      case 'reset_timer':
        this.timerStart = performance.now()
        this.timerValue = 0
        return
      case 'set_timer_state': {
        const state = field(node, 'type', 'start')
        if (state === 'stop') {
          if (!this.timerPaused) {
            this.timerValue += performance.now() - this.timerStart
            this.timerPaused = true
          }
        } else if (state === 'start') {
          this.timerStart = performance.now()
          this.timerPaused = false
        } else {
          this.timerValue = 0
          this.timerStart = performance.now()
          this.timerPaused = false
        }
        return
      }

      /* 多屏幕 */
      case 'switch_to_screen': {
        const inputNode = child(node, 'screen_id')
        let value = inputNode ? await this.evalValueAsync(inputNode, ctx) : undefined
        if (value === undefined || value === null || value === '') {
          value =
            field(node, 'screen_id', '') ||
            field(node, 'screen', '') ||
            shadowField(node, 'screen_id', 'screen_id', '')
        }
        await this.switchScreen(value)
        throw ABORT
      }
      case 'set_screen_transition': {
        const direction =
          field(node, 'direction', '') ||
          shadowField(node, 'direction', 'direction', 'up')
        const type =
          field(node, 'type', '') || shadowField(node, 'type', 'type', 'slide')
        this.transitionSetting = { direction, type }
        return
      }

      /* 函数 */
      case 'procedures_2_return_value': {
        const value = await this.evalValueAsync(child(node, 'VALUE'), ctx)
        throw { __return: value }
      }
      default:
        // 程序调用 / 未知积木
        if (type && type.indexOf('procedures_2_call') === 0) {
          return this.callProcedure(node, ctx, gen)
        }
        return
    }
  }

  /* ------------------------------ 取值 ------------------------------ */

  /**
   * 异步取值：表达式里出现 callreturn 时等待被调用函数执行完（包括 wait / 滑行 /
   * 对话等待 / 播放音频并等待等）再取出返回值；没有 callreturn 时直接走同步 evalValue。
   */
  async evalValueAsync(node, ctx) {
    if (!node) return 0
    if (node.__resolvedValue) return node.value
    if (node.type === 'procedures_2_callreturn') {
      return this.callProcedureValue(node, ctx)
    }
    if (!this.containsCallReturn(node)) return this.evalValue(node, ctx)
    if (node.type === 'logic_operation') {
      // 保持与同步求值一致的短路，避免多执行另一侧 callreturn 的副作用
      const a = bool(await this.evalValueAsync(child(node, 'A'), ctx))
      const isOr = field(node, 'type', 'and') === 'or'
      if (isOr ? a : !a) return a
      const b = bool(await this.evalValueAsync(child(node, 'B'), ctx))
      return isOr ? a || b : a && b
    }
    const resolved = await this.resolveCallReturns(node, ctx)
    return this.evalValue(resolved, ctx)
  }

  containsCallReturn(node) {
    if (!node) return false
    if (node.type === 'procedures_2_callreturn') return true
    const inputs = node.inputs
    if (!inputs) return false
    return Object.values(inputs).some((input) => this.containsCallReturn(input))
  }

  async resolveCallReturns(node, ctx) {
    if (!node) return node
    if (node.type === 'procedures_2_callreturn') {
      return { __resolvedValue: true, value: await this.callProcedureValue(node, ctx) }
    }
    const inputs = node.inputs
    if (!inputs) return node
    const resolved = {}
    let changed = false
    for (const key of Object.keys(inputs)) {
      const input = inputs[key]
      if (input && this.containsCallReturn(input)) {
        resolved[key] = await this.resolveCallReturns(input, ctx)
        changed = true
      } else {
        resolved[key] = input
      }
    }
    return changed ? { ...node, inputs: resolved } : node
  }

  evalValue(node, ctx) {
    if (!node) return 0
    if (node.__resolvedValue) return node.value
    const type = node.type
    switch (type) {
      case 'math_number':
      case 'math_number_not_allow_text':
      case 'math_number_with_dial':
      case 'color_size_slider':
        return num(field(node, 'NUM', field(node, 'TEXT', 0)))
      case 'text':
      case 'multiline_text':
      case 'shadow_text':
        return str(field(node, 'TEXT', ''))
      case 'default_value': {
        const text = str(field(node, 'TEXT', '0')).trim()
        if (text === '') return 0
        const number = Number(text)
        return Number.isFinite(number) ? number : text
      }
      case 'logic_boolean':
        return field(node, 'BOOL', 'true') === 'true'
      case 'logic_empty':
        return null
      case 'math_arithmetic': {
        const a = num(this.evalValue(child(node, 'A'), ctx))
        const b = num(this.evalValue(child(node, 'B'), ctx))
        switch (field(node, 'type', 'add')) {
          case 'minus':
            return a - b
          case 'multiply':
            return a * b
          case 'divide':
            return b === 0 ? 0 : a / b
          case 'power':
            return Math.pow(a, b)
          default:
            return a + b
        }
      }
      case 'math_modulo': {
        const a = num(this.evalValue(child(node, 'A'), ctx))
        const b = num(this.evalValue(child(node, 'B'), ctx))
        return b === 0 ? 0 : a % b
      }
      case 'math_round': {
        const v = num(this.evalValue(child(node, 'num'), ctx))
        const t = field(node, 'type', 'round')
        if (t === 'round_up') return Math.ceil(v)
        if (t === 'round_down') return Math.floor(v)
        return Math.round(v)
      }
      case 'math_single': {
        const v = num(this.evalValue(child(node, 'NUM'), ctx))
        switch (field(node, 'OP', 'ROOT')) {
          case 'ABS':
            return Math.abs(v)
          case 'NEG':
            return -v
          case 'LN':
            return Math.log(v)
          case 'LOG10':
            return Math.log10(v)
          case 'EXP':
            return Math.exp(v)
          case 'POW10':
            return Math.pow(10, v)
          default:
            return Math.sqrt(v)
        }
      }
      case 'math_trig': {
        const v = num(this.evalValue(child(node, 'num'), ctx))
        const rad = (v * Math.PI) / 180
        switch (field(node, 'type', 'sin')) {
          case 'cos':
            return Math.cos(rad)
          case 'tan':
            return Math.tan(rad)
          case 'asin':
            return (Math.asin(v) * 180) / Math.PI
          case 'acos':
            return (Math.acos(v) * 180) / Math.PI
          case 'atan':
            return (Math.atan(v) * 180) / Math.PI
          default:
            return Math.sin(rad)
        }
      }
      case 'math_number_property': {
        const v = num(this.evalValue(child(node, 'num'), ctx))
        switch (field(node, 'type', 'EVEN')) {
          case 'ODD':
            return Math.abs(v % 2) === 1
          case 'PRIME':
            return this.isPrime(v)
          case 'COMPOSITE':
            return v > 1 && !this.isPrime(v)
          case 'WHOLE':
            return Number.isInteger(v)
          case 'POSITIVE':
            return v > 0
          case 'NEGATIVE':
            return v < 0
          default:
            return v % 2 === 0
        }
      }
      case 'random':
      case 'random_num': {
        const from = Math.ceil(num(this.evalValue(child(node, 'a'), ctx)))
        const to = Math.floor(num(this.evalValue(child(node, 'b'), ctx)))
        if (to < from) return from
        return Math.floor(Math.random() * (to - from + 1)) + from
      }
      case 'divisible_by': {
        const a = num(this.evalValue(child(node, 'A'), ctx))
        const b = num(this.evalValue(child(node, 'B'), ctx))
        return b !== 0 && a % b === 0
      }
      case 'logic_compare': {
        const a = this.evalValue(child(node, 'A'), ctx)
        const b = this.evalValue(child(node, 'B'), ctx)
        const op = field(node, 'OP', 'EQ')
        const na = num(a)
        const nb = num(b)
        const numeric = typeof a === 'number' || typeof b === 'number' || (a !== '' && b !== '' && !isNaN(a) && !isNaN(b))
        if (op === 'EQ') return numeric ? na === nb : a === b
        if (op === 'NEQ') return numeric ? na !== nb : a !== b
        if (op === 'LT') return na < nb
        if (op === 'LTE') return na <= nb
        if (op === 'GT') return na > nb
        if (op === 'GTE') return na >= nb
        return false
      }
      case 'logic_operation': {
        const a = bool(this.evalValue(child(node, 'A'), ctx))
        const b = bool(this.evalValue(child(node, 'B'), ctx))
        return field(node, 'type', 'and') === 'or' ? a || b : a && b
      }
      case 'logic_negate':
        return !bool(this.evalValue(child(node, 'logic'), ctx))
      case 'text_join': {
        let text = ''
        let joined = false
        for (let i = 0; i < 20; i++) {
          const item = child(node, 'ADD' + i)
          if (!item) continue
          joined = true
          text += str(this.evalValue(item, ctx))
        }
        if (joined) return text
        return str(this.evalValue(child(node, 'A'), ctx)) + str(this.evalValue(child(node, 'B'), ctx))
      }
      case 'text_length':
        return str(this.evalValue(child(node, 'text'), ctx)).length
      case 'text_contain':
        return str(this.evalValue(child(node, 'A'), ctx)).includes(str(this.evalValue(child(node, 'B'), ctx)))
      case 'text_select': {
        const text = str(this.evalValue(child(node, 'text'), ctx))
        const index = Math.floor(num(this.evalValue(child(node, 'start_index'), ctx), 1))
        return index >= 1 && index <= text.length ? text[index - 1] : ''
      }
      case 'text_split': {
        const text = str(this.evalValue(child(node, 'TEXT_TO_SPLIT'), ctx))
        const delim = str(this.evalValue(child(node, 'SPLIT_TEXT'), ctx))
        return text.split(delim)
      }
      case 'convert_type': {
        const value = this.evalValue(child(node, 'text'), ctx)
        const t = field(node, 'type', 'string')
        if (t === 'number') return num(value)
        if (t === 'boolean') return bool(value)
        return str(value)
      }
      case 'get_time': {
        const d = new Date()
        switch (field(node, 'time', 'year')) {
          case 'month':
            return d.getMonth() + 1
          case 'date':
            return d.getDate()
          case 'weekday':
            return '星期' + '日一二三四五六'[d.getDay()]
          case 'weekday_num':
            return d.getDay()
          case 'hour':
            return d.getHours()
          case 'minute':
            return d.getMinutes()
          case 'second':
            return d.getSeconds()
          default:
            return d.getFullYear()
        }
      }
      case 'color_picker':
        return field(node, 'color', '#ffb029')
      case 'variables_get': {
        const id = field(node, 'variable', '?')
        return this.variables[id] ?? 0
      }
      case 'list_get':
      case 'pure_list_get': {
        const id = field(node, 'list', '?')
        return this.lists[id] || []
      }
      case 'list_item': {
        const list = this.evalValue(child(node, 'list'), ctx)
        if (!Array.isArray(list) || !list.length) return ''
        if (field(node, 'item', 'any') === 'last') return list[list.length - 1]
        const idx = Math.floor(num(this.evalValue(child(node, 'list_index'), ctx), 1))
        return list[idx - 1] ?? ''
      }
      case 'list_length': {
        const list = this.evalValue(child(node, 'list'), ctx)
        return Array.isArray(list) ? list.length : 0
      }
      case 'list_is_exist': {
        const list = this.evalValue(child(node, 'list'), ctx)
        return Array.isArray(list) && list.includes(this.evalValue(child(node, 'list_item_value'), ctx))
      }
      case 'list_index_of': {
        const list = this.evalValue(child(node, 'list'), ctx)
        if (!Array.isArray(list)) return 0
        const idx = list.indexOf(this.evalValue(child(node, 'list_item_value'), ctx))
        return idx < 0 ? 0 : idx + 1
      }
      case 'temporary_list': {
        const items = []
        for (let i = 0; i < 20; i++) {
          const item = child(node, 'ITEM' + i)
          if (item) items.push(this.evalValue(item, ctx))
        }
        if (items.length) return items
        const list = this.evalValue(child(node, 'list'), ctx)
        return Array.isArray(list) ? [...list] : []
      }
      case 'coordinate_of_sprite': {
        const actor = this.resolveActor(field(node, 'sprite', '--self'), ctx.actor)
        if (field(node, 'coordinate', 'x') === 'y') return actor ? actor.y : 0
        return actor ? actor.x : 0
      }
      case 'get_screens': {
        const screenId = field(node, 'screen_id', '')
        if (screenId && screenId !== '?') return screenId
        return this.currentSceneId || (this.project?.scenes?.currentSceneId ?? '')
      }
      case 'style_of_sprite': {
        const actor = this.resolveActor(field(node, 'sprite', '--self'), ctx.actor)
        if (!actor) return 0
        const data = this.project.actors.actorsDict[actor.id]
        return data ? data.styles.indexOf(actor.styleId) + 1 : 1
      }
      case 'appearance_of_sprite': {
        const actor = this.resolveActor(field(node, 'sprite', '--self'), ctx.actor)
        if (!actor) return 0
        const size = this.actorSize(actor)
        switch (field(node, 'appearance', 'scale')) {
          case 'width':
            return Math.round(size.w)
          case 'height':
            return Math.round(size.h)
          case 'direction':
            return actor.rotation
          default:
            return actor.scale
        }
      }
      case 'effect_of_sprite': {
        const actor = this.resolveActor(field(node, 'sprite', '--self'), ctx.actor)
        return actor ? actor.effects[field(node, 'effect', '0')] || 0 : 0
      }
      case 'distance_to': {
        const actor = this.resolveActor(field(node, 'sprite', '--self'), ctx.actor)
        if (!actor) return 0
        if (field(node, 'sprite', '') === '--mouse') {
          return Math.hypot(this.mouse.x - actor.x, this.mouse.y - actor.y)
        }
        const other = this.resolveActor(field(node, 'sprite', ''), ctx.actor)
        return other ? Math.hypot(other.x - actor.x, other.y - actor.y) : 0
      }
      case 'bump_into': {
        const a = this.resolveActor(field(node, 'sprite', '--self'), ctx.actor)
        const b = this.resolveActor(field(node, 'sprite1', '--mouse'), ctx.actor)
        if (!a || !b) return false
        return this.hit(a, b)
      }
      case 'bump_into_color': {
        const actor = this.resolveActor(field(node, 'sprite', '--self'), ctx.actor)
        if (!actor) return false
        return this.touchingColor(actor, field(node, 'color', '#ffb029'))
      }
      case 'out_of_boundary': {
        const actor = ctx.actor
        if (!actor) return false
        const size = this.actorSize(actor)
        const halfW = this.stageSize.width / 2
        const halfH = this.stageSize.height / 2
        const b = field(node, 'boundary', '0')
        if (b === '2') return actor.y + size.h / 2 > halfH
        if (b === '3') return actor.y - size.h / 2 < -halfH
        if (b === '1') return actor.x - size.w / 2 < -halfW
        if (b === '4') return actor.x + size.w / 2 > halfW
        return actor.x + size.w / 2 > halfW || actor.x - size.w / 2 < -halfW || actor.y + size.h / 2 > halfH || actor.y - size.h / 2 < -halfH
      }
      case 'mouse_down': {
        const target = field(node, 'sprite', '--screen')
        const t = field(node, 'type', 'click')
        if (t === 'click') return this.mouse.clickActor === (target === '--screen' ? '--screen' : target)
        return this.mouse.down
      }
      case 'check_key': {
        const key = String(field(node, 'key', '65'))
        if (key === 'any') return this.keys.size > 0
        return this.keys.has(key)
      }
      case 'get_mouse_info':
        return field(node, 'type', 'x') === 'y' ? this.mouse.y : this.mouse.x
      case 'get_stage_info':
        return field(node, 'type', 'width') === 'height' ? this.stageSize.height : this.stageSize.width
      case 'timer':
        return this.timerPaused ? this.timerValue / 1000 : (this.timerValue + performance.now() - this.timerStart) / 1000
      case 'get_styles': {
        const id = field(node, 'style_id', '')
        return this.project.styles.stylesDict[id] ? id : id
      }
      case 'broadcast_input':
        return field(node, 'message', 'Hi')
      case 'get_play_audio':
      case 'get_stop_audio':
        return field(node, 'audio_id', 'all_audio')
      case 'received_broadcast':
        return !!this.lastBroadcast && this.lastBroadcast === this.readMessage(node)
      case 'get_current_clone_index': {
        const actor = ctx && ctx.actor
        return actor && actor.isClone ? actor.cloneIndex : 0
      }
      case 'get_clone_num': {
        const sourceId = this.cloneSourceId(
          field(node, 'sprite', '--self'),
          ctx && ctx.actor
        )
        return Object.values(this.actors).filter(
          (a) => a.isClone && a.sourceId === sourceId
        ).length
      }
      case 'get_clone_index_property': {
        const sourceId = this.cloneSourceId(
          field(node, 'sprite', '--self'),
          ctx && ctx.actor
        )
        const index = Math.floor(num(this.evalValue(child(node, 'index'), ctx)))
        const clone = this.findClone(sourceId, index)
        return this.cloneProperty(clone, field(node, 'attribute', 'style_index'))
      }
      case 'traverse_number_param':
      case 'traverse_number_value': {
        const name = field(node, 'TEXT', 'i') || 'i'
        if (
          ctx &&
          ctx.loopVars &&
          Object.prototype.hasOwnProperty.call(ctx.loopVars, name)
        ) {
          return num(ctx.loopVars[name], 0)
        }
        return num(ctx && ctx.loopVar, 0)
      }
      case 'self_listen_value':
      case 'self_listen_param':
        return ctx && ctx.messageParam !== undefined ? ctx.messageParam : 0
      case 'get_answer':
        return this.answer
      case 'procedures_2_parameter':
      case 'procedures_2_stable_parameter': {
        const name = field(node, 'param_name', '')
        if (ctx && ctx.params && name in ctx.params) return ctx.params[name]
        return 0
      }
      default:
        return 0
    }
  }

  /* ------------------------------ 辅助 ------------------------------ */

  sleep(seconds, gen, actor) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.aborted(gen, actor)) reject(ABORT)
        else resolve()
      }, Math.max(0, seconds) * 1000)
      this._timers = this._timers || []
      this._timers.push(timer)
    })
  }

  async tween(actor, tx, ty, seconds, gen) {
    const sx = actor.x
    const sy = actor.y
    const start = performance.now()
    const duration = seconds * 1000
    return new Promise((resolve, reject) => {
      const step = () => {
        if (this.aborted(gen, actor)) return reject(ABORT)
        const t = Math.min(1, (performance.now() - start) / duration)
        actor.x = sx + (tx - sx) * t
        actor.y = sy + (ty - sy) * t
        this.notify()
        if (t < 1) requestAnimationFrame(step)
        else resolve()
      }
      requestAnimationFrame(step)
    })
  }

  async fadeActor(actor, target, seconds, gen) {
    const start = actor.opacity
    const t0 = performance.now()
    return new Promise((resolve, reject) => {
      const step = () => {
        if (this.aborted(gen, actor)) return reject(ABORT)
        const t = Math.min(1, (performance.now() - t0) / (seconds * 1000))
        actor.opacity = start + (target - start) * t
        this.notify()
        if (t < 1) requestAnimationFrame(step)
        else {
          actor.visible = target > 0.01
          resolve()
        }
      }
      requestAnimationFrame(step)
    })
  }

  isPrime(n) {
    n = Math.abs(Math.floor(n))
    if (n < 2) return false
    for (let i = 2; i * i <= n; i++) if (n % i === 0) return false
    return true
  }

  resolveActor(value, self) {
    if (!value) return self
    if (value === '--self') return self
    if (value === '--mouse') return { x: this.mouse.x, y: this.mouse.y, isMouse: true }
    if (value === '--screen' || value === '--edge') return null
    if (value === '--random') return { x: (Math.random() - 0.5) * this.stageSize.width, y: (Math.random() - 0.5) * this.stageSize.height, isRandom: true }
    if (this.actors[value]) return this.actors[value]
    if (self && self.id === value) return self
    return null
  }

  setActorXY(actor, x, y) {
    if (!actor) return
    actor.x = x
    actor.y = y
  }

  moveActor(actor, steps) {
    if (!actor) return
    const rad = ((actor.rotation - 90) * Math.PI) / 180
    actor.x += Math.cos(rad) * steps
    actor.y += Math.sin(rad) * steps * -1
    if (actor.penDown) {
      this.penStrokes.push({
        x1: actor.x - Math.cos(rad) * steps,
        y1: actor.y + Math.sin(rad) * steps,
        x2: actor.x,
        y2: actor.y,
        color: actor.penColor || '#333333',
        size: actor.penSize || 4,
      })
    }
  }

  hit(a, b) {
    const sa = this.actorSize(a)
    const sb = this.actorSize(b)
    return Math.abs(a.x - b.x) < (sa.w + sb.w) / 2 && Math.abs(a.y - b.y) < (sa.h + sb.h) / 2
  }

  /* ---------------------------- 碰到颜色 ---------------------------- */

  parseColor(value) {
    const text = String(value || '').trim()
    const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)
    if (hex) {
      let code = hex[1]
      if (code.length === 3) {
        code = code
          .split('')
          .map((c) => c + c)
          .join('')
      }
      return [
        parseInt(code.slice(0, 2), 16),
        parseInt(code.slice(2, 4), 16),
        parseInt(code.slice(4, 6), 16),
      ]
    }
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(text)
    return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null
  }

  colorClose(a, b, tolerance = 20) {
    if (!a || !b) return false
    return (
      Math.abs(a[0] - b[0]) <= tolerance &&
      Math.abs(a[1] - b[1]) <= tolerance &&
      Math.abs(a[2] - b[2]) <= tolerance
    )
  }

  /** 线段是否与以 (cx, cy) 为中心、halfW/halfH 为半宽的矩形相交。 */
  segmentHitsBox(x1, y1, x2, y2, cx, cy, halfW, halfH) {
    const minX = cx - halfW
    const maxX = cx + halfW
    const minY = cy - halfH
    const maxY = cy + halfH
    if (
      (x1 >= minX && x1 <= maxX && y1 >= minY && y1 <= maxY) ||
      (x2 >= minX && x2 <= maxX && y2 >= minY && y2 <= maxY)
    ) {
      return true
    }
    let t0 = 0
    let t1 = 1
    const dx = x2 - x1
    const dy = y2 - y1
    const p = [-dx, dx, -dy, dy]
    const q = [x1 - minX, maxX - x1, y1 - minY, maxY - y1]
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) {
        if (q[i] < 0) return false
        continue
      }
      const r = q[i] / p[i]
      if (p[i] < 0) {
        if (r > t1) return false
        if (r > t0) t0 = r
      } else {
        if (r < t0) return false
        if (r < t1) t1 = r
      }
    }
    return true
  }

  /** 把背景图按舞台尺寸画到离屏画布，用于取色。 */
  backdropCanvas(styleId) {
    if (!this._backdropCanvases) this._backdropCanvases = new Map()
    if (this._backdropCanvases.has(styleId)) return this._backdropCanvases.get(styleId)
    if (typeof document === 'undefined') return null
    const style = this.project && this.project.styles.stylesDict[styleId]
    if (!style) return null
    const img = this.getImage(styleId)
    if (!img || !img.naturalWidth) return null
    const scale = 0.5
    const width = Math.max(1, Math.round(this.stageSize.width * scale))
    const height = Math.max(1, Math.round(this.stageSize.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    const cover = Math.max(width / img.naturalWidth, height / img.naturalHeight)
    const dw = img.naturalWidth * cover
    const dh = img.naturalHeight * cover
    ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh)
    this._backdropCanvases.set(styleId, canvas)
    return canvas
  }

  touchingColor(actor, colorValue) {
    const want = this.parseColor(colorValue)
    if (!want) return false
    const size = this.actorSize(actor)
    const halfW = Math.max(1, size.w / 2)
    const halfH = Math.max(1, size.h / 2)

    // 1. 画笔轨迹
    for (let i = 0; i < this.penStrokes.length; i++) {
      const s = this.penStrokes[i]
      if (!this.colorClose(this.parseColor(s.color), want)) continue
      const grow = (s.size || 0) / 2
      if (this.segmentHitsBox(s.x1, s.y1, s.x2, s.y2, actor.x, actor.y, halfW + grow, halfH + grow)) {
        return true
      }
    }

    // 2. 背景图取色（没有背景图时舞台是纯色底）
    const scene = this.currentScene()
    const styleId = scene && scene.currentStyleId
    if (!styleId) return this.colorClose([245, 247, 251], want, 8)

    const canvas = this.backdropCanvas(styleId)
    if (!canvas) return false
    const ctx = canvas.getContext('2d')
    const scaleX = canvas.width / this.stageSize.width
    const scaleY = canvas.height / this.stageSize.height
    const steps = 6
    try {
      for (let i = 1; i < steps; i++) {
        for (let j = 1; j < steps; j++) {
          const x = actor.x - halfW + ((halfW * 2) * i) / steps
          const y = actor.y - halfH + ((halfH * 2) * j) / steps
          const px = Math.round(canvas.width / 2 + x * scaleX)
          const py = Math.round(canvas.height / 2 - y * scaleY)
          if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) continue
          const data = ctx.getImageData(px, py, 1, 1).data
          if (data[3] > 24 && this.colorClose([data[0], data[1], data[2]], want, 16)) return true
        }
      }
    } catch (e) {
      // 画布被跨域图片污染时只能依赖画笔轨迹
    }
    return false
  }

  async fireBroadcast(name, param, wait, gen) {
    this.lastBroadcast = name
    const handlers = this.broadcastHandlers[name] || []
    const tasks = handlers.map((h) => {
      const ctx = { actor: h.actor, messageParam: param }
      return this.execStack(h.node, ctx, gen)
    })
    if (wait) await Promise.all(tasks)
    else tasks.forEach((t) => t.catch(() => {}))
  }

  stopAll() {
    this.stop()
  }

  restart() {
    const project = this.project
    this.stop()
    setTimeout(() => this.start(project), 0)
  }

  /* 事件入口 */
  pointerDown(x, y, actorId) {
    this.mouse.down = true
    this.mouse.x = x
    this.mouse.y = y
    this.mouse.clickActor = actorId || '--screen'
    this.swipeStart = { x, y }
    const handlers = this.tapHandlers[actorId || '--screen'] || []
    handlers.forEach((h) => {
      this.spawn(h.node, { actor: h.actor })
    })
  }

  pointerUp() {
    this.mouse.down = false
    if (this.swipeStart && this.swipeHandlers.length) {
      const dx = this.mouse.x - this.swipeStart.x
      const dy = this.mouse.y - this.swipeStart.y
      const threshold = 40
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= threshold) {
        const direction =
          Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'up' : 'down'
        this.swipeHandlers
          .filter((h) => h.direction === direction)
          .forEach((h) => this.spawn(h.node, { actor: h.actor }))
      }
    }
    this.swipeStart = null
  }

  pointerMove(x, y) {
    this.mouse.x = x
    this.mouse.y = y
  }

  keyDown(keyCode) {
    this.keys.add(String(keyCode))
    this.keyHandlers
      .filter(
        (h) =>
          (h.type || 'down') === 'down' &&
          (String(h.key) === String(keyCode) || h.key === 'any')
      )
      .forEach((h) => this.spawn(h.node, { actor: h.actor }))
  }

  keyUp(keyCode) {
    this.keys.delete(String(keyCode))
    this.keyHandlers
      .filter(
        (h) =>
          h.type === 'up' && (String(h.key) === String(keyCode) || h.key === 'any')
      )
      .forEach((h) => this.spawn(h.node, { actor: h.actor }))
  }

  playAudio(id, wait, gen) {
    const audio = this.project.audios.audiosDict[id]
    if (!audio || !audio.url) return Promise.resolve()
    try {
      const el = new Audio(audio.url)
      el.play().catch(() => {})
      if (!wait) return Promise.resolve()
      return new Promise((resolve) => {
        el.onended = resolve
        el.onerror = resolve
      })
    } catch (e) {
      return Promise.resolve()
    }
  }

  stopAudio() {
    // 简化：停止所有由引擎创建的音频
    this._audios = this._audios || []
    this._audios.forEach((a) => {
      try {
        a.pause()
      } catch (e) {
        /* ignore */
      }
    })
  }

  speak(text) {
    if (typeof speechSynthesis === 'undefined' || !text) return
    try {
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'zh-CN'
      speechSynthesis.speak(u)
    } catch (e) {
      /* ignore */
    }
  }

  findProcedure(name) {
    const project = this.project
    if (!project) return null
    const entry = this.findProcedureEntry(name)
    const lists = []
    Object.values(project.actors.actorsDict || {}).forEach((a) => lists.push(a.nekoBlockJsonList))
    Object.values(project.scenes.scenesDict || {}).forEach((s) => lists.push(s.nekoBlockJsonList))
    Object.values(project.procedures.proceduresDict || {}).forEach((p) => lists.push(p.nekoBlockJsonList))
    let found = null
    const walk = (node) => {
      if (!node || found) return
      if (node.type === 'procedures_2_defnoreturn' || node.type === 'procedures_2_defreturn') {
        // NAME 存的是 procId，同时兼容旧文件的函数名
        const nodeName = field(node, 'NAME', '')
        if (nodeName === name || (entry && (node.id === entry.id || nodeName === entry.name))) {
          found = node
          return
        }
      }
      Object.values(node.statements || {}).forEach(walk)
      Object.values(node.inputs || {}).forEach(walk)
      walk(node.next)
    }
    lists.forEach((list) => (list || []).forEach(walk))
    return found
  }

  findProcedureEntry(name) {
    const project = this.project
    if (!project || !name) return null
    const dict = (project.procedures && project.procedures.proceduresDict) || {}
    if (dict[name]) return dict[name]
    return (
      Object.values(dict).find((proc) => proc && (proc.name === name || proc.id === name)) || null
    )
  }

  async procedureArgs(node, ctx, proc) {
    const values = {}
    const params = ((proc && proc.params) || []).filter(
      (param) => param && param.type !== 'Label' && param.type !== 'Icon'
    )
    for (let index = 0; index < params.length; index++) {
      const param = params[index]
      // KittenN 调用块的参数输入名是参数 id，旧文件可能是 ARG0 / PARAMS0；
      // Custom 参数是调用块上的下拉字段，直接读取字段值。
      const valueNode =
        (param.id && child(node, param.id)) ||
        child(node, 'ARG' + index) ||
        child(node, 'PARAMS' + index)
      let value
      if (valueNode) {
        value = await this.evalValueAsync(valueNode, ctx)
      } else if (param.id && node.fields && node.fields[param.id] !== undefined) {
        value = node.fields[param.id]
      } else if (param.default_value !== undefined && param.default_value !== '') {
        value =
          param.type === 'Boolean'
            ? param.default_value === 'true'
            : param.default_value
      } else {
        value = 0
      }
      if (param.id) values[param.id] = value
      if (param.name) values[param.name] = value
    }
    return values
  }

  async callProcedure(node, ctx, gen) {
    const name = field(node, 'NAME', '')
    const def = this.findProcedure(name)
    if (!def) return
    const proc = this.findProcedureEntry(name)
    const params = await this.procedureArgs(node, ctx, proc)
    const callCtx = { ...ctx, params: { ...(ctx.params || {}), ...params } }
    try {
      await this.execStack(statement(def, 'STACK'), callCtx, gen)
    } catch (error) {
      if (error && typeof error === 'object' && '__return' in error) return
      throw error
    }
  }

  async callProcedureValue(node, ctx) {
    const name = field(node, 'NAME', '')
    const def = this.findProcedure(name)
    if (!def) return 0
    const proc = this.findProcedureEntry(name)
    const params = await this.procedureArgs(node, ctx, proc)
    const callCtx = { ...ctx, params: { ...(ctx.params || {}), ...params } }
    const gen = this.generation
    try {
      // 完整执行函数体（内部会 await 等待/动画），return 时抛出 __return
      await this.execStack(statement(def, 'STACK'), callCtx, gen)
    } catch (e) {
      if (e && typeof e === 'object' && '__return' in e) return e.__return
      throw e
    }
    return 0
  }
}

export const engine = new RuntimeEngine()
