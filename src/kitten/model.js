import { deepClone, uid, uuid } from './util'

export const VERSION = '0.27.4'

/** 与 KittenN 一致的舞台尺寸：竖屏 562×900、横屏 900×562。 */
export const STAGE_SIZES = {
  portrait: { width: 562, height: 900 },
  landscape: { width: 900, height: 562 },
}

/**
 * KittenN 的变量/列表类型（VariablesType）。
 * 全局与角色之分由 currentEntityId 是否为空决定：为空是全局，否则属于该角色/背景。
 */
export const VARIABLE_TYPES = {
  VARIABLE: 'any',
  LIST: 'list',
  PUBLIC_CV: 'public',
  LOCAL_VARIABLE: 'private',
  LOCAL_LIST: 'private_list',
}

export const VARIABLE_KINDS = [
  VARIABLE_TYPES.VARIABLE,
  VARIABLE_TYPES.PUBLIC_CV,
  VARIABLE_TYPES.LOCAL_VARIABLE,
]

export const LIST_KINDS = [VARIABLE_TYPES.LIST, VARIABLE_TYPES.LOCAL_LIST]

/** 与 KittenN 一致的变量样式（变量监视器的显示样式）。 */
export const VARIABLE_STYLES = [
  { value: 'default', label: '默认' },
  { value: 'icon_medal', label: '勋章' },
  { value: 'icon_heart', label: '爱心' },
  { value: 'icon_coin', label: '金币' },
  { value: 'icon_hourglass', label: '沙漏' },
  { value: 'text', label: '文本' },
]
const VARIABLE_STYLE_VALUES = new Set([...VARIABLE_STYLES.map((item) => item.value), 'icon_custom'])

function normalizeVariableStyle(style) {
  return VARIABLE_STYLE_VALUES.has(style) ? style : 'default'
}

const DEFAULT_BACKDROP = 'https://creation.codemao.cn/396/8bc3a5b92e934d7287e63f1684b61de6.jpg'
const DEFAULT_COSTUMES = [
  'https://creation.codemao.cn/396/c364f36a8dcf42d1a6acbe26c7eb6aaa.png',
  'https://creation.codemao.cn/396/caf8f973dbe240babece35637dcafee8.png',
  'https://creation.codemao.cn/396/6e4d95aecf7441e6a9885cba405baeaf.png',
]

export const SCREEN_NAME_MAX = 20

const RAD_TO_DEG = 180 / Math.PI
const DEG_TO_RAD = Math.PI / 180

/**
 * KittenN 的 actor.rotation 以弧度保存，OpenNeko 内部与 UI 使用角度。
 * 兼容旧版 OpenNeko 导出（当时直接写了角度，通常绝对值大于 π）。
 */
function rotationFromFile(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value === 0) return 0
  if (Math.abs(value) > Math.PI + 1e-6) return value
  return value * RAD_TO_DEG
}

function rotationToFile(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  return value * DEG_TO_RAD
}

/** KittenN 中不接受 `--self` 的字段；导出时替换成当前角色 id。 */
const SELF_AS_ACTOR_ID_FIELDS = {
  on_bump_actor: ['sprite'],
  self_face_to: ['sprite'],
  self_move_specify: ['sprite'],
  self_rotate_around: ['sprite'],
  bump_into: ['sprite1'],
}

function firstActorId(project, ownerType, ownerId) {
  if (ownerType === 'actor') {
    return project.actors.actorsDict[ownerId] ? ownerId : ''
  }
  const sceneId = ownerType === 'scene' ? ownerId : project.scenes.currentSceneId
  const scene = project.scenes.scenesDict[sceneId]
  return (scene?.actorIds || [])[0] || ''
}

function replaceShadowFieldValue(xml, fieldName, value) {
  const re = new RegExp(`(<field[^>]*name=["']${fieldName}["'][^>]*>)[^<]*(</field>)`)
  return String(xml).replace(re, `$1${escapeXml(value)}$2`)
}

function exportBlockNode(node, ctx) {
  if (!node || typeof node !== 'object') return
  if (node.type && node.fields) {
    ;(SELF_AS_ACTOR_ID_FIELDS[node.type] || []).forEach((field) => {
      if (node.fields[field] === '--self' && ctx.selfActorId) {
        node.fields[field] = ctx.selfActorId
      }
    })
    if (
      node.type === 'get_play_audio' &&
      node.fields.audio_id === 'all_audio' &&
      ctx.firstAudioId
    ) {
      node.fields.audio_id = ctx.firstAudioId
    }
  }
  if (
    (node.type === 'play_audio' || node.type === 'play_audio_and_wait') &&
    ctx.firstAudioId &&
    node.shadows?.audio_id
  ) {
    node.shadows.audio_id = replaceShadowFieldValue(
      node.shadows.audio_id,
      'audio_id',
      ctx.firstAudioId
    )
  }
  Object.values(node.inputs || {}).forEach((child) => exportBlockNode(child, ctx))
  Object.values(node.statements || {}).forEach((child) => exportBlockNode(child, ctx))
  if (node.next) exportBlockNode(node.next, ctx)
}

