import * as Blockly from 'blockly'

import toolboxConfig from '../assets/toolbox.json'
import { getBlockTexts } from '../kitten/blocks'
import {
  CALL_NORETURN,
  CALL_RETURN,
  DEF_TYPE,
  PARAM,
  RETURN_TYPE,
  STABLE_PARAM,
} from '../kitten/blocks/procedures'
import catalog from '../kitten/catalog.json'

const EXTRA_LABELS = {
  controls_if: '如果…否则…',
  controls_if_else: '如果…否则…',
  procedures_2_defnoreturn: '定义函数',
  procedures_2_return_value: '返回',
  procedures_2_callnoreturn: '调用函数',
  procedures_2_callreturn: '调用函数（带返回值）',
  procedures_2_parameter: '参数引用',
  procedures_2_stable_parameter: '函数参数',
  procedure_boolean: '布尔值（成立/不成立）',
  variables_get: '变量取值',
  list_get: '列表取值',
  traverse_number_param: '遍历循环参数',
  traverse_number_value: '遍历循环变量值',
}

const VIRTUAL_BLOCKS = [
  { type: 'variables_get', category: '变量' },
  { type: 'list_get', category: '列表' },
  { type: 'procedures_2_parameter', category: '函数' },
]

const PROCEDURE_ONLY_TYPES = new Set([DEF_TYPE, RETURN_TYPE])

export function blockLabel(type) {
  const texts = getBlockTexts()
  if (texts[type]) return texts[type]
  const meta = catalog[type]
  if (meta && meta.msg) return String(meta.msg).replace(/%\d+/g, '').trim() || type
  return EXTRA_LABELS[type] || type
}

let cachedBlockList = null

function allToolboxBlocks() {
  if (cachedBlockList) return cachedBlockList
  const list = []
  const seen = new Set()
  ;(toolboxConfig.contents || []).forEach((category) => {
    ;(category.contents || []).forEach((entry) => {
      if (entry.kind !== 'block' || !entry.type || seen.has(entry.type)) return
      seen.add(entry.type)
      list.push({ type: entry.type, category: category.name })
    })
  })
  VIRTUAL_BLOCKS.forEach((entry) => {
    if (seen.has(entry.type)) return
    seen.add(entry.type)
    list.push({ type: entry.type, category: entry.category })
  })
  cachedBlockList = list
  return list
}

export function listBlockTypes({ category, query } = {}) {
  const catFilter = String(category || '').trim()
  const term = String(query || '')
    .trim()
    .toLowerCase()
  const matches = []
  allToolboxBlocks().forEach((entry) => {
    if (catFilter && entry.category !== catFilter && !entry.category.includes(catFilter)) return
    const label = blockLabel(entry.type)
    if (term) {
      const haystack = `${entry.type} ${label} ${entry.category}`.toLowerCase()
      if (!haystack.includes(term)) return
    }
    matches.push({ type: entry.type, category: entry.category, label })
  })
  // 动态名称里没有的 KittenN 积木：允许在整个 catalog 中搜索
  if (term && matches.length < 40) {
    Object.entries(catalog).forEach(([type, meta]) => {
      if (matches.some((item) => item.type === type)) return
      if (allToolboxBlocks().some((item) => item.type === type)) return
      const label = meta && meta.msg ? String(meta.msg).replace(/%\d+/g, '').trim() : ''
      const haystack = `${type} ${label}`.toLowerCase()
      if (!haystack.includes(term)) return
      matches.push({ type, category: '其它（catalog）', label: label || type })
    })
  }
  const limit = 80
  const result = matches.slice(0, limit)
  return {
    total: matches.length,
    returned: result.length,
    blocks: result,
    ...(matches.length > limit ? { note: '结果过多，请用 query 或 category 过滤' } : {}),
  }
}

function normalizeFieldValue(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch (e) {
    return String(value)
  }
}

