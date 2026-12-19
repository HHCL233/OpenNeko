import { registerFieldColour } from '@blockly/field-colour'
import * as Blockly from 'blockly'

import { eventIcon } from '../../assets/event-icons.js'
import { installShadowReporterDrag } from '../../theme/codemao.dragging.js'
import { initEventHat } from '../../theme/codemao.layout.js'
import catalog from '../catalog.json'
import {
  actorOptions,
  audioOptions,
  broadcastOptions,
  EFFECT_OPTIONS,
  getBlockContext,
  KEY_OPTIONS,
  listOptions,
  playAudioOptions,
  screenOptions,
  styleOptions,
  variableOptions,
} from '../context'
import { installProcedures,PROCEDURE_TYPES } from './procedures'

/* ------------------------------------------------------------------ *
 * 积木定义 DSL
 * ------------------------------------------------------------------ */

const STATEMENT_NAMES = new Set(['DO', 'DO0', 'DO1', 'DO2', 'DO3', 'STACK', 'SUBSTACK', 'ELSE'])

const RT = {
  value: (name) => ({ t: 'value', name }),
  stmt: (name) => ({ t: 'stmt', name }),
  num: (name, value = 0) => ({ t: 'num', name, value }),
  text: (name, value = '') => ({ t: 'text', name, value }),
  drop: (name, options, value) => ({ t: 'drop', name, options, value }),
  colour: (name, value) => ({ t: 'colour', name, value }),
  label: (text) => ({ t: 'label', text }),
  shadow: (name, blockName, fieldName, options, value) => ({
    t: 'shadow',
    name,
    blockName,
    fieldName,
    options,
    value,
  }),
}

function buildArgs(args) {
  const args0 = []
  for (const a of args) {
    if (a.t === 'value') {
      args0.push({ type: 'input_value', name: a.name })
    } else if (a.t === 'stmt') {
      args0.push({ type: 'input_statement', name: a.name })
    } else if (a.t === 'num') {
      args0.push({ type: 'field_number', name: a.name, value: a.value })
    } else if (a.t === 'text') {
      args0.push({ type: 'field_input', name: a.name, text: a.value })
    } else if (a.t === 'colour') {
      args0.push({ type: 'field_colour', name: a.name, colour: a.value })
    } else if (a.t === 'drop') {
      args0.push({ type: 'field_dropdown', name: a.name, options: a.options })
    } else if (a.t === 'label') {
      args0.push({ type: 'field_label', text: a.text })
    } else if (a.t === 'shadow') {
      args0.push({
        type: 'input_value',
        name: a.name,
        shadow: {
          type: a.blockName,
          fields: { [a.fieldName]: a.value },
        },
      })
    }
  }
  return args0
}

const DEFINED = new Set()
const BLOCK_TEXTS = {}

export function getBlockTexts() {
  return BLOCK_TEXTS
}

function splitRows(def) {
  const args = def.args || []
  const firstStmt = args.findIndex((a) => a.t === 'stmt')
  if (firstStmt < 0) return [{ message: def.text, args }]

  // 第一行只保留语句输入之前的参数
  let msg0 = def.text
  for (let i = firstStmt + 1; i <= args.length; i++) msg0 = msg0.replace('%' + i, '')
  msg0 = msg0.trim()

  const rows = [{ message: msg0, args: args.slice(0, firstStmt) }]

  let i = firstStmt
  while (i < args.length) {
    if (args[i].t !== 'stmt') {
      i++
      continue
    }
    const rowArgs = [args[i]]
    let j = i + 1
    while (j < args.length && args[j].t !== 'stmt') {
      rowArgs.push(args[j])
      j++
    }
    rows.push({
      message: rowArgs.map((_, k) => '%' + (k + 1)).join(' '),
      args: rowArgs,
    })
    i = j
  }
  return rows
}

function toBlockJson(def) {
  const rows = splitRows(def)
  const json = {
    type: def.type,
    style: def.style || 'utility',
    tooltip: def.tooltip || def.text,
    inputsInline: def.inline !== false,
    ...(def.extensions ? { extensions: def.extensions } : {}),
  }
  rows.forEach((row, index) => {
    const suffix = String(index)
    json['message' + suffix] = row.message
    json['args' + suffix] = buildArgs(row.args)
  })
  if (def.output) json.output = def.output
  if (def.prev) json.previousStatement = null
  if (def.next) json.nextStatement = null
  return json
}

function define(defs) {
  defs.forEach((d) => {
    if (d && d.type && d.text) BLOCK_TEXTS[d.type] = d.text
  })
  const fresh = defs.filter((d) => d && d.type && !DEFINED.has(d.type))
  fresh.forEach((d) => DEFINED.add(d.type))
  if (fresh.length) Blockly.defineBlocksWithJsonArray(fresh.map(toBlockJson))
}

function escapeXml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Blockly 的 JSON 定义不支持 input shadow，这里手工补上影子积木，
 * 让参数输入槽显示为可编辑的默认值（与 KittenN 一致）。
 */
const TEXT_INPUTS = {
  text_join: ['ADD0', 'ADD1'],
  text_contain: ['A', 'B'],
  text_select: ['text'],
  text_length: ['text'],
  text_split: ['TEXT_TO_SPLIT', 'SPLIT_TEXT'],
  convert_type: ['text'],
  self_dialog: ['text'],
  self_dialog_wait: ['text'],
  self_ask: ['text'],
  play_words_audio: ['text'],
  create_stage_dialog: ['text'],
  translate: ['text'],
  translate_result: ['text'],
}

const BOOL_INPUTS = {
  when: ['condition'],
  wait_until: ['condition'],
  repeat_forever_until: ['condition'],
  controls_if: ['IF0'],
  logic_negate: ['logic'],
  logic_operation: ['A', 'B'],
}

const LIST_INPUTS = {
  list_length: ['list'],
  list_append: ['list'],
  list_insert_value: ['list'],
  replace_list_item: ['list'],
  delete_list_item: ['list'],
  list_copy: ['list', 'target_list'],
  list_is_exist: ['list'],
  list_index_of: ['list'],
  list_item: ['list'],
}

const ANY_INPUTS = {
  variables_set: ['value'],
  change_variables: ['value'],
  list_append: ['list_item_value'],
  list_insert_value: ['list_item_value'],
  replace_list_item: ['list_item_value'],
  list_is_exist: ['list_item_value'],
  list_index_of: ['list_item_value'],
  list_item: ['list_index'],
  self_set_position: ['value'],
  self_change_coordinate: ['value'],
  self_set_effect: ['value'],
  self_change_effect: ['value'],
}

function inferShadow(def, arg) {
  if (arg.t === 'shadow') {
    return { name: arg.name, block: arg.blockName, field: arg.fieldName, value: arg.value }
  }
  if (arg.t !== 'value') return null
  const type = def.type
  const name = arg.name
  if ((BOOL_INPUTS[type] || []).includes(name)) {
    return { name, block: 'logic_boolean', field: 'BOOL', value: 'true' }
  }
  if ((TEXT_INPUTS[type] || []).includes(name)) {
    return { name, block: 'text', field: 'TEXT', value: '' }
  }
  if ((LIST_INPUTS[type] || []).includes(name)) {
    return { name, block: 'pure_list_get', field: 'list', value: '?' }
  }
  if ((ANY_INPUTS[type] || []).includes(name)) {
    return { name, block: 'math_number', field: 'NUM', value: '0' }
  }
  if (/text|内容|message|question/i.test(name)) {
    return { name, block: 'text', field: 'TEXT', value: '' }
  }
  return { name, block: 'math_number', field: 'NUM', value: '0' }
}

function resolveOptions(options) {
  const list = typeof options === 'function' ? options() : options
  return Array.isArray(list) ? list : []
}

function hasOption(options, value) {
  return options.some((item) => {
    const optionValue = Array.isArray(item) ? item[1] : item
    return String(optionValue) === String(value)
  })
}

/** 影子积木的默认值：动态选项优先取显式默认值（若仍合法），否则取第一项。 */
function resolveShadowValue(arg) {
  if (!arg.options || typeof arg.options !== 'function') return arg.value
  const options = resolveOptions(arg.options)
  if (!options.length) return ''
  if (
    arg.value !== undefined &&
    arg.value !== null &&
    arg.value !== '' &&
    hasOption(options, arg.value)
  ) {
    return arg.value
  }
  const first = options[0]
  const value = Array.isArray(first) ? first[1] : first
  return value === undefined || value === null ? '' : value
}

