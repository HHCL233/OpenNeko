import * as Blockly from 'blockly'

import { initStartHat } from '../../theme/codemao.layout.js'
import {
  ensureProcedure,
  getProcedure,
  getProcedureByName,
  procedureOptions,
} from '../context'
import { uid } from '../util'

export const DEF_TYPE = 'procedures_2_defnoreturn'
export const CALL_NORETURN = 'procedures_2_callnoreturn'
export const CALL_RETURN = 'procedures_2_callreturn'
export const RETURN_TYPE = 'procedures_2_return_value'
export const STABLE_PARAM = 'procedures_2_stable_parameter'
export const PARAM = 'procedures_2_parameter'

export const PROCEDURE_TYPES = [
  DEF_TYPE,
  CALL_NORETURN,
  CALL_RETURN,
  RETURN_TYPE,
  STABLE_PARAM,
  PARAM,
]

function escapeXml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 函数名下拉框：选项是函数名，对应 KittenN 的 NAME 字段。 */
class ProcedureNameField extends Blockly.FieldDropdown {
  constructor() {
    super(() => procedureOptions())
  }

  getOptions() {
    // 函数是动态增删的，这里始终重新生成选项，避免使用缓存。
    return super.getOptions(false)
  }
}

/* ------------------------------------------------------------------ *
 * mutation（与 KittenN 完全一致的字段命名）
 * 定义块：<mutation><arg id name type/></mutation>
 * 调用块：<mutation name=procId def_id=procId type=NORMAL><arg id content type/></mutation>
 * ------------------------------------------------------------------ */

function defMutation(params) {
  const args = (params || [])
    .map(
      (param) =>
        `<arg id="${escapeXml(param.id)}" name="${escapeXml(param.name)}" type="${escapeXml(
          param.type || 'String'
        )}"></arg>`
    )
    .join('')
  return `<mutation>${args}</mutation>`
}

function callMutation(proc) {
  if (!proc) return '<mutation></mutation>'
  const args = (proc.params || [])
    .map(
      (param) =>
        `<arg id="${escapeXml(param.id)}" content="${escapeXml(
          param.name
        )}" type="${escapeXml(param.type || 'String')}"></arg>`
    )
    .join('')
  return `<mutation name="${escapeXml(proc.id || '')}" def_id="${escapeXml(
    proc.id || ''
  )}" type="${escapeXml(proc.type || 'NORMAL')}">${args}</mutation>`
}

function paramShadowXml(param) {
  return (
    `<shadow type="${STABLE_PARAM}">` +
    `<field name="param_name">${escapeXml(param.name)}</field>` +
    `<field name="param_default_value">${escapeXml(param.default_value || '')}</field>` +
    '</shadow>'
  )
}

/** 调用块参数槽的默认影子，按参数类型选择 KittenN 认识的影子积木。 */
function callShadowXml(param) {
  const value =
    param.default_value === undefined || param.default_value === ''
      ? '0'
      : String(param.default_value)
  if (param.type === 'Boolean') {
    return `<shadow type="logic_boolean"><field name="BOOL">${
      value === 'false' ? 'false' : 'true'
    }</field></shadow>`
  }
  if (param.type === 'Number') {
    return `<shadow type="math_number"><field name="NUM">${escapeXml(value)}</field></shadow>`
  }
  return `<shadow type="default_value"><field name="TEXT">${escapeXml(value)}</field></shadow>`
}

/** Label（函数名文字）和 Icon 参数只做展示，不占输入槽。 */
function isDisplayParam(param) {
  return param && (param.type === 'Label' || param.type === 'Icon')
}

/* ------------------------------------------------------------------ *
 * 输入重建
 * ------------------------------------------------------------------ */

function removeInputs(block, prefix) {
  const names = []
  block.inputList.forEach((input) => {
    if (input.name && input.name.indexOf(prefix) === 0) names.push(input.name)
  })
  names.forEach((name) => {
    try {
      block.removeInput(name)
    } catch (e) {
      /* ignore */
    }
  })
}

