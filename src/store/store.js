import * as Blockly from 'blockly'
import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef, watch } from 'vue'

import {
  appendReturnBlock,
  createFunctionBlock,
  PARAM,
  renameProcedureParam,
  STABLE_PARAM,
  syncProcedures,
  updateProcedureDefinition,
} from '../kitten/blocks/procedures'
import { ensureProcedure, setBlockContext, setCurrentTarget } from '../kitten/context'
import {
  copyScene,
  createProject,
  createScene,
  getScene,
  getTargetData,
  normalizeProject,
  removeScene,
  renameScreen,
  reorderScreens,
  STAGE_SIZES,
} from '../kitten/model'
import { nekoToWorkspace, workspaceToNeko } from '../kitten/serialize'
import { uid } from '../kitten/util'

export const useStore = defineStore('main', () => {
  const project = ref(createProject())
  const workspaceSvg = shallowRef(null)
  const searchPlugin = shallowRef(null)

  const hasLayoutSider = ref(false)
  const searchVisible = ref(false)

  const currentTarget = ref({ type: 'actor', id: null })
  const selectedActorId = ref(null)
  const selectedSceneId = ref(null)
  const selectedProcedureId = ref(null)
  const procedureEditor = reactive({
    visible: false,
    mode: 'create',
    procId: null,
  })
  const stageVersion = ref(0)
  const toolkitVersion = ref(0)

  // AI 正在编辑某个对象时锁定人工编辑；bypass 只在 AI 调用工具期间开启
  const aiLock = reactive({
    active: false,
    type: '',
    id: '',
    label: '',
    bypass: false,
  })

  function isAiLocked() {
    return aiLock.active && !aiLock.bypass
  }

  function targetLockLabel(target = currentTarget.value) {
    if (!target) return '当前对象'
    if (target.type === 'actor') {
      const actor = project.value.actors.actorsDict[target.id]
      return `角色「${actor?.name || '角色'}」`
    }
    if (target.type === 'scene') {
      const scene = project.value.scenes.scenesDict[target.id]
      return `背景「${scene?.name || '背景'}」`
    }
    if (target.type === 'procedure') {
      const proc = project.value.procedures.proceduresDict[target.id]
      return `函数「${proc?.name || '函数'}」`
    }
    return '当前对象'
  }

  function lockAiTarget(target = currentTarget.value) {
    aiLock.active = true
    aiLock.type = target?.type || ''
    aiLock.id = target?.id || ''
    aiLock.label = `AI 正在编辑${targetLockLabel(target)}的积木，暂时无法手动编辑`
  }

  function unlockAiTarget() {
    aiLock.active = false
    aiLock.bypass = false
    aiLock.type = ''
    aiLock.id = ''
    aiLock.label = ''
  }

  const currentScene = computed(() => project.value.scenes.scenesDict[project.value.scenes.currentSceneId])

  const stageOrientation = computed(() =>
    project.value.stageSize.width > project.value.stageSize.height ? 'landscape' : 'portrait'
  )

  // 初始化默认选中的角色
  const firstScene = getScene(project.value)
  if (firstScene && firstScene.actorIds.length) {
    selectedActorId.value = firstScene.actorIds[0]
    currentTarget.value = { type: 'actor', id: firstScene.actorIds[0] }
  } else {
    selectedSceneId.value = project.value.scenes.currentSceneId
    currentTarget.value = { type: 'scene', id: project.value.scenes.currentSceneId }
  }
  setBlockContext(project.value, currentTarget.value)

  function targetData(target = currentTarget.value) {
    return getTargetData(project.value, target)
  }

  function touchStage() {
    stageVersion.value++
  }

  function touchToolkit() {
    toolkitVersion.value++
  }

  /** 切换舞台横竖屏，尺寸与 KittenN 保持一致。 */
  function setStageOrientation(orientation) {
    if (isAiLocked()) return
    const size = orientation === 'landscape' ? STAGE_SIZES.landscape : STAGE_SIZES.portrait
    const current = project.value.stageSize
    if (current.width === size.width && current.height === size.height) return
    project.value.stageSize = { ...size }
    touchStage()
  }

  function saveCurrentWorkspace() {
    if (!workspaceSvg.value) return
    const data = targetData()
    if (!data) return
    data.nekoBlockJsonList = workspaceToNeko(workspaceSvg.value)
    syncProcedures(project.value)
    data.workspaceScrollXy = {
      x: workspaceSvg.value.scrollX,
      y: workspaceSvg.value.scrollY,
    }
  }

  function loadWorkspace(target = currentTarget.value) {
    if (!workspaceSvg.value) return
    const data = targetData(target)
    if (!data) return
    setBlockContext(project.value, target)
    nekoToWorkspace(data.nekoBlockJsonList || [], workspaceSvg.value)
    const scroll = data.workspaceScrollXy
    if (scroll) {
      workspaceSvg.value.scrollX = scroll.x || 0
      workspaceSvg.value.scrollY = scroll.y || 0
    }
  }

  function selectActor(actorId) {
    if (isAiLocked()) return false
    saveCurrentWorkspace()
    const actor = project.value.actors.actorsDict[actorId]
    if (!actor) return
    selectedActorId.value = actorId
    selectedSceneId.value = null
    selectedProcedureId.value = null
    currentTarget.value = { type: 'actor', id: actorId }
    setCurrentTarget(currentTarget.value)
    loadWorkspace()
    touchStage()
    return true
  }

  function selectScene(sceneId) {
    if (isAiLocked()) return false
    if (!project.value.scenes.scenesDict[sceneId]) return false
    saveCurrentWorkspace()
    selectedSceneId.value = sceneId
    selectedActorId.value = null
    selectedProcedureId.value = null
    project.value.scenes.currentSceneId = sceneId
    currentTarget.value = { type: 'scene', id: sceneId }
    setCurrentTarget(currentTarget.value)
    loadWorkspace()
    touchStage()
    return true
  }

  /* ------------------------------ 屏幕管理 ------------------------------ */

  /** 新建屏幕（KittenN 中每个屏幕就是一个 scene）。 */
  function addScreen() {
    if (isAiLocked()) return null
    saveCurrentWorkspace()
    const scene = createScene(project.value, '屏幕')
    selectScene(scene.id)
    touchToolkit()
    return scene
  }

  function duplicateScreen(sceneId = project.value.scenes.currentSceneId) {
    if (isAiLocked()) return null
    saveCurrentWorkspace()
    const scene = copyScene(project.value, sceneId)
    if (!scene) return null
    selectScene(scene.id)
    touchToolkit()
    return scene
  }

  function deleteScreen(sceneId = project.value.scenes.currentSceneId) {
    if (isAiLocked()) return false
    saveCurrentWorkspace()
    const wasCurrent = project.value.scenes.currentSceneId === sceneId
    const target = currentTarget.value
    const affectsTarget =
      (target.type === 'scene' && target.id === sceneId) ||
      (target.type === 'actor' &&
        project.value.scenes.scenesDict[sceneId]?.actorIds?.includes(target.id))
    const nextSceneId = removeScene(project.value, sceneId)
    if (!nextSceneId) return false
    if (wasCurrent || affectsTarget) {
      selectScene(project.value.scenes.currentSceneId)
    } else {
      if (workspaceSvg.value) loadWorkspace()
      touchStage()
      touchToolkit()
    }
    return true
  }

  function moveScreen(fromIndex, toIndex) {
    if (isAiLocked()) return false
    const ok = reorderScreens(project.value, fromIndex, toIndex)
    if (ok) {
      saveCurrentWorkspace()
      if (workspaceSvg.value) loadWorkspace()
      touchStage()
      touchToolkit()
    }
    return ok
  }

  function renameCurrentScreen(sceneId, name) {
    if (isAiLocked()) return { ok: false, error: 'AI 正在编辑' }
    const result = renameScreen(project.value, sceneId, name)
    if (!result.ok) return result
    if (workspaceSvg.value) {
      saveCurrentWorkspace()
      loadWorkspace()
    }
    touchStage()
    touchToolkit()
    return result
  }

  function selectProcedure(procId) {
    if (isAiLocked()) return false
    if (!project.value.procedures.proceduresDict[procId]) return false
    saveCurrentWorkspace()
    selectedProcedureId.value = procId
    selectedActorId.value = null
    selectedSceneId.value = null
    currentTarget.value = { type: 'procedure', id: procId }
    setCurrentTarget(currentTarget.value)
    loadWorkspace()
    touchStage()
    return true
  }

  function openCreateProcedureEditor() {
    procedureEditor.mode = 'create'
    procedureEditor.procId = null
    procedureEditor.visible = true
  }

  function openEditProcedureEditor(procId) {
    const id = procId || selectedProcedureId.value
    if (!id || !project.value.procedures.proceduresDict[id]) return
    procedureEditor.mode = 'edit'
    procedureEditor.procId = id
    procedureEditor.visible = true
  }

  function closeProcedureEditor() {
    procedureEditor.visible = false
  }

  /** 新建函数：创建 proceduresDict 条目、切到函数工作区并放上定义积木。 */
  function createProcedure(config, legacyParamNames) {
    if (isAiLocked()) return null
    saveCurrentWorkspace()
    let rawName = '函数1'
    let type = 'NORMAL'
    let rawParams = []
    if (typeof config === 'string' || config === undefined) {
      rawName = config || '函数1'
      rawParams = (legacyParamNames || []).map((paramName) => ({
        name: paramName,
        type: 'String',
      }))
    } else if (config && typeof config === 'object') {
      if (config.name) rawName = config.name
      if (config.type) type = config.type
      if (Array.isArray(config.params)) rawParams = config.params
    }
    type = type === 'ROUND' || type === 'HEXAGONAL' ? type : 'NORMAL'
    // KittenN 没有函数名；最开始位置的说明文本同时作为列表/下拉里的显示文字
    const displayName = String(rawName || '').trim() || '文本'
    const procId = uid(20)
    const normalized = rawParams
      .filter(Boolean)
      .map((param) =>
        typeof param === 'string'
          ? { name: param, type: 'String' }
          : { ...param, type: param.type || 'String' }
      )
    // KittenN 参数数组第 0 项固定是 Label（函数名展示），真正参数从第 1 项开始
    const labelIndex = normalized.findIndex((param) => param.type === 'Label')
    let ordered
    if (labelIndex >= 0) {
      const firstLabel = normalized[labelIndex]
      ordered = [
        { ...firstLabel, id: 'label', name: displayName, type: 'Label', default_value: '' },
        ...normalized.filter((_, index) => index !== labelIndex),
      ]
    } else {
      ordered = [
        { id: 'label', name: displayName, type: 'Label', default_value: '' },
        ...normalized,
      ]
    }
    const params = ordered.map((param, index) => {
      const out = {
        id: index === 0 ? 'label' : param.id || uid(20),
        name: String(param.name ?? ''),
        type: param.type || 'String',
        default_value:
          param.default_value !== undefined && param.default_value !== null
            ? String(param.default_value)
            : '',
      }
      if (Array.isArray(param.options)) out.options = param.options.map(String)
      if (Array.isArray(param.imageOptions)) out.imageOptions = param.imageOptions
      return out
    })
    const proc = ensureProcedure(procId, params, type, displayName)
    if (!proc) return null
    selectedProcedureId.value = procId
    selectedActorId.value = null
    selectedSceneId.value = null
    currentTarget.value = { type: 'procedure', id: procId }
    setCurrentTarget(currentTarget.value)
    loadWorkspace()
    if (workspaceSvg.value) {
      createFunctionBlock(workspaceSvg.value, displayName, params, procId, type)
      const defBlock = workspaceSvg.value.getBlockById(procId)
      appendReturnBlock(workspaceSvg.value, defBlock, type)
    }
    saveCurrentWorkspace()
    touchStage()
    touchToolkit()
    refreshFlyout()
    return proc
  }

  /** 弹窗编辑函数：更新函数类型、参数与定义块，并刷新当前工作区。 */
  function updateProcedure(procId, config) {
    if (isAiLocked()) return null
    const id = procId || selectedProcedureId.value
    if (!id) return null
    saveCurrentWorkspace()
    const proc = updateProcedureDefinition(project.value, id, config)
    if (!proc) return null
    syncProcedures(project.value)
    if (
      currentTarget.value.type === 'procedure' &&
      currentTarget.value.id === id &&
      workspaceSvg.value
    ) {
      loadWorkspace()
    }
    touchStage()
    touchToolkit()
    refreshFlyout()
    return proc
  }

  function refreshFlyout() {
    const workspace = workspaceSvg.value
    if (!workspace) return
    try {
      const toolbox = workspace.getToolbox()
      if (!toolbox) return
      const selected = toolbox.getSelectedItem()
      if (selected) {
        toolbox.setSelectedItem(null)
        toolbox.setSelectedItem(selected)
      }
    } catch (e) {
      /* ignore */
    }
  }

  function selectTarget(target) {
    if (isAiLocked()) return false
    if (target.type === 'actor') selectActor(target.id)
    else if (target.type === 'procedure') selectProcedure(target.id)
    else selectScene(target.id)
  }

  /** 删除函数：移除 proceduresDict 条目并切回角色/背景工作区。 */
  function deleteProcedure(procId) {
    if (isAiLocked()) return false
    const dict = project.value.procedures.proceduresDict
    if (!dict[procId]) return false
    const isCurrent = currentTarget.value.type === 'procedure' && currentTarget.value.id === procId
    delete dict[procId]
    if (isCurrent) {
      selectedProcedureId.value = null
      const scene = currentScene.value
      const actorId = scene && scene.actorIds[0]
      if (actorId) selectActor(actorId)
      else if (scene) selectScene(scene.id)
    }
    touchStage()
    touchToolkit()
  }

  /** 函数被删除（例如删掉定义块）后，退回角色/背景工作区。 */
  function ensureCurrentProcedure() {
    const target = currentTarget.value
    if (target.type !== 'procedure') return
    if (project.value.procedures.proceduresDict[target.id]) return
    selectedProcedureId.value = null
    setTimeout(() => {
      if (currentTarget.value.type !== 'procedure') return
      const scene = currentScene.value
      const actorId = scene && scene.actorIds[0]
      if (actorId) selectActor(actorId)
      else if (scene) selectScene(scene.id)
    }, 0)
  }

  /** 函数/参数改名后，同步函数体引用与其它工作区里的调用块。 */
  function handleRenamedBlock(event) {
    if (!workspaceSvg.value) return
    const target = currentTarget.value
    if (target.type !== 'procedure') return
    const proc = project.value.procedures.proceduresDict[target.id]
    if (!proc) return
    const block = workspaceSvg.value.getBlockById(event.blockId)
    if (!block) return
    const oldValue = event.oldValue === undefined ? '' : String(event.oldValue)
    const newValue = event.newValue === undefined ? '' : String(event.newValue)
    if (oldValue === newValue) return

    if (block.type === STABLE_PARAM && event.name === 'param_name') {
      const def = block.getParent()
      if (!def) return
      let index = -1
      def.inputList.forEach((input) => {
        if (
          input.name &&
          input.name.indexOf('PARAMS') === 0 &&
          input.connection &&
          input.connection.targetBlock() === block
        ) {
          index = Number(input.name.slice(6))
        }
      })
      if (index < 0) return
      renameProcedureParam(project.value, proc, index, oldValue, newValue)
      Blockly.Events.disable()
      try {
        workspaceSvg.value.getAllBlocks(false).forEach((item) => {
          if (item.type === PARAM && item.getFieldValue('param_name') === oldValue) {
            item.setFieldValue(newValue, 'param_name')
          }
        })
      } finally {
        Blockly.Events.enable()
      }
    }
  }

  function replaceProject(next, { keepWorkspace = false } = {}) {
    if (isAiLocked()) return false
    project.value = normalizeProject(next)
    setBlockContext(project.value)
    selectedProcedureId.value = null
    const scene = getScene(project.value)
    if (scene && scene.actorIds.length) {
      selectedActorId.value = scene.actorIds[0]
      selectedSceneId.value = null
      currentTarget.value = { type: 'actor', id: scene.actorIds[0] }
    } else {
      selectedActorId.value = null
      selectedSceneId.value = scene ? scene.id : null
      currentTarget.value = { type: 'scene', id: scene ? scene.id : null }
    }
    setBlockContext(project.value, currentTarget.value)
    if (!keepWorkspace) loadWorkspace()
    touchStage()
    touchToolkit()
  }

  function resetProject(name) {
    if (isAiLocked()) return false
    replaceProject(createProject(name))
  }

  function refreshTargets() {
    touchStage()
    touchToolkit()
  }

  // 让作品数据始终跟工作区同步（保存/导出时无需额外操作）
  watch(workspaceSvg, (ws) => {
    if (!ws) return
    ws.addChangeListener((event) => {
      if (event.isUiEvent) return
      if (event.type === 'create' || event.type === 'delete' || event.type === 'change' || event.type === 'move') {
        saveCurrentWorkspace()
        toolkitVersion.value++
        if (event.type === 'delete') {
          ensureCurrentProcedure()
        } else if (event.type === 'change' && event.element === 'field') {
          if (event.name === 'param_name' || event.name === 'NAME') handleRenamedBlock(event)
        }
      }
    })
  })

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => {
      try {
        saveCurrentWorkspace()
      } catch (e) {
        /* ignore */
      }
    })
  }

  return {
    project,
    workspaceSvg,
    searchPlugin,
    hasLayoutSider,
    searchVisible,
    currentTarget,
    selectedActorId,
    selectedSceneId,
    selectedProcedureId,
    procedureEditor,
    stageVersion,
    toolkitVersion,
    aiLock,
    lockAiTarget,
    unlockAiTarget,
    currentScene,
    stageOrientation,
    targetData,
    saveCurrentWorkspace,
    loadWorkspace,
    selectActor,
    selectScene,
    selectProcedure,
    addScreen,
    duplicateScreen,
    deleteScreen,
    moveScreen,
    renameCurrentScreen,
    selectTarget,
    openCreateProcedureEditor,
    openEditProcedureEditor,
    closeProcedureEditor,
    createProcedure,
    updateProcedure,
    refreshFlyout,
    deleteProcedure,
    replaceProject,
    resetProject,
    refreshTargets,
    touchStage,
    touchToolkit,
    setStageOrientation,
  }
})
