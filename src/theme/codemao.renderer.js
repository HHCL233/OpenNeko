import * as Blockly from 'blockly'

import { installEffects, themeCSS } from './codemao.effects.js'
import { describeBlock, isValueContainer } from './codemao.layout.js'
import {
  capsulePath,
  containerCapPath,
  containerRadius,
  containerSocketPath,
  iconDataUrl,
  measureFieldText,
  METRICS,
  previewFieldWidth,
  rendererConstants,
  reporterWidth,
  START_HAT,
  startHatPath
} from './codemao.style.js'

const { Types } = Blockly.blockRendering

/**
 * 行宽在极端情况下可能还没测量出来（例如粘贴后立即绘制）。
 * 这个值会直接拼进 SVG path，一旦是 undefined / NaN，整条轮廓就会失效，
 * 积木会整体“消失”，所以这里统一兜底成 0。
 */
const rowWidth = (row) => {
  const width = row.boxyNaturalWidth ?? row.width
  return Number.isFinite(width) ? width : 0
}

/**
 * 形状规则来自 boxy-next 的 KittenN 复刻：扁平连接、胶囊取值、
 * 40px 语句行与固定圆角。颜色仍由 codemao.theme.js 提供。
 */
export class CustomConstantsProvider extends Blockly.zelos.ConstantProvider {
  constructor() {
    super()
    Object.assign(this, rendererConstants)

    // 颜色字段渲染成独立色块，而不是把整个积木染色。
    this.FIELD_COLOUR_FULL_BLOCK = false
    this.FIELD_COLOUR_DEFAULT_WIDTH = 22
    this.FIELD_COLOUR_DEFAULT_HEIGHT = 18

    // Blockly 13 的 Zelos 默认让「单字段取值积木」整块变成输入框，
    // 会把积木底色替换成 FIELD_BORDER_RECT_COLOUR，这里关闭该行为。
    this.FULL_BLOCK_FIELDS = false
  }

  /**
   * @override
   */
  setFontConstants_(theme) {
    super.setFontConstants_(theme)
    this.FIELD_BORDER_RECT_HEIGHT = METRICS.field
    this.FIELD_DROPDOWN_BORDER_RECT_HEIGHT = METRICS.field
    this.FIELD_BORDER_RECT_Y_PADDING = Math.max(
      0,
      (METRICS.field - this.FIELD_TEXT_HEIGHT) / 2
    )
  }

  /**
   * @override
   */
  makeNotch() {
    return {
      type: this.SHAPES.NOTCH,
      width: 0,
      height: 0,
      pathLeft: '',
      pathRight: ''
    }
  }

  /**
   * @override
   */
  makeInsideCorners() {
    return {
      width: 0,
      height: 0,
      pathTop: '',
      pathBottom: '',
      rightWidth: 0,
      rightHeight: 0,
      pathTopRight: '',
      pathBottomRight: ''
    }
  }

  /**
   * @override
   */
  makeHexagonal() {
    const shape = super.makeHexagonal()
    const maxWidth = this.MAX_DYNAMIC_CONNECTION_SHAPE_WIDTH
    shape.width = (height) => Math.min(height / 2, maxWidth)
    const path = (height, right, up) => {
      const x = right ? 1 : -1
      const y = up ? -1 : 1
      const width = shape.width(height)
      const half = height / 2
      return `h ${x * 4} a 3,3 0 0 ${right === up ? 0 : 1} ${x * 2},${y}
        l ${x * (width - 7)},${y * (half - 2)}
        a 2,2 0 0 ${right === up ? 0 : 1} 0,${y * 2}
        l ${-x * (width - 7)},${y * (half - 2)}
        a 3,3 0 0 ${right === up ? 0 : 1} ${-x * 2},${y} h ${-x * 4}`
    }
    shape.pathDown = (height) => path(height, false, false)
    shape.pathUp = (height) => path(height, false, true)
    shape.pathRightDown = (height) => path(height, true, false)
    shape.pathRightUp = (height) => path(height, true, true)
    return shape
  }