function rebuildDefParams(block) {
  const proc = getProcedure(block.getFieldValue('NAME'))
  Blockly.Events.disable()
  try {
    removeInputs(block, 'PARAMS')
    ;((proc && proc.params) || []).forEach((param, index) => {
      if (isDisplayParam(param)) return
      const name = 'PARAMS' + index
      const input = block.appendValueInput(name)
      try {
        input.connection.setShadowDom(Blockly.utils.xml.textToDom(paramShadowXml(param)))
      } catch (e) {
        /* ignore */
      }
      try {
        block.moveInputBefore(name, 'STACK')
      } catch (e) {
        /* ignore */
      }
    })
  } finally {
    Blockly.Events.enable()
  }
  if (block.rendered) block.render()
}

function removeValueInputs(block) {
  const names = []
  block.inputList.forEach((input) => {
    if (input.name && input.connection) names.push(input.name)
  })
  names.forEach((name) => {
    try {
      block.removeInput(name)
    } catch (e) {
      /* ignore */
    }
  })
}

function rebuildCallArgs(block) {
  const proc = getProcedure(block.getFieldValue('NAME'))
  Blockly.Events.disable()
  try {
    // KittenN 调用块的参数输入名就是参数 id
    removeValueInputs(block)
    ;((proc && proc.params) || []).forEach((param) => {
      if (isDisplayParam(param)) return
      const name = param.id || uid(20)
      const input = block.appendValueInput(name)
      try {
        input.connection.setShadowDom(Blockly.utils.xml.textToDom(callShadowXml(param)))
      } catch (e) {
        /* ignore */
      }
    })
  } finally {
    Blockly.Events.enable()
  }
  if (block.rendered) block.render()
}

/* ------------------------------------------------------------------ *
 * 积木
 * ------------------------------------------------------------------ */

/** 函数定义积木起始帽上的圆形图标（与工具箱「函数」分类同一图形）。 */
const FUNCTION_HAT_ICON = {
  viewBox: '0 0 72 72',
  fill: 'none',
  content:
    '<path fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" d="M46 16c-8 0-12 4-12 12v28M20 34h26"/>',
}

function installDefBlock() {
  Blockly.Blocks[DEF_TYPE] = {
    init() {
      this.setStyle('function')
      this.appendDummyInput('DEFHEAD')
        .appendField('定义函数')
        .appendField(new ProcedureNameField(), 'NAME')
      this.appendStatementInput('STACK')
      this.setInputsInline(true)
      this.setPreviousStatement(false)
      this.setNextStatement(false)
      initStartHat(this, { body: 'STACK', icon: FUNCTION_HAT_ICON })
      rebuildDefParams(this)
      this.setOnChange((event) => {
        if (event.type === Blockly.Events.CHANGE && event.element === 'field' && event.name === 'NAME') {
          rebuildDefParams(this)
        }
      })
    },
    rebuildParams_() {
      rebuildDefParams(this)
    },
    /**
     * 定义块不允许复制/粘贴：粘贴出来的是同一个函数的第二份定义，
     * 节点 id 与参数 id 都会和原定义冲突（proceduresDict 里会写入两条
     * 同 id 的定义），重新载入后参数槽会错乱甚至丢失。
     */
    toCopyData() {
      return null
    },
    mutationToDom() {
      const proc = getProcedure(this.getFieldValue('NAME'))
      return Blockly.utils.xml.textToDom(defMutation(proc ? proc.params : []))
    },
    domToMutation(xml) {
      const args = Array.from(xml.querySelectorAll('arg'))
      const name = this.getFieldValue('NAME')
      let proc = getProcedure(this.id) || getProcedureByName(name)
      if (!proc) {
        const params = args
          .map((node) => ({
            id: node.getAttribute('id') || uid(20),
            name: node.getAttribute('name') || '',
            type: node.getAttribute('type') || 'String',
            default_value: '',
          }))
          .filter((param) => param.name)
        proc = ensureProcedure(this.id, params, 'NORMAL', name || this.id)
      }
      if (args.length > (proc.params || []).length) {
        proc.params = args.map((_, index) => {
          const exist = (proc.params || [])[index]
          return exist || { id: uid(20), name: '', type: 'String', default_value: '' }
        })
      }
      try {
        this.setFieldValue(proc.id, 'NAME')
      } catch (e) {
        /* ignore */
      }
      rebuildDefParams(this)
    },
  }
}

