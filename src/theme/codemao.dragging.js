import * as Blockly from 'blockly'

export const CONNECTION_EFFECT_DURATION = 150
export const CONNECTION_EFFECT_RADIUS = 15

export function connectionEffect(block) {
  const workspace = block.workspace
  workspace.getAudioManager().play('click')
  if (workspace.scale < 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const point = workspace.getSvgXY(block.getSvgRoot())
  if (block.outputConnection) {
    point.x += (block.RTL ? 3 : -3) * workspace.scale
    point.y += 13 * workspace.scale
  } else point.y += 3 * workspace.scale

  // KittenN expands a small solid white dot, rather than Blockly's grey ring.
  const circle = Blockly.utils.dom.createSvgElement(
    Blockly.utils.Svg.CIRCLE,
    { cx: point.x, cy: point.y, r: 0, fill: '#fff', 'pointer-events': 'none' },
    workspace.getParentSvg()
  )
  const animation = circle.animate(
    [
      { r: '0px', opacity: 1 },
      { r: `${CONNECTION_EFFECT_RADIUS * workspace.scale}px`, opacity: 0 }
    ],
    { duration: CONNECTION_EFFECT_DURATION, easing: 'linear' }
  )
  animation.onfinish = animation.oncancel = () => circle.remove()
}

export class CodemaoBlockDragStrategy extends Blockly.dragging.BlockDragStrategy {
  getTargetBlock() {
    const target = super.getTargetBlock()
    useCodemaoDragStrategy(target)
    return target
  }

  // These two Blockly 13 hooks own only the UI feedback. Connection checking,
  // previews, keyboard placement, event groups and undo stay in the base class.
  disconnectBlock(healStack) {
    this.block.unplug(healStack)
    this.workspace.getAudioManager().play('disconnect')
  }

  applyConnections({ local, neighbour }) {
    local.connect(neighbour)
    const connected = (local.isSuperior() ? neighbour : local).getSourceBlock()
    const root = this.block.getRootBlock()

    // 插到链条中间时，原来的下方积木会被重新挂到被拖积木的 next 上。
    // Blockly 只在 render() 里调用 tightenChildrenEfficiently()，这条路径
    // 不会触发重绘，下方积木会保留旧的相对位置。连接后主动重绘两端，
    // 保证整条链严格对齐。
    for (const block of [this.block, connected]) {
      if (block && !block.isDeadOrDying()) block.render()
    }

    Blockly.renderManagement.finishQueuedRenders().then(() => {
      if (!connected.isDeadOrDying()) connectionEffect(connected)
      setTimeout(() => {
        if (!root.isDeadOrDying()) root.bringToFront()
      }, 0)
    })
  }
}

export function useCodemaoDragStrategy(block) {
  // Blockly 13 has no strategy getter/registry. Replace only its default;
  // explicit strategies (such as dragging a loop variable) remain in charge.
  if (
    block instanceof Blockly.BlockSvg &&
    block.dragStrategy.constructor === Blockly.dragging.BlockDragStrategy
  )
    block.setDragStrategy(new CodemaoBlockDragStrategy(block))
}

export function positionFieldReporter(block, field) {
  const rect = field.getSvgRoot().getBoundingClientRect()
  useCodemaoDragStrategy(block)
  block.render()
  const point = Blockly.utils.svgMath.screenToWsCoordinates(
    block.workspace,
    new Blockly.utils.Coordinate(rect.x, rect.y)
  )
  block.moveBy(point.x, point.y)
  return block
}

class FieldReporterDragStrategy extends CodemaoBlockDragStrategy {
  constructor(block, createReporter) {
    super(block)
    this.createReporter = createReporter
    this.fieldName = null
  }

  getTargetBlock() {
    const name = this.fieldName
    this.fieldName = null
    const field = name && !this.block.workspace.isFlyout && this.block.getField(name)
    const copy = field && this.createReporter(this.block, name)
    return copy ? positionFieldReporter(copy, field) : super.getTargetBlock()
  }
}

// Any reporter-role field can drag out its bound value. Definitions supply only
// the model factory; hit testing, flyout behavior and placement are shared.
export function installFieldReporterDrag(block, createReporter) {
  if (block.dragStrategy instanceof FieldReporterDragStrategy) return
  const strategy = new FieldReporterDragStrategy(block, createReporter)
  block.setDragStrategy(strategy)
  block.getSvgRoot().addEventListener('pointerdown', (event) => {
    const target = event.target.closest('[data-boxy-reporter]')
    // Blockly initializes a newly appended field's SVG before assigning its
    // name. Resolve the live field on pointerdown instead of caching that name.
    const field =
      target &&
      block.inputList
        .flatMap((input) => input.fieldRow)
        .find((field) => field.getSvgRoot() === target)
    strategy.fieldName = field?.name ?? null
  })
}

class ShadowReporterDragStrategy extends CodemaoBlockDragStrategy {
  constructor(block, shadowType, reporterType, createReporter) {
    super(block)
    this.shadowType = shadowType
    this.reporterType = reporterType
    this.createReporter = createReporter || null
    this.shadowBlock = null
  }

  getTargetBlock() {
    if (this.block.workspace.isFlyout) return super.getTargetBlock()
    const shadow = this.shadowBlock
    this.shadowBlock = null
    if (
      !shadow ||
      shadow.isDeadOrDying?.() ||
      shadow.type !== this.shadowType ||
      shadow.getParent() !== this.block
    ) {
      return super.getTargetBlock()
    }
    const workspace = this.block.workspace
    const xy = shadow.getRelativeToSurfaceXY()
    const name = shadow.getFieldValue?.('TEXT') || 'i'
    let reporter = null
    try {
      if (this.createReporter) {
        reporter = this.createReporter(shadow, this.block, xy)
        if (reporter) {
          if (reporter.initSvg) reporter.initSvg()
          if (reporter.render) reporter.render()
        }
      } else {
        reporter = workspace.newBlock(this.reporterType)
        reporter.setFieldValue(name, 'TEXT')
        if (reporter.initSvg) reporter.initSvg()
        reporter.render()
      }
      if (reporter) {
        reporter.moveBy(xy.x, xy.y)
        if (reporter.select) reporter.select()
        useCodemaoDragStrategy(reporter)
      }
    } catch (e) {
      reporter = null
    }
    return reporter || super.getTargetBlock()
  }
}

/**
 * 让 C 形积木里的参数影子可以拖出来：拖动参数时创建一个独立的取值积木。
 * options.createReporter(shadow, block, xy) 可自定义生成逻辑。
 */
export function installShadowReporterDrag(block, shadowType, reporterType, options = {}) {
  const strategy = new ShadowReporterDragStrategy(
    block,
    shadowType,
    reporterType,
    options.createReporter
  )
  block.setDragStrategy(strategy)
  const svgRoot = block.getSvgRoot?.()
  if (!svgRoot) return
  svgRoot.addEventListener('pointerdown', (event) => {
    const target = event.target?.closest?.('.blocklyShadow')
    const id = target?.getAttribute('data-id')
    const shadow = id ? block.workspace.getBlockById(id) : null
    strategy.shadowBlock =
      shadow &&
      shadow.isShadow() &&
      shadow.type === shadowType &&
      shadow.getParent() === block
        ? shadow
        : null
  })
}

export class CodemaoDragger extends Blockly.dragging.Dragger {
  constructor(draggable) {
    super(draggable)
    useCodemaoDragStrategy(draggable)
  }
}