/** 旧版 OpenNeko 在这些数字输入上写过 default_value 阴影，KittenN 会拒绝，需要迁移为 math_number。 */
const NUMBER_SHADOW_INPUTS = {
  self_set_position: ['value'],
  self_change_coordinate: ['value'],
  self_set_effect: ['value'],
  self_change_effect: ['value'],
  list_item: ['list_index'],
}

function numericShadowValue(value) {
  const n = Number(value)
  return Number.isFinite(n) && String(value).trim() !== '' ? String(value) : '0'
}

function normalizeLegacyShadowNodes(project) {
  const lists = []
  Object.values(project.actors?.actorsDict || {}).forEach((actor) =>
    lists.push(actor?.nekoBlockJsonList)
  )
  Object.values(project.scenes?.scenesDict || {}).forEach((scene) =>
    lists.push(scene?.nekoBlockJsonList)
  )
  Object.values(project.procedures?.proceduresDict || {}).forEach((proc) =>
    lists.push(proc?.nekoBlockJsonList)
  )
  lists.forEach((list) =>
    (list || []).forEach((node) =>
      walkBlocks(node, (item) => {
        const inputs = NUMBER_SHADOW_INPUTS[item.type]
        if (!inputs) return
        inputs.forEach((input) => {
          const xml = item.shadows && item.shadows[input]
          if (typeof xml === 'string' && /<shadow[^>]*type=["']default_value["']/.test(xml)) {
            const matched = /<field[^>]*name=["']TEXT["'][^>]*>([^<]*)<\/field>/.exec(xml)
            const num = numericShadowValue(matched ? matched[1] : '0')
            item.shadows[input] = `<shadow type="math_number"><field name="NUM">${escapeXml(num)}</field></shadow>`
          }
          const childNode = item.inputs && item.inputs[input]
          if (childNode && childNode.type === 'default_value') {
            const num = numericShadowValue(childNode.fields ? childNode.fields.TEXT : '0')
            childNode.type = 'math_number'
            childNode.fields = { NUM: num }
          }
        })
      })
    )
  )
}

export function limitScreenName(name, max = SCREEN_NAME_MAX) {
  return String(name ?? '').trim().slice(0, Math.max(1, max))
}

function makeStyle(url, name, extra = {}) {
  return { id: uuid(), url, name, ...extra }
}

/**
 * 创建一份与 KittenN 完全同构的空白作品。
 */
export function createProject(name = '我的作品') {
  const sceneId = '700824a5-44a8-4d03-a7e8-aa95d87e9b2a'
  const actorId = uid(20)

  const backdrop = makeStyle(DEFAULT_BACKDROP, '背景', { centerPoint: { x: 0, y: 0 } })
  const costumes = DEFAULT_COSTUMES.map((url) => makeStyle(url, '编程猫'))

  const actor = {
    id: actorId,
    position: { x: 0, y: -100 },
    scale: 100,
    locked: false,
    rotation: 0,
    nekoBlockJsonList: [],
    visible: true,
    workspaceScrollXy: { x: 100, y: 30 },
    name: '编程猫',
    styles: costumes.map((s) => s.id),
    currentStyleId: costumes[0].id,
    deletable: true,
    editable: true,
    comments: {},
  }

  const scene = {
    styles: [backdrop.id],
    actorIds: [actorId],
    id: sceneId,
    visible: true,
    currentStyleId: backdrop.id,
    nekoBlockJsonList: [],
    name: '背景',
    screenName: '屏幕',
    workspaceScrollXy: { x: 0, y: 30 },
    editable: true,
    comments: {},
  }

  const stylesDict = {}
  stylesDict[backdrop.id] = backdrop
  costumes.forEach((s) => (stylesDict[s.id] = s))

  return {
    projectName: name,
    scenes: { scenesDict: { [sceneId]: scene }, currentSceneId: sceneId, sortList: [sceneId] },
    styles: { stylesDict },
    stageSize: { ...STAGE_SIZES.portrait },
    variables: { variablesDict: {} },
    broadcasts: { broadcastsDict: { [sceneId]: ['Hi'] } },
    actors: { actorsDict: { [actorId]: actor } },
    audios: { audiosDict: {}, sortList: [], currentAudioId: '' },
    procedures: { proceduresDict: {} },
    version: VERSION,
    hidden_toolbox: { toolbox: [], blocks: [], forcibleShowBlocks: [], isCombine: false },
    courseMaterials: { courseMaterialsDict: {}, sortList: [] },
    previewUrl: 'https://creation.bcmcdn.com/neko/assets/image/bcm-preview-url-0.5.1.png',
    camera: { status: 'default' },
    guideUrl: '',
    toolType: 'KN',
  }
}

/**
 * 兼容修补：读入外部作品时补齐缺失字段，避免运行时崩溃。
 */
export function normalizeProject(raw) {
  const project = deepClone(raw || {})
  const base = createProject(project.projectName || '我的作品')

  project.scenes = project.scenes || base.scenes
  project.scenes.scenesDict = project.scenes.scenesDict || {}
  project.scenes.sortList = project.scenes.sortList || Object.keys(project.scenes.scenesDict)
  project.styles = project.styles || { stylesDict: {} }
  project.styles.stylesDict = project.styles.stylesDict || {}
  project.actors = project.actors || { actorsDict: {} }
  project.actors.actorsDict = project.actors.actorsDict || {}
  project.variables = project.variables || { variablesDict: {} }
  project.variables.variablesDict = project.variables.variablesDict || {}
  Object.values(project.variables.variablesDict).forEach((variable) => {
    // KittenN 用 currentEntityId 是否为空区分全局/角色，isGlobal 是派生值。
    variable.isGlobal = !variable.currentEntityId
    if (!variable.type) {
      variable.type = variable.isGlobal
        ? VARIABLE_TYPES.VARIABLE
        : VARIABLE_TYPES.LOCAL_VARIABLE
    }
    const isList = LIST_KINDS.includes(variable.type)
    variable.style = isList ? 'default' : normalizeVariableStyle(variable.style)
    variable.visible = variable.visible !== false
    if (variable.position) {
      variable.position.style = isList
        ? 'default'
        : variable.position.style && variable.position.style !== 'pure'
          ? normalizeVariableStyle(variable.position.style)
          : variable.style
    }
  })
  project.broadcasts = project.broadcasts || { broadcastsDict: {} }
  project.broadcasts.broadcastsDict = project.broadcasts.broadcastsDict || {}
  project.audios = project.audios || { audiosDict: {}, sortList: [], currentAudioId: '' }
  project.audios.audiosDict = project.audios.audiosDict || {}
  project.audios.sortList = Array.isArray(project.audios.sortList)
    ? project.audios.sortList.filter((id) => project.audios.audiosDict[id])
    : Object.keys(project.audios.audiosDict)
  if (!project.audios.audiosDict[project.audios.currentAudioId]) {
    project.audios.currentAudioId = project.audios.sortList[0] || ''
  }
  project.procedures = project.procedures || { proceduresDict: {} }
  project.procedures.proceduresDict = project.procedures.proceduresDict || {}
  project.stageSize = project.stageSize || { ...STAGE_SIZES.portrait }
  project.version = project.version || VERSION

  project.scenes.sortList = project.scenes.sortList.filter((id) => project.scenes.scenesDict[id])
  Object.keys(project.scenes.scenesDict).forEach((id) => {
    if (!project.scenes.scenesDict[id].id) project.scenes.scenesDict[id].id = id
    if (!project.scenes.sortList.includes(id)) project.scenes.sortList.push(id)
  })
  if (!project.scenes.currentSceneId || !project.scenes.scenesDict[project.scenes.currentSceneId]) {
    project.scenes.currentSceneId = project.scenes.sortList[0] || Object.keys(project.scenes.scenesDict)[0]
  }
  const usedScreenNames = new Set()
  project.scenes.sortList.forEach((id) => {
    const scene = project.scenes.scenesDict[id]
    if (!scene) return
    scene.actorIds = Array.isArray(scene.actorIds)
      ? scene.actorIds.filter((actorId) => project.actors.actorsDict[actorId])
      : []
    scene.nekoBlockJsonList = scene.nekoBlockJsonList || []
    scene.comments = scene.comments || {}
    scene.workspaceScrollXy = scene.workspaceScrollXy || { x: 0, y: 30 }
    scene.name = scene.name || '背景'
    scene.styles = Array.isArray(scene.styles) ? scene.styles : []
    if (!scene.currentStyleId && scene.styles.length) scene.currentStyleId = scene.styles[0]
    const rawName = limitScreenName(scene.screenName || scene.name || '屏幕') || '屏幕'
    let screenName = rawName
    let i = 2
    while (usedScreenNames.has(screenName)) {
      const suffix = String(i++)
      screenName = limitScreenName(rawName, SCREEN_NAME_MAX - suffix.length) + suffix
    }
    scene.screenName = screenName
    usedScreenNames.add(screenName)
    scene.visible = scene.visible !== false
  })
  Object.values(project.actors.actorsDict).forEach((actor) => {
    actor.nekoBlockJsonList = actor.nekoBlockJsonList || []
    actor.comments = actor.comments || {}
    actor.position = actor.position || { x: 0, y: 0 }
    actor.scale = typeof actor.scale === 'number' ? actor.scale : 100
    actor.rotation = rotationFromFile(actor.rotation)
    actor.visible = actor.visible !== false
    actor.workspaceScrollXy = actor.workspaceScrollXy || { x: 100, y: 30 }
  })
  Object.values(project.procedures.proceduresDict).forEach((proc) => {
    proc.id = proc.id || ''
    proc.name = proc.name || proc.id
    proc.type = normalizeProcedureType(proc.type)
    proc.params = Array.isArray(proc.params) ? proc.params : []
    proc.params = proc.params.map((param, index) => {
      const out = {
        id: param.id || `param_${index}`,
        name:
          param.name !== undefined
            ? param.name
            : param.param_name !== undefined
              ? param.param_name
              : param.content || '',
        type: param.type || 'String',
        default_value: '',
      }
      if (Array.isArray(param.options)) out.options = param.options.map(String)
      if (Array.isArray(param.imageOptions)) out.imageOptions = param.imageOptions
      return out
    })
    proc.nekoBlockJsonList = proc.nekoBlockJsonList || []
    proc.comments = proc.comments || {}
    proc.workspaceScrollXy = proc.workspaceScrollXy || { x: 132, y: 88 }
    if (!proc.source) proc.source = 'NORMAL'
  })
  normalizeProcedureBlocks(project)
  normalizeLegacyShadowNodes(project)
  return project
}

/* ------------------------------------------------------------------ *
 * 函数数据归一化
 * KittenN 的约定：
 * - 定义块 / 调用块的 NAME、mutation 的 name/def_id 都是 procId；
 * - params[0] 是 Label（函数名展示），真正参数从 params[1] 开始；
 * - 定义块参数输入名 PARAMS{下标}，调用块参数输入名是参数 id；
 * - mutation：定义块 <arg id name type>，调用块 <arg id content type>。
 * 这里同时迁移本项目早期导出的简化格式。
 * ------------------------------------------------------------------ */

const DEF_TYPE = 'procedures_2_defnoreturn'
const DEF_RETURN_TYPE = 'procedures_2_defreturn'
const CALL_NORETURN = 'procedures_2_callnoreturn'
const CALL_RETURN = 'procedures_2_callreturn'
const RETURN_TYPE = 'procedures_2_return_value'
const PARAM_REF = 'procedures_2_parameter'
const STABLE_PARAM = 'procedures_2_stable_parameter'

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

function parseAttrs(text) {
  const attrs = {}
  const re = /([\w:-]+)\s*=\s*"([^"]*)"/g
  let match = re.exec(text)
  while (match) {
    attrs[match[1]] = match[2]
    match = re.exec(text)
  }
  return attrs
}

