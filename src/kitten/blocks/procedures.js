import * as Blockly from 'blockly'

import { installShadowReporterDrag } from '../../theme/codemao.dragging.js'
import { initStartHat } from '../../theme/codemao.layout.js'
import {
  ensureProcedure,
  getCurrentTarget,
  getProcedure,
  getProcedureByName,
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
  'procedure_boolean',
]

export const PROCEDURE_KINDS = {
  NORMAL: '执行类',
  ROUND: '输出数/字符',
  HEXAGONAL: '输出布尔值',
}

export const PARAM_TYPE_LABELS = {
  Label: '说明文本',
  String: '数/字符',
  Number: '数字',
  Boolean: '布尔值',
  Custom: '下拉菜单',
  CustomImage: '自定义图片',
  Actor: '角色',
  Style: '造型',
  Audio: '声音',
  Broadcast: '广播',
  Variable: '变量',
  List: '列表',
  Ranking: '排行榜',
  Icon: '图标',
}

function normalizeProcedureType(type) {
  return type === 'ROUND' || type === 'HEXAGONAL' ? type : 'NORMAL'
}

function escapeXml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * 函数显示字段：值是函数 id（KittenN 的 NAME 字段），显示为最开始的说明文本。
 * 每个函数对应独立的定义/调用积木，不提供切换其它函数的下拉框。
 */
class ProcedureNameField extends Blockly.FieldLabelSerializable {
  constructor(value = '') {
    super(value, 'kn-procedure-name')
  }

  getText() {
    const id = this.getValue()
    const proc = getProcedure(id)
    return (proc && proc.name) || id || ''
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
    '</shadow>'
  )
}

/** 调用块参数槽的默认影子，按参数类型选择 KittenN 认识的影子积木（参数无默认值）。 */
function callShadowXml(param) {
  if (param.type === 'Boolean') {
    return '<shadow type="logic_boolean"><field name="BOOL">true</field></shadow>'
  }
  if (param.type === 'Number') {
    return '<shadow type="math_number"><field name="NUM">0</field></shadow>'
  }
  return '<shadow type="default_value"><field name="TEXT"></field></shadow>'
}

/** 生成函数积木盒里该函数的调用积木（带 mutation，显示该函数的参数）。 */
export function buildCallBlockXml(proc) {
  if (!proc || !proc.id) return ''
  const type = normalizeProcedureType(proc.type) === 'NORMAL' ? CALL_NORETURN : CALL_RETURN
  return `<block type="${type}"><field name="NAME">${escapeXml(proc.id)}</field>${callMutation(
    proc
  )}</block>`
}