function patchShadows(defs) {
  defs.forEach((def) => {
    const argumentByInput = new Map()
    ;(def.args || []).forEach((arg) => {
      if (arg && arg.name) argumentByInput.set(arg.name, arg)
    })
    const shadows = (def.args || []).map((a) => inferShadow(def, a)).filter(Boolean)
    if (!shadows.length) return
    const blockDef = Blockly.Blocks[def.type]
    if (!blockDef || blockDef.__shadowPatched) return
    const orig = blockDef.init
    blockDef.init = function () {
      orig.call(this)
      shadows.forEach((a) => {
        const input = this.getInput(a.name)
        if (!input || !input.connection) return
        try {
          const raw = resolveShadowValue(argumentByInput.get(a.name) || a)
          const value = raw === '' || raw === undefined || raw === null ? '' : String(raw)
          const fieldXml = value ? `<field name="${a.field}">${escapeXml(value)}</field>` : ''
          const xml = `<shadow type="${a.block}">${fieldXml}</shadow>`
          input.connection.setShadowDom(Blockly.utils.xml.textToDom(xml))
        } catch (e) {
          /* ignore */
        }
      })
    }
    blockDef.__shadowPatched = true
  })
}

/** RT.drop 的第三个参数作为下拉框默认值（Blockly JSON 不支持直接指定）。 */
function patchDefaults(defs) {
  defs.forEach((def) => {
    const drops = (def.args || []).filter(
      (a) =>
        a.t === 'drop' &&
        a.value !== undefined &&
        a.value !== null &&
        a.value !== ''
    )
    if (!drops.length) return
    const blockDef = Blockly.Blocks[def.type]
    if (!blockDef || blockDef.__defaultPatched) return
    const orig = blockDef.init
    blockDef.init = function () {
      orig.call(this)
      drops.forEach((a) => {
        const field = this.getField && this.getField(a.name)
        if (!field || typeof field.setValue !== 'function') return
        try {
          const options = resolveOptions(a.options)
          if (hasOption(options, a.value)) field.setValue(String(a.value))
        } catch (e) {
          /* ignore */
        }
      })
    }
    blockDef.__defaultPatched = true
  })
}

/**
 * KittenN 的「当…」事件积木都带起始帽：左侧圆形徽章 + 8px 抬高的头部。
 * 只处理事件分类里没有上连接、也不是取值的积木。
 */
function patchEventHats(defs) {
  defs.forEach((def) => {
    if (def.style !== 'events' || def.prev || def.output) return
    const blockDef = Blockly.Blocks[def.type]
    if (!blockDef || blockDef.__hatPatched) return
    const body =
      (def.args || []).find((arg) => arg.t === 'stmt')?.name || ''
    const icon = eventIcon(def.type)
    const orig = blockDef.init
    blockDef.init = function () {
      orig.call(this)
      initEventHat(this, body, icon)
    }
    blockDef.__hatPatched = true
  })
}

/* ------------------------------------------------------------------ *
 * 下拉选项辅助
 * ------------------------------------------------------------------ */

// KittenN 内部的 default 只是被 mutator 隐藏的初始占位值，界面上只应出现 x / y 坐标
const COORDINATE = [
  ['x坐标', 'x'],
  ['y坐标', 'y'],
]
const INCREASE = [
  ['增加', 'increase'],
  ['减少', 'decrease'],
]
const LAYER = [
  ['最上层', 'peak'],
  ['最下层', 'bottom'],
  ['上一层', 'prev_layer'],
  ['下一层', 'next_layer'],
]
const ROTATION_TYPE = [
  ['自由旋转', '0'],
  ['左右翻转', '1'],
  ['不旋转', '2'],
]
const DIALOG_TYPE = [
  ['对话', 'talk'],
  ['思考', 'think'],
]
// 「编号 N 克隆体的属性」下拉，值与 KittenN 的属性枚举一致。
const CLONE_ATTRIBUTES = [
  ['x 坐标', 'x'],
  ['y 坐标', 'y'],
  ['造型编号', 'style_index'],
  ['大小', 'scale'],
  ['宽度', 'width'],
  ['高度', 'height'],
  ['方向', 'direction'],
  ['颜色', '0'],
  ['透明度', '1'],
  ['亮度', '2'],
  ['像素化', '3'],
  ['位移', '4'],
  ['旋转', '5'],
  ['灰度', '6'],
]
const ROLE_CAMP = [
  ['红色阵营', 'camp_red'],
  ['绿色阵营', 'camp_yellow'],
  ['蓝色阵营', 'camp_blue'],
  ['无阵营', 'no_camp'],
]
const GLOBAL_ANIMATIONS = [
  ['礼炮', 'animation_salvo'],
  ['烟花', 'animation_firework'],
  ['尴尬', 'animation_awkward'],
  ['无语', 'animation_silent'],
]
const LANGUAGES = [
  ['英文', 'en'],
  ['中文', 'zh'],
  ['文言文', 'wyw'],
  ['法语', 'fra'],
  ['西班牙语', 'spa'],
  ['日语', 'jp'],
]
const SOUND_COLORS = [
  ['男声', '1'],
  ['女声', '0'],
  ['童声', '4'],
  ['优雅', '3'],
  ['少年', '5'],
  ['少女', '6'],
  ['东北', '7'],
  ['绘本', '8'],
]
const PEN_COLOR_PROPERTIES = [
  ['颜色值', 'hue'],
  ['饱和度', 'saturation'],
  ['亮度', 'brightness'],
  ['透明度', 'alpha'],
]
const STAMP_ALIGN = [
  ['居中', 'center'],
  ['居左', 'right'],
  ['居右', 'left'],
]
const ORIENTATION_TARGETS = [
  ['X分量', 'x'],
  ['Y分量', 'y'],
  ['Z分量', 'z'],
]
const MATH_FUNCTION_TYPES = [
  ['算术平方根', '0'],
  ['绝对值', '1'],
  ['-', '2'],
  ['ln', '3'],
  ['log10', '4'],
  ['e^', '5'],
  ['10^', '6'],
]

/* ------------------------------------------------------------------ *
 * 分类积木
 * ------------------------------------------------------------------ */