function isDisplayParam(param) {
  return param && (param.type === 'Label' || param.type === 'Icon')
}

function normalizeParamType(type) {
  return PARAM_TYPES.has(type) ? type : 'String'
}

/** 从定义块 mutation 里读参数（兼容 <arg id name type> 和 <arg ... content ...>）。 */
function readDefArgs(def) {
  if (!def || !def.mutation) return []
  const args = []
  const re = /<arg\b([^>]*?)\/?>/g
  let match = re.exec(def.mutation)
  while (match) {
    const attrs = parseAttrs(match[1])
    let name = ''
    if (attrs.content !== undefined) name = attrs.content
    else if (attrs.name && !/^PARAMS\d+$/.test(attrs.name)) name = attrs.name
    if (name) {
      args.push({
        id: attrs.id || uid(20),
        name,
        type: normalizeParamType(attrs.type),
        default_value: '',
      })
    }
    match = re.exec(def.mutation)
  }
  return args
}

function defMutation(params) {
  return `<mutation>${(params || [])
    .map(
      (param) =>
        `<arg id="${escapeXml(param.id)}" name="${escapeXml(param.name)}" type="${escapeXml(
          param.type || 'String'
        )}"></arg>`
    )
    .join('')}</mutation>`
}

function callMutation(proc) {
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

function walkBlocks(node, fn) {
  if (!node || !node.type) return
  fn(node)
  Object.values(node.inputs || {}).forEach((child) => walkBlocks(child, fn))
  Object.values(node.statements || {}).forEach((child) => walkBlocks(child, fn))
  if (node.next) walkBlocks(node.next, fn)
}

function ensureProcedureParams(proc, def) {
  if (!Array.isArray(proc.params)) proc.params = []
  if (!proc.params.length && def) proc.params = readDefArgs(def)
  proc.params = proc.params.map((param, index) => {
    const out = {
      id: param.id || `param_${index}`,
      name: String(param.name ?? ''),
      type: normalizeParamType(param.type),
      default_value: '',
    }
    if (Array.isArray(param.options)) out.options = param.options.map(String)
    if (Array.isArray(param.imageOptions)) out.imageOptions = param.imageOptions
    return out
  })
  let addedLabel = false
  let label = proc.params.find((param) => param.type === 'Label')
  if (!label) {
    addedLabel = true
    label = { id: 'label', name: proc.name || proc.id, type: 'Label', default_value: '' }
    proc.params.unshift(label)
  }
  if (!label.name) label.name = proc.name || proc.id
  return { addedLabel }
}

function findDef(proc) {
  return (proc.nekoBlockJsonList || []).find(
    (node) => node && (node.type === DEF_TYPE || node.type === DEF_RETURN_TYPE)
  )
}

function normalizeDefNode(proc, def, addedLabel) {
  def.id = def.id || proc.id
  def.fields = def.fields || {}
  def.fields.NAME = proc.id

  const oldInputs = def.inputs || {}
  const oldParams = Object.keys(oldInputs)
    .filter((key) => /^PARAMS\d+$/.test(key))
    .map((key) => ({ index: Number(key.slice(6)), node: oldInputs[key] }))

  const inputs = {}
  Object.keys(oldInputs).forEach((key) => {
    if (!/^PARAMS\d+$/.test(key)) inputs[key] = oldInputs[key]
  })

  proc.params.forEach((param, index) => {
    if (isDisplayParam(param)) return
    const sourceIndex = addedLabel ? index - 1 : index
    const old = oldParams.find((item) => item.index === sourceIndex)
    const child = old ? old.node : null
    const node = child || {}
    node.type = STABLE_PARAM
    node.id = param.id
    node.shield = false
    node.deletable = false
    node.location = Array.isArray(node.location) ? node.location : [0, 0]
    node.shadows = node.shadows || {}
    node.fields = {
      ...(node.fields || {}),
      param_name: param.name,
      param_default_value: param.default_value || '',
    }
    node.is_output = true
    node.parent_id = def.id
    inputs['PARAMS' + index] = node
  })
  def.inputs = inputs

  if (def.shadows) {
    Object.keys(def.shadows).forEach((key) => {
      if (/^PARAMS\d+$/.test(key)) delete def.shadows[key]
    })
  }
  def.mutation = defMutation(proc.params)
}

function normalizeCallNode(item, proc) {
  item.fields = item.fields || {}
  item.fields.NAME = proc.id

  const params = (proc.params || []).filter((param) => !isDisplayParam(param))
  ;['inputs', 'shadows'].forEach((key) => {
    const map = item[key]
    if (!map) return
    params.forEach((param, index) => {
      if (!param.id) return
      // 旧格式用 ARG0 / PARAMS0 表示第 index 个真实参数
      const legacyKeys = ['ARG' + index, 'PARAMS' + index]
      if (map[param.id] === undefined) {
        for (const legacyKey of legacyKeys) {
          if (map[legacyKey] !== undefined) {
            map[param.id] = map[legacyKey]
            break
          }
        }
      }
      legacyKeys.forEach((legacyKey) => delete map[legacyKey])
    })
  })
  item.mutation = callMutation(proc)
}

/** 返回积木与函数返回类型对齐：NORMAL 无 VALUE 输入，ROUND/HEXAGONAL 带 mutation 与默认影子。 */
function normalizeReturnNodes(proc) {
  const type = normalizeProcedureType(proc.type)
  ;(proc.nekoBlockJsonList || []).forEach((node) =>
    walkBlocks(node, (item) => {
      if (!item || item.type !== RETURN_TYPE) return
      if (type === 'NORMAL') {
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
      const realValue = item.inputs && item.inputs.VALUE && !item.inputs.VALUE.is_shadow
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

function normalizeParamRef(item, proc) {
  const fields = item.fields || {}
  const matched = /id="([^"]+)"/.exec(item.mutation || '')
  const params = (proc.params || []).filter((param) => !isDisplayParam(param))
  let param = matched && params.find((candidate) => candidate.id === matched[1])
  if (!param) param = params.find((candidate) => candidate.name === fields.param_name)
  if (!param) return
  fields.param_name = param.name
  item.fields = fields
  item.mutation = `<mutation id="${escapeXml(param.id)}" type="${escapeXml(
    param.type || 'String'
  )}"></mutation>`
  item.is_output = true
}