function shadowFieldsOf(block) {
  const fields = {}
  block.inputList.forEach((input) => {
    input.fieldRow.forEach((field) => {
      if (!field || !field.name || !field.getValue) return
      try {
        const value = field.getValue()
        if (value === undefined || value === null) return
        fields[field.name] = normalizeFieldValue(value)
      } catch (e) {
        /* ignore */
      }
    })
  })
  return fields
}

function fieldSchema(field) {
  if (!field || !field.name || !field.getValue) return null
  const info = {
    name: field.name,
    type: (field.constructor && field.constructor.name) || 'field',
  }
  try {
    info.value = normalizeFieldValue(field.getValue())
  } catch (e) {
    info.value = ''
  }
  if (typeof field.getOptions === 'function') {
    try {
      const options = field
        .getOptions(false)
        .filter((option) => Array.isArray(option))
        .map((option) => [String(option[0] ?? ''), String(option[1] ?? '')])
      info.options = options.slice(0, 40)
      if (options.length > 40) info.options_truncated = options.length
    } catch (e) {
      /* ignore */
    }
  }
  return info
}

/** 临时实例化一个积木，读出它的字段、输入、默认影子与可选值。 */
export function describeBlockType(workspace, type) {
  if (!type) return { ok: false, error: '缺少积木类型 type' }
  if (!Blockly.Blocks[type]) {
    return { ok: false, error: `积木类型 ${type} 不存在，请用 list_block_types 查看可用积木` }
  }
  if (!workspace) return { ok: false, error: '工作区尚未就绪' }
  let block = null
  Blockly.Events.disable()
  try {
    block = workspace.newBlock(type)
    if (block.initSvg) block.initSvg()
    if (block.render) block.render()
    if (block.type === CALL_NORETURN || block.type === CALL_RETURN) {
      // 没有函数上下文时调用块没有参数输入；只返回基础说明
    }
    const fields = []
    const inputs = {}
    block.inputList.forEach((input) => {
      input.fieldRow.forEach((field) => {
        if (block.type === 'traverse_number' && field.name === 'MUTATE') return
        const info = fieldSchema(field)
        if (info) fields.push(info)
      })
      if (!input.connection) return
      if (input.type === Blockly.NEXT_STATEMENT) {
        inputs[input.name] = { kind: 'statement' }
        return
      }
      const info = { kind: 'value' }
      try {
        const check = input.connection.getCheck()
        if (check && check.length) info.check = check.join('|')
      } catch (e) {
        /* ignore */
      }
      const target = input.connection.targetBlock()
      if (target && target.isShadow && target.isShadow()) {
        info.shadow = { type: target.type, fields: shadowFieldsOf(target) }
      }
      inputs[input.name] = info
    })
    const result = {
      ok: true,
      type,
      label: blockLabel(type),
      fields,
      inputs,
    }
    if (block.outputConnection) {
      let check = null
      try {
        const list = block.outputConnection.getCheck()
        if (list && list.length) check = list.join('|')
      } catch (e) {
        /* ignore */
      }
      result.output = check || true
    }
    if (block.previousConnection) result.previousStatement = true
    if (block.nextConnection) result.nextStatement = true
    if (type === 'ask_and_choose') {
      result.notes = 'mutation 可用 <mutation items="3"></mutation> 设置选项数量（1-4）'
    } else if (type === 'traverse_number') {
      result.notes = 'mutation items="2" 表示显示间隔输入 by'
    } else if (PROCEDURE_ONLY_TYPES.has(type)) {
      result.notes = '只能出现在函数工作区；推荐用 create_procedure 新建函数'
    } else if (type === CALL_NORETURN || type === CALL_RETURN) {
      result.notes =
        '节点里写 "procedure": 函数id 或函数名 会自动补全 NAME/mutation；inputs 的键可用参数名或参数 id'
    } else if (type === PARAM) {
      result.notes = '在函数工作区写 "paramName": 参数名 会自动绑定参数 id'
    } else if (type === 'variables_get' || type === 'variables_set' || type === 'change_variables') {
      result.notes = '字段 variable 的值是变量 id（从 get_project 获取）'
    } else if (type === 'list_get') {
      result.notes = '字段 list 的值是列表 id（从 get_project 获取）'
    }
    return result
  } catch (e) {
    return { ok: false, error: `无法读取积木 ${type} 的定义：${(e && e.message) || e}` }
  } finally {
    if (block && block.dispose) {
      try {
        block.dispose(false)
      } catch (e) {
        /* ignore */
      }
    }
    Blockly.Events.enable()
  }
}

