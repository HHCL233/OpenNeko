import * as Blockly from 'blockly'

/**
 * 悬停/拖拽滤镜。与 boxy-next 相同的白色描边 + 投影。
 */
export function installEffects(svg, identifier) {
  const defs = Blockly.utils.dom.createSvgElement(
    Blockly.utils.Svg.DEFS,
    {},
    svg
  )
  const filter = Blockly.utils.dom.createSvgElement(
    Blockly.utils.Svg.FILTER,
    {
      id: `boxyHoverFilter${identifier}`,
      height: '180%',
      width: '160%',
      y: '-40%',
      x: '-30%'
    },
    defs
  )
  filter.innerHTML = `
      <feGaussianBlur stdDeviation="1" />
      <feComponentTransfer result="outBlur">
        <feFuncA type="table" tableValues="0 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1" />
      </feComponentTransfer>
      <feFlood flood-color="#FFFFFF" flood-opacity="1" result="outColor" />
      <feComposite in="outColor" in2="outBlur" operator="in" result="outGlow" />
      <feGaussianBlur in="SourceAlpha" stdDeviation="6" />
      <feOffset dx="0" dy="2" />
      <feComponentTransfer result="outShadow">
        <feFuncA type="linear" slope="0.4" />
      </feComponentTransfer>
      <feMerge>
        <feMergeNode in="outShadow" />
        <feMergeNode in="outGlow" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>`
  const inputHighlight = Blockly.utils.dom.createSvgElement(
    Blockly.utils.Svg.FILTER,
    { id: `boxyInputHighlight${identifier}`, y: '-20%', height: '140%' },
    defs
  )
  inputHighlight.innerHTML = `
      <feMorphology operator="dilate" radius="2" in="SourceAlpha" result="expanded" />
      <feFlood flood-color="#fff" result="border-colour" />
      <feComposite operator="in" in="border-colour" in2="expanded" result="border" />
      <feMerge><feMergeNode in="border" /><feMergeNode in="SourceGraphic" /></feMerge>`

  // 渲染器 CSS 是共用的，把滤镜引用挂在工作区的 <svg> 上。
  // Blockly 10 在 createDom 阶段传入的是尚未挂载的 <g>，
  // 需要在下一帧再回溯到真正的 <svg> 写入变量。
  const applyVars = () => {
    const root = svg.ownerSVGElement ?? svg
    const targets = [root, root.parentElement, svg].filter(Boolean)
    for (const target of targets) {
      target.style.setProperty('--boxy-hover-filter', `url("#${filter.id}")`)
      target.style.setProperty(
        '--boxy-input-highlight-filter',
        `url("#${inputHighlight.id}")`
      )
    }
  }
  applyVars()
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(applyVars)
}

export function themeCSS(selector) {
  // Blockly 10 把可编辑字段的 class 命名为 blocklyEditableText，
  // 新版是 blocklyEditableField，两边都覆盖。
  const editableHover = `${selector} .blocklyDraggable:not(.blocklyDisabled)
      .blocklyEditableText:not(.editing):hover`
  const pointerSurface = `${selector} .blocklyDraggable:not(.blocklyDragging):not(.blocklyDisabled):not(.blocklyDragging *):not(.blocklyDisabled *)`
  return [
    `${pointerSurface},
       ${pointerSurface} :not(.blocklyDragging):not(.blocklyDisabled):not(.blocklyDragging *):not(.blocklyDisabled *) {
        cursor: pointer;
      }`,
    `${selector} .blocklyHighlightedConnectionPath { pointer-events: none; }`,
    `${selector} .blocklyInsertionMarker { opacity: 1; pointer-events: none; }`,
    // 只隐藏插入标记自身的字段/图标。拖拽悬停时 Blockly 会把被顶开的下方积木
    // 临时挂到标记下面（它们是 .blocklyDraggable），这条规则如果把它们一起
    // 隐藏，就会表现为“插入积木时下方的整条链消失”。
    `${selector} .blocklyInsertionMarker > :not(.blocklyPath):not(.blocklyDraggable) {
        display: none !important;
      }`,
    `${selector} .blocklyInsertionMarker > .blocklyPath {
        display: block;
        fill: rgb(0 0 0 / 20%);
        fill-opacity: 1;
        stroke: rgb(0 0 0 / 28%);
        stroke-width: 1px;
      }`,
    // 可编辑字段默认是黑字；积木底色偏深，这里统一成白字。
    `${selector} .blocklyEditableText .blocklyText,
       ${selector} .blocklyNonEditableText .blocklyText,
       ${selector} .blocklyEditableField .blocklyText,
       ${selector} .blocklyNonEditableField .blocklyText { fill: #fff; }`,
    `${selector} .kn-param-default .blocklyText,
       ${selector} .kn-param-default text,
       ${selector} text.kn-param-default { fill: rgb(255 255 255 / 58%); }`,
    `${selector} .kn-param-name .blocklyText,
       ${selector} .kn-param-ref .blocklyText { fill: #fff; }`,
    `${selector} .blocklyText {
        font-feature-settings: "tnum";
        -webkit-font-smoothing: auto;
      }`,
    `${selector} .blocklyOutlinePath { stroke: #0000001a; stroke-width: 1px; }`,
    // 对比度：下拉框同样使用压暗的胶囊底框与白字。
    `${selector} .blocklyFieldRect.blocklyDropdownRect {
        fill: rgb(0 0 0 / 14%);
        stroke: none;
      }`,
    // 影子参数积木本身就是胶囊底框，把内部字段矩形改成透明而不是 display: none：
    // 字段仍参与布局，getScaledBBox 才能给下拉菜单和编辑输入框定位。
    `${selector} .blocklyShadow .blocklyFieldRect,
       ${selector} .blocklyShadow .blocklyEditableField > .blocklyFieldRect,
       ${selector} .blocklyShadow .blocklyNonEditableField > .blocklyFieldRect,
       ${selector} .blocklyShadow .blocklyFieldRect.blocklyDropdownRect {
        fill: transparent;
        stroke: none;
      }`,
    `${selector} .kn-traverse-button-bg {
        fill: rgb(255 255 255 / 22%);
        stroke: rgb(255 255 255 / 55%);
        stroke-width: 1px;
      }`,
    `${selector} .kn-traverse-button-text { fill: #fff; }`,
    `${selector} .blocklyHtmlInput { color: #344265; background: #fff; }`,
    `${editableHover} > rect,
       ${editableHover} > .blocklyPath { stroke: #0000001a; stroke-width: 1px; }`,
    `${selector} .blocklyDragging:not(.blocklyShadow):not(.blocklyDragging .blocklyDragging):not(.blocklyComment):not(.blocklyTextInputBubble *) {
        filter: var(--boxy-hover-filter);
      }`,
    `@media (hover: hover) {
        ${selector} .blocklyDraggable:not(.blocklyShadow):not(.blocklyDisabled):not(.blocklyDragging):not(.blocklyComment):not(.blocklyTextInputBubble *):hover:not(:has(.blocklyDraggable:not(.blocklyShadow):hover)) {
          filter: var(--boxy-hover-filter);
        }
      }`
  ]
}
