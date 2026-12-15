import * as Blockly from 'blockly'

import { getBlockContext } from './context'

let idMap = null

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

function hashTo20(text) {
  let h1 = 0x811c9dc5
  let h2 = 0x1000193
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = (h1 ^ c) >>> 0
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 = (h2 + c * (i + 7)) >>> 0
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  let out = ''
  let a = h1
  let b = h2
  for (let i = 0; i < 20; i++) {
    const v = i < 10 ? a : b
    out += ID_CHARS[(v >>> ((i % 10) * 3)) % ID_CHARS.length]
    if (i === 9) a = (Math.imul(a, 31) + 0x9e3779b9) >>> 0
    if (i === 19) b = (Math.imul(b, 17) + 0x85ebca6b) >>> 0
  }
  return out
}

function mapId(id) {
  if (!id) return id
  // KittenN 本身的 id（20 位字母数字或 uuid）直接保留，保证往返一致。
  if (/^[A-Za-z0-9]{20}$/.test(id)) return id
  if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(id)) {
    return id
  }
  if (!idMap) return hashTo20(id)
  if (!idMap.has(id)) idMap.set(id, hashTo20(id))
  return idMap.get(id)
}

/**
 * KittenN 用 shadows[inputName] 保存输入槽默认的“影子积木”，值为影子积木 XML。
 */
function escapeXml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function buildShadowString(blockType, fieldName, value) {
  return `<shadow type="${blockType}"><field name="${fieldName}">${escapeXml(value)}</field></shadow>`
}

function shadowBlockToXml(block) {
  const tag = block.type === 'logic_empty' ? 'empty' : 'shadow'
  let fieldXml = ''
  block.inputList.forEach((input) => {
    input.fieldRow.forEach((field) => {
      if (!field.name || !field.getValue) return
      try {
        const value = field.getValue()
        if (value === undefined || value === null) return
        fieldXml += `<field name="${field.name}">${escapeXml(value)}</field>`
      } catch (e) {
        /* ignore */
      }
    })
  })
  return `<${tag} type="${block.type}">${fieldXml}</${tag}>`
}

function parseShadowString(shadowString) {
  if (!shadowString) return null
  try {
    const dom = Blockly.utils.xml.textToDom(shadowString)
    if (!dom) return null
    const type = dom.getAttribute('type')
    if (!type) return null
    const fields = []
    const nodes = dom.querySelectorAll ? dom.querySelectorAll('field') : []
    nodes.forEach((f) => fields.push([f.getAttribute('name'), f.textContent]))
    const tag = (dom.nodeName || '').toLowerCase()
    return { type, fields, tag }
  } catch (e) {
    return null
  }
}

function isStatementInput(input) {
  return input.type === Blockly.NEXT_STATEMENT
}

function blockToNode(block) {
  const xy = block.getRelativeToSurfaceXY()
  const node = {
    type: block.type,
    id: mapId(block.id),
    location: [Math.round(xy.x), Math.round(xy.y)],
    shield: false,
  }

  if (block.isShadow && block.isShadow()) node.is_shadow = true
  if (block.isCollapsed && block.isCollapsed()) node.collapsed = true
  if (block.isEnabled && !block.isEnabled()) node.disabled = true
  if (block.isDeletable && !block.isDeletable()) node.deletable = false
  if (block.isMovable && !block.isMovable()) node.movable = false
  if (block.isEditable && !block.isEditable()) node.editable = false
  if (block.isVisible && !block.isVisible()) node.visible = false
  if (block.outputConnection) node.is_output = true
  if (block.getParent && block.getParent()) node.parent_id = mapId(block.getParent().id)

  if (block.mutationToDom) {
    const mutation = block.mutationToDom()
    if (mutation) node.mutation = Blockly.Xml.domToText(mutation)
  }
  if (block.type === 'controls_if') {
    const hasElse = block.getInputTargetBlock('ELSE')
    const hasElseIf = block.getInputTargetBlock('IF1')
    if (hasElse || hasElseIf) {
      node.mutation = `<mutation${hasElseIf ? ' elseif="1"' : ''}${hasElse ? ' else="1"' : ''}></mutation>`
    }
  }

  const fields = {}
  const shadows = {}

  block.inputList.forEach((input) => {
    input.fieldRow.forEach((field) => {
      if (field.name && field.getValue && !(field.isVisible && !field.isVisible())) {
        try {
          const value = field.getValue()
          fields[field.name] = value === null || value === undefined ? '' : String(value)
        } catch (e) {
          /* ignore */
        }
      }
    })

    if (!input.connection) return

    const target = input.connection.targetBlock()

    // 连接到影子积木：写入 shadows，不写入 inputs，保持 KittenN 的存储方式。
    if (target && target.isShadow && target.isShadow()) {
      shadows[input.name] = shadowBlockToXml(target)
      return
    }

    shadows[input.name] = ''
    if (target) {
      const child = blockToNode(target)
      child.parent_id = node.id
      if (isStatementInput(input)) {
        node.statements = node.statements || {}
        node.statements[input.name] = child
      } else {
        node.inputs = node.inputs || {}
        node.inputs[input.name] = child
      }
    }
  })

  if (Object.keys(fields).length) node.fields = fields
  if (Object.keys(shadows).length) node.shadows = shadows

  // 数值积木的字段约束，和 KittenN 保持一致
  const constraints = {}
  block.inputList.forEach((input) => {
    input.fieldRow.forEach((field) => {
      if (field.name && field.constructor && /FieldNumber/.test(field.constructor.name)) {
        constraints[field.name] = {
          min: typeof field.getMin === 'function' ? field.getMin() : null,
          max: typeof field.getMax === 'function' ? field.getMax() : null,
          precision: typeof field.getPrecision === 'function' ? field.getPrecision() : 0,
          mod: null,
        }
      }
    })
  })
  if (Object.keys(constraints).length) node.field_constraints = constraints

  if (block.getNextBlock()) {
    node.next = blockToNode(block.getNextBlock())
    node.next.parent_id = node.id
  }

  return node
}