function summarizeBlock(block) {
  const out = { id: block.id, type: block.type }
  const fields = {}
  block.inputList.forEach((input) => {
    input.fieldRow.forEach((field) => {
      if (!field || !field.name || !field.getValue) return
      if (block.type === 'traverse_number' && field.name === 'MUTATE') return
      try {
        const value = field.getValue()
        if (value === undefined || value === null) return
        fields[field.name] = normalizeFieldValue(value)
      } catch (e) {
        /* ignore */
      }
    })
  })
  if (Object.keys(fields).length) out.fields = fields

  const inputs = {}
  const statements = {}
  block.inputList.forEach((input) => {
    if (!input.connection) return
    const target = input.connection.targetBlock()
    if (!target) return
    if (target.isShadow && target.isShadow()) {
      inputs[input.name] = { shadow: target.type, fields: shadowFieldsOf(target) }
    } else if (input.type === Blockly.NEXT_STATEMENT) {
      statements[input.name] = summarizeBlock(target)
    } else {
      inputs[input.name] = summarizeBlock(target)
    }
  })
  if (Object.keys(inputs).length) out.inputs = inputs
  if (Object.keys(statements).length) out.statements = statements
  const next = block.getNextBlock()
  if (next) out.next = summarizeBlock(next)
  try {
    const xy = block.getRelativeToSurfaceXY()
    out.position = [Math.round(xy.x), Math.round(xy.y)]
  } catch (e) {
    /* ignore */
  }
  try {
    const comment = block.getCommentText && block.getCommentText()
    if (comment) out.comment = String(comment)
  } catch (e) {
    /* ignore */
  }
  return out
}

export function summarizeWorkspace(workspace) {
  if (!workspace) return []
  const roots = workspace.getTopBlocks(true)
  roots.sort((a, b) => {
    const pa = a.getRelativeToSurfaceXY()
    const pb = b.getRelativeToSurfaceXY()
    return pa.y - pb.y || pa.x - pb.x
  })
  return roots.map((block) => summarizeBlock(block))
}

function isNode(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && typeof value.type === 'string')
}

function containsProcedureOnly(node) {
  if (!isNode(node)) return false
  if (PROCEDURE_ONLY_TYPES.has(node.type)) return true
  const containers = [node.inputs, node.statements]
  for (const map of containers) {
    if (!map || typeof map !== 'object') continue
    for (const value of Object.values(map)) {
      if (containsProcedureOnly(value)) return true
    }
  }
  if (node.next && containsProcedureOnly(node.next)) return true
  return false
}

function currentProcedure(project, target) {
  if (!project || !target || target.type !== 'procedure') return null
  return project.procedures?.proceduresDict?.[target.id] || null
}

function resolveCallProcedure(node, ctx) {
  const project = ctx.project
  if (!project) return null
  const dict = project.procedures?.proceduresDict || {}
  const procs = Object.values(dict)
  const key = node.procedure ?? node.procId ?? node.fields?.NAME ?? node.procName ?? ''
  if (key) {
    if (dict[key]) return dict[key]
    const byName = procs.find((proc) => proc.name === key || proc.id === key)
    if (byName) return byName
  }
  if (ctx.proc) return ctx.proc
  if (procs.length === 1) return procs[0]
  return null
}