function normalizeProcedureBlocks(project) {
  const dict = project.procedures.proceduresDict
  const entries = Object.keys(dict)
    .map((key) => ({ key, proc: dict[key] }))
    .filter((entry) => entry.proc)
  const procs = []

  entries.forEach(({ key, proc }) => {
    proc.id = proc.id || key
    const def = findDef(proc)
    const { addedLabel } = ensureProcedureParams(proc, def)
    // KittenN 没有函数名，最开始位置的说明文本就是列表/下拉里的显示文字
    const label = proc.params.find((param) => param.type === 'Label' && param.name)
    if (label) proc.name = label.name
    proc.name = proc.name || proc.id
    if (def) normalizeDefNode(proc, def, addedLabel)
    normalizeReturnNodes(proc)
    procs.push({ proc, addedLabel })
  })

  const lists = []
  Object.values(project.actors.actorsDict || {}).forEach((actor) => lists.push(actor.nekoBlockJsonList))
  Object.values(project.scenes.scenesDict || {}).forEach((scene) => lists.push(scene.nekoBlockJsonList))
  entries.forEach(({ proc }) => lists.push(proc.nekoBlockJsonList))

  const findTarget = (item) => {
    const matched = /def_id="([^"]+)"/.exec(item.mutation || '')
    const defId = matched && matched[1]
    const name = (item.fields && item.fields.NAME) || ''
    return (
      procs.find((entry) => defId && entry.proc.id === defId) ||
      procs.find((entry) => entry.proc.id === name) ||
      procs.find((entry) => entry.proc.name === name) ||
      null
    )
  }

  lists.forEach((list) =>
    (list || []).forEach((node) =>
      walkBlocks(node, (item) => {
        if (item.type !== CALL_NORETURN && item.type !== CALL_RETURN) return
        const target = findTarget(item)
        if (target) normalizeCallNode(item, target.proc)
      })
    )
  )

  procs.forEach(({ proc }) =>
    (proc.nekoBlockJsonList || []).forEach((node) =>
      walkBlocks(node, (item) => {
        if (item.type === PARAM_REF) normalizeParamRef(item, proc)
      })
    )
  )
}

