import { getScene, LIST_KINDS, VARIABLE_KINDS } from './model'
import { uid } from './util'

/**
 * 全局上下文：让积木下拉框动态读取当前作品的变量/角色/广播等。
 */
const context = {
  project: null,
  target: null,
}

export function setBlockContext(project, target) {
  context.project = project
  if (target !== undefined) context.target = target
}

export function setCurrentTarget(target) {
  context.target = target
}

export function getBlockContext() {
  return context.project
}

export function getCurrentTarget() {
  return context.target
}

function project() {
  return context.project
}

/**
 * 当前工作区所属实体（角色 / 背景）的 id。
 * 函数工作区没有实体，只能使用全局变量，因此返回空字符串。
 */
function currentEntityId() {
  const target = context.target
  if (!target) return ''
  if (target.type === 'actor' || target.type === 'scene') return target.id || ''
  return ''
}

/** KittenN 以 currentEntityId 是否为空判定全局变量/列表，isGlobal 只是派生值。 */
function scopedVariables(types) {
  const p = project()
  if (!p) return []
  const entityId = currentEntityId()
  return Object.values(p.variables.variablesDict || {}).filter((v) => {
    if (!types.includes(v.type)) return false
    return !v.currentEntityId || (entityId && v.currentEntityId === entityId)
  })
}

export function variableOptions() {
  const list = scopedVariables(VARIABLE_KINDS).map((v) => [v.name, v.id])
  return list.length ? list : [['没有变量', '?']]
}

export function listOptions() {
  const list = scopedVariables(LIST_KINDS).map((v) => [v.name, v.id])
  return list.length ? list : [['没有列表', '?']]
}

export function broadcastOptions() {
  const p = project()
  if (!p) return [['消息1', 'Hi']]
  const scene = p.scenes.scenesDict[p.scenes.currentSceneId]
  const names = new Set()
  Object.values(p.broadcasts.broadcastsDict || {}).forEach((arr) => {
    ;(arr || []).forEach((n) => names.add(n))
  })
  if (scene && p.broadcasts.broadcastsDict[scene.id]) {
    ;(p.broadcasts.broadcastsDict[scene.id] || []).forEach((n) => names.add(n))
  }
  const list = [...names].map((n) => [n, n])
  return list.length ? list : [['Hi', 'Hi']]
}

/** 屏幕下拉框：显示屏幕名称，值是 KittenN 的 scene id。 */
export function screenOptions() {
  const p = project()
  if (!p) return [['屏幕', '']]
  const ids = (p.scenes.sortList || []).filter((id) => p.scenes.scenesDict[id])
  const list = ids.map((id) => [p.scenes.scenesDict[id].screenName || '屏幕', id])
  return list.length ? list : [['屏幕', p.scenes.currentSceneId || '']]
}

export function actorOptions(includeSelf = '--self', extra = []) {
  const p = project()
  const list = [[includeSelf === '--self' ? '自己' : '角色', includeSelf]]
  if (p) {
    const scene = getScene(p)
    ;(scene?.actorIds || []).forEach((id) => {
      const actor = p.actors.actorsDict[id]
      if (actor && id !== includeSelf) list.push([actor.name, id])
    })
  }
  return list.concat(extra)
}

export function styleOptions(extra = []) {
  const p = project()
  if (!p) return extra
  let ids = []
  const target = context.target
  if (target) {
    const data =
      target.type === 'actor'
        ? p.actors.actorsDict[target.id]
        : p.scenes.scenesDict[target.id]
    ids = (data && data.styles) || []
  }
  if (!ids.length) ids = Object.keys(p.styles.stylesDict || {})
  const list = ids
    .map((id) => p.styles.stylesDict[id])
    .filter(Boolean)
    .map((s) => [s.name || '造型', s.id])
  return list.concat(extra)
}

export function audioOptions() {
  const p = project()
  if (!p) return [['全部声音', 'all_audio']]
  const list = [['全部声音', 'all_audio']]
  Object.values(p.audios.audiosDict || {}).forEach((a) => {
    list.push([a.name || '声音', a.id])
  })
  return list
}

/** KittenN 的 get_play_audio 只列具体音频，不接受 all_audio。 */
export function playAudioOptions() {
  const p = project()
  const list = []
  if (p) {
    Object.values(p.audios.audiosDict || {}).forEach((a) => {
      list.push([a.name || '声音', a.id])
    })
  }
  return list.length ? list : [['没有声音', '']]
}