function applyFields(block, fields, warnings, options = {}) {
  if (!fields || typeof fields !== 'object') return
  const skipName =
    options.skipName && block.type && [CALL_NORETURN, CALL_RETURN].includes(block.type)
  Object.entries(fields).forEach(([name, rawValue]) => {
    if (skipName && name === 'NAME') return
    const field = block.getField(name)
    if (!field || !field.setValue) {
      warnings.push(`积木 ${block.type} 没有字段 ${name}`)
      return
    }
    const value = rawValue === null || rawValue === undefined ? '' : rawValue
    try {
      field.setValue(typeof value === 'string' ? value : String(value))
    } catch (e) {
      try {
        field.setValue(value)
      } catch (e2) {
        let hint = ''
        if (typeof field.getOptions === 'function') {
          try {
            const values = field
              .getOptions(false)
              .filter((option) => Array.isArray(option))
              .map((option) => option[1])
              .slice(0, 20)
            if (values.length) hint = `，可选值：${values.join(', ')}`
          } catch (e3) {
            /* ignore */
          }
        }
        warnings.push(`字段 ${name} 的值 ${JSON.stringify(rawValue)} 不合法${hint}`)
      }
    }
  })
}

function inputNameFor(block, rawName, proc) {
  if (block.getInput(rawName)) return rawName
  if (proc && (block.type === CALL_NORETURN || block.type === CALL_RETURN)) {
    const param = (proc.params || []).find((item) => item.name === rawName && item.id)
    if (param) return param.id
  }
  return rawName
}

function applyShadowLiteral(block, input, rawName, value, warnings) {
  const target = input.connection.targetBlock()
  if (!target || !(target.isShadow && target.isShadow())) {
    warnings.push(
      `输入 ${rawName} 没有默认影子积木，不能直接写常量；请改用积木节点，例如 {"type":"math_number","fields":{"NUM":${JSON.stringify(
        value
      )}}}`
    )
    return
  }
  const fieldList = []
  target.inputList.forEach((item) => {
    item.fieldRow.forEach((field) => {
      if (field && field.name && field.setValue) fieldList.push(field)
    })
  })
  if (!fieldList.length) {
    warnings.push(`输入 ${rawName} 的影子积木 ${target.type} 没有可编辑字段`)
    return
  }
  let text
  if (target.type === 'logic_boolean') text = value ? 'TRUE' : 'FALSE'
  else if (target.type === 'procedure_boolean') text = value ? 'true' : 'false'
  else if (typeof value === 'boolean') text = value ? 'TRUE' : 'FALSE'
  else if (typeof value === 'object') text = JSON.stringify(value)
  else text = String(value)
  const field = fieldList[0]
  try {
    field.setValue(text)
  } catch (e) {
    try {
      field.setValue(value)
    } catch (e2) {
      warnings.push(`输入 ${rawName} 的值 ${JSON.stringify(value)} 不合法`)
    }
  }
  if (target.render) target.render()
}

function resolvePosition(workspace, x, y) {
  if (Number.isFinite(Number(x)) && Number.isFinite(Number(y))) {
    return { x: Number(x), y: Number(y) }
  }
  const roots = workspace.getTopBlocks(true)
  if (!roots.length) return { x: 60, y: 40 }
  let right = 0
  let minY = Infinity
  roots.forEach((block) => {
    try {
      const xy = block.getRelativeToSurfaceXY()
      const size = block.getHeightWidth ? block.getHeightWidth() : { width: 220, height: 100 }
      right = Math.max(right, xy.x + (size.width || 220))
      minY = Math.min(minY, xy.y)
    } catch (e) {
      /* ignore */
    }
  })
  return {
    x: Math.round(right + 60),
    y: Math.round(Number.isFinite(minY) ? Math.min(minY, 40) : 40),
  }
}