const EVENTS = [
  {
    type: 'start_on_click',
    text: '当 开始 被点击',
    style: 'events',
    next: true,
  },
  {
    type: 'on_running_group_activated',
    text: '当 开始运行',
    style: 'events',
    next: true,
  },
  {
    type: 'self_listen',
    text: '当收到广播 %1',
    args: [RT.shadow('message', 'broadcast_input', 'message', broadcastOptions, 'Hi'), RT.stmt('DO')],
    style: 'events',
  },
  {
    type: 'self_listen_with_param',
    text: '当收到广播 %1 并传递参数 %2',
    args: [
      RT.shadow('message', 'broadcast_input', 'message', broadcastOptions, 'Hi'),
      RT.value('param'),
      RT.stmt('DO'),
    ],
    style: 'events',
  },
  {
    type: 'self_broadcast',
    text: '发送广播 %1',
    args: [RT.shadow('message', 'broadcast_input', 'message', broadcastOptions, 'Hi')],
    style: 'events',
    prev: true,
    next: true,
  },
  {
    type: 'self_broadcast_and_wait',
    text: '发送广播 %1 并等待',
    args: [RT.shadow('message', 'broadcast_input', 'message', broadcastOptions, 'Hi')],
    style: 'events',
    prev: true,
    next: true,
  },
  {
    type: 'broadcast_input',
    text: '%1',
    args: [RT.drop('message', broadcastOptions, 'Hi')],
    style: 'events',
    output: 'String',
  },
  {
    type: 'received_broadcast',
    text: '收到广播 %1',
    args: [RT.shadow('message', 'broadcast_input', 'message', broadcastOptions, 'Hi')],
    style: 'events',
    output: 'Boolean',
  },
  {
    type: 'sprite_on_tap',
    text: '当 %1 %2',
    args: [
      RT.drop('type', [
        ['点击', 'mouse_click'],
        ['按下', 'mouse_down'],
        ['放开', 'mouse_up'],
      ], 'mouse_click'),
      RT.drop('sprite', () => actorOptions('--self', [['舞台', '--screen']]), '--self'),
    ],
    style: 'events',
    next: true,
  },
  {
    type: 'on_keydown',
    text: '当 %1 %2',
    args: [
      RT.drop('type', [['按下', 'down'], ['放开', 'up']], 'down'),
      RT.drop('key', KEY_OPTIONS, '65'),
    ],
    style: 'events',
    next: true,
  },
  {
    type: 'on_swipe',
    text: '当向 %1 滑动屏幕',
    args: [
      RT.drop('type', [
        ['上', 'up'],
        ['下', 'down'],
        ['左', 'left'],
        ['右', 'right'],
      ], 'up'),
    ],
    style: 'events',
    next: true,
  },
  {
    type: 'on_bump_actor',
    text: '当 %1 碰到 %2',
    args: [
      RT.drop('type', [
        ['开始', 'start'],
        ['持续', 'move'],
        ['结束', 'end'],
      ], 'start'),
      RT.drop('sprite', () => actorOptions('--self', [['鼠标', '--mouse'], ['边缘', '--edge']]), '--self'),
      RT.stmt('DO'),
    ],
    style: 'events',
  },
  {
    type: 'when',
    text: '当 %1',
    args: [RT.value('condition'), RT.stmt('DO')],
    style: 'events',
    next: true,
  },
  {
    type: 'start_as_a_mirror',
    text: '当 克隆体启动',
    args: [RT.stmt('DO')],
    style: 'events',
  },
  {
    type: 'mirror',
    text: '克隆 %1',
    args: [RT.drop('sprite', () => actorOptions('--self', []), '--self')],
    style: 'events',
    prev: true,
    next: true,
  },
  {
    type: 'dispose_clone',
    text: '删除 本克隆体',
    style: 'events',
    prev: true,
  },
  {
    type: 'get_current_clone_index',
    text: '当前 克隆体 编号',
    style: 'events',
    output: 'Number',
  },
  {
    type: 'get_clone_num',
    text: '%1 的 克隆体 总数',
    args: [RT.drop('sprite', () => actorOptions('--self', []), '--self')],
    style: 'events',
    output: 'Number',
  },
  {
    type: 'get_clone_index_property',
    text: '%1 编号 %2 克隆体的 %3',
    args: [
      RT.drop('sprite', () => actorOptions('--self', []), '--self'),
      RT.value('index'),
      RT.drop('attribute', CLONE_ATTRIBUTES, 'style_index'),
    ],
    style: 'events',
    output: true,
  },
  {
    type: 'restart',
    text: '重启',
    style: 'events',
    prev: true,
  },
  {
    type: 'stop',
    text: '停止 %1',
    args: [
      RT.drop('scope', [
        ['全部脚本', '0'],
        ['当前脚本', '1'],
        ['当前角色的其它脚本', '2'],
        ['其它角色的脚本', '3'],
      ], '0'),
    ],
    style: 'events',
    prev: true,
    next: true,
  },
  {
    type: 'terminate',
    text: '结束脚本',
    style: 'events',
    prev: true,
  },
]

const CONTROL = [
  {
    type: 'wait',
    text: '等待 %1 秒',
    args: [RT.value('time')],
    style: 'control',
    prev: true,
    next: true,
  },
  {
    type: 'wait_until',
    text: '保持等待直到 %1',
    args: [RT.value('condition')],
    style: 'control',
    prev: true,
    next: true,
  },
  {
    type: 'repeat_n_times',
    text: '循环 %1 次',
    args: [RT.value('times'), RT.stmt('DO')],
    style: 'control',
    prev: true,
    next: true,
  },
  {
    type: 'repeat_forever',
    text: '永远循环',
    args: [RT.stmt('DO')],
    style: 'control',
    prev: true,
    next: true,
  },
  {
    type: 'repeat_forever_until',
    text: '循环直到 %1',
    args: [RT.value('condition'), RT.stmt('DO')],
    style: 'control',
    prev: true,
    next: true,
  },
  {
    type: 'break',
    text: '退出循环',
    style: 'control',
    prev: true,
  },
  {
    type: 'destruct',
    text: '结束循环',
    style: 'control',
    prev: true,
  },
  {
    type: 'console_log',
    text: '控制台提示 %1',
    args: [RT.value('console_log')],
    style: 'control',
    prev: true,
    next: true,
  },
]