  /**
   * 竖直值容器两侧共用同一锚点，避免普通取值积木被 Zelos 拉伸。
   * @override
   */
  shapeFor(connection) {
    const shape = super.shapeFor(connection)
    const { INPUT_VALUE, OUTPUT_VALUE } = Blockly.ConnectionType
    const block =
      connection.type === OUTPUT_VALUE
        ? connection.getSourceBlock()
        : connection.type === INPUT_VALUE
          ? connection.targetBlock()
          : null
    if (!isValueContainer(block)) return shape
    return {
      ...shape,
      valueContainer: true,
      connectionOffsetY: () => 0,
      ...(shape.type === this.SHAPES.ROUND && {
        width: containerRadius,
        pathDown: (height) => containerCapPath(height),
        pathUp: (height) => containerCapPath(height, true)
      })
    }
  }

  /**
   * @override
   */
  createDom(svg, tagName, selector) {
    super.createDom(svg, tagName, selector)
    // Blockly 10 的 createDom 第三个参数是 CSS 选择器；
    // 滤镜定义在各工作区自己的 SVG 里。
    installEffects(svg, this.randomIdentifier)
  }

  /**
   * @override
   */
  getCSS_(selector) {
    return [...super.getCSS_(selector), ...themeCSS(selector)]
  }
}

class CustomRenderInfo extends Blockly.zelos.RenderInfo {
  constructor(renderer, block) {
    super(renderer, block)
    this.layout = describeBlock(block)
  }

  /**
   * @override
   */
  populateTopRow_() {
    super.populateTopRow_()
    if (this.layout.preview) this.topRow.minHeight = this.layout.headerInset
    if (this.layout.hat) this.topRow.minHeight = METRICS.rowInset
    if (!this.layout.statementLayout) {
      this.topRow.minHeight = this.layout.reporterInset
      for (const element of this.topRow.elements) element.width = 0
    }
  }

  /**
   * @override
   */
  populateBottomRow_() {
    super.populateBottomRow_()
    if (this.layout.preview) this.bottomRow.minHeight = this.layout.headerInset
    if (this.layout.hat) {
      this.bottomRow.minHeight =
        this.layout.tail && this.layout.inputs.at(-1) === this.layout.tail
          ? 0
          : METRICS.rowInset
      if (!this.bottomRow.minHeight) {
        for (const element of this.bottomRow.elements) element.height = 0
      }
    } else if (!this.layout.statementLayout) {
      this.bottomRow.minHeight = this.layout.reporterInset
      for (const element of this.bottomRow.elements) element.width = 0
    } else if (
      this.layout.preview &&
      this.layout.inputs.at(-1)?.type === Blockly.inputs.inputTypes.STATEMENT
    ) {
      this.bottomRow.minHeight = this.layout.metrics.bottomRowHeight
    }
  }

  /**
   * @override
   */
  createRows_() {
    if (this.isInsertionMarker && !this.outputConnection) {
      this.createMarkerRows_()
      return
    }
    super.createRows_()
    for (const row of this.rows) {
      for (const element of row.elements) {
        if (
          Types.isField(element) &&
          element.field instanceof Blockly.FieldLabel &&
          element.field.isVisible()
        ) {
          const text = element.field.getTextElement()
          if (text && element.field.previewPadding === undefined)
            element.width = measureFieldText(element.field)
          if (this.layout.emptyBoolean)
            element.width = this.layout.metrics.booleanContent
        }
      }
    }
    if (!this.layout.statementLayout) {
      for (const row of this.inputRows) {
        row.minHeight = this.layout.shadow
          ? this.layout.rowHeight
          : Math.max(row.minHeight, this.layout.rowHeight)
      }
      return
    }

    // Blockly 把 “else” 之类的标签直接挂在语句输入上，
    // 这里把它们移到语句槽上方的圆角横条里。
    const rows = []
    for (const row of this.rows) {
      if (row.hasStatement) {
        const statement = row.getLastInput()
        if (this.layout.tail?.connection === statement.connectionModel) {
          statement.height = statement.connectedBlockHeight || 0
          row.minHeight = 0
        } else if (!statement.connectedBlock) {
          statement.height = this.layout.metrics.cavityHeight
        }
        const fields = row.elements.filter(
          (element) => Types.isField(element) || Types.isIcon(element)
        )
        if (fields.length) {
          const header = new Blockly.blockRendering.InputRow(this.constants_)
          header.hasDummyInput = true
          header.minHeight = METRICS.rowHeight
          header.elements = fields
          row.elements = row.elements.filter(
            (element) => !fields.includes(element)
          )
          rows.push(header)
        }
      } else if (Types.isInputRow(row)) {
        row.minHeight = Math.max(row.minHeight, METRICS.rowHeight)
      }
      rows.push(row)
    }
    this.rows = rows
    this.inputRows = rows.filter((row) => Types.isInputRow(row))
  }