function returnShadowXml(type) {
  return type === 'HEXAGONAL'
    ? '<shadow type="procedure_boolean"><field name="VALUE">false</field></shadow>'
    : '<shadow type="math_number"><field name="NUM">0</field></shadow>'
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
  const params = (proc && proc.params) || []
  Blockly.Events.disable()
  try {
    removeInputs(block, 'PARAMS')
    if (block.getInput('DEFTAIL')) block.removeInput('DEFTAIL')
    let pendingLabels = []
    params.forEach((param, index) => {
      if (isDisplayParam(param)) {
        // 第 0 项 Label 是函数名，由 NAME 字段展示
        if (!(index === 0 && param.type === 'Label')) pendingLabels.push(param)
        return
      }
      const name = 'PARAMS' + index
      const input = block.appendValueInput(name)
      pendingLabels.forEach((labelParam) => {
        input.appendField(new Blockly.FieldLabel(labelParam.name || ''))
      })
      pendingLabels = []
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
    if (pendingLabels.length) {
      const tail = block.appendDummyInput('DEFTAIL')
      pendingLabels.forEach((labelParam) => {
        tail.appendField(new Blockly.FieldLabel(labelParam.name || ''))
      })
      try {
        block.moveInputBefore('DEFTAIL', 'STACK')
      } catch (e) {
        /* ignore */
      }
    }
    params.forEach((param, index) => {
      if (isDisplayParam(param)) return
      const input = block.getInput('PARAMS' + index)
      const shadow = input && input.connection && input.connection.targetBlock()
      if (shadow && shadow.setParamType_) shadow.setParamType_(param.type)
    })
  } finally {
    Blockly.Events.enable()
  }
  if (block.rendered) block.render()
}

function removeParamInputs(block) {
  const names = []
  block.inputList.forEach((input) => {
    if (input.name && input.name !== 'CALLHEAD') names.push(input.name)
  })
  names.forEach((name) => {
    try {
      block.removeInput(name)
    } catch (e) {
      /* ignore */
    }
  })
}

function dropdownOptions(param) {
  const options = Array.isArray(param.options) && param.options.length ? param.options : ['选项1']
  return options.map((option) => [String(option), String(option)])
}

function rebuildCallArgs(block) {
  const proc = getProcedure(block.getFieldValue('NAME'))
  Blockly.Events.disable()
  try {
    // KittenN 调用块的参数输入名就是参数 id；Custom 参数用下拉字段
    const oldValues = {}
    ;((proc && proc.params) || []).forEach((param) => {
      if (!param.id) return
      const field = block.getField(param.id)
      if (field && field.getValue) oldValues[param.id] = field.getValue()
    })
    removeParamInputs(block)
    ;((proc && proc.params) || []).forEach((param) => {
      if (isDisplayParam(param)) return
      if (param.type === 'Custom') {
        const fieldName = param.id || uid(20)
        const inputName = 'CUSTOM_' + fieldName
        const input = block.appendDummyInput(inputName)
        const dropdown = new Blockly.FieldDropdown(dropdownOptions(param))
        input.appendField(dropdown, fieldName)
        const old = oldValues[param.id]
        const options = dropdownOptions(param).map((item) => item[1])
        if (old !== undefined && options.includes(old)) {
          try {
            dropdown.setValue(old)
          } catch (e) {
            /* ignore */
          }
        }
        return
      }
      const name = param.id || uid(20)
      const input = block.appendValueInput(name)
      if (param.type === 'Boolean') {
        try {
          input.setCheck('Boolean')
        } catch (e) {
          /* ignore */
        }
      }
      try {
        input.connection.setShadowDom(Blockly.utils.xml.textToDom(callShadowXml(param)))
      } catch (e) {
        /* ignore */
      }
    })
    if (block.outputConnection) {
      const check = proc && proc.type === 'HEXAGONAL' ? 'Boolean' : null
      const current = block.outputConnection.getCheck()
      const same = (!check && (!current || !current.length)) || (check && current && current[0] === check)
      if (!same && block.setOutput) {
        try {
          block.setOutput(true, check)
        } catch (e) {
          /* ignore */
        }
      }
    }
  } finally {
    Blockly.Events.enable()
  }
  if (block.rendered) block.render()
}

/** 找到定义块上某个参数影子对应的参数对象。 */
function paramForShadow(block, shadow) {
  const proc = getProcedure(block.getFieldValue('NAME'))
  if (!proc) return null
  let index = -1
  block.inputList.forEach((input) => {
    if (
      input.name &&
      input.name.indexOf('PARAMS') === 0 &&
      input.connection &&
      input.connection.targetBlock() === shadow
    ) {
      index = Number(input.name.slice(6))
    }
  })
  if (index < 0) return null
  const param = (proc.params || [])[index]
  return param && !isDisplayParam(param) ? param : null
}

/** 拖动定义块上的参数徽章时，生成绑定该参数 id 的引用积木。 */
function createParamReporter(parent, shadow) {
  const param = paramForShadow(parent, shadow)
  if (!param) return null
  const reporter = parent.workspace.newBlock(PARAM)
  if (reporter.setParamBinding) reporter.setParamBinding(param)
  return reporter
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
        .appendField('定义积木:')
        .appendField(new ProcedureNameField(), 'NAME')
      this.appendStatementInput('STACK')
      this.setInputsInline(true)
      this.setPreviousStatement(false)
      this.setNextStatement(false)
      initStartHat(this, { body: 'STACK', icon: FUNCTION_HAT_ICON })
      rebuildDefParams(this)
      installShadowReporterDrag(this, STABLE_PARAM, PARAM, {
        createReporter: (shadow) => createParamReporter(this, shadow),
      })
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
      this.setPreviousStatement(true)
      this.setNextStatement(false)
      this.setInputsInline(true)
      this.returnType_ = defaultReturnType()
      configureReturnBlock(this, this.returnType_, true)
    },
    setReturnType_(type) {
      configureReturnBlock(this, type)
    },
    mutationToDom() {
      const type = this.returnType_ || defaultReturnType()
      // 无返回值函数（NORMAL）的返回积木不带 mutation，KittenN 也不为它创建 VALUE 输入
      if (type === 'NORMAL') return null
      const mutation = Blockly.utils.xml.createElement('mutation')
      mutation.setAttribute('items', '1')
      mutation.setAttribute('type', type)
      return mutation
    },
    domToMutation(xml) {
      if (!xml) return
      configureReturnBlock(this, xml.getAttribute('type') || 'NORMAL')
    },
  }

  // 函数定义块上的参数徽章（只读展示，可拖出参数引用积木）
  Blockly.Blocks[STABLE_PARAM] = {
    init() {
      this.setStyle('function')
      this.appendDummyInput().appendField(
        new Blockly.FieldLabelSerializable('', 'kn-param-name'),
        'param_name'
      )
      this.setOutput(true)
      this.setInputsInline(true)
    },
    setParamType_(type) {
      const next = type === 'Boolean' ? 'Boolean' : null
      const current = this.outputConnection ? this.outputConnection.getCheck() : null
      const hasCheck = !!(current && current.length)
      if (this.setOutput && ((next && !hasCheck) || (!next && hasCheck))) {
        Blockly.Events.disable()
        try {
          this.setOutput(true, next)
        } catch (e) {
          /* ignore */
        } finally {
          Blockly.Events.enable()
        }
      }
      if (this.rendered) this.render()
    },
  }

  // 函数体里引用参数（mutation 记录参数 id，和 KittenN 的参数引用块一致）
  Blockly.Blocks[PARAM] = {
    init() {
      this.setStyle('function')
      this.appendDummyInput().appendField(
        new Blockly.FieldLabelSerializable('x', 'kn-param-ref'),
        'param_name'
      )
      this.setOutput(true)
      this.setInputsInline(true)
    },
    setParamBinding(param) {
      this.paramId_ = (param && param.id) || ''
      this.paramType_ = (param && param.type) || 'String'
      const field = this.getField('param_name')
      if (field && field.setValue) {
        try {
          field.setValue(param && param.name ? param.name : 'x')
        } catch (e) {
          /* ignore */
        }
      }
      if (this.setOutput) {
        Blockly.Events.disable()
        try {
          this.setOutput(true, this.paramType_ === 'Boolean' ? 'Boolean' : null)
        } catch (e) {
          /* ignore */
        } finally {
          Blockly.Events.enable()
        }
      }
      if (this.rendered) this.render()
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
      if (this.setOutput) {
        Blockly.Events.disable()
        try {
          this.setOutput(true, this.paramType_ === 'Boolean' ? 'Boolean' : null)
        } catch (e) {
          /* ignore */
        } finally {
          Blockly.Events.enable()
        }
      }
    },
  }

  Blockly.Blocks['procedure_boolean'] = {
    init() {
      this.setStyle('function')
      this.appendDummyInput().appendField(
        new Blockly.FieldDropdown([
          ['成立', 'true'],
          ['不成立', 'false'],
        ]),
        'VALUE'
      )
      this.setOutput(true, 'Boolean')
      this.setInputsInline(true)
    },
  }
}