/**
 * 导出给 KittenN 编辑器 / 官方播放器使用的作品数据：
 * - 角色 rotation 由角度换算为弧度；
 * - KittenN 不接受的 `--self` 字段值替换为角色 id；
 * - 已废弃的 `all_audio` 播放阴影替换为第一个具体音频 id。
 * 返回深拷贝，不修改 store 中的内部作品数据。
 */
export function exportProject(raw) {
  const project = deepClone(raw || {})
  const actors = project.actors?.actorsDict || {}
  Object.values(actors).forEach((actor) => {
    if (actor) actor.rotation = rotationToFile(actor.rotation)
  })
  const firstAudio = Object.values(project.audios?.audiosDict || {})[0]
  const baseCtx = { firstAudioId: firstAudio?.id || '' }
  Object.entries(actors).forEach(([actorId, actor]) => {
    ;(actor?.nekoBlockJsonList || []).forEach((node) =>
      exportBlockNode(node, {
        ...baseCtx,
        selfActorId: firstActorId(project, 'actor', actorId),
      })
    )
  })
  Object.entries(project.scenes?.scenesDict || {}).forEach(([sceneId, scene]) => {
    ;(scene?.nekoBlockJsonList || []).forEach((node) =>
      exportBlockNode(node, {
        ...baseCtx,
        selfActorId: firstActorId(project, 'scene', sceneId),
      })
    )
  })
  Object.values(project.procedures?.proceduresDict || {}).forEach((proc) => {
    ;(proc?.nekoBlockJsonList || []).forEach((node) =>
      exportBlockNode(node, {
        ...baseCtx,
        selfActorId: firstActorId(project, 'procedure'),
      })
    )
  })
  return project
}