  createMarkerRows_() {
    // 只测量语句骨架：默认参数积木保留在模型里，但不参与轮廓。
    this.populateTopRow_()
    const header = new Blockly.blockRendering.InputRow(this.constants_)
    header.hasDummyInput = true
    header.minHeight = METRICS.rowHeight
    this.rows.push(this.topRow, header)
    this.inputRows.push(header)
    for (const input of this.layout.inputs) {
      if (input.type !== Blockly.inputs.inputTypes.STATEMENT) continue
      const row = new Blockly.blockRendering.InputRow(this.constants_)
      this.addInput_(input, row)
      this.rows.push(row)
      this.inputRows.push(row)
    }
    this.populateBottomRow_()
    this.rows.push(this.bottomRow)
  }

  /**
   * @override
   */
  getSpacerRowHeight_(prev, next) {
    if (this.layout.hat) {
      if (Types.isTopRow(prev) || Types.isBottomRow(next)) return 0
      if (prev.hasStatement || next.hasStatement) return METRICS.rowInset
    }
    if (!this.layout.statementLayout) {
      return super.getSpacerRowHeight_(prev, next)
    }
    if (prev.hasStatement && next.hasStatement) return METRICS.statementHeight
    if (next.hasStatement) return this.layout.headerInset
    if (prev.hasStatement) return METRICS.rowInset
    if (Types.isTopRow(prev) || Types.isBottomRow(next)) return 0
    return super.getSpacerRowHeight_(prev, next)
  }

  /**
   * @override
   */
  getDesiredRowWidth_(row) {
    if (this.layout.hat && Types.isInputRow(row) && !row.hasStatement) {
      return row.boxyNaturalWidth ?? row.width
    }
    return super.getDesiredRowWidth_(row)
  }

  /**
   * @override
   */
  computeBounds_() {
    super.computeBounds_()
    for (const row of this.inputRows) {
      if (!row.hasStatement) row.boxyNaturalWidth = row.width
    }
  }

  finalizeVerticalAlignment_() {
    // 扁平连接不需要 notch 留白。
  }

  /**
   * @override
   */
  getNegativeSpacing_() {
    return 0
  }

  /**
   * @override
   */
  getInRowSpacing_(prev, next) {
    if (this.layout.valueContainer && (!prev || !next)) {
      if (!prev) return 0
      return this.layout.metrics.endPadding
    }
    if (this.layout.hat) {
      if (
        (prev && Types.isStatementInput(prev)) ||
        (next && Types.isStatementInput(next))
      )
        return 0
      if (!prev && this.layout.headerInputs.includes(next?.parentInput))
        return START_HAT.labelPadding
    }
    if (this.layout.preview) {
      if (this.layout.unaryBoolean && (!prev || !next)) return METRICS.rowInset
      if (this.layout.predicateSelector && !next) return METRICS.rowInset
    }
    if (
      this.layout.preview &&
      this.layout.shadow &&
      !this.layout.emptyBoolean
    ) {
      if (!prev || !next) return -this.constants_.MEDIUM_PADDING
    }
    if (this.layout.shadowDropdown && (!prev || !next))
      return -METRICS.field / 2
    if (!this.outputConnection && (!prev || !next)) {
      if (next && Types.isStatementInput(next))
        return METRICS.statementPadding
      return prev ? this.layout.metrics.endPadding : METRICS.statementPadding
    }
    if (prev && Types.isField(prev) && prev.width === 0) return 0
    if (prev && next && this.layout.preview) return METRICS.rowInset
    return super.getInRowSpacing_(prev, next)
  }