function buildNode(workspace, node, warnings, ctx) {
  if (!isNode(node)) {
    warnings.push('无效的积木节点（需要包含 type 字符串）')
    return null
  }
  const type = String(node.type)
  if (!Blockly.Blocks[type]) {
    warnings.push(`未知积木类型 ${type}，请用 list_block_types 查看可用积木`)
    return null
  }
  if (!ctx.proc && PROCEDURE_ONLY_TYPES.has(type)) {
    warnings.push(`积木 ${type} 只能出现在函数工作区，请用 create_procedure 新建函数`)
    return null
  }
  let block = null
  try {
    block = workspace.newBlock(type)
  } catch (e) {
    block = null
  }
  if (!block) {
    warnings.push(`无法创建积木 ${type}`)
    return null
  }
  if (block.initSvg) block.initSvg()
  if (block.render) block.render()

  let callProc = null
  if (type === CALL_NORETURN || type === CALL_RETURN) {
    callProc = resolveCallProcedure(node, ctx)
    if (callProc) {
      try {
        block.setFieldValue(callProc.id, 'NAME')
      } catch (e) {
        warnings.push(`无法设置调用函数 ${callProc.name || callProc.id}`)
      }
      if (block.rebuildArgs_) block.rebuildArgs_()
    } else {
      warnings.push('找不到要调用的函数，请先在 get_project 中确认函数 id，或在节点里写 "procedure": 函数id')
    }
  } else if (type === PARAM && ctx.proc) {
    const paramName = node.paramName || node.fields?.param_name
    const param = paramName
      ? (ctx.proc.params || []).find((item) => item.name === paramName && item.type !== 'Label')
      : null
    if (param && block.setParamBinding) {
      block.setParamBinding(param)
    } else if (paramName) {
      warnings.push(`函数「${ctx.proc.name}」里找不到参数 ${paramName}`)
    }
  }

  applyFields(block, node.fields, warnings, { skipName: true })
  if (node.mutation) {
    if (block.domToMutation) {
      try {
        block.domToMutation(Blockly.utils.xml.textToDom(String(node.mutation)))
      } catch (e) {
        warnings.push(`mutation 无效：${(e && e.message) || e}`)
      }
      applyFields(block, node.fields, warnings, { skipName: true })
    } else {
      warnings.push(`积木 ${type} 不支持 mutation`)
    }
  }
  if (block.render) block.render()

  const applyEntries = (entries) => {
    if (!entries || typeof entries !== 'object') return
    Object.entries(entries).forEach(([rawName, value]) => {
      const name = inputNameFor(block, rawName, callProc)
      const input = block.getInput(name)
      if (!input || !input.connection) {
        warnings.push(`积木 ${type} 没有输入 ${rawName}`)
        return
      }
      if (isNode(value)) {
        const child = buildNode(workspace, value, warnings, ctx)
        if (!child) return
        try {
          if (input.type === Blockly.NEXT_STATEMENT) {
            if (!child.previousConnection) throw new Error('不是语句积木')
            input.connection.connect(child.previousConnection)
          } else {
            if (!child.outputConnection) throw new Error('不是取值积木')
            input.connection.connect(child.outputConnection)
          }
        } catch (e) {
          warnings.push(
            `无法把 ${value.type} 连接到 ${type}.${rawName}：${(e && e.message) || e}`
          )
          if (child.dispose) child.dispose(false)
        }
      } else if (value !== null && value !== undefined) {
        applyShadowLiteral(block, input, rawName, value, warnings)
      }
    })
  }
  applyEntries(node.inputs)
  applyEntries(node.statements)

  if (node.next !== undefined && node.next !== null) {
    if (!isNode(node.next)) {
      warnings.push('next 必须是积木节点')
    } else if (!block.nextConnection) {
      warnings.push(`积木 ${type} 后面不能再连接积木`)
    } else {
      const child = buildNode(workspace, node.next, warnings, ctx)
      if (child) {
        if (!child.previousConnection) {
          warnings.push(`积木 ${node.next.type} 不能接在 ${type} 后面`)
          if (child.dispose) child.dispose(false)
        } else {
          try {
            block.nextConnection.connect(child.previousConnection)
          } catch (e) {
            warnings.push(`无法连接下一个积木：${(e && e.message) || e}`)
          }
        }
      }
    }
  }
  return block
}