export function getScene(project, id = project.scenes.currentSceneId) {
  return project.scenes.scenesDict[id]
}

export function getActor(project, id) {
  return project.actors.actorsDict[id]
}

export function getStyle(project, id) {
  return project.styles.stylesDict[id]
}

/**
 * 当前选中目标（角色、场景或函数）的积木数据。
 */
export function getTargetData(project, target) {
  if (!target) return null
  if (target.type === 'actor') return project.actors.actorsDict[target.id]
  if (target.type === 'procedure') return project.procedures.proceduresDict[target.id]
  return project.scenes.scenesDict[target.id]
}

export function createActor(project, name = '角色', options = {}) {
  const scene = getScene(project)
  const style = makeStyle(options.url || DEFAULT_COSTUMES[0], options.styleName || '造型1')
  project.styles.stylesDict[style.id] = style
  const actor = {
    id: uid(20),
    position: { x: 0, y: 0 },
    scale: 100,
    locked: false,
    rotation: 0,
    nekoBlockJsonList: [],
    visible: true,
    workspaceScrollXy: { x: 100, y: 30 },
    name: uniqueName(project, name),
    styles: [style.id],
    currentStyleId: style.id,
    deletable: true,
    editable: true,
    comments: {},
  }
  project.actors.actorsDict[actor.id] = actor
  scene.actorIds.push(actor.id)
  return actor
}

export function uniqueName(project, base) {
  const names = new Set(Object.values(project.actors.actorsDict).map((a) => a.name))
  if (!names.has(base)) return base
  let i = 2
  while (names.has(base + i)) i++
  return base + i
}

export function uniqueScreenName(project, base = '屏幕', excludeId = '') {
  const used = new Set(
    (project.scenes.sortList || [])
      .filter((id) => id !== excludeId)
      .map((id) => project.scenes.scenesDict[id]?.screenName)
      .filter(Boolean)
  )
  const raw = limitScreenName(base) || '屏幕'
  if (!used.has(raw)) return raw
  let i = 2
  for (;;) {
    const suffix = String(i++)
    const name = limitScreenName(raw, SCREEN_NAME_MAX - suffix.length) + suffix
    if (!used.has(name)) return name
  }
}

export function createScene(project, screenName = '屏幕') {
  const backdrop = makeStyle(DEFAULT_BACKDROP, '背景', { centerPoint: { x: 0, y: 0 } })
  project.styles.stylesDict[backdrop.id] = backdrop
  const scene = {
    styles: [backdrop.id],
    actorIds: [],
    id: uuid(),
    visible: true,
    currentStyleId: backdrop.id,
    nekoBlockJsonList: [],
    name: '背景',
    screenName: uniqueScreenName(project, screenName),
    workspaceScrollXy: { x: 0, y: 30 },
    editable: true,
    comments: {},
  }
  project.scenes.scenesDict[scene.id] = scene
  project.scenes.sortList.push(scene.id)
  return scene
}

function remapBlockFields(node, fieldMap) {
  if (!node) return
  if (node.fields) {
    Object.keys(node.fields).forEach((key) => {
      if (fieldMap.has(node.fields[key])) node.fields[key] = fieldMap.get(node.fields[key])
    })
  }
  Object.values(node.inputs || {}).forEach((child) => remapBlockFields(child, fieldMap))
  Object.values(node.statements || {}).forEach((child) => remapBlockFields(child, fieldMap))
  if (node.next) remapBlockFields(node.next, fieldMap)
}