const ACTIONS = [
  {
    type: 'self_go_forward',
    text: '移动 %1 步',
    args: [RT.value('steps')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_move_to',
    text: '移到 x %1 y %2',
    args: [RT.value('x'), RT.value('y')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_move_specify',
    text: '移到 %1',
    args: [RT.drop('sprite', () => actorOptions('--self', [['鼠标', '--mouse'], ['随机位置', '--random']]), '--self')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_set_position',
    text: '设置 %1 为 %2',
    args: [RT.drop('coordinate', COORDINATE, 'x'), RT.value('value')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_set_position_x',
    text: '设置 x 坐标为 %1',
    args: [RT.value('value')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_set_position_y',
    text: '设置 y 坐标为 %1',
    args: [RT.value('value')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_change_coordinate',
    text: '%1 %2 %3',
    args: [RT.drop('increase', INCREASE, 'increase'), RT.drop('coordinate', COORDINATE, 'x'), RT.value('value')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_change_coordinate_x',
    text: '将 x 坐标 %1 %2',
    args: [RT.drop('increase', INCREASE, 'increase'), RT.value('value')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_change_coordinate_y',
    text: '将 y 坐标 %1 %2',
    args: [RT.drop('increase', INCREASE, 'increase'), RT.value('value')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_glide_to',
    text: '在 %1 秒内，移到 x %2 y %3',
    args: [RT.value('time'), RT.value('x'), RT.value('y')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_glide_coordinate',
    text: '在 %1 秒内 %2 %3 %4',
    args: [RT.value('time'), RT.drop('increase', INCREASE, 'increase'), RT.drop('coordinate', COORDINATE, 'x'), RT.value('value')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_glide_coordinate_x',
    text: '在 %1 秒内，将 x 坐标 %2 %3',
    args: [RT.value('time'), RT.drop('increase', INCREASE, 'increase'), RT.value('value')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_glide_coordinate_y',
    text: '在 %1 秒内，将 y 坐标 %2 %3',
    args: [RT.value('time'), RT.drop('increase', INCREASE, 'increase'), RT.value('value')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_rotate',
    text: '旋转 %1 度',
    args: [RT.value('degrees')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_rotate_around',
    text: '围绕 %1 旋转 %2 度',
    args: [
      RT.drop('sprite', () => actorOptions('--self'), '--self'),
      RT.shadow('degrees', 'math_number', 'NUM', null, 30),
    ],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_set_rotation_type',
    text: '设置旋转模式为 %1',
    args: [RT.drop('rotation_type', ROTATION_TYPE, '0')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_point_towards',
    text: '面向 %1 度',
    args: [RT.shadow('degrees', 'math_number_with_dial', 'NUM', null, 90)],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_face_to',
    text: '面向 %1',
    args: [RT.drop('sprite', () => actorOptions('--self', [['鼠标', '--mouse']]), '--self')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_bounce_off_edge',
    text: '碰到边缘就反弹',
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_set_draggable',
    text: '设置 此角色 %1',
    args: [RT.drop('draggable', [['可拖动', '1'], ['不可拖动', '0']], '1')],
    style: 'actions',
    prev: true,
    next: true,
  },
  {
    type: 'self_set_role_camp',
    text: '设置 角色阵营 为 %1',
    args: [RT.drop('role_camp', ROLE_CAMP, 'camp_red')],
    style: 'actions',
    prev: true,
    next: true,
  },
]

const APPEARANCE = [
  {
    type: 'self_appear',
    text: '%1 角色',
    args: [RT.drop('value', [['显示', 'appear'], ['隐藏', 'disappear']], 'appear')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'self_gradually_show_hide',
    text: '在 %1 秒内 %2',
    args: [RT.value('time'), RT.drop('show_hide', [['逐渐显示', 'show'], ['逐渐隐藏', 'hide']], 'show')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'set_scale',
    text: '设置 角色大小 %1',
    args: [RT.value('scale')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'self_change_scale',
    text: '将角色大小 %1 %2',
    args: [RT.drop('increase', INCREASE, 'increase'), RT.value('scale')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'set_width_height_scale',
    text: '设置角色 %1 为 %2',
    args: [RT.drop('type', [['宽度', 'width'], ['高度', 'height']], 'width'), RT.value('value')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'add_width_height_scale',
    text: '将角色 %1 %2 %3',
    args: [RT.drop('type', [['宽度', 'width'], ['高度', 'height']], 'width'), RT.drop('increase', INCREASE, 'increase'), RT.value('value')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'self_set_effect',
    text: '设置 %1 特效 %2',
    args: [RT.drop('scope', EFFECT_OPTIONS, '0'), RT.value('value')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'self_change_effect',
    text: '将 %1 特效 %2 %3',
    args: [RT.drop('scope', EFFECT_OPTIONS, '0'), RT.drop('increase', INCREASE, 'increase'), RT.value('value')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'clear_all_effects',
    text: '清除图形特效',
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'set_top_bottom_layer',
    text: '移至 %1',
    args: [RT.drop('layer', LAYER, 'peak')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'set_sprite_style',
    text: '切换到造型 %1',
    args: [RT.shadow('style_id', 'get_styles', 'style_id', styleOptions, '')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'self_prev_next_style',
    text: '%1 造型',
    args: [RT.drop('prev_next', [['下一个', 'next'], ['上一个', 'prev']], 'next')],
    style: 'appearance',
    prev: true,
    next: true,
  },
  {
    type: 'get_styles',
    text: '造型 %1',
    args: [RT.drop('style_id', styleOptions, '')],
    style: 'appearance',
    output: 'String',
  },
  {
    type: 'self_dialog',
    text: '%1 %2 持续 %3 秒',
    args: [RT.drop('type', DIALOG_TYPE, 'talk'), RT.value('text'), RT.value('time')],
    style: 'interaction',
    prev: true,
    next: true,
  },
  {
    type: 'self_dialog_wait',
    text: '%1 %2',
    args: [RT.drop('type', DIALOG_TYPE, 'talk'), RT.value('text')],
    style: 'interaction',
    prev: true,
    next: true,
  },
  {
    type: 'close_self_dialog',
    text: '关闭对话',
    style: 'interaction',
    prev: true,
    next: true,
  },
  {
    type: 'self_ask',
    text: '对话 %1 并答复',
    args: [RT.value('text')],
    style: 'interaction',
    prev: true,
    next: true,
  },
  {
    type: 'get_answer',
    text: '用户答复',
    style: 'interaction',
    output: 'String',
  },
  {
    type: 'create_stage_dialog',
    text: '%1 新建对话框 %2',
    args: [RT.drop('sprite', () => actorOptions('--self'), '--self'), RT.value('text')],
    style: 'interaction',
    prev: true,
    next: true,
  },
  {
    type: 'ask_and_choose',
    text: '对话 %1 并选择',
    args: [RT.value('question')],
    style: 'interaction',
    prev: true,
    next: true,
  },
  {
    type: 'get_choice_and_index',
    text: '用户选择 %1',
    args: [RT.drop('type', [['内容', 'content'], ['项数', 'index']], 'content')],
    style: 'interaction',
    output: ['Number', 'String'],
  },
  {
    type: 'translate',
    text: '翻译 %1 为 %2',
    args: [RT.value('text'), RT.drop('language', LANGUAGES, 'en')],
    style: 'interaction',
    prev: true,
    next: true,
  },
  {
    type: 'translate_result',
    text: '%1 的 %2 翻译',
    args: [RT.value('text'), RT.drop('language', LANGUAGES, 'en')],
    style: 'interaction',
    output: 'String',
  },
  {
    type: 'self_stress_animation',
    text: '强调特效 %1',
    args: [RT.drop('animation', [['抖动', 'shake'], ['缩放', 'scale'], ['跳跃', 'bounce']], 'shake')],
    style: 'animation',
    prev: true,
    next: true,
  },
  {
    type: 'self_appear_animation',
    text: '%1 特效 %2 %3',
    args: [
      RT.drop('appear', [['出现', 'appear'], ['消失', 'disappear']], 'appear'),
      RT.drop('direction', [['从上', 'up'], ['从下', 'down'], ['从左', 'left'], ['从右', 'right']], 'up'),
      RT.drop('animation', [['掉落', 'slideIn'], ['弹入', 'bounceIn'], ['飞入', 'flyIn']], 'slideIn'),
    ],
    style: 'animation',
    prev: true,
    next: true,
  },
  {
    type: 'global_animation',
    text: '全局特效 %1',
    args: [RT.drop('animation', GLOBAL_ANIMATIONS, 'animation_salvo')],
    style: 'animation',
    prev: true,
    next: true,
  },
  {
    type: 'self_text_effect_text',
    text: '设置 外观 为 文本特效 %1',
    args: [RT.value('text')],
    style: 'animation',
    prev: true,
    next: true,
  },
  {
    type: 'self_text_effect_size',
    text: '设置 文本特效 字号 %1',
    args: [RT.value('size')],
    style: 'animation',
    prev: true,
    next: true,
  },
  {
    type: 'self_text_effect_color',
    text: '设置 文本特效 颜色 %1',
    args: [RT.colour('color', '#ffb029')],
    style: 'animation',
    prev: true,
    next: true,
  },
]

const SENSING = [
  {
    type: 'bump_into',
    text: '%1 碰到 %2',
    args: [
      RT.drop('sprite', () => actorOptions('--self', [['鼠标', '--mouse'], ['边缘', '--edge']]), '--self'),
      RT.drop('sprite1', () => actorOptions('--self', [['鼠标', '--mouse'], ['边缘', '--edge']]), '--mouse'),
    ],
    style: 'sensing',
    output: 'Boolean',
  },
  {
    type: 'bump_into_color',
    text: '%1 碰到颜色 %2',
    args: [
      RT.drop('sprite', () => actorOptions('--self'), '--self'),
      RT.colour('color', '#ffb029'),
    ],
    style: 'sensing',
    output: 'Boolean',
  },
  {
    type: 'out_of_boundary',
    text: '离开 %1',
    args: [
      RT.drop('boundary', [['边缘', '0'], ['上边缘', '2'], ['下边缘', '3'], ['左边缘', '1'], ['右边缘', '4']], '0'),
    ],
    style: 'sensing',
    output: 'Boolean',
  },
  {
    type: 'coordinate_of_sprite',
    text: '%1 的 %2',
    args: [
      RT.drop('sprite', () => actorOptions('--self', [['鼠标', '--mouse']]), '--self'),
      RT.drop('coordinate', [['x 坐标', 'x'], ['y 坐标', 'y']], 'x'),
    ],
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'style_of_sprite',
    text: '%1 的造型编号',
    args: [RT.drop('sprite', () => actorOptions('--self'), '--self')],
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'appearance_of_sprite',
    text: '%1 的 %2',
    args: [
      RT.drop('sprite', () => actorOptions('--self'), '--self'),
      RT.drop('appearance', [['大小', 'scale'], ['宽度', 'width'], ['高度', 'height'], ['面向角度', 'direction']], 'scale'),
    ],
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'effect_of_sprite',
    text: '%1 的 %2',
    args: [
      RT.drop('sprite', () => actorOptions('--self'), '--self'),
      RT.drop('effect', EFFECT_OPTIONS, '0'),
    ],
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'distance_to',
    text: '到 %1 的距离',
    args: [RT.drop('sprite', () => actorOptions('--mouse', [['鼠标', '--mouse']]), '--mouse')],
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'mouse_down',
    text: '%1 %2',
    args: [
      RT.drop('type', [['点击', 'click'], ['按下', 'down'], ['放开', 'up']], 'click'),
      RT.drop('sprite', [['屏幕', '--screen'], ['角色', '--self']], '--screen'),
    ],
    style: 'sensing',
    output: 'Boolean',
  },
  {
    type: 'check_key',
    text: '%1 %2',
    args: [
      RT.drop('type', [['按下', 'down'], ['放开', 'up']], 'down'),
      RT.drop('key', KEY_OPTIONS, '65'),
    ],
    style: 'sensing',
    output: 'Boolean',
  },
  {
    type: 'get_mouse_info',
    text: '鼠标的 %1',
    args: [RT.drop('type', [['x 坐标', 'x'], ['y 坐标', 'y']], 'x')],
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'get_orientation',
    text: '手机倾斜 %1',
    args: [RT.drop('target', ORIENTATION_TARGETS, 'x')],
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'get_voice_volume',
    text: '麦克风音量',
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'get_stage_info',
    text: '舞台的 %1',
    args: [RT.drop('type', [['宽度', 'width'], ['高度', 'height']], 'width')],
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'show_hide_timer',
    text: '%1 计时器',
    args: [RT.drop('showHide', [['显示', 'show'], ['隐藏', 'hide']], 'show')],
    style: 'sensing',
    prev: true,
    next: true,
  },
  {
    type: 'timer',
    text: '计时器',
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'reset_timer',
    text: '重置计时器',
    style: 'sensing',
    prev: true,
    next: true,
  },
  {
    type: 'set_timer_state',
    text: '%1 计时器',
    args: [RT.drop('type', [['开始', 'start'], ['停止', 'stop'], ['重置', 'reset']], 'start')],
    style: 'sensing',
    prev: true,
    next: true,
  },
  {
    type: 'get_screens',
    text: '%1',
    args: [RT.drop('screen_id', screenOptions, '')],
    style: 'events',
    output: ['String', 'Number'],
  },
  {
    type: 'switch_to_screen',
    text: '切换到屏幕 %1',
    args: [RT.shadow('screen_id', 'get_screens', 'screen_id', screenOptions, '')],
    style: 'events',
    prev: true,
    next: true,
  },
  {
    type: 'set_screen_transition',
    text: '设置切屏特效为 %1 %2',
    args: [
      RT.drop('direction', [
        ['向上', 'up'],
        ['向下', 'down'],
        ['向左', 'left'],
        ['向右', 'right'],
      ], 'up'),
      RT.drop('type', [
        ['移入', 'slide'],
        ['弹入', 'bounce'],
        ['渐显', 'fade_in_out'],
        ['扭曲', 'distort'],
        ['无效果', 'none'],
      ], 'slide'),
    ],
    style: 'events',
    prev: true,
    next: true,
  },
]

const OPERATOR = [
  {
    type: 'math_arithmetic',
    text: '%1 %2 %3',
    args: [
      RT.value('A'),
      RT.drop('type', [['+', 'add'], ['-', 'minus'], ['×', 'multiply'], ['÷', 'divide'], ['^', 'power']], 'add'),
      RT.value('B'),
    ],
    style: 'operator',
    output: 'Number',
  },
  {
    type: 'math_number',
    text: '%1',
    args: [RT.num('NUM', 0)],
    style: 'operator',
    output: 'Number',
  },
  {
    type: 'math_modulo',
    text: '%1 ÷ %2 的余数',
    args: [RT.value('A'), RT.value('B')],
    style: 'operator',
    output: 'Number',
  },
  {
    type: 'math_round',
    text: '%1 %2',
    args: [
      RT.drop('type', [['四舍五入', 'round'], ['向上舍入', 'round_up'], ['向下舍入', 'round_down']], 'round'),
      RT.value('num'),
    ],
    style: 'operator',
    output: 'Number',
  },
  {
    type: 'math_single',
    text: '%1 %2',
    args: [
      RT.drop('OP', [['算术平方根', 'ROOT'], ['绝对值', 'ABS'], ['-', 'NEG'], ['ln', 'LN'], ['log10', 'LOG10'], ['e^', 'EXP'], ['10^', 'POW10']], 'ROOT'),
      RT.value('NUM'),
    ],
    style: 'operator',
    output: 'Number',
  },
  {
    type: 'math_function',
    text: '%1 %2',
    args: [RT.drop('type', MATH_FUNCTION_TYPES, '0'), RT.value('num')],
    style: 'operator',
    output: 'Number',
  },
  {
    type: 'math_trig',
    text: '%1 %2 度',
    args: [
      RT.drop('type', [['sin', 'sin'], ['cos', 'cos'], ['tan', 'tan'], ['asin', 'asin'], ['acos', 'acos'], ['atan', 'atan']], 'sin'),
      RT.value('num'),
    ],
    style: 'operator',
    output: 'Number',
  },
  {
    type: 'math_number_property',
    text: '%1 是 %2',
    args: [
      RT.value('num'),
      RT.drop('type', [['质数', 'PRIME'], ['合数', 'COMPOSITE'], ['偶数', 'EVEN'], ['奇数', 'ODD'], ['整数', 'WHOLE'], ['正数', 'POSITIVE'], ['负数', 'NEGATIVE']], 'EVEN'),
    ],
    style: 'operator',
    output: 'Boolean',
  },
  {
    type: 'random',
    text: '随机整数 %1 到 %2',
    args: [RT.value('a'), RT.value('b')],
    style: 'operator',
    output: 'Number',
  },
  {
    type: 'random_num',
    text: '随机整数 %1 到 %2',
    args: [RT.value('A'), RT.value('B')],
    style: 'operator',
    output: 'Number',
  },
  {
    type: 'divisible_by',
    text: '%1 能被 %2 整除',
    args: [RT.value('A'), RT.value('B')],
    style: 'operator',
    output: 'Boolean',
  },
  {
    type: 'logic_compare',
    text: '%1 %2 %3',
    args: [
      RT.value('A'),
      RT.drop('OP', [['=', 'EQ'], ['≠', 'NEQ'], ['<', 'LT'], ['≤', 'LTE'], ['>', 'GT'], ['≥', 'GTE']], 'EQ'),
      RT.value('B'),
    ],
    style: 'operator',
    output: 'Boolean',
  },
  {
    type: 'logic_operation',
    text: '%1 %2 %3',
    args: [
      RT.value('A'),
      RT.drop('type', [['且', 'and'], ['或', 'or']], 'and'),
      RT.value('B'),
    ],
    style: 'operator',
    output: 'Boolean',
  },
  {
    type: 'logic_negate',
    text: '%1 不成立',
    args: [RT.value('logic')],
    style: 'operator',
    output: 'Boolean',
  },
  {
    type: 'logic_boolean',
    text: '%1',
    args: [RT.drop('BOOL', [['成立', 'true'], ['不成立', 'false']], 'true')],
    style: 'operator',
    output: 'Boolean',
  },
  {
    type: 'logic_empty',
    text: '空',
    style: 'operator',
    output: 'Null',
  },
  {
    type: 'text',
    text: '%1',
    args: [RT.text('TEXT', '')],
    style: 'operator',
    output: 'String',
  },
  {
    type: 'multiline_text',
    text: '%1',
    args: [RT.text('TEXT', '')],
    style: 'operator',
    output: 'String',
  },
  {
    type: 'text_join',
    text: '连接 %1 %2',
    args: [RT.value('ADD0'), RT.value('ADD1')],
    style: 'operator',
    output: 'String',
  },
  {
    type: 'text_length',
    text: '%1 的字符总数',
    args: [RT.value('text')],
    style: 'operator',
    output: 'Number',
  },
  {
    type: 'text_contain',
    text: '%1 包含 %2',
    args: [RT.value('A'), RT.value('B')],
    style: 'operator',
    output: 'Boolean',
  },
  {
    type: 'text_select',
    text: '%1 的第 %2 个字符',
    args: [RT.value('text'), RT.value('start_index')],
    style: 'operator',
    output: 'String',
  },
  {
    type: 'text_split',
    text: '把 %1 按 %2 分开成列表',
    args: [RT.value('TEXT_TO_SPLIT'), RT.value('SPLIT_TEXT')],
    style: 'operator',
    output: 'Array',
  },
  {
    type: 'convert_type',
    text: '把 %1 转换为 %2 类型',
    args: [
      RT.value('text'),
      RT.drop('type', [['字符串', 'string'], ['数值', 'number'], ['布尔', 'boolean']], 'string'),
    ],
    style: 'operator',
    output: 'String',
  },
  {
    type: 'get_time',
    text: '当前 %1',
    args: [
      RT.drop('time', [['年', 'year'], ['月', 'month'], ['日', 'date'], ['星期（文本）', 'weekday'], ['星期（数字）', 'weekday_num'], ['小时', 'hour'], ['分钟', 'minute'], ['秒', 'second']], 'year'),
    ],
    style: 'sensing',
    output: 'Number',
  },
  {
    type: 'color_picker',
    text: '%1',
    args: [RT.colour('color', '#ffb029')],
    style: 'sensing',
    output: 'String',
  },
]

const VARIABLES = [
  {
    type: 'variables_get',
    text: '%1',
    args: [RT.drop('variable', variableOptions, '?')],
    style: 'variable',
    output: 'Any',
  },
  {
    type: 'variables_set',
    text: '设置 %1 的值为 %2',
    args: [RT.drop('variable', variableOptions, '?'), RT.value('value')],
    style: 'variable',
    prev: true,
    next: true,
  },
  {
    type: 'change_variables',
    text: '将 %1 %2 %3',
    args: [
      RT.drop('variable', variableOptions, '?'),
      RT.drop('method', [['增加', 'increase'], ['减少', 'decrease']], 'increase'),
      RT.value('value'),
    ],
    style: 'variable',
    prev: true,
    next: true,
  },
  {
    type: 'show_hide_variables',
    text: '%1 变量 %2',
    args: [
      RT.drop('show_hide', [['隐藏', 'hide'], ['显示', 'show']], 'show'),
      RT.drop('variable', variableOptions, '?'),
    ],
    style: 'variable',
    prev: true,
    next: true,
  },
]

const LISTS = [
  {
    type: 'list_get',
    text: '%1',
    args: [RT.drop('list', listOptions, '?')],
    style: 'list',
    output: 'Array',
  },
  {
    type: 'pure_list_get',
    text: '%1',
    args: [RT.drop('list', listOptions, '?')],
    style: 'list',
    output: 'Array',
  },
  {
    type: 'list_item',
    text: '%1 %2 %3 项',
    args: [
      RT.value('list'),
      RT.drop('item', [['第', 'any'], ['最后一项', 'last']], 'any'),
      RT.value('list_index'),
    ],
    style: 'list',
    output: 'Any',
  },
  {
    type: 'list_length',
    text: '%1 的长度',
    args: [RT.value('list')],
    style: 'list',
    output: 'Number',
  },
  {
    type: 'list_append',
    text: '添加 %1 到 %2 末尾',
    args: [RT.value('list_item_value'), RT.value('list')],
    style: 'list',
    prev: true,
    next: true,
  },
  {
    type: 'list_insert_value',
    text: '插入 %1 到 %2 的第 %3 项',
    args: [RT.value('list_item_value'), RT.value('list'), RT.value('list_index')],
    style: 'list',
    prev: true,
    next: true,
  },
  {
    type: 'replace_list_item',
    text: '替换 %1 %2 %3 项 为 %4',
    args: [
      RT.value('list'),
      RT.drop('item', [['第', 'any'], ['最后一项', 'last']], 'any'),
      RT.value('list_index'),
      RT.value('list_item_value'),
    ],
    style: 'list',
    prev: true,
    next: true,
  },
  {
    type: 'delete_list_item',
    text: '删除 %1 %2 %3 项',
    args: [
      RT.value('list'),
      RT.drop('item', [['第', 'any'], ['最后一项', 'last'], ['所有项', 'all']], 'any'),
      RT.value('list_index'),
    ],
    style: 'list',
    prev: true,
    next: true,
  },
  {
    type: 'list_copy',
    text: '复制 %1 到 %2',
    args: [RT.value('list'), RT.value('target_list')],
    style: 'list',
    prev: true,
    next: true,
  },
  {
    type: 'show_hide_list',
    text: '%1 %2',
    args: [
      RT.drop('show_hide', [['隐藏', 'hide'], ['显示', 'show']], 'show'),
      RT.drop('list', listOptions, '?'),
    ],
    style: 'list',
    prev: true,
    next: true,
  },
  {
    type: 'list_is_exist',
    text: '%1 中包含 %2',
    args: [RT.value('list'), RT.value('list_item_value')],
    style: 'list',
    output: 'Boolean',
  },
  {
    type: 'list_index_of',
    text: '%1 中第一个 %2 的位置',
    args: [RT.value('list'), RT.value('list_item_value')],
    style: 'list',
    output: 'Number',
  },
  {
    type: 'temporary_list',
    text: '临时列表 %1 %2',
    args: [RT.value('ITEM0'), RT.value('ITEM1')],
    style: 'list',
    output: 'Array',
  },
]

const PEN = [
  {
    type: 'self_pen_down',
    text: '落笔',
    style: 'pen',
    prev: true,
    next: true,
  },
  {
    type: 'self_pen_up',
    text: '抬笔',
    style: 'pen',
    prev: true,
    next: true,
  },
  {
    type: 'clear_drawing',
    text: '清除画笔',
    style: 'pen',
    prev: true,
    next: true,
  },
  {
    type: 'self_set_pen_size',
    text: '设置 画笔 粗细 %1',
    args: [RT.shadow('size', 'color_size_slider', 'NUM', null, 10)],
    style: 'pen',
    prev: true,
    next: true,
  },
  {
    type: 'self_change_pen_size',
    text: '%1 画笔 粗细 %2',
    args: [RT.drop('increase', INCREASE, 'increase'), RT.value('steps')],
    style: 'pen',
    prev: true,
    next: true,
  },
  {
    type: 'self_set_pen_color',
    text: '设置 画笔 颜色 %1',
    args: [RT.colour('color', '#ffb029')],
    style: 'pen',
    prev: true,
    next: true,
  },
  {
    type: 'self_set_pen_color_property',
    text: '设置 画笔 %1 %2',
    args: [RT.drop('scope', PEN_COLOR_PROPERTIES, 'hue'), RT.value('val')],
    style: 'pen',
    prev: true,
    next: true,
  },
  {
    type: 'self_change_pen_color_property',
    text: '%1 画笔 %2 %3',
    args: [
      RT.drop('increase', INCREASE, 'increase'),
      RT.drop('scope', PEN_COLOR_PROPERTIES, 'hue'),
      RT.value('steps'),
    ],
    style: 'pen',
    prev: true,
    next: true,
  },
  {
    type: 'image_stamp',
    text: '图像印章',
    style: 'pen',
    prev: true,
    next: true,
  },
  {
    type: 'stamp',
    text: '文字印章 %1 字号 %2 %3',
    args: [
      RT.value('text'),
      RT.value('size'),
      RT.drop('align', STAMP_ALIGN, 'center'),
    ],
    style: 'pen',
    prev: true,
    next: true,
  },
  {
    type: 'set_pen_layer',
    text: '将画笔图层移至 %1',
    args: [RT.drop('layer', LAYER, 'peak')],
    style: 'pen',
    prev: true,
    next: true,
  },
]

const AUDIO = [
  {
    type: 'play_audio',
    text: '播放声音 %1',
    args: [RT.shadow('audio_id', 'get_play_audio', 'audio_id', playAudioOptions, null)],
    style: 'audio',
    prev: true,
    next: true,
  },
  {
    type: 'play_audio_and_wait',
    text: '播放声音 %1 直到结束',
    args: [RT.shadow('audio_id', 'get_play_audio', 'audio_id', playAudioOptions, null)],
    style: 'audio',
    prev: true,
    next: true,
  },
  {
    type: 'stop_audio',
    text: '停止 %1',
    args: [RT.shadow('audio_id', 'get_stop_audio', 'audio_id', audioOptions, 'all_audio')],
    style: 'audio',
    prev: true,
    next: true,
  },
  {
    type: 'get_play_audio',
    text: '%1',
    args: [RT.drop('audio_id', playAudioOptions)],
    style: 'audio',
    output: 'String',
  },
  {
    type: 'sound_color',
    text: '设置说话音色为 %1',
    args: [RT.drop('sound_color_per', SOUND_COLORS, '1')],
    style: 'audio',
    prev: true,
    next: true,
  },
  {
    type: 'play_words_audio',
    text: '说 %1',
    args: [RT.value('text')],
    style: 'audio',
    prev: true,
    next: true,
  },
  {
    type: 'play_word_audio_wait',
    text: '说 %1 直到结束',
    args: [RT.value('text')],
    style: 'audio',
    prev: true,
    next: true,
  },
  {
    type: 'voice_recognition',
    text: '识别 语音为 %1',
    args: [RT.drop('type', [['中文', 'zh'], ['英文', 'en']], 'zh')],
    style: 'audio',
    prev: true,
    next: true,
  },
  {
    type: 'get_voice_answer',
    text: '识别结果',
    style: 'audio',
    output: ['Number', 'String'],
  },
]

/* ------------------------------------------------------------------ *
 * 控件（if / 函数）与兜底定义
 * ------------------------------------------------------------------ */

const TRAVERSE_NUMBER = 'traverse_number'
const TRAVERSE_PARAM = 'traverse_number_param'
const TRAVERSE_VALUE = 'traverse_number_value'

function mathShadowXml(value) {
  return `<shadow type="math_number"><field name="NUM">${escapeXml(value)}</field></shadow>`
}

function paramShadowXml(name) {
  return `<shadow type="${TRAVERSE_PARAM}"><field name="TEXT">${escapeXml(name)}</field></shadow>`
}

function setShadow(input, xml) {
  if (!input || !input.connection) return
  try {
    input.connection.setShadowDom(Blockly.utils.xml.textToDom(xml))
  } catch (e) {
    /* ignore */
  }
}

/** 遍历积木上的「+ / −」按钮，用来增删间隔输入。 */
class TraverseMutateField extends Blockly.FieldLabel {
  constructor(block) {
    super('+', 'kn-traverse-button-text')
    this.owner = block
    this.EDITABLE = true
    this.SERIALIZABLE = false
    this.backdrop_ = null
  }

  initView() {
    super.initView()
    if (!this.fieldGroup_) return
    this.backdrop_ = Blockly.utils.dom.createSvgElement(
      Blockly.utils.Svg.RECT,
      { rx: 10, ry: 10, class: 'kn-traverse-button-bg' },
      this.fieldGroup_
    )
    this.fieldGroup_.insertBefore(this.backdrop_, this.textElement_)
    this.updateSize_()
  }

  updateSize_() {
    const size = 20
    this.size_ = new Blockly.utils.Size(size, size)
    if (this.backdrop_) {
      this.backdrop_.setAttribute('width', String(size))
      this.backdrop_.setAttribute('height', String(size))
      this.backdrop_.setAttribute('rx', String(size / 2))
      this.backdrop_.setAttribute('ry', String(size / 2))
    }
    if (this.textElement_) {
      this.textElement_.setAttribute('x', String(size / 2))
      this.textElement_.setAttribute('y', String(size / 2))
      this.textElement_.setAttribute('text-anchor', 'middle')
      this.textElement_.setAttribute('dominant-baseline', 'central')
    }
  }

  showEditor_() {
    if (this.owner && typeof this.owner.toggleTraverseInterval === 'function') {
      this.owner.toggleTraverseInterval()
    }
  }
}

function syncTraverseButton(block) {
  const field = block.getField('MUTATE')
  if (!field) return
  const next = block.getInput('by') ? '−' : '+'
  if (field.getValue() !== next) field.setValue(next)
}

/** 「对话并选择」积木的选项数量变更按钮（+ / −）。 */
class ChoiceMutateField extends Blockly.FieldLabel {
  constructor(text, block, delta) {
    super(text, 'kn-traverse-button-text')
    this.owner = block
    this.delta = delta
    this.EDITABLE = true
    this.SERIALIZABLE = false
    this.backdrop_ = null
  }

  initView() {
    super.initView()
    if (!this.fieldGroup_) return
    this.backdrop_ = Blockly.utils.dom.createSvgElement(
      Blockly.utils.Svg.RECT,
      { rx: 10, ry: 10, class: 'kn-traverse-button-bg' },
      this.fieldGroup_
    )
    this.fieldGroup_.insertBefore(this.backdrop_, this.textElement_)
    this.updateSize_()
  }

  updateSize_() {
    const size = 20
    this.size_ = new Blockly.utils.Size(size, size)
    if (this.backdrop_) {
      this.backdrop_.setAttribute('width', String(size))
      this.backdrop_.setAttribute('height', String(size))
      this.backdrop_.setAttribute('rx', String(size / 2))
      this.backdrop_.setAttribute('ry', String(size / 2))
    }
    if (this.textElement_) {
      this.textElement_.setAttribute('x', String(size / 2))
      this.textElement_.setAttribute('y', String(size / 2))
      this.textElement_.setAttribute('text-anchor', 'middle')
      this.textElement_.setAttribute('dominant-baseline', 'central')
    }
  }

  showEditor_() {
    if (this.owner && typeof this.owner.mutateChoice_ === 'function') {
      this.owner.mutateChoice_(this.delta)
    }
  }
}

function askChoiceShadow(value) {
  return `<shadow type="text"><field name="TEXT">${escapeXml(value)}</field></shadow>`
}

function syncAskChoices(block) {
  const count = Math.max(1, Math.min(4, Number(block.itemCount_) || 2))
  block.itemCount_ = count
  Blockly.Events.disable()
  try {
    if (block.getInput('MUTATE_BUTTON')) block.removeInput('MUTATE_BUTTON')
    for (let i = 0; i < count; i++) {
      if (block.getInput('CHOICE' + i)) continue
      const input = block.appendValueInput('CHOICE' + i)
      input.appendField('选项' + (i + 1))
      setShadow(input, askChoiceShadow(String(i + 1)))
    }
    block.inputList.slice().forEach((input) => {
      const matched = /^CHOICE(\d+)$/.exec(input.name || '')
      if (matched && Number(matched[1]) >= count) block.removeInput(input.name)
    })
    const mutate = block.appendDummyInput('MUTATE_BUTTON')
    if (count < 4) mutate.appendField(new ChoiceMutateField('＋', block, 1), 'ADD')
    if (count > 1) mutate.appendField(new ChoiceMutateField('－', block, -1), 'REMOVE')
  } finally {
    Blockly.Events.enable()
  }
  if (block.rendered) block.render()
}

function patchSoundColorBlock() {
  const blockDef = Blockly.Blocks.sound_color
  if (!blockDef || blockDef.__soundColorPatched) return
  const orig = blockDef.init
  blockDef.init = function () {
    orig.call(this)
    this.sound_color_speed = '10'
    this.sound_color_pitch = '10'
    this.sound_color_volume = '10'
  }
  blockDef.mutationToDom = function () {
    const mutation = Blockly.utils.xml.createElement('mutation')
    mutation.setAttribute('sound_color_speed', this.sound_color_speed || '10')
    mutation.setAttribute('sound_color_pitch', this.sound_color_pitch || '10')
    mutation.setAttribute('sound_color_volume', this.sound_color_volume || '10')
    return mutation
  }
  blockDef.domToMutation = function (xml) {
    if (!xml) return
    this.sound_color_speed = xml.getAttribute('sound_color_speed') || '10'
    this.sound_color_pitch = xml.getAttribute('sound_color_pitch') || '10'
    this.sound_color_volume = xml.getAttribute('sound_color_volume') || '10'
  }
  blockDef.__soundColorPatched = true
}

function patchAskAndChooseBlock() {
  const blockDef = Blockly.Blocks.ask_and_choose
  if (!blockDef || blockDef.__askPatched) return
  const orig = blockDef.init
  blockDef.init = function () {
    orig.call(this)
    this.itemCount_ = 2
    this.setInputsInline(false)
    syncAskChoices(this)
  }
  blockDef.mutateChoice_ = function (delta) {
    const next = Math.max(1, Math.min(4, (Number(this.itemCount_) || 2) + delta))
    if (next === this.itemCount_) return
    this.itemCount_ = next
    syncAskChoices(this)
  }
  blockDef.mutationToDom = function () {
    const mutation = Blockly.utils.xml.createElement('mutation')
    mutation.setAttribute('items', String(this.itemCount_ || 2))
    return mutation
  }
  blockDef.domToMutation = function (xml) {
    const items = parseInt(xml && xml.getAttribute('items'), 10)
    this.itemCount_ = Number.isFinite(items) && items > 0 ? Math.min(4, items) : 2
    syncAskChoices(this)
  }
  blockDef.saveExtraState = function () {
    return { items: this.itemCount_ || 2 }
  }
  blockDef.loadExtraState = function (state) {
    const items = Number(state && state.items)
    this.itemCount_ = Number.isFinite(items) && items > 0 ? Math.min(4, items) : 2
    syncAskChoices(this)
  }
  blockDef.__askPatched = true
}

function setTraverseInterval(block, enabled) {
  const has = !!block.getInput('by')
  if (has === enabled) {
    syncTraverseButton(block)
    return false
  }
  Blockly.Events.disable()
  try {
    if (enabled) {
      const input = block.appendValueInput('by')
      if (input) {
        input.setCheck('Number')
        input.appendField('，间隔')
        setShadow(input, mathShadowXml('1'))
        block.moveInputBefore('by', 'MUTATE_BUTTON')
      }
    } else {
      const input = block.getInput('by')
      const target = input?.connection?.targetBlock()
      if (target) target.dispose(false)
      block.removeInput('by')
    }
  } finally {
    Blockly.Events.enable()
  }
  syncTraverseButton(block)
  if (block.rendered) block.render()
  return true
}

function defineTraverseBlocks() {
  ;[TRAVERSE_NUMBER, TRAVERSE_PARAM, TRAVERSE_VALUE].forEach((type) =>
    DEFINED.add(type)
  )

  Blockly.Blocks[TRAVERSE_PARAM] = {
    init() {
      this.jsonInit({
        message0: '%1',
        args0: [
          { type: 'field_label_serializable', name: 'TEXT', text: 'i' },
        ],
        output: 'Number',
        style: 'control_value',
        inputsInline: true,
      })
    },
  }

  Blockly.Blocks[TRAVERSE_VALUE] = {
    init() {
      this.jsonInit({
        message0: '%1',
        args0: [
          { type: 'field_label_serializable', name: 'TEXT', text: 'i' },
        ],
        output: 'Number',
        style: 'control_value',
        inputsInline: true,
      })
    },
  }

  Blockly.Blocks[TRAVERSE_NUMBER] = {
    init() {
      this.setStyle('control')
      const from = this.appendValueInput('from')
      from.setCheck('Number')
      from.appendField('遍历')
      setShadow(from, mathShadowXml('1'))

      const to = this.appendValueInput('to')
      to.setCheck('Number')
      to.appendField('到')
      setShadow(to, mathShadowXml('10'))

      const value = this.appendValueInput('value')
      value.setCheck('Number')
      value.appendField('，当前')
      setShadow(value, paramShadowXml('i'))

      this.appendDummyInput('MUTATE_BUTTON').appendField(
        new TraverseMutateField(this),
        'MUTATE'
      )
      this.appendStatementInput('DO')
      this.setInputsInline(true)
      this.setPreviousStatement(true)
      this.setNextStatement(true)

      this.toggleTraverseInterval = () => {
        if (!setTraverseInterval(this, !this.getInput('by'))) return
        if (this.workspace && !this.workspace.isFlyout) {
          try {
            Blockly.Events.fire(
              new Blockly.Events.BlockChange(this, 'mutation', '', '0', '1')
            )
          } catch (e) {
            /* ignore */
          }
        }
      }

      installShadowReporterDrag(this, TRAVERSE_PARAM, TRAVERSE_VALUE)
    },
    mutationToDom() {
      const mutation = document.createElement('mutation')
      mutation.setAttribute('items', this.getInput('by') ? '2' : '1')
      return mutation
    },
    domToMutation(xml) {
      if (!xml) return
      const items = Number(xml.getAttribute('items') || '0')
      setTraverseInterval(this, items >= 2)
      syncTraverseButton(this)
    },
    saveExtraState() {
      return { items: this.getInput('by') ? 2 : 1 }
    },
    loadExtraState(state) {
      setTraverseInterval(this, Number(state?.items || 0) >= 2)
      syncTraverseButton(this)
    },
  }
}

function defineControlsIf() {
  if (DEFINED.has('controls_if')) return
  DEFINED.add('controls_if')
  // 使用与 KittenN 相同的输入命名：IF0/DO0、ELSE。
  Blockly.Blocks['controls_if'] = {
    init() {
      this.jsonInit({
        message0: '如果 %1 %2 否则 %3',
        args0: [
          { type: 'input_value', name: 'IF0', check: 'Boolean' },
          { type: 'input_statement', name: 'DO0' },
          { type: 'input_statement', name: 'ELSE' },
        ],
        previousStatement: null,
        nextStatement: null,
        style: 'control',
        inputsInline: true,
      })
      this.setInputsInline(true)
      const input = this.getInput('IF0')
      if (input && input.connection) {
        try {
          input.connection.setShadowDom(
            Blockly.utils.xml.textToDom(
              '<shadow type="logic_boolean"><field name="BOOL">true</field></shadow>'
            )
          )
        } catch (e) {
          /* ignore */
        }
      }
    },
  }
}

function patchScreenBlocks() {
  const blockDef = Blockly.Blocks.get_screens
  if (!blockDef || blockDef.__screenPatched) return
  const orig = blockDef.init
  blockDef.init = function () {
    orig.call(this)
    const p = getBlockContext()
    const currentId = p?.scenes?.currentSceneId
    const field = this.getField('screen_id')
    if (field && currentId) {
      try {
        field.setValue(currentId)
      } catch (e) {
        /* ignore */
      }
    }
  }
  blockDef.__screenPatched = true
}

function defineFallbackBlocks() {
  const dynamicOptions = {
    variable: variableOptions,
    list: listOptions,
    message: broadcastOptions,
    audio_id: audioOptions,
    style_id: styleOptions,
    key: () => KEY_OPTIONS,
    sprite: () => actorOptions('--self', [['鼠标', '--mouse'], ['边缘', '--edge']]),
    sprite1: () => actorOptions('--self', [['鼠标', '--mouse'], ['边缘', '--edge']]),
  }
  const defs = []
  Object.entries(catalog).forEach(([type, meta]) => {
    if (DEFINED.has(type)) return
    DEFINED.add(type)
    const args = []
    const placeholders = []
    const ins = meta.ins || []
    ins.forEach((name, index) => {
      placeholders.push('%' + (index + 1))
      if (STATEMENT_NAMES.has(name) || /^DO/.test(name) || /STACK/.test(name)) {
        args.push({ type: 'input_statement', name })
      } else {
        args.push({ type: 'input_value', name })
      }
    })
    const fields = meta.flds || {}
    Object.keys(fields).forEach((name) => {
      placeholders.push('%' + (placeholders.length + 1))
      const dynamic = dynamicOptions[name]
      const rawOpts = (meta.opts && meta.opts[name]) || []
      const opts = rawOpts
        .filter((o) => o && o[1] !== null && o[1] !== undefined)
        .map((o) => [String(o[0] ?? ''), String(o[1])])
      if (dynamic) {
        args.push({ type: 'field_dropdown', name, options: dynamic })
      } else if (opts.length > 1) {
        args.push({ type: 'field_dropdown', name, options: opts })
      } else if (typeof fields[name] === 'number' || name === 'NUM') {
        args.push({ type: 'field_number', name, value: Number(fields[name]) || 0 })
      } else {
        args.push({ type: 'field_input', name, text: String(fields[name] ?? '') })
      }
    })
    const json = {
      type,
      message0: placeholders.length
        ? placeholders.join(' ')
        : String(meta.msg || type).replace(/%\d+/g, '').trim() || type,
      args0: args,
      style: 'utility',
      tooltip: meta.msg || type,
    }
    if (meta.out) json.output = true
    if (meta.prev) json.previousStatement = null
    if (meta.next) json.nextStatement = null
    defs.push(json)
  })
  if (defs.length) Blockly.defineBlocksWithJsonArray(defs)
}

export function installBlocks() {
  registerFieldColour()
  const curated = [
    ...EVENTS,
    ...CONTROL,
    ...ACTIONS,
    ...APPEARANCE,
    ...SENSING,
    ...OPERATOR,
    ...VARIABLES,
    ...LISTS,
    ...PEN,
    ...AUDIO,
  ]
  define(curated)
  patchShadows(curated)
  patchDefaults(curated)
  patchEventHats(curated)
  patchScreenBlocks()

  // KittenN 函数使用 procId + mutation + 参数积木，需要单独定义。
  PROCEDURE_TYPES.forEach((type) => DEFINED.add(type))
  installProcedures()

  defineControlsIf()
  defineTraverseBlocks()
  patchAskAndChooseBlock()
  patchSoundColorBlock()
  // 为所有未显式定义的 KittenN 积木提供兜底定义，保证导入/导出不丢积木。
  defineFallbackBlocks()
}

export { STATEMENT_NAMES }