function installCallBlock(type, isReturn) {
  Blockly.Blocks[type] = {
    init() {
      this.setStyle('function')
      this.appendDummyInput('CALLHEAD').appendField(new ProcedureNameField(), 'NAME')
      if (isReturn) {
        this.setOutput(true)
      } else {
        this.setPreviousStatement(true)
        this.setNextStatement(true)
      }
      this.setInputsInline(true)
      rebuildCallArgs(this)
      this.setOnChange((event) => {
        if (event.type === Blockly.Events.CHANGE && event.element === 'field' && event.name === 'NAME') {
          rebuildCallArgs(this)
        }
      })
    },
    rebuildArgs_() {
      rebuildCallArgs(this)
    },
    mutationToDom() {
      const proc = getProcedure(this.getFieldValue('NAME'))
      return Blockly.utils.xml.textToDom(callMutation(proc))
    },
    domToMutation(xml) {
      const name = xml.getAttribute('name') || this.getFieldValue('NAME') || ''
      const defId = xml.getAttribute('def_id') || ''
      const argNodes = Array.from(xml.querySelectorAll('arg'))
      const params = argNodes.length
        ? argNodes.map((node) => ({
            id: node.getAttribute('id') || uid(20),
            name: node.getAttribute('content') || '',
            type: node.getAttribute('type') || 'String',
            default_value: '',
          }))
        : Array.from(xml.querySelectorAll('procedures_2_parameter_shadow')).map((node) => ({
            id: uid(20),
            name: node.getAttribute('name') || '',
            type: 'String',
            default_value: node.getAttribute('value') || '',
          }))
      let proc = getProcedure(defId) || getProcedureByName(name)
      if (!proc) {
        proc = ensureProcedure(defId || name, params, 'NORMAL', name || defId)
      } else if (params.length && !(proc.params || []).length) {
        proc.params = params
      }
      try {
        this.setFieldValue(proc.id, 'NAME')
      } catch (e) {
        /* ignore */
      }
      rebuildCallArgs(this)
    },
  }
}

export function installProcedures() {
  installDefBlock()
  installCallBlock(CALL_NORETURN, false)
  installCallBlock(CALL_RETURN, true)

  Blockly.Blocks[RETURN_TYPE] = {
    init() {
      this.setStyle('function')
      this.appendDummyInput().appendField('返回')
      const input = this.appendValueInput('VALUE')
      try {
        input.connection.setShadowDom(
          Blockly.utils.xml.textToDom(
            '<shadow type="math_number"><field name="NUM">0</field></shadow>'
          )
        )
      } catch (e) {
        /* ignore */
      }
      this.setPreviousStatement(true)
      this.setNextStatement(false)
      this.setInputsInline(true)
    },
  }

  // 函数定义块上的参数展示（名称 = 默认值）
  Blockly.Blocks[STABLE_PARAM] = {
    init() {
      this.setStyle('function')
      this.appendDummyInput().appendField(new Blockly.FieldTextInput('x'), 'param_name')
      this.appendDummyInput()
        .appendField('=')
        .appendField(new Blockly.FieldTextInput(''), 'param_default_value')
      this.setOutput(true)
      this.setInputsInline(true)
    },
  }

  // 函数体里引用参数（mutation 记录参数 id，和 KittenN 的参数引用块一致）
  Blockly.Blocks[PARAM] = {
    init() {
      this.setStyle('function')
      this.appendDummyInput().appendField(new Blockly.FieldTextInput('x'), 'param_name')
      this.setOutput(true)
      this.setInputsInline(true)
    },
    mutationToDom() {
      const mutation = Blockly.utils.xml.createElement('mutation')
      if (this.paramId_) mutation.setAttribute('id', this.paramId_)
      mutation.setAttribute('type', this.paramType_ || 'String')
      return mutation
    },
    domToMutation(xml) {
      if (!xml) return
      this.paramId_ = xml.getAttribute('id') || ''
      this.paramType_ = xml.getAttribute('type') || 'String'
    },
  }
}