function currentProcedureType() {
  const target = getCurrentTarget()
  if (target && target.type === 'procedure') {
    const proc = getProcedure(target.id)
    if (proc) return normalizeProcedureType(proc.type)
  }
  return 'NORMAL'
}

function defaultReturnType() {
  return currentProcedureType()
}

function configureReturnBlock(block, type, skipRender = false) {
  const normalized = normalizeProcedureType(type)
  block.returnType_ = normalized
  Blockly.Events.disable()
  try {
    const input = block.getInput('VALUE')
    if (normalized === 'NORMAL') {
      // 无返回值函数：返回积木只保留「返回」文字，不提供返回内容输入
      if (input) block.removeInput('VALUE')
    } else {
      const valueInput = input || block.appendValueInput('VALUE')
      const target = valueInput.connection ? valueInput.connection.targetBlock() : null
      const isShadowTarget = !target || (target.isShadow && target.isShadow())
      if (isShadowTarget && valueInput.setCheck) {
        try {
          valueInput.setCheck(normalized === 'HEXAGONAL' ? 'Boolean' : null)
        } catch (e) {
          /* ignore */
        }
      }
      if (valueInput.connection && isShadowTarget) {
        try {
          valueInput.connection.setShadowDom(
            Blockly.utils.xml.textToDom(returnShadowXml(normalized))
          )
        } catch (e) {
          /* ignore */
        }
      }
    }
  } finally {
    Blockly.Events.enable()
  }
  // init() 阶段 this.rendered 已为 true，此时提前 render 会让默认影子积木永久以 0 尺寸绘制
  if (!skipRender && block.rendered) block.render()
}