/**
 * Blockly 工作区 -> KittenN 的 nekoBlockJsonList
 */
export function workspaceToNeko(workspace) {
  if (!workspace) return []
  idMap = new Map()
  const roots = workspace.getTopBlocks(true)
  roots.sort((a, b) => {
    const pa = a.getRelativeToSurfaceXY()
    const pb = b.getRelativeToSurfaceXY()
    return pa.y - pb.y || pa.x - pb.x
  })
  const list = roots.map((block) => blockToNode(block))
  idMap = null
  return list
}

/* ------------------------------------------------------------------ *
 * 反序列化
 * ------------------------------------------------------------------ */

function applyFields(block, node) {
  const fields = node.fields || {}
  Object.keys(fields).forEach((name) => {
    const field = block.getField(name)
    if (field && field.setValue) {
      try {
        field.setValue(fields[name])
      } catch (e) {
        /* ignore invalid dropdown value */
      }
    }
  })

  // mutation 会重建动态输入（如函数参数槽），必须在写入影子之前执行
  if (node.mutation && node.mutation.length > 2 && block.domToMutation) {
    try {
      const dom = Blockly.Xml.textToDom(node.mutation)
      block.domToMutation(dom)
    } catch (e) {
      /* ignore */
    }
  }

  // 影子积木字段
  const applyShadowFields = (shadowBlock, fields) => {
    if (!shadowBlock) return
    fields.forEach(([key, value]) => {
      const field = shadowBlock.getField(key)
      if (field && field.setValue) {
        try {
          field.setValue(value)
        } catch (e) {
          /* ignore */
        }
      }
    })
  }
  const shadows = node.shadows || {}
  Object.keys(shadows).forEach((name) => {
    const shadowString = shadows[name]
    if (!shadowString) return
    const input = block.getInput(name)
    if (!input || !input.connection) return
    const existing = input.connection.targetBlock()
    // 已经连接了真实积木时，影子只作为缺省值，不覆盖真实积木。
    if (existing && !(existing.isShadow && existing.isShadow())) return
    const parsed = parseShadowString(shadowString)
    if (!parsed) return
    // KittenN 用 <empty type="logic_empty"> 表示空占位，不需要生成影子积木。
    if (parsed.tag === 'empty' || parsed.type === 'logic_empty') return
    try {
      if (Blockly.Blocks[parsed.type]) {
        input.connection.setShadowDom(Blockly.utils.xml.textToDom(shadowString))
        applyShadowFields(input.connection.targetBlock(), parsed.fields)
      } else {
        applyShadowFields(existing, parsed.fields)
      }
    } catch (e) {
      /* ignore */
    }
  })

  if (node.disabled) block.setEnabled && block.setEnabled(false)
  if (node.collapsed) block.setCollapsed && block.setCollapsed(true)
}