/**
 * 在指定工作区创建函数定义积木。
 * params 需要包含 KittenN 的 Label 参数（函数名展示用），由 store 负责生成。
 */
export function createFunctionBlock(workspace, name, paramList, procId) {
  let id = procId || uid(20)
  if (workspace.getBlockById(id)) id = uid(20)
  const params = (paramList || []).map((param) =>
    typeof param === 'string'
      ? { id: uid(20), name: param, type: 'String', default_value: '' }
      : {
          id: param.id || uid(20),
          name: param.name,
          type: param.type || 'String',
          default_value: param.default_value || '',
        }
  )
  const proc = ensureProcedure(id, params, 'NORMAL', name)
  const block = workspace.newBlock(DEF_TYPE, id)
  if (block.initSvg) block.initSvg()
  if (block.render) block.render()
  try {
    block.setFieldValue(proc.id, 'NAME')
  } catch (e) {
    /* ignore */
  }
  if (block.rebuildParams_) block.rebuildParams_()
  if (block.render) block.render()
  block.moveBy(60, 60)
  return proc
}

/* ------------------------------------------------------------------ *
 * 导出前同步 proceduresDict
 * ------------------------------------------------------------------ */

function parseShadowFields(xmlText) {
  const fields = {}
  try {
    const dom = Blockly.utils.xml.textToDom(xmlText)
    Array.from(dom.querySelectorAll('field')).forEach((node) => {
      fields[node.getAttribute('name')] = node.textContent || ''
    })
  } catch (e) {
    /* ignore */
  }
  return fields
}

/**
 * 读取定义块上的参数。KittenN 的参数数组第 0 项是 Label（函数名文字），
 * 后面才是真正的参数；定义块输入名 PARAMS{i} 的 i 与参数数组下标一致。
 */
function readParams(node, previous) {
  const inputs = node.inputs || {}
  const shadows = node.shadows || {}
  const keys = Object.keys(inputs)
    .concat(Object.keys(shadows))
    .filter((key) => /^PARAMS\d+$/.test(key))
  const limit = Math.max(
    keys.reduce((max, key) => Math.max(max, Number(key.slice(6)) + 1), 0),
    (previous || []).length
  )
  const params = []
  for (let i = 0; i < limit; i++) {
    const old = (previous || [])[i]
    if (old && old.type === 'Label') {
      params.push({ ...old })
      continue
    }
    const child = inputs['PARAMS' + i]
    const shadow = shadows['PARAMS' + i]
    if (!child && !shadow) {
      if (old) params.push({ ...old })
      continue
    }
    let name = ''
    let defaultValue = ''
    let id = ''
    if (child) {
      const fields = child.fields || {}
      name = fields.param_name || ''
      defaultValue = fields.param_default_value || ''
      id = child.id || ''
    } else {
      const fields = parseShadowFields(shadow)
      name = fields.param_name || ''
      defaultValue = fields.param_default_value || ''
    }
    params.push({
      id: id || (old && old.id) || uid(20),
      name,
      type: (old && old.type) || 'String',
      default_value: defaultValue.replace(/^=/, ''),
    })
  }
  return params
}