/**
 * 在指定工作区创建函数定义积木。
 * params 需要包含 KittenN 的 Label 参数（函数名展示用），由 store 负责生成。
 */
export function createFunctionBlock(workspace, name, paramList, procId, procType) {
  let id = procId || uid(20)
  if (workspace.getBlockById(id)) id = uid(20)
  const params = (paramList || []).map((param) => {
    if (typeof param === 'string') {
      return { id: uid(20), name: param, type: 'String', default_value: '' }
    }
    const out = {
      id: param.id || uid(20),
      name: param.name,
      type: param.type || 'String',
      default_value: '',
    }
    if (Array.isArray(param.options)) out.options = param.options.map(String)
    if (Array.isArray(param.imageOptions)) out.imageOptions = param.imageOptions
    return out
  })
  const proc = ensureProcedure(id, params, normalizeProcedureType(procType), name)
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

/** 新建函数时，在函数体顶部放一个与函数类型匹配的返回积木（无返回值函数没有 VALUE 输入）。 */
export function appendReturnBlock(workspace, defBlock, procType) {
  if (!workspace || !defBlock) return null
  const type = normalizeProcedureType(procType)
  let block = null
  try {
    block = workspace.newBlock(RETURN_TYPE)
    if (block.initSvg) block.initSvg()
    if (block.setReturnType_) block.setReturnType_(type)
    if (block.render) block.render()
    const stack = defBlock.getInput('STACK')
    if (stack && stack.connection && block.previousConnection) {
      stack.connection.connect(block.previousConnection)
      if (defBlock.render) defBlock.render()
    }
  } catch (e) {
    block = null
  }
  return block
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
      params.push({ ...old, default_value: '' })
      continue
    }
    const child = inputs['PARAMS' + i]
    const shadow = shadows['PARAMS' + i]
    if (!child && !shadow) {
      if (old) params.push({ ...old, default_value: '' })
      continue
    }
    let name = ''
    let id = ''
    if (child) {
      const fields = child.fields || {}
      name = fields.param_name || ''
      id = child.id || ''
    } else {
      const fields = parseShadowFields(shadow)
      name = fields.param_name || ''
    }
    const param = {
      // 参数下标是稳定的，旧参数 id 必须保留，不能用定义块影子积木的 id 覆盖
      id: (old && old.id) || id || uid(20),
      name,
      type: (old && old.type) || 'String',
      // KittenN 的函数参数不支持默认值
      default_value: '',
    }
    if (old && Array.isArray(old.options)) param.options = old.options.map(String)
    if (old && Array.isArray(old.imageOptions)) param.imageOptions = old.imageOptions
    params.push(param)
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
  proc.type = normalizeProcedureType(proc.type)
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
  syncReturnNodes(proc)
}