function createBlock(workspace, type, id) {
  let block = null
  try {
    block = workspace.newBlock(type, id)
  } catch (e) {
    block = null
  }
  if (!block) {
    // 未知积木：创建一个无外观的占位，避免中断整个作品
    try {
      block = workspace.newBlock('__unknown_block__', id)
    } catch (e) {
      block = null
    }
  }
  return block
}

function buildTree(workspace, node, parentBlock, inputName, relation) {
  if (!node || !node.type) return null
  const block = createBlock(workspace, node.type, node.id)
  if (!block) return null

  if (block.initSvg) block.initSvg()
  if (block.render) block.render()

  // 先渲染一次，确保影子积木已经建立，再写入字段。
  applyFields(block, node)
  if (block.render) block.render()

  // 先把自己接入父积木
  if (relation === 'next') {
    if (parentBlock && parentBlock.nextConnection && block.previousConnection) {
      try {
        parentBlock.nextConnection.connect(block.previousConnection)
      } catch (e) {
        /* ignore */
      }
    }
  } else if (relation === 'statement') {
    if (parentBlock && inputName) {
      const input = parentBlock.getInput(inputName)
      if (input && input.connection && block.previousConnection) {
        try {
          input.connection.connect(block.previousConnection)
        } catch (e) {
          /* ignore */
        }
      }
    }
  } else if (relation === 'value') {
    if (parentBlock && inputName) {
      const input = parentBlock.getInput(inputName)
      if (input && input.connection && block.outputConnection) {
        try {
          input.connection.connect(block.outputConnection)
        } catch (e) {
          /* ignore */
        }
      }
    }
  } else {
    const loc = node.location
    if (Array.isArray(loc) && Number.isFinite(loc[0]) && Number.isFinite(loc[1])) {
      block.moveBy(loc[0], loc[1])
    }
  }

  // 子积木
  if (node.statements) {
    Object.entries(node.statements).forEach(([name, childNode]) => {
      const input = block.getInput(name)
      if (!input || !input.connection) return
      buildTree(workspace, childNode, block, name, 'statement')
    })
  }
  if (node.inputs) {
    Object.entries(node.inputs).forEach(([name, childNode]) => {
      const input = block.getInput(name)
      if (!input || !input.connection) return
      buildTree(workspace, childNode, block, name, 'value')
    })
  }
  if (node.next && block.nextConnection) {
    buildTree(workspace, node.next, block, null, 'next')
  }

  return block
}

/**
 * KittenN 的 nekoBlockJsonList -> Blockly 工作区
 */
function normalizeLegacyScreenNode(node) {
  if (!node || typeof node !== 'object') return
  if (
    node.type === 'get_current_scene' ||
    node.type === 'scenes_index_get' ||
    node.type === 'check_screen' ||
    node.type === 'get_sensing_current_scene'
  ) {
    node.type = 'get_screens'
  }
  if (node.type === 'switch_to_screen') {
    const hasInput = node.inputs && node.inputs.screen_id
    const hasShadow = node.shadows && node.shadows.screen_id
    if (!hasInput) {
      let value =
        node.fields?.screen_id ?? node.fields?.screen ?? node.fields?.screenId ?? ''
      if (value) {
        const p = getBlockContext()
        const scene = p?.scenes?.scenesDict?.[value]
        if (!scene) {
          const found = (p?.scenes?.sortList || []).find(
            (id) => p.scenes.scenesDict[id]?.screenName === value
          )
          if (found) value = found
        }
      } else {
        value = getBlockContext()?.scenes?.currentSceneId || ''
      }
      if (!hasShadow && value) {
        node.shadows = node.shadows || {}
        node.shadows.screen_id = `<shadow type="get_screens"><field name="screen_id">${escapeXml(value)}</field></shadow>`
      }
    }
  }
  Object.values(node.inputs || {}).forEach(normalizeLegacyScreenNode)
  Object.values(node.statements || {}).forEach(normalizeLegacyScreenNode)
  if (node.next) normalizeLegacyScreenNode(node.next)
}

export function nekoToWorkspace(nekoList, workspace) {
  if (!workspace) return
  workspace.clear()
  Blockly.Events.disable()
  try {
    ;(nekoList || []).forEach((node) => {
      normalizeLegacyScreenNode(node)
      buildTree(workspace, node, null, null, 'root')
    })
  } finally {
    Blockly.Events.enable()
  }
  workspace.clearUndo()
}