export function getProcedure(id) {
  const p = project()
  if (!p || !id) return null
  const dict = p.procedures.proceduresDict || {}
  return dict[id] || Object.values(dict).find((proc) => proc.name === id) || null
}

export function getProcedureByName(name) {
  return getProcedure(name)
}

/** 函数名在作品内唯一，和 KittenN 的命名规则保持一致。 */
export function uniqueProcedureName(name) {
  const p = project()
  const base = String(name || '函数').trim() || '函数'
  if (!p) return base
  const used = new Set(
    Object.values(p.procedures.proceduresDict || {}).map((proc) => proc.name)
  )
  if (!used.has(base)) return base
  let i = 2
  while (used.has(base + i)) i++
  return base + i
}

/** 函数下拉框：显示函数名，值是函数 id（KittenN 的 NAME 字段存的是 procId）。 */
export function procedureOptions() {
  const p = project()
  if (!p) return [['没有函数', '']]
  const seen = new Set()
  const list = []
  Object.values(p.procedures.proceduresDict || {}).forEach((proc) => {
    const id = proc.id
    if (!id || seen.has(id)) return
    seen.add(id)
    list.push([proc.name || id, id])
  })
  return list.length ? list : [['没有函数', '']]
}

/** 函数体内引用参数用的下拉框，取值是参数名。 */
export function paramOptions() {
  const p = project()
  if (!p) return [['没有参数', '']]
  const list = []
  Object.values(p.procedures.proceduresDict || {}).forEach((proc) => {
    ;(proc.params || []).forEach((param) => {
      if (!param.name) return
      list.push([`${proc.name} · ${param.name}`, param.name])
    })
  })
  return list.length ? list : [['没有参数', '']]
}

function normalizeParam(param) {
  const type = param.type && param.type !== 'any' ? param.type : 'String'
  const out = {
    id: param.id || null,
    name: param.name !== undefined ? String(param.name) : String(param.content ?? ''),
    type,
    default_value: '',
  }
  if (Array.isArray(param.options)) out.options = param.options.map(String)
  if (Array.isArray(param.imageOptions)) out.imageOptions = param.imageOptions
  return out
}

/**
 * 确保 proceduresDict 中存在某个函数。params 支持
 * [{id,name,type,default_value}] 或 [{id,content,type}] 两种写法。
 */
export function ensureProcedure(procId, params, type, displayName) {
  const p = project()
  if (!p || !procId) return null
  const dict = p.procedures.proceduresDict
  let proc = dict[procId]
  if (!proc) {
    proc = {
      id: procId,
      name: displayName || procId,
      type: type || 'NORMAL',
      params: [],
      nekoBlockJsonList: [],
      workspaceScrollXy: { x: 132, y: 88 },
      color: 'function',
      source: 'NORMAL',
    }
    dict[procId] = proc
  }
  if (displayName) proc.name = displayName
  if (type) proc.type = type
  if (!proc.type) proc.type = 'NORMAL'
  if (params) {
    proc.params = params.map(normalizeParam).map((param) => ({
      ...param,
      id: param.id || uid(20),
    }))
  }
  if (!proc.workspaceScrollXy) proc.workspaceScrollXy = { x: 132, y: 88 }
  return proc
}

export const EFFECT_OPTIONS = [
  ['颜色', '0'],
  ['透明', '1'],
  ['亮度', '2'],
  ['像素化', '3'],
  ['波纹', '4'],
  ['扭曲', '5'],
  ['黑白', '6'],
]

export const KEY_OPTIONS = [
  ['A', '65'],
  ['B', '66'],
  ['C', '67'],
  ['D', '68'],
  ['E', '69'],
  ['F', '70'],
  ['G', '71'],
  ['H', '72'],
  ['I', '73'],
  ['J', '74'],
  ['K', '75'],
  ['L', '76'],
  ['M', '77'],
  ['N', '78'],
  ['O', '79'],
  ['P', '80'],
  ['Q', '81'],
  ['R', '82'],
  ['S', '83'],
  ['T', '84'],
  ['U', '85'],
  ['V', '86'],
  ['W', '87'],
  ['X', '88'],
  ['Y', '89'],
  ['Z', '90'],
  ['0', '48'],
  ['1', '49'],
  ['2', '50'],
  ['3', '51'],
  ['4', '52'],
  ['5', '53'],
  ['6', '54'],
  ['7', '55'],
  ['8', '56'],
  ['9', '57'],
  ['↑', '38'],
  ['↓', '40'],
  ['→', '39'],
  ['←', '37'],
  ['空格键', '32'],
  ['回车键', '13'],
  ['任意键', 'any'],
]