/** 复制屏幕：连同屏幕上的角色、造型和脚本一起复制，生成新的 id 与唯一名称。 */
export function copyScene(project, sceneId) {
  const source = project.scenes.scenesDict[sceneId]
  if (!source) return null
  const styleMap = new Map()
  const cloneStyle = (styleId) => {
    const style = project.styles.stylesDict[styleId]
    if (!style) return styleId
    if (styleMap.has(styleId)) return styleMap.get(styleId)
    const copy = deepClone(style)
    copy.id = uuid()
    project.styles.stylesDict[copy.id] = copy
    styleMap.set(styleId, copy.id)
    return copy.id
  }
  const styles = (source.styles || []).map(cloneStyle)
  const backdropId = styleMap.get(source.currentStyleId) || styles[0] || cloneStyle(DEFAULT_BACKDROP)
  if (!styles.includes(backdropId)) styles.push(backdropId)

  const actorIds = []
  ;(source.actorIds || []).forEach((actorId) => {
    const actor = project.actors.actorsDict[actorId]
    if (!actor) return
    const copy = deepClone(actor)
    copy.id = uid(20)
    copy.name = uniqueName(project, `${actor.name}副本`)
    copy.styles = (actor.styles || []).map(cloneStyle)
    copy.currentStyleId = styleMap.get(actor.currentStyleId) || copy.styles[0] || ''
    copy.comments = copy.comments || {}
    copy.nekoBlockJsonList = copy.nekoBlockJsonList || []
    project.actors.actorsDict[copy.id] = copy
    actorIds.push(copy.id)
    // 复制角色私有的变量/列表，避免两个屏幕的角色共用同一份数据。
    Object.keys(project.variables.variablesDict).forEach((vid) => {
      const variable = project.variables.variablesDict[vid]
      if (variable.currentEntityId !== actorId) return
      const varCopy = deepClone(variable)
      varCopy.id = uid(20)
      varCopy.currentEntityId = copy.id
      project.variables.variablesDict[varCopy.id] = varCopy
      const fieldMap = new Map([[vid, varCopy.id]])
      ;(copy.nekoBlockJsonList || []).forEach((node) => remapBlockFields(node, fieldMap))
    })
  })

  const scene = {
    styles,
    actorIds,
    id: uuid(),
    visible: source.visible !== false,
    currentStyleId: backdropId,
    nekoBlockJsonList: deepClone(source.nekoBlockJsonList || []),
    name: source.name || '背景',
    screenName: uniqueScreenName(project, `${source.screenName || '屏幕'}副本`),
    workspaceScrollXy: deepClone(source.workspaceScrollXy || { x: 0, y: 30 }),
    editable: source.editable !== false,
    comments: deepClone(source.comments || {}),
  }
  project.scenes.scenesDict[scene.id] = scene
  const at = project.scenes.sortList.indexOf(sceneId)
  if (at >= 0) project.scenes.sortList.splice(at + 1, 0, scene.id)
  else project.scenes.sortList.push(scene.id)
  return scene
}

export function removeScene(project, sceneId) {
  if (!project.scenes.scenesDict[sceneId]) return null
  if (project.scenes.sortList.length <= 1) return null
  const scene = project.scenes.scenesDict[sceneId]
  const stillUsed = new Set()
  project.scenes.sortList.forEach((id) => {
    if (id === sceneId) return
    const other = project.scenes.scenesDict[id]
    ;(other?.actorIds || []).forEach((actorId) => stillUsed.add(actorId))
  })
  ;(scene.actorIds || []).forEach((actorId) => {
    if (stillUsed.has(actorId)) return
    delete project.actors.actorsDict[actorId]
    Object.keys(project.variables.variablesDict).forEach((vid) => {
      if (project.variables.variablesDict[vid].currentEntityId === actorId) {
        delete project.variables.variablesDict[vid]
      }
    })
  })
  Object.keys(project.variables.variablesDict).forEach((vid) => {
    if (project.variables.variablesDict[vid].currentEntityId === sceneId) {
      delete project.variables.variablesDict[vid]
    }
  })
  delete project.broadcasts.broadcastsDict[sceneId]
  delete project.scenes.scenesDict[sceneId]
  const at = project.scenes.sortList.indexOf(sceneId)
  if (at >= 0) project.scenes.sortList.splice(at, 1)
  if (project.scenes.currentSceneId === sceneId) {
    project.scenes.currentSceneId =
      project.scenes.sortList[Math.min(at, project.scenes.sortList.length - 1)] ||
      project.scenes.sortList[0]
  }
  return project.scenes.currentSceneId
}

export function reorderScreens(project, fromIndex, toIndex) {
  const list = project.scenes.sortList
  if (fromIndex < 0 || fromIndex >= list.length) return false
  const target = Math.max(0, Math.min(list.length - 1, toIndex))
  if (fromIndex === target) return false
  const [id] = list.splice(fromIndex, 1)
  list.splice(target, 0, id)
  return true
}