  /**
   * @override
   */
  finalize_() {
    super.finalize_()
    if (this.layout.hat) return
    if (this.layout.valueContainer) {
      for (const row of this.inputRows) {
        if (row.hasStatement)
          row.statementEdge = METRICS.statementPadding - this.startX
      }
    }
    if (this.layout.minimumWidth) {
      this.width = Math.max(this.width, this.layout.minimumWidth)
      this.widthWithChildren = Math.max(this.widthWithChildren, this.width)
    }
    if (this.isInsertionMarker && !this.outputConnection) {
      this.width = this.widthWithChildren = METRICS.statementMin
      return
    }
    const previewParameter =
      this.layout.preview &&
      this.layout.shadow &&
      (this.layout.literal || this.layout.shadowDropdown)
    const round = this.outputConnection?.shape.type === this.constants_.SHAPES.ROUND
    const badge =
      this.layout.paramBadge && round && this.layout.singleField
    if (
      (round && !this.layout.shadow && this.layout.singleField) ||
      badge ||
      previewParameter
    ) {
      const field = this.inputRows[0].elements.find(
        (element) => Types.isField(element) && element.field.isVisible()
      )
      const width = badge
        ? Math.max(this.height, measureFieldText(field.field) + 16)
        : previewParameter
          ? this.layout.shadowDropdown
            ? Math.max(previewFieldWidth(measureFieldText(field.field)), field.width)
            : previewFieldWidth(measureFieldText(field.field))
          : reporterWidth(field.width)
      const difference = this.width - width
      if (difference || previewParameter || badge)
        this.capsuleHeight = previewParameter
          ? METRICS.previewField
          : this.height
      this.width = width
      this.widthWithChildren = width
      if (this.rightSide) this.rightSide.xPos -= difference
      field.xPos = (width - field.width) / 2
    }
  }
}

class CustomDrawer extends Blockly.zelos.Drawer {
  /**
   * @override
   */
  drawInlineInput_(input) {
    super.drawInlineInput_(input)
    // 值容器中间是敞开的语句槽，用固定圆角的槽口盖住默认连接形状。
    if (this.info_.isInsertionMarker || !input.shape.valueContainer) return
    this.block_.pathObject.setOutlinePath(
      input.input.name,
      containerSocketPath(
        input.xPos,
        input.centerline - input.height / 2,
        input.width,
        input.height
      )
    )
  }

