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

const DEFAULT_BACKDROP = 'https://creation.codemao.cn/396/8bc3a5b92e934d7287e63f1684b61de6.jpg'
const DEFAULT_COSTUMES = [
  'https://creation.codemao.cn/396/c364f36a8dcf42d1a6acbe26c7eb6aaa.png',
  'https://creation.codemao.cn/396/caf8f973dbe240babece35637dcafee8.png',
  'https://creation.codemao.cn/396/6e4d95aecf7441e6a9885cba405baeaf.png',
]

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

  if (!project.scenes.currentSceneId || !project.scenes.scenesDict[project.scenes.currentSceneId]) {
    project.scenes.currentSceneId = project.scenes.sortList[0] || Object.keys(project.scenes.scenesDict)[0]
  }
  Object.values(project.scenes.scenesDict).forEach((scene) => {
    scene.actorIds = scene.actorIds || []
    scene.nekoBlockJsonList = scene.nekoBlockJsonList || []
    scene.comments = scene.comments || {}
    scene.workspaceScrollXy = scene.workspaceScrollXy || { x: 0, y: 30 }
  })
  Object.values(project.actors.actorsDict).forEach((actor) => {
    actor.nekoBlockJsonList = actor.nekoBlockJsonList || []
    actor.comments = actor.comments || {}
    actor.position = actor.position || { x: 0, y: 0 }
    actor.scale = typeof actor.scale === 'number' ? actor.scale : 100
    actor.rotation = typeof actor.rotation === 'number' ? actor.rotation : 0
    actor.visible = actor.visible !== false
    actor.workspaceScrollXy = actor.workspaceScrollXy || { x: 100, y: 30 }
  })
  Object.values(project.procedures.proceduresDict).forEach((proc) => {
    proc.id = proc.id || ''
    proc.name = proc.name || proc.id
    proc.type = proc.type || 'NORMAL'
    proc.params = Array.isArray(proc.params) ? proc.params : []
    proc.params = proc.params.map((param, index) => ({
      id: param.id || `param_${index}`,
      name:
        param.name !== undefined
          ? param.name
          : param.param_name !== undefined
            ? param.param_name
            : param.content || '',
      type: param.type || 'String',
      default_value:
        param.default_value !== undefined
          ? String(param.default_value)
          : param.defaultValue !== undefined
            ? String(param.defaultValue)
            : '',
    }))
    proc.nekoBlockJsonList = proc.nekoBlockJsonList || []
    proc.comments = proc.comments || {}
    proc.workspaceScrollXy = proc.workspaceScrollXy || { x: 132, y: 88 }
    if (!proc.source) proc.source = 'NORMAL'
  })
  normalizeProcedureBlocks(project)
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
  proc.params = proc.params.map((param, index) => ({
    id: param.id || `param_${index}`,
    name: String(param.name ?? ''),
    type: normalizeParamType(param.type),
    default_value:
      param.default_value !== undefined && param.default_value !== null
        ? String(param.default_value)
        : '',
  }))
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
    if (!proc.name || proc.name === proc.id) {
      const label = proc.params.find((param) => param.type === 'Label' && param.name)
      if (label) proc.name = label.name
    }
    proc.name = proc.name || proc.id
    if (def) normalizeDefNode(proc, def, addedLabel)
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

export function createActor(project, name = '角色') {
  const scene = getScene(project)
  const style = makeStyle(DEFAULT_COSTUMES[0], '造型1')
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

export function createScene(project, name = '场景') {
  const backdrop = makeStyle(DEFAULT_BACKDROP, '背景', { centerPoint: { x: 0, y: 0 } })
  project.styles.stylesDict[backdrop.id] = backdrop
  const scene = {
    styles: [backdrop.id],
    actorIds: [],
    id: uuid(),
    visible: true,
    currentStyleId: backdrop.id,
    nekoBlockJsonList: [],
    name,
    screenName: name,
    workspaceScrollXy: { x: 0, y: 30 },
    editable: true,
    comments: {},
  }
  project.scenes.scenesDict[scene.id] = scene
  project.scenes.sortList.push(scene.id)
  return scene
}

/**
 * 新建变量 / 列表。entityId 为空表示全局，与 KittenN 的 currentEntityId 语义一致。
 */
export function createVariable(project, { name, type, entityId = '' }) {
  const dict = project.variables.variablesDict
  const isList = LIST_KINDS.includes(type)
  const id = uid(20)
  const variable = {
    id,
    name,
    type,
    value: isList ? [] : 0,
    style: 'pure',
    scale: 1,
    visible: true,
    position: {
      name,
      value: isList ? '' : '0',
      entityName: entityId ? getActor(project, entityId)?.name || '' : '',
      type,
      style: 'pure',
    },
    isGlobal: !entityId,
    currentEntityId: entityId || undefined,
    createTime: Date.now(),
  }
  dict[id] = variable
  return variable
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