export function renameScreen(project, sceneId, rawName) {
  const scene = project.scenes.scenesDict[sceneId]
  if (!scene) return { ok: false, error: '屏幕不存在' }
  const name = limitScreenName(rawName)
  if (!name) return { ok: false, error: '请输入屏幕名称' }
  const duplicated = project.scenes.sortList.some(
    (id) => id !== sceneId && project.scenes.scenesDict[id]?.screenName === name
  )
  if (duplicated) return { ok: false, error: '屏幕名称不能重复' }
  scene.screenName = name
  return { ok: true, name }
}

export function setCurrentScene(project, sceneId) {
  if (!project.scenes.scenesDict[sceneId]) return false
  project.scenes.currentSceneId = sceneId
  return true
}

/**
 * 新建变量 / 列表。entityId 为空表示全局，与 KittenN 的 currentEntityId 语义一致。
 */
export function createVariable(project, { name, type, entityId = '', style = 'default' }) {
  const dict = project.variables.variablesDict
  const isList = LIST_KINDS.includes(type)
  const id = uid(20)
  const normalizedStyle = isList ? 'default' : normalizeVariableStyle(style)
  const variable = {
    id,
    name,
    type,
    value: isList ? [] : 0,
    style: normalizedStyle,
    scale: 1,
    visible: true,
    position: {
      name,
      value: isList ? '' : '0',
      entityName: entityId ? getActor(project, entityId)?.name || '' : '',
      type,
      style: normalizedStyle,
    },
    isGlobal: !entityId,
    currentEntityId: entityId || undefined,
    createTime: Date.now(),
  }
  dict[id] = variable
  return variable
}

function parseInitialScalar(text) {
  const s = String(text ?? '').trim()
  if (s === '') return ''
  if (s === 'true') return true
  if (s === 'false') return false
  if (/^-?\d+(?:\.\d+)?$/.test(s)) {
    const num = Number(s)
    if (Number.isFinite(num)) return num
  }
  return s
}

export function isListVariable(variable) {
  return !!variable && LIST_KINDS.includes(variable.type)
}

/** 变量/列表初始值在管理面板中的文本表示。 */
export function formatVariableValue(variable) {
  const value = variable ? variable.value : ''
  if (isListVariable(variable)) {
    return Array.isArray(value) ? value.map((item) => String(item)).join(', ') : ''
  }
  if (value === undefined || value === null) return ''
  return String(value)
}

/** 解析管理面板中输入的初始值文本。列表支持 JSON 数组或逗号/换行分隔。 */
export function parseVariableInput(variable, text) {
  const raw = String(text ?? '')
  if (isListVariable(variable)) {
    const trimmed = raw.trim()
    if (!trimmed) return []
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) return parsed
      } catch (e) {
        /* 按普通文本分隔处理 */
      }
    }
    return raw
      .split(/[,，\n]/)
      .map((item) => item.trim())
      .filter((item) => item !== '')
      .map(parseInitialScalar)
  }
  return parseInitialScalar(raw)
}

export function setVariableValue(project, id, text) {
  const variable = project?.variables?.variablesDict?.[id]
  if (!variable) return false
  variable.value = parseVariableInput(variable, text)
  return true
}

export function renameVariable(project, id, rawName) {
  const variables = project?.variables?.variablesDict || {}
  const variable = variables[id]
  if (!variable) return { ok: false, error: '变量不存在' }
  const name = String(rawName ?? '').trim()
  if (!name) return { ok: false, error: '请输入名称' }
  const isList = isListVariable(variable)
  const duplicated = Object.values(variables).some(
    (other) =>
      other &&
      other.id !== id &&
      isListVariable(other) === isList &&
      (other.currentEntityId || '') === (variable.currentEntityId || '') &&
      other.name === name
  )
  if (duplicated) {
    return { ok: false, error: `当前作用域已存在同名${isList ? '列表' : '变量'}` }
  }
  variable.name = name
  if (variable.position) variable.position.name = name
  return { ok: true, name }
}

export function removeVariable(project, id) {
  const variables = project?.variables?.variablesDict
  if (!variables || !variables[id]) return false
  delete variables[id]
  return true
}

export function setVariableStyle(project, id, style) {
  const variable = project?.variables?.variablesDict?.[id]
  if (!variable) return false
  const normalized = isListVariable(variable) ? 'default' : normalizeVariableStyle(style)
  variable.style = normalized
  if (variable.position) variable.position.style = normalized
  return true
}

export function setVariableVisible(project, id, visible) {
  const variable = project?.variables?.variablesDict?.[id]
  if (!variable) return false
  variable.visible = !!visible
  return true
}

export function removeActor(project, actorId) {
  const scene = getScene(project)
  scene.actorIds = scene.actorIds.filter((id) => id !== actorId)
  delete project.actors.actorsDict[actorId]
  // 角色被删除后，它自己的变量/列表也一并移除，避免成为不可见残留。
  Object.keys(project.variables.variablesDict).forEach((id) => {
    if (project.variables.variablesDict[id].currentEntityId === actorId) {
      delete project.variables.variablesDict[id]
    }
  })
}