  /**
   * @override
   */
  drawOutline_() {
    if (this.info_.layout.hat) {
      this.drawStartHat_()
      return
    }
    if (this.info_.capsuleHeight) {
      super.drawOutline_()
      this.outlinePath_ = capsulePath(
        this.info_.width,
        this.info_.capsuleHeight
      )
      return
    }
    if (
      !this.info_.layout.statementLayout ||
      this.info_.rows.some((row) => row.hasExternalInput)
    ) {
      super.drawOutline_()
      return
    }
    const info = this.info_
    const left = info.startX
    const top = info.startY
    const bottom = info.bottomRow.baseline
    const corner = this.constants_.CORNER_RADIUS
    const statements = info.rows.filter((row) => row.hasStatement)
    let segmentTop = top
    this.positionPreviousConnection_()
    this.positionNextConnection_()
    this.outlinePath_ = `M ${left + (info.outputConnection ? 0 : corner)},${top}`
    for (const row of statements) {
      const headers = info.inputRows.filter(
        (candidate) =>
          !candidate.hasStatement &&
          candidate.yPos >= segmentTop &&
          candidate.yPos < row.yPos
      )
      const width = Math.max(
        info.layout.metrics.controlMin,
        ...headers.map((row) => left + rowWidth(row))
      )
      this.drawRoundedEnd_(width, segmentTop, row.yPos)
      const statementEdge = Number.isFinite(row.statementEdge)
        ? row.statementEdge
        : METRICS.statementPadding
      const innerLeft = row.xPos + statementEdge
      const cavityBottom = row.yPos + row.height
      const cavityCorner = info.layout.metrics.cavityRadius
      this.outlinePath_ += !cavityCorner
        ? ` H ${innerLeft} V ${cavityBottom}`
        : ` H ${innerLeft + cavityCorner} Q ${innerLeft},${row.yPos} ${innerLeft},${row.yPos + cavityCorner}
            V ${cavityBottom - cavityCorner} Q ${innerLeft},${cavityBottom} ${innerLeft + cavityCorner},${cavityBottom}`
      this.positionStatementInputConnection_(row)
      segmentTop = row.yPos + row.height
    }
    // 只有语句槽下方空着时才收窄底部；返回值等字段仍需要完整宽度。
    const hasFooterInputs = info.inputRows.some(
      (row) => !row.hasStatement && row.yPos >= segmentTop
    )
    const finalRight =
      statements.length && !hasFooterInputs
        ? statements.at(-1).xPos +
          statements.at(-1).statementEdge +
          info.layout.armWidth
        : info.width
    this.drawRoundedEnd_(finalRight, segmentTop, bottom)
    if (info.outputConnection) {
      this.positionOutputConnection_()
      this.outlinePath_ += ` H ${left} ${info.outputConnection.shape.pathUp(info.outputConnection.height)} Z`
      return
    }
    const lowerCorner = info.layout.terminal ? METRICS.terminalCorner : corner
    this.outlinePath_ += info.layout.terminal
      ? ` H ${left + lowerCorner} A ${lowerCorner},${lowerCorner} 0 0 1 ${left},${bottom - lowerCorner}`
      : ` H ${left + corner} Q ${left},${bottom} ${left},${bottom - corner}`
    this.outlinePath_ += ` V ${top + corner} Q ${left},${top} ${left + corner},${top} Z`
  }

  drawRoundedEnd_(right, top, bottom) {
    const radius = Math.max(
      0,
      Math.min(METRICS.statementRadius, (bottom - top) / 2)
    )
    this.outlinePath_ += ` H ${right - radius} A ${radius},${radius} 0 0 1 ${right},${top + radius}
      V ${bottom - radius} A ${radius},${radius} 0 0 1 ${right - radius},${bottom}`
  }

  drawStartHat_() {
    const info = this.info_
    this.positionNextConnection_()
    const tail = info.layout.tail
      ? info.inputRows.find(
          (row) =>
            row.getLastInput()?.connectionModel ===
            info.layout.tail.connection
        )
      : null
    const headerBottom = tail?.yPos ?? info.bottomRow.baseline
    const headerRows = info.inputRows.filter(
      (row) => !row.hasStatement && row.yPos < headerBottom
    )
    const headerWidth = Math.max(
      METRICS.statementMin,
      ...headerRows.map(rowWidth)
    )
    this.outlinePath_ = startHatPath(headerWidth, headerBottom)
    this.block_.pathObject.setStartBadge(info.layout.hat.icon)
    if (!tail) return
    // 函数体作为起始帽下方的主体，连接点落在头部左下角。
    tail.statementEdge = -tail.xPos
    this.positionStatementInputConnection_(tail)
  }
}