const PARAM_TYPES = new Set([
  'Label',
  'String',
  'Number',
  'Boolean',
  'Actor',
  'Style',
  'Audio',
  'Broadcast',
  'Variable',
  'List',
  'Custom',
  'Ranking',
  'Icon',
  'CustomImage',
])

function normalizeParamType(type) {
  return PARAM_TYPES.has(type) ? type : 'String'
}

/** 保证参数数组里有第 0 项 Label（函数名），与 KittenN 一致。 */
function ensureLabelParam(proc) {
  proc.params = proc.params || []
  proc.params.forEach((param) => {
    param.type = normalizeParamType(param.type)
    param.id = param.id || uid(20)
  })
  const label = proc.params.find((param) => param.type === 'Label')
  if (!label) {
    proc.params.unshift({
      id: 'label',
      name: proc.name || proc.id,
      type: 'Label',
      default_value: '',
    })
  } else if (!label.name) {
    // 保留 KittenN 文件里已有的 Label 文案，只在缺失时补
    label.name = proc.name || proc.id
  }
}

function applyDefNode(proc, node) {
  proc.id = proc.id || node.id
  proc.name = proc.name || (node.fields && node.fields.NAME) || proc.id
  proc.type = 'NORMAL'
  proc.params = readParams(node, proc.params)
  ensureLabelParam(proc)
  proc.nekoBlockJsonList = proc.nekoBlockJsonList || []
  proc.workspaceScrollXy = proc.workspaceScrollXy || { x: 132, y: 88 }
  if (!proc.source) proc.source = 'NORMAL'
  // 定义块 id 必须等于函数 id（Blockly 自动 id 可能被 hash 成别的值）
  if (node.id !== proc.id) {
    node.id = proc.id
    Object.values(node.inputs || {}).forEach((child) => {
      if (child && child.parent_id !== undefined) child.parent_id = proc.id
    })
    Object.values(node.statements || {}).forEach((child) => {
      if (child && child.parent_id !== undefined) child.parent_id = proc.id
    })
    if (node.next && node.next.parent_id !== undefined) node.next.parent_id = proc.id
  }
  node.fields = node.fields || {}
  node.fields.NAME = proc.id
  materializeParams(node, proc.params)
}

/** 把参数写进 inputs.PARAMS*，KittenN 从这些连接里读取参数。 */
function materializeParams(node, params) {
  node.inputs = node.inputs || {}
  Object.keys(node.inputs).forEach((key) => {
    if (!/^PARAMS\d+$/.test(key)) return
    if (Number(key.slice(6)) >= params.length) delete node.inputs[key]
  })
  params.forEach((param, index) => {
    if (isDisplayParam(param)) return
    const key = 'PARAMS' + index
    const fields = {
      param_name: param.name,
      param_default_value: param.default_value || '',
    }
    const child = node.inputs[key]
    if (child) {
      child.type = child.type || STABLE_PARAM
      child.id = param.id
      child.deletable = false
      child.fields = { ...(child.fields || {}), ...fields }
      child.is_output = true
      child.parent_id = node.id
    } else {
      node.inputs[key] = {
        type: STABLE_PARAM,
        id: param.id,
        location: [0, 0],
        shield: false,
        deletable: false,
        shadows: {},
        fields,
        is_output: true,
        parent_id: node.id,
      }
    }
    if (node.shadows) delete node.shadows[key]
  })
  node.mutation = defMutation(params)
}

/** 参数引用块的 mutation 记录参数 id，KittenN 依靠它定位参数。 */
function annotateParamReferences(proc) {
  const params = proc.params || []
  const byId = new Map(params.filter((param) => param.id).map((param) => [param.id, param]))
  ;(proc.nekoBlockJsonList || []).forEach((node) =>
    walkNodes(node, (item) => {
      if (item.type !== PARAM) return
      const fields = item.fields || {}
      const matched = /id="([^"]+)"/.exec(item.mutation || '')
      let param = matched && byId.get(matched[1])
      if (!param) {
        param = params.find((candidate) => candidate.name === fields.param_name && !isDisplayParam(candidate))
      }
      if (!param) return
      fields.param_name = param.name
      item.fields = fields
      item.mutation = `<mutation id="${escapeXml(param.id)}" type="${escapeXml(
        param.type || 'String'
      )}"></mutation>`
      item.is_output = true
    })
  )
}

