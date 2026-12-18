import * as Blockly from 'blockly'

import { contextMetrics, METRICS, START_HAT } from './codemao.style.js'

const { inputTypes } = Blockly.inputs

// 与起始帽一起安装边界修正，让圆形徽章不会超出积木的点击区域。
export function initStartHat(block, hat) {
  if (block.boxyHat) return
  block.boxyHat = hat
  for (const method of ['getBoundingRectangle', 'getBoundingRectangleWithoutChildren']) {
    const measure = block[method]
    if (!measure) continue // 无头积木模型没有 SVG 边界。
    block[method] = function (...args) {
      const bounds = measure.apply(this, args)
      if (!bounds) return bounds
      bounds.top -= START_HAT.rise
      if (this.RTL) bounds.right += START_HAT.radius
      else bounds.left -= START_HAT.radius
      return bounds
    }
  }
}

/**
 * 事件积木的起始帽：与函数定义同一个轮廓，但图标由事件类型决定。
 * KittenN 的事件图标自带白色圆形底，所以这里传入 raw SVG。
 */
export function initEventHat(block, body, icon) {
  initStartHat(block, { body: body || '', icon: icon || null })
}

export const visibleInputs = (block) =>
  block.inputList.filter((input) => input.isVisible())
export const visibleFields = (block) =>
  visibleInputs(block).flatMap((input) =>
    input.fieldRow.filter((field) => field.isVisible())
  )

export const isValueContainer = (block, inputs) =>
  !!block?.outputConnection &&
  (inputs ?? visibleInputs(block)).some(
    (input) => input.type === inputTypes.STATEMENT
  )

export function isLiteral(block) {
  if (!block?.outputConnection) return false
  const inputs = visibleInputs(block)
  const fields = visibleFields(block)
  return (
    !inputs.some((input) => input.connection) &&
    fields.length === 1 &&
    (fields[0] instanceof Blockly.FieldTextInput ||
      fields[0] instanceof Blockly.FieldNumber)
  )
}

/**
 * 把积木结构归纳成渲染器需要的形状信息。
 */
export function describeBlock(block) {
  const inputs = visibleInputs(block)
  const fields = visibleFields(block)
  const values = inputs.filter((input) => input.type === inputTypes.VALUE)
  const lastStatement = inputs.findLastIndex(
    (input) => input.type === inputTypes.STATEMENT
  )
  const valueContainer = isValueContainer(block, inputs)
  const statementLayout = !block.outputConnection || valueContainer
  const boolean =
    block.outputConnection?.getCheck()?.includes('Boolean') ?? false
  const hat =
    !block.previousConnection && !block.outputConnection
      ? block.boxyHat
      : null
  const tail = hat
    ? (inputs.find(
        (input) =>
          input.name === hat.body && input.type === inputTypes.STATEMENT
      ) ?? null)
    : null
  const preview = !!block.workspace.isFlyout
  const shadow = block.isShadow()
  const terminal =
    !!block.previousConnection &&
    !block.nextConnection &&
    !block.outputConnection
  const metrics = contextMetrics(block)
  const singleField =
    values.length === 0 && lastStatement < 0 && fields.length === 1
      ? fields[0]
      : null
  const paramBadge =
    (block.type === 'traverse_number_param' ||
      block.type === 'traverse_number_value') &&
    !!block.outputConnection &&
    values.length === 0 &&
    lastStatement < 0 &&
    fields.length === 1
  return {
    inputs,
    fields,
    hat,
    tail,
    terminal,
    valueContainer,
    statementLayout,
    preview,
    shadow,
    paramBadge,
    metrics,
    headerInset: METRICS.rowInset,
    headerInputs: hat
      ? tail
        ? inputs.slice(0, inputs.indexOf(tail))
        : inputs
      : [],
    minimumWidth:
      statementLayout && (!preview || terminal) ? METRICS.statementMin : 0,
    rowHeight: shadow ? metrics.fieldHeight : METRICS.rowHeight,
    reporterInset: shadow ? 0 : METRICS.corner,
    armWidth: metrics.armWidth,
    footer: null,
    boolean,
    literal: isLiteral(block),
    singleField,
    emptyBoolean:
      boolean &&
      block.isShadow() &&
      inputs.every((input) => !input.connection) &&
      fields.every(
        (field) => field instanceof Blockly.FieldLabel && !field.getText().trim()
      ),
    shadowDropdown: shadow && singleField instanceof Blockly.FieldDropdown,
    unaryBoolean:
      boolean &&
      values.length === 1 &&
      values[0].connection.getCheck()?.includes('Boolean'),
    predicateSelector:
      boolean && values.length > 0 && fields.at(-1) instanceof Blockly.FieldDropdown
  }
}