class CustomPathObject extends Blockly.zelos.PathObject {
  setStartBadge(icon) {
    if (!icon) return
    const size = icon.size || START_HAT.iconSize
    if (!this.startBadge) {
      this.startBadge = Blockly.utils.dom.createSvgElement(
        Blockly.utils.Svg.G,
        { class: 'boxyStartBadge', 'aria-hidden': 'true', 'pointer-events': 'none' },
        this.svgRoot
      )
      Blockly.utils.dom.createSvgElement(
        Blockly.utils.Svg.CIRCLE,
        { cx: 0, r: START_HAT.innerRadius, fill: '#fff' },
        this.startBadge
      )
      Blockly.utils.dom.createSvgElement(
        Blockly.utils.Svg.IMAGE,
        {
          x: -size / 2,
          y: START_HAT.centerY - size / 2,
          width: size,
          height: size
        },
        this.startBadge
      )
    }
    const circle = this.startBadge.querySelector('circle')
    circle.setAttribute('cy', START_HAT.centerY)
    // KittenN 的事件图标自带白色圆形底，不再叠加默认白圈。
    circle.style.display = icon.raw ? 'none' : ''
    const image = this.startBadge.querySelector('image')
    image.setAttribute('x', -size / 2)
    image.setAttribute('y', START_HAT.centerY - size / 2)
    image.setAttribute('width', size)
    image.setAttribute('height', size)
    image.setAttribute(
      'href',
      icon.raw
        ? `data:image/svg+xml,${encodeURIComponent(icon.raw)}`
        : iconDataUrl(icon, this.style.colourPrimary)
    )
  }

  /**
   * @override
   */
  updateSelected(enable) {
    // 保留选中状态，但不叠加 Zelos 的彩色描边。
    this.svgRoot.classList.toggle('blocklySelected', enable)
  }

  /**
   * @override
   */
  applyColour(block) {
    super.applyColour(block)
    if (block.isInsertionMarker()) return
    if (block.isShadow() && block.getParent()) {
      if (block.type === 'traverse_number_param') {
        // 循环变量参数使用自己的 BLUE_7 颜色（与拖出来的取值积木一致）。
        this.svgPath.setAttribute('fill', block.getColour())
        this.svgPath.setAttribute('stroke', block.getColourTertiary())
        this.svgPath.setAttribute('fill-opacity', '1')
      } else {
        this.svgPath.setAttribute(
          'fill',
          block.getParent().getColourSecondary()
        )
        this.svgPath.setAttribute('stroke', '#0000001a')
        this.svgPath.setAttribute(
          'fill-opacity',
          block.workspace.isFlyout ? '0.5' : '1'
        )
      }
    }
    for (const outline of this.svgRoot.querySelectorAll(
      ':scope > .blocklyOutlinePath'
    )) {
      outline.setAttribute('fill', this.style.colourSecondary)
    }
  }

  /**
   * @override
   */
  setOutlinePath(name, path) {
    super.setOutlinePath(name, path)
    const outline = this.getOutlinePath(name)
    outline.setAttribute('fill', this.style.colourSecondary)
    // 值容器的槽口底图要压在子积木下面。
    this.svgRoot.insertBefore(outline, this.svgPath.nextSibling)
  }
}

class CustomRenderer extends Blockly.zelos.Renderer {
  /**
   * @override
   */
  shouldHighlightConnection(connection) {
    // 扁平语句连接只保留插入轮廓，避免留下永久白点。
    const { PREVIOUS_STATEMENT, NEXT_STATEMENT } = Blockly.ConnectionType
    return (
      connection.type !== PREVIOUS_STATEMENT &&
      connection.type !== NEXT_STATEMENT &&
      super.shouldHighlightConnection(connection)
    )
  }

  /**
   * @override
   */
  makeConstants_() {
    return new CustomConstantsProvider()
  }

  /**
   * @override
   */
  makeRenderInfo_(block) {
    return new CustomRenderInfo(this, block)
  }

  /**
   * @override
   */
  makeDrawer_(block, info) {
    return new CustomDrawer(block, info)
  }

  /**
   * @override
   */
  makePathObject(root, style) {
    return new CustomPathObject(root, style, this.getConstants())
  }
}

// Vite 热更新会重新求值模块，允许覆盖已注册的渲染器。
Blockly.registry.register(
  Blockly.registry.Type.RENDERER,
  'codemao',
  CustomRenderer,
  true
)