/** 让返回积木的 mutation / 默认影子与函数返回类型保持一致。 */
function syncReturnNodes(proc) {
  const type = normalizeProcedureType(proc.type)
  ;(proc.nekoBlockJsonList || []).forEach((node) =>
    walkNodes(node, (item) => {
      if (!item || item.type !== RETURN_TYPE) return
      if (type === 'NORMAL') {
        // 无返回值函数：返回积木不带 mutation，也不带返回内容输入/影子
        delete item.mutation
        if (item.inputs) {
          delete item.inputs.VALUE
          if (!Object.keys(item.inputs).length) delete item.inputs
        }
        if (item.shadows) {
          delete item.shadows.VALUE
          if (!Object.keys(item.shadows).length) delete item.shadows
        }
        return
      }
      item.mutation = `<mutation items="1" type="${type}"></mutation>`
      const realValue =
        item.inputs && item.inputs.VALUE && !item.inputs.VALUE.is_shadow
      if (realValue) return
      const oldValue = (item.inputs && item.inputs.VALUE) || {}
      const oldFields = oldValue.fields || {}
      const oldId = oldValue.id || uid(20)
      item.shadows = item.shadows || {}
      item.inputs = item.inputs || {}
      if (type === 'HEXAGONAL') {
        const value = oldFields.VALUE === 'true' ? 'true' : 'false'
        item.shadows.VALUE = `<shadow type="procedure_boolean"><field name="VALUE">${value}</field></shadow>`
        item.inputs.VALUE = {
          type: 'procedure_boolean',
          id: oldId,
          location: [0, 0],
          shield: false,
          shadows: {},
          fields: { VALUE: value },
          is_output: true,
          is_shadow: true,
          parent_id: item.id,
        }
      } else {
        const num =
          oldFields.NUM !== undefined && Number.isFinite(Number(oldFields.NUM))
            ? String(oldFields.NUM)
            : '0'
        item.shadows.VALUE = `<shadow type="math_number"><field name="NUM">${escapeXml(num)}</field></shadow>`
        item.inputs.VALUE = {
          type: 'math_number',
          id: oldId,
          location: [0, 0],
          shield: false,
          shadows: {},
          fields: { NUM: num },
          is_output: true,
          is_shadow: true,
          parent_id: item.id,
        }
      }
    })
  )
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
      param_default_value: '',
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

function findDefNode(list) {
  let found = null
  ;(list || []).forEach((node) =>
    walkNodes(node, (item) => {
      if (!found && item.type === DEF_TYPE) found = item
    })
  )
  return found
}

function buildProcedureParams(configParams, previousParams, fallbackName) {
  const prev = previousParams || []
  const prevById = new Map(prev.filter((param) => param && param.id).map((param) => [param.id, param]))
  const source = Array.isArray(configParams) ? configParams : prev
  const list = source.map((raw) => {
    const old = raw && raw.id ? prevById.get(raw.id) : null
    const requestedType = (raw && raw.type) || (old && old.type) || 'String'
    const type = PARAM_TYPES.has(requestedType) ? requestedType : 'String'
    const out = {
      id: (raw && raw.id) || (old && old.id) || uid(20),
      name: String((raw && raw.name) ?? (old && old.name) ?? ''),
      type,
      default_value: '',
    }
    if (type === 'Custom') {
      const options =
        raw && Array.isArray(raw.options)
          ? raw.options
          : old && Array.isArray(old.options)
            ? old.options
            : []
      out.options = (options.length ? options : ['选项1']).map(String)
    } else if (raw && Array.isArray(raw.options)) {
      out.options = raw.options.map(String)
    }
    if (raw && Array.isArray(raw.imageOptions)) out.imageOptions = raw.imageOptions
    else if (old && Array.isArray(old.imageOptions)) out.imageOptions = old.imageOptions
    return out
  })
  const firstLabelIndex = list.findIndex((param) => param.type === 'Label')
  if (firstLabelIndex < 0) {
    list.unshift({ id: 'label', name: String(fallbackName || '函数'), type: 'Label', default_value: '' })
  } else if (firstLabelIndex > 0) {
    list.unshift(list.splice(firstLabelIndex, 1)[0])
  }
  const name = String(fallbackName ?? '').trim() || list[0].name || '函数'
  list[0].name = name
  list.forEach((param) => {
    if (!param.id) param.id = uid(20)
  })
  return { params: list, name }
}

/**
 * 用弹窗提交的数据更新函数定义：同步 proceduresDict、定义块参数槽与返回积木。
 */
export function updateProcedureDefinition(project, procId, config = {}) {
  const dict = (project && project.procedures && project.procedures.proceduresDict) || {}
  const proc = dict[procId]
  if (!proc) return null
  const rawName = config.name !== undefined ? config.name : proc.name
  const { params, name } = buildProcedureParams(config.params, proc.params, rawName)
  proc.name = name
  proc.type = normalizeProcedureType(config.type !== undefined ? config.type : proc.type)
  proc.params = params
  proc.nekoBlockJsonList = proc.nekoBlockJsonList || []
  const def = findDefNode(proc.nekoBlockJsonList)
  if (def) {
    def.id = def.id || proc.id
    def.fields = def.fields || {}
    def.fields.NAME = proc.id
    materializeParams(def, proc.params)
  }
  syncReturnNodes(proc)
  return proc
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
  pruneCallNode(node, proc)
  return proc
}

/** 删除参数后清理调用块里残留的旧参数输入/字段。 */
function pruneCallNode(node, proc) {
  const ids = new Set(
    (proc.params || []).filter((param) => param && !isDisplayParam(param) && param.id).map((param) => param.id)
  )
  ;['inputs', 'shadows'].forEach((key) => {
    const map = node[key]
    if (!map) return
    Object.keys(map).forEach((name) => {
      if (!ids.has(name)) delete map[name]
    })
    if (!Object.keys(map).length) delete node[key]
  })
  if (node.fields) {
    Object.keys(node.fields).forEach((name) => {
      if (name !== 'NAME' && !ids.has(name)) delete node.fields[name]
    })
  }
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