/** 在工作区中添加一棵积木树（可以是带语句/输入/后续链条的完整积木堆）。 */
export function addBlockTree(workspace, node, { x, y, project, target } = {}) {
  if (!workspace) return { ok: false, error: '工作区尚未就绪' }
  if (!isNode(node)) return { ok: false, error: '缺少积木节点 tree' }
  const proc = currentProcedure(project, target)
  if (!proc && containsProcedureOnly(node)) {
    return {
      ok: false,
      error: '定义函数 / 返回积木只能出现在函数工作区，请先用 create_procedure 新建函数',
    }
  }
  const warnings = []
  let root = null
  Blockly.Events.disable()
  try {
    root = buildNode(workspace, node, warnings, { project, target, proc })
    if (root) {
      const pos = resolvePosition(workspace, x, y)
      const xy = root.getRelativeToSurfaceXY()
      root.moveBy(pos.x - xy.x, pos.y - xy.y)
      if (root.render) root.render()
    }
  } finally {
    Blockly.Events.enable()
  }
  if (!root) {
    return { ok: false, error: warnings.join('；') || '创建积木失败', warnings }
  }
  return { ok: true, blockId: root.id, type: root.type, warnings }
}

/** 修改已有积木的字段或输入默认影子值。 */
export function updateBlock(workspace, { blockId, fields, inputs } = {}) {
  if (!workspace) return { ok: false, error: '工作区尚未就绪' }
  if (!blockId) return { ok: false, error: '缺少 block_id' }
  const block = workspace.getBlockById(blockId)
  if (!block) return { ok: false, error: `当前工作区找不到积木 ${blockId}` }
  if (block.type === DEF_TYPE || block.type === STABLE_PARAM || block.type === PARAM) {
    return {
      ok: false,
      error: '函数定义 / 参数积木不能直接改字段，请用 create_procedure / delete_procedure 管理函数',
    }
  }
  const warnings = []
  Blockly.Events.disable()
  try {
    applyFields(block, fields, warnings, { skipName: true })
    if (inputs && typeof inputs === 'object') {
      Object.entries(inputs).forEach(([name, value]) => {
        if (isNode(value)) {
          warnings.push(`update_block 的 inputs.${name} 只能是常量；新增积木请用 add_block_tree`)
          return
        }
        const input = block.getInput(name)
        if (!input || !input.connection) {
          warnings.push(`积木 ${block.type} 没有输入 ${name}`)
          return
        }
        applyShadowLiteral(block, input, name, value, warnings)
      })
    }
    if (block.render) block.render()
  } finally {
    Blockly.Events.enable()
  }
  return { ok: true, blockId, type: block.type, warnings }
}

/** 删除积木（连同它的子积木）。函数定义积木需通过 delete_procedure 删除。 */
export function deleteBlock(workspace, blockId) {
  if (!workspace) return { ok: false, error: '工作区尚未就绪' }
  if (!blockId) return { ok: false, error: '缺少 block_id' }
  const block = workspace.getBlockById(blockId)
  if (!block) return { ok: false, error: `当前工作区找不到积木 ${blockId}` }
  if (block.type === DEF_TYPE) {
    return { ok: false, error: '不能直接删除函数定义积木，请用 delete_procedure' }
  }
  const type = block.type
  Blockly.Events.disable()
  try {
    block.dispose(false)
  } finally {
    Blockly.Events.enable()
  }
  return { ok: true, deletedId: blockId, type }
}

function stackTail(block) {
  let tail = block
  let guard = 0
  while (tail && tail.getNextBlock && tail.getNextBlock() && guard < 10000) {
    tail = tail.getNextBlock()
    guard += 1
  }
  return tail
}