/** 老格式调用块的 ARG0 / PARAMS0 输入名迁移成参数 id。 */
function remapCallInputs(node, proc) {
  const params = (proc.params || []).filter((param) => !isDisplayParam(param))
  ;['inputs', 'shadows'].forEach((key) => {
    const map = node[key]
    if (!map) return
    params.forEach((param, index) => {
      if (!param.id || map[param.id] !== undefined) return
      const legacyKey = 'ARG' + index
      const legacyKey2 = 'PARAMS' + index
      if (map[legacyKey] !== undefined) {
        map[param.id] = map[legacyKey]
        delete map[legacyKey]
      } else if (map[legacyKey2] !== undefined) {
        map[param.id] = map[legacyKey2]
        delete map[legacyKey2]
      }
    })
  })
}

function applyCallNode(project, node, created) {
  const name = (node.fields && node.fields.NAME) || ''
  if (!name) return
  let proc = getProcedure(name)
  if (!proc) {
    let defId = ''
    const args = []
    try {
      const dom = Blockly.utils.xml.textToDom(node.mutation || '')
      defId = dom.getAttribute('def_id') || ''
      const argNodes = Array.from(dom.querySelectorAll('arg'))
      if (argNodes.length) {
        argNodes.forEach((arg) => {
          args.push({
            id: arg.getAttribute('id') || uid(20),
            name: arg.getAttribute('content') || arg.getAttribute('name') || '',
            type: normalizeParamType(arg.getAttribute('type')),
            default_value: '',
          })
        })
      } else {
        Array.from(dom.querySelectorAll('procedures_2_parameter_shadow')).forEach((arg) => {
          args.push({
            id: uid(20),
            name: arg.getAttribute('name') || '',
            type: 'String',
            default_value: arg.getAttribute('value') || '',
          })
        })
      }
    } catch (e) {
      /* ignore */
    }
    proc = getProcedure(defId) || ensureProcedure(defId || name, args, 'NORMAL', name)
    created.push(proc)
  }
  if (!proc) return null
  node.fields = node.fields || {}
  node.fields.NAME = proc.id
  node.mutation = callMutation(proc)
  remapCallInputs(node, proc)
  return proc
}