function isAncestor(candidate, block) {
  let current = block
  let guard = 0
  while (current && guard < 10000) {
    if (current === candidate) return true
    current = current.getParent ? current.getParent() : null
    guard += 1
  }
  return false
}

/**
 * 把已存在的 child 积木接到 parent 上：
 * - 指定 input：接到该输入；语句输入会插在原有内容之前，取值输入会替换原内容；
 * - 不指定 input：追加到 parent 所在语句链的末尾。
 */
export function attachBlock(workspace, { parentId, childId, input } = {}) {
  if (!workspace) return { ok: false, error: '工作区尚未就绪' }
  if (!parentId || !childId) return { ok: false, error: '缺少 parent_id 或 child_id' }
  const parent = workspace.getBlockById(parentId)
  const child = workspace.getBlockById(childId)
  if (!parent) return { ok: false, error: `找不到父积木 ${parentId}` }
  if (!child) return { ok: false, error: `找不到子积木 ${childId}` }
  if (parent === child || isAncestor(child, parent)) {
    return { ok: false, error: '不能把积木接到它自己或自己的子积木上' }
  }
  Blockly.Events.disable()
  try {
    if (child.getParent()) child.unplug(false)
    if (input) {
      const targetInput = parent.getInput(input)
      if (!targetInput || !targetInput.connection) {
        throw new Error(`父积木 ${parent.type} 没有输入 ${input}`)
      }
      const existing = targetInput.connection.targetBlock()
      const existingReal = existing && !(existing.isShadow && existing.isShadow()) ? existing : null
      if (targetInput.type === Blockly.NEXT_STATEMENT) {
        if (!child.previousConnection) throw new Error(`积木 ${child.type} 不是语句积木`)
        if (existingReal) {
          if (!existingReal.previousConnection) throw new Error('原语句积木无法重新连接')
          targetInput.connection.disconnect()
          targetInput.connection.connect(child.previousConnection)
          const tail = stackTail(child)
          if (!tail.nextConnection) throw new Error('子语句链的末尾不能继续连接')
          tail.nextConnection.connect(existingReal.previousConnection)
        } else {
          targetInput.connection.connect(child.previousConnection)
        }
      } else {
        if (!child.outputConnection) throw new Error(`积木 ${child.type} 不是取值积木`)
        if (existingReal) targetInput.connection.disconnect()
        targetInput.connection.connect(child.outputConnection)
      }
    } else {
      if (!child.previousConnection) {
        throw new Error(`积木 ${child.type} 没有语句连接，无法拼接到语句链`)
      }
      const tail = stackTail(parent)
      if (!tail.nextConnection) throw new Error('父积木链的末尾不能再连接积木')
      tail.nextConnection.connect(child.previousConnection)
    }
    if (parent.render) parent.render()
    if (child.render) child.render()
  } catch (e) {
    return { ok: false, error: (e && e.message) || String(e) }
  } finally {
    Blockly.Events.enable()
  }
  return { ok: true, parentId, childId, type: child.type }
}

/** 把积木从当前连接处断开，保留它自己的后续链条。 */
export function detachBlock(workspace, blockId) {
  if (!workspace) return { ok: false, error: '工作区尚未就绪' }
  if (!blockId) return { ok: false, error: '缺少 block_id' }
  const block = workspace.getBlockById(blockId)
  if (!block) return { ok: false, error: `当前工作区找不到积木 ${blockId}` }
  if (!block.getParent()) {
    return { ok: true, blockId, warnings: ['积木已经在顶层'] }
  }
  const warnings = []
  Blockly.Events.disable()
  try {
    block.unplug(false)
    if (block.render) block.render()
  } catch (e) {
    warnings.push((e && e.message) || String(e))
  } finally {
    Blockly.Events.enable()
  }
  return { ok: true, blockId, warnings }
}

export function isBlockTreeNode(value) {
  return isNode(value)
}