export function syncProcedures(project) {
  if (!project || !project.procedures) return
  const dict = project.procedures.proceduresDict
  const created = []
  const keys = Object.keys(dict)

  // 1. 函数工作区里的定义块：就地更新函数信息
  Object.values(dict).forEach((proc) => {
    const list = proc.nekoBlockJsonList || []
    const def = list.find((node) => node && node.type === DEF_TYPE)
    if (def) applyDefNode(proc, def)
  })

  // 2. 角色 / 背景工作区里的定义块：搬进 proceduresDict
  const walk = (node, onDef, onCall) => {
    if (!node || !node.type) return
    if (node.type === DEF_TYPE || node.type === 'procedures_2_defreturn') onDef(node)
    else if (node.type === CALL_NORETURN || node.type === CALL_RETURN) onCall(node)
    Object.values(node.inputs || {}).forEach((child) => walk(child, onDef, onCall))
    Object.values(node.statements || {}).forEach((child) => walk(child, onDef, onCall))
    if (node.next) walk(node.next, onDef, onCall)
  }

  const onDef = (node) => {
    const nameField = (node.fields && node.fields.NAME) || ''
    const procId = (nameField && dict[nameField] && nameField) || node.id || nameField
    if (!procId) return
    let proc = dict[procId]
    if (!proc) {
      proc = ensureProcedure(procId, [], 'NORMAL', nameField || procId)
      created.push(proc)
    }
    applyDefNode(proc, node)
    const hasDef = (proc.nekoBlockJsonList || []).some(
      (item) => item && item.type === DEF_TYPE && item.id === node.id
    )
    if (!hasDef) {
      proc.nekoBlockJsonList = [...(proc.nekoBlockJsonList || []), node]
    }
  }

  const onCall = (node) => applyCallNode(project, node, created)

  Object.values(project.actors.actorsDict || {}).forEach((actor) =>
    (actor.nekoBlockJsonList || []).forEach((node) => walk(node, onDef, onCall))
  )
  Object.values(project.scenes.scenesDict || {}).forEach((scene) =>
    (scene.nekoBlockJsonList || []).forEach((node) => walk(node, onDef, onCall))
  )
  Object.values(dict).forEach((proc) =>
    (proc.nekoBlockJsonList || []).forEach((node) => walk(node, onDef, onCall))
  )

  // 参数引用块补上 mutation（记录参数 id）
  Object.values(dict).forEach((proc) => annotateParamReferences(proc))

  // 3. 定义块已被删除的函数条目一并移除，避免留下空函数
  keys.forEach((key) => {
    const proc = dict[key]
    if (!proc) return
    const hasDef = (proc.nekoBlockJsonList || []).some(
      (node) => node && (node.type === DEF_TYPE || node.type === 'procedures_2_defreturn')
    )
    if (!hasDef) delete dict[key]
  })
  return created
}

/* ------------------------------------------------------------------ *
 * 函数 / 参数改名联动
 * ------------------------------------------------------------------ */

function walkNodes(node, fn) {
  if (!node || !node.type) return
  fn(node)
  Object.values(node.inputs || {}).forEach((child) => walkNodes(child, fn))
  Object.values(node.statements || {}).forEach((child) => walkNodes(child, fn))
  if (node.next) walkNodes(node.next, fn)
}

function allBlockLists(project) {
  const lists = []
  Object.values(project.actors.actorsDict || {}).forEach((actor) => lists.push(actor.nekoBlockJsonList))
  Object.values(project.scenes.scenesDict || {}).forEach((scene) => lists.push(scene.nekoBlockJsonList))
  Object.values(project.procedures.proceduresDict || {}).forEach((proc) =>
    lists.push(proc.nekoBlockJsonList)
  )
  return lists
}

function callBelongsTo(node, proc) {
  if (node.type !== CALL_NORETURN && node.type !== CALL_RETURN) return false
  const name = node.fields && node.fields.NAME
  return (
    name === proc.id ||
    String(node.mutation || '').includes(`def_id="${proc.id}"`)
  )
}

/** 参数改名：同步函数体里的参数引用、定义块参数与调用块 mutation。 */
export function renameProcedureParam(project, proc, index, oldName, newName) {
  if (!proc || !newName || oldName === newName) return
  if (proc.params[index]) proc.params[index].name = newName
  // 参数作用域只在当前函数体内，不能动其它函数里的同名参数引用
  ;(proc.nekoBlockJsonList || []).forEach((node) =>
    walkNodes(node, (item) => {
      if (item.type === PARAM) {
        if (item.fields && item.fields.param_name === oldName) item.fields.param_name = newName
      } else if (item.type === DEF_TYPE || item.type === 'procedures_2_defreturn') {
        const paramNode = item.inputs && item.inputs['PARAMS' + index]
        if (paramNode && paramNode.fields && paramNode.fields.param_name === oldName) {
          paramNode.fields.param_name = newName
        }
      }
    })
  )
  // 调用块的参数名写在 mutation 里，需要跟着更新
  allBlockLists(project).forEach((list) =>
    (list || []).forEach((node) =>
      walkNodes(node, (item) => {
        if (callBelongsTo(item, proc)) item.mutation = callMutation(proc)
      })
    )
  )
}
