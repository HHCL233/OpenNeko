<template>
  <div class="blocklyDiv" ref="blocklyDiv"></div>
  <a-modal
    v-model:visible="variableDialog.visible"
    :title="variableDialog.title"
    width="auto"
    @ok="confirmVariableDialog"
  >
    <div class="kn-variable-dialog">
      <a-input v-model="variableDialog.name" placeholder="请输入名称" :max-length="40" />
      <a-radio-group v-if="variableDialog.mode === 'create'" v-model="variableDialog.scope" type="button">
        <a-radio value="global">全局</a-radio>
        <a-radio v-if="variableDialog.allowLocal" value="actor">
          {{ variableDialog.scopeLabel }}
        </a-radio>
      </a-radio-group>
      <div v-else class="kn-variable-scope-readonly">作用域：{{ variableDialog.scopeLabel }}</div>
      <div v-if="variableDialog.kind !== 'list'" class="kn-variable-style-row">
        <span class="kn-variable-style-label">样式</span>
        <a-radio-group v-model="variableDialog.style" type="button" size="small">
          <a-radio v-for="item in VARIABLE_STYLES" :key="item.value" :value="item.value">
            {{ item.label }}
          </a-radio>
        </a-radio-group>
      </div>
    </div>
  </a-modal>
  <a-modal
    v-model:visible="initialValueDialog.visible"
    :title="initialValueDialog.title"
    width="460px"
    @ok="confirmInitialValueDialog"
  >
    <div class="kn-variable-initial">
      <a-textarea
        v-if="initialValueDialog.kind === 'list'"
        v-model="initialValueDialog.value"
        :auto-size="{ minRows: 2, maxRows: 6 }"
        placeholder="用逗号或换行分隔，也可输入 JSON 数组"
      />
      <a-input v-else v-model="initialValueDialog.value" placeholder="初始值" allow-clear />
    </div>
  </a-modal>
  <Teleport v-if="flyoutToolHost" :to="flyoutToolHost">
    <div v-if="flyoutTools.length" class="kn-flyout-tool-layer">
      <template v-for="item in flyoutTools" :key="item.id">
        <div
          role="button"
          class="kn-flyout-tool-btn"
          :style="{ left: item.eyeLeft + 'px', top: item.top + 'px' }"
          :title="item.visible === false ? '显示' : '隐藏'"
          @pointerdown.prevent.stop
          @mousedown.prevent.stop
          @click.stop="handleToggleVariableVisible(item)"
        >
          <icon-eye v-if="item.visible !== false" />
          <icon-eye-invisible v-else />
        </div>
        <div
          role="button"
          class="kn-flyout-tool-btn"
          :style="{ left: item.moreLeft + 'px', top: item.top + 'px' }"
          title="更多"
          @pointerdown.prevent.stop
          @mousedown.prevent.stop
          @click.stop="handleToggleFlyoutMenu(item)"
        >
          <icon-more />
        </div>
      </template>
    </div>
    <div
      v-if="flyoutMenu"
      class="kn-flyout-menu"
      :style="{ left: flyoutMenu.left + 'px', top: flyoutMenu.top + 'px' }"
      @pointerdown.prevent.stop
      @mousedown.prevent.stop
    >
      <div role="button" class="kn-flyout-menu-item" @click.stop="handleMenuEdit">
        <icon-edit />
        <span>编辑{{ flyoutMenu.kind === 'list' ? '列表' : '变量' }}</span>
      </div>
      <div role="button" class="kn-flyout-menu-item" @click.stop="handleMenuInitial">
        <icon-close />
        <span>设置初始值: {{ flyoutMenu.initial }}</span>
      </div>
      <div
        role="button"
        class="kn-flyout-menu-item is-danger"
        @click.stop="handleMenuDelete"
      >
        <icon-delete />
        <span>删除{{ flyoutMenu.kind === 'list' ? '列表' : '变量' }}</span>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import '@blockly/block-plus-minus'

import { Message } from '@arco-design/web-vue'
import {
  IconClose,
  IconDelete,
  IconEdit,
  IconEye,
  IconEyeInvisible,
  IconMore,
} from '@arco-design/web-vue/es/icon'
import { WorkspaceSearch } from '@blockly/plugin-workspace-search'
import * as Blockly from 'blockly'
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

import toolboxConfig from '../assets/toolbox.json'
import { installBlocks } from '../kitten/blocks'
import { buildCallBlockXml, DEF_TYPE, RETURN_TYPE } from '../kitten/blocks/procedures'
import { listOptions, variableOptions } from '../kitten/context'
import {
  createVariable,
  formatVariableValue,
  LIST_KINDS,
  removeVariable,
  renameVariable,
  setVariableStyle,
  setVariableValue,
  setVariableVisible,
  VARIABLE_STYLES,
  VARIABLE_TYPES,
} from '../kitten/model'
import * as zh from '../msg/zh.json'
import { useStore } from '../store/store'
import { CodemaoDragger } from '../theme/codemao.dragging.js'

Blockly.setLocale(zh)

Blockly.Scrollbar.scrollbarThickness = 15
Blockly.FlyoutButton.BORDER_RADIUS = 4
Blockly.FlyoutButton.TEXT_MARGIN_X = 10
Blockly.FlyoutButton.TEXT_MARGIN_Y = 10

installBlocks()

const blocklyDiv = ref()
const store = useStore()

function escapeXmlText(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function buildToolbox() {
  const target = store.currentTarget
  const proc =
    target && target.type === 'procedure'
      ? store.project.procedures.proceduresDict[target.id]
      : null
  const isOutputProc = !!proc && (proc.type === 'ROUND' || proc.type === 'HEXAGONAL')
  const procedureList = Object.values(store.project.procedures.proceduresDict || {})
  return {
    ...toolboxConfig,
    contents: toolboxConfig.contents.map((category) => {
      if (category.name === '函数') {
        const entries = [{ kind: 'button', text: '新建函数', callbackKey: 'CREATE_FUNCTION' }]
        if (procedureList.length) {
          entries.push({ kind: 'sep', gap: '24' })
          procedureList.forEach((item) => {
            const blockxml = buildCallBlockXml(item)
            if (blockxml) entries.push({ kind: 'block', blockxml })
          })
        }
        if (isOutputProc) {
          entries.push({ kind: 'sep', gap: '24' })
          entries.push({ kind: 'block', type: RETURN_TYPE })
        }
        return { ...category, contents: entries }
      }
      if (category.name === '变量' || category.name === '列表') {
        const isList = category.name === '列表'
        const scoped = (isList ? listOptions() : variableOptions()).filter(
          ([, id]) => id && id !== '?'
        )
        const entries = [...(category.contents || [])]
        if (scoped.length) {
          entries.push({ kind: 'sep', gap: '24' })
          scoped.forEach(([, id]) => {
            const blockType = isList ? 'list_get' : 'variables_get'
            const fieldName = isList ? 'list' : 'variable'
            entries.push({
              kind: 'block',
              blockxml: `<block type="${blockType}"><field name="${fieldName}">${escapeXmlText(
                id
              )}</field></block>`,
            })
          })
        }
        return { ...category, contents: entries }
      }
      if (!category.contents) return { ...category }
      return { ...category, contents: [...category.contents] }
    }),
  }
}

const options = {
  plugins: {
    [Blockly.registry.Type.BLOCK_DRAGGER]: CodemaoDragger,
  },
  toolbox: buildToolbox(),
  media: '/media',
  trashcan: false,
  zoom: {
    controls: true,
    wheel: true,
    startScale: 0.85,
    maxScale: 1.4,
    minScale: 0.4,
  },
  move: {
    scrollbars: true,
    drag: true,
    wheel: true,
  },
  theme: 'codemao',
  renderer: 'codemao',
  grid: {
    spacing: 24,
    length: 1,
    colour: '#e6e8ef',
    snap: false,
  },
}

let resizeTimer = null

// 新建 / 编辑变量、列表的弹窗：名称 + 作用域（仅新建）+ 样式
const variableDialog = reactive({
  visible: false,
  title: '新建变量',
  name: '',
  scope: 'global',
  scopeLabel: '当前角色',
  allowLocal: true,
  kind: 'variable',
  entityId: '',
  mode: 'create',
  editId: '',
  style: 'default',
})

const initialValueDialog = reactive({
  visible: false,
  id: '',
  kind: 'variable',
  title: '设置初始值',
  value: '',
})

function refreshFlyout() {
  const workspace = store.workspaceSvg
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

function openVariableDialog(kind) {
  const target = store.currentTarget
  const project = store.project
  let entityId = ''
  if (target.type === 'actor') entityId = target.id || ''
  else if (target.type === 'scene') entityId = target.id || ''
  const actor =
    target.type === 'actor' ? project.actors.actorsDict[target.id] : null
  const scene =
    target.type === 'scene' ? project.scenes.scenesDict[target.id] : null

  variableDialog.kind = kind
  variableDialog.title = kind === 'list' ? '新建列表' : '新建变量'
  variableDialog.name = kind === 'list' ? '列表1' : '变量1'
  variableDialog.scope = 'global'
  variableDialog.entityId = entityId
  variableDialog.allowLocal = Boolean(entityId)
  variableDialog.mode = 'create'
  variableDialog.editId = ''
  variableDialog.style = 'default'
  variableDialog.scopeLabel = actor
    ? `当前角色（${actor.name}）`
    : scene
      ? `当前背景（${scene.name}）`
      : '当前角色'
  variableDialog.visible = true
}

function openEditVariable(variable) {
  const isList = LIST_KINDS.includes(variable.type)
  variableDialog.kind = isList ? 'list' : 'variable'
  variableDialog.title = isList ? '编辑列表' : '编辑变量'
  variableDialog.name = variable.name
  variableDialog.mode = 'edit'
  variableDialog.editId = variable.id
  variableDialog.style = isList ? 'default' : variable.style || 'default'
  variableDialog.scopeLabel = variableScopeLabel(variable)
  variableDialog.visible = true
}

function confirmVariableDialog() {
  const name = String(variableDialog.name || '').trim()
  const { kind, entityId, scope, mode, editId, style } = variableDialog
  if (!name) {
    Message.warning('请输入名称')
    return
  }
  if (mode === 'edit') {
    store.saveCurrentWorkspace()
    const result = renameVariable(store.project, editId, name)
    if (!result.ok) {
      Message.warning(result.error)
      return
    }
    if (kind !== 'list') setVariableStyle(store.project, editId, style)
    variableDialog.visible = false
    refreshAfterVariableChange()
    return
  }
  variableDialog.visible = false
  const isGlobal = scope === 'global' || !entityId
  const type =
    kind === 'list'
      ? isGlobal
        ? VARIABLE_TYPES.LIST
        : VARIABLE_TYPES.LOCAL_LIST
      : isGlobal
        ? VARIABLE_TYPES.VARIABLE
        : VARIABLE_TYPES.LOCAL_VARIABLE
  createVariable(store.project, {
    name,
    type,
    entityId: isGlobal ? '' : entityId,
    style,
  })
  store.touchToolkit()
  refreshFlyout()
  scheduleFlyoutToolsUpdate()
}

function variableScopeLabel(variable) {
  const project = store.project
  if (!variable.currentEntityId) return '全局'
  const actor = project.actors.actorsDict[variable.currentEntityId]
  if (actor) return `角色·${actor.name}`
  const scene = project.scenes.scenesDict[variable.currentEntityId]
  if (scene) return `背景·${scene.name || '背景'}`
  return '局部'
}

function refreshAfterVariableChange() {
  store.touchToolkit()
  if (store.workspaceSvg) store.loadWorkspace()
  refreshFlyout()
  scheduleFlyoutToolsUpdate()
}

function openInitialValueDialog(variable) {
  const isList = LIST_KINDS.includes(variable.type)
  initialValueDialog.id = variable.id
  initialValueDialog.kind = isList ? 'list' : 'variable'
  initialValueDialog.title = `设置${isList ? '列表' : '变量'}初始值`
  initialValueDialog.value = formatVariableValue(variable)
  initialValueDialog.visible = true
}

function confirmInitialValueDialog() {
  setVariableValue(store.project, initialValueDialog.id, initialValueDialog.value)
  initialValueDialog.visible = false
  store.touchToolkit()
  refreshFlyout()
  scheduleFlyoutToolsUpdate()
}

/* ------------------------------ 积木盒内变量/列表操作 ------------------------------ */
const flyoutTools = ref([])
const flyoutMenu = ref(null)
const flyoutToolHost = ref(null)
let flyoutHostInfo = null
let flyoutBounds = { width: 320, height: 700 }
let flyoutObserver = null
let flyoutFrame = 0

function closeFlyoutMenu() {
  flyoutMenu.value = null
}

function setupFlyoutHost() {
  const flyoutEl = document.querySelector('.blocklyDiv svg.blocklyFlyout')
  if (!flyoutEl) return
  let host = flyoutEl.querySelector('.kn-flyout-tool-host')
  if (!host) {
    host = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject')
    host.setAttribute('class', 'kn-flyout-tool-host')
    host.setAttribute('x', '0')
    host.setAttribute('y', '0')
    const inner = document.createElement('div')
    inner.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml')
    inner.className = 'kn-flyout-tool-host-inner'
    host.appendChild(inner)
    flyoutEl.appendChild(host)
    flyoutHostInfo = { flyoutEl, host, inner }
  } else {
    const inner = host.querySelector('.kn-flyout-tool-host-inner')
    flyoutHostInfo = { flyoutEl, host, inner }
  }
  flyoutToolHost.value = flyoutHostInfo.inner
}

function scheduleFlyoutToolsUpdate() {
  if (flyoutFrame) return
  flyoutFrame = requestAnimationFrame(() => {
    flyoutFrame = 0
    updateFlyoutTools()
  })
}

function menuCoords(item) {
  const width = 180
  const left = Math.max(4, Math.min(item.moreLeft + 22, flyoutBounds.width - width - 4))
  const top = Math.max(4, Math.min(item.top + 24, flyoutBounds.height - 130))
  return { left, top }
}

function updateFlyoutTools() {
  const workspace = store.workspaceSvg
  if (!workspace) {
    flyoutTools.value = []
    closeFlyoutMenu()
    return
  }
  const flyout = workspace.getFlyout ? workspace.getFlyout() : null
  const flyoutWs = flyout && flyout.getWorkspace ? flyout.getWorkspace() : null
  const flyoutEl = document.querySelector('.blocklyDiv svg.blocklyFlyout')
  if (!flyoutWs || !flyoutEl) {
    flyoutTools.value = []
    closeFlyoutMenu()
    return
  }
  const flyoutVisible =
    typeof flyout.isVisible === 'function'
      ? flyout.isVisible()
      : flyoutEl.style.display !== 'none' &&
        !flyoutEl.classList.contains('blocklyFlyoutHidden')
  if (!flyoutVisible || flyoutEl.style.display === 'none') {
    flyoutTools.value = []
    closeFlyoutMenu()
    return
  }
  if (!flyoutHostInfo || flyoutHostInfo.flyoutEl !== flyoutEl) setupFlyoutHost()
  const flyoutRect = flyoutEl.getBoundingClientRect()
  if (flyoutRect.width <= 0 || flyoutRect.height <= 0) {
    flyoutTools.value = []
    closeFlyoutMenu()
    return
  }
  flyoutBounds = { width: flyoutRect.width, height: flyoutRect.height }
  if (flyoutHostInfo) {
    flyoutHostInfo.host.setAttribute('width', String(Math.round(flyoutRect.width)))
    flyoutHostInfo.host.setAttribute('height', String(Math.round(flyoutRect.height)))
  }
  const tools = []
  const seen = new Set()
  const blocks = flyoutWs.getTopBlocks(false)
  blocks.forEach((block) => {
    if (!block || (block.type !== 'variables_get' && block.type !== 'list_get')) return
    const isList = block.type === 'list_get'
    let id = ''
    try {
      id = block.getFieldValue(isList ? 'list' : 'variable')
    } catch (e) {
      id = ''
    }
    if (!id || id === '?' || seen.has(id)) return
    const variable = store.project.variables.variablesDict[id]
    if (!variable) return
    if (LIST_KINDS.includes(variable.type) !== isList) return
    const root = block.getSvgRoot ? block.getSvgRoot() : block.svgGroup_
    if (!root) return
    const rect = root.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    if (rect.bottom < flyoutRect.top || rect.top > flyoutRect.bottom) return
    seen.add(id)
    const rawTop = rect.top - flyoutRect.top + (rect.height - 20) / 2
    const top = Math.round(Math.max(0, Math.min(flyoutRect.height - 20, rawTop)))
    const moreLeft = Math.round(flyoutRect.width - 28)
    const eyeLeft = moreLeft - 22
    tools.push({
      id,
      kind: isList ? 'list' : 'variable',
      top,
      eyeLeft,
      moreLeft,
      visible: variable.visible !== false,
    })
  })
  if (JSON.stringify(tools) !== JSON.stringify(flyoutTools.value)) {
    flyoutTools.value = tools
  }
  if (flyoutMenu.value) {
    const current = tools.find((item) => item.id === flyoutMenu.value.id)
    if (!current) {
      closeFlyoutMenu()
    } else {
      const coords = menuCoords(current)
      flyoutMenu.value = { ...flyoutMenu.value, ...coords }
    }
  }
}

function handleToggleFlyoutMenu(item) {
  if (flyoutMenu.value && flyoutMenu.value.id === item.id) {
    closeFlyoutMenu()
    return
  }
  const variable = store.project.variables.variablesDict[item.id]
  if (!variable) return
  const coords = menuCoords(item)
  flyoutMenu.value = {
    id: item.id,
    kind: item.kind,
    initial: formatVariableValue(variable),
    ...coords,
  }
}

function handleToggleVariableVisible(item) {
  const variable = store.project.variables.variablesDict[item.id]
  if (!variable) return
  closeFlyoutMenu()
  setVariableVisible(store.project, item.id, variable.visible === false)
  scheduleFlyoutToolsUpdate()
}

function handleMenuEdit() {
  const menu = flyoutMenu.value
  if (!menu) return
  const variable = store.project.variables.variablesDict[menu.id]
  closeFlyoutMenu()
  if (variable) openEditVariable(variable)
}

function handleMenuInitial() {
  const menu = flyoutMenu.value
  if (!menu) return
  const variable = store.project.variables.variablesDict[menu.id]
  closeFlyoutMenu()
  if (variable) openInitialValueDialog(variable)
}

function handleMenuDelete() {
  const menu = flyoutMenu.value
  if (!menu) return
  const variable = store.project.variables.variablesDict[menu.id]
  closeFlyoutMenu()
  if (!variable) return
  const label = menu.kind === 'list' ? '列表' : '变量'
  if (typeof window !== 'undefined' && !window.confirm(`确定删除这个${label}吗？`)) return
  store.saveCurrentWorkspace()
  removeVariable(store.project, menu.id)
  refreshAfterVariableChange()
}

function handleDocumentPointerDown(event) {
  if (!flyoutMenu.value) return
  const target = event.target
  if (
    target &&
    target.closest &&
    (target.closest('.kn-flyout-menu') || target.closest('.kn-flyout-tool-btn'))
  ) {
    return
  }
  closeFlyoutMenu()
}

function handleDocumentPointerUp() {
  scheduleFlyoutToolsUpdate()
}

function setupFlyoutObserver() {
  const flyoutEl = document.querySelector('.blocklyDiv svg.blocklyFlyout')
  if (!flyoutEl || typeof MutationObserver === 'undefined') return
  const isHostNode = (node) => {
    let current = node
    while (current && current !== flyoutEl) {
      if (
        current.classList &&
        (current.classList.contains('kn-flyout-tool-host') ||
          current.classList.contains('kn-flyout-tool-host-inner'))
      ) {
        return true
      }
      current = current.parentNode
    }
    return false
  }
  flyoutObserver = new MutationObserver((mutations) => {
    if (mutations.some((mutation) => !isHostNode(mutation.target))) {
      scheduleFlyoutToolsUpdate()
    }
  })
  flyoutObserver.observe(flyoutEl, {
    attributes: true,
    attributeFilter: ['class', 'style', 'transform', 'width', 'height'],
    childList: true,
    subtree: true,
  })
}

onMounted(() => {
  store.$patch((state) => {
    state.workspaceSvg = Blockly.inject(blocklyDiv.value, options)
  })
  store.$patch((state) => {
    state.searchPlugin = new WorkspaceSearch(state.workspaceSvg)
  })
  store.searchPlugin.setSearchPlaceholder('搜索作品中的积木')
  store.searchPlugin.init()

  if (typeof window !== 'undefined') {
    window.__kittenBlockly = Blockly
  }

  // 变量 / 列表创建按钮
  const workspace = store.workspaceSvg
  workspace.registerButtonCallback('CREATE_VARIABLE', () => {
    openVariableDialog('variable')
  })
  workspace.registerButtonCallback('CREATE_LIST', () => {
    openVariableDialog('list')
  })
  workspace.registerButtonCallback('CREATE_FUNCTION', () => {
    store.openCreateProcedureEditor()
  })

  // 定义函数 / 返回只能用于函数工作区
  workspace.addChangeListener((event) => {
    if (event.type !== Blockly.Events.BLOCK_CREATE) return
    if (store.currentTarget?.type === 'procedure') return
    const ids = event.ids || (event.blockId ? [event.blockId] : [])
    const forbidden = ids
      .map((id) => workspace.getBlockById(id))
      .filter((block) => block && (block.type === DEF_TYPE || block.type === RETURN_TYPE))
    if (!forbidden.length) return
    Blockly.Events.disable()
    try {
      forbidden.forEach((block) => block.dispose(false))
    } finally {
      Blockly.Events.enable()
    }
  })

  store.loadWorkspace()
  setupFlyoutHost()
  setupFlyoutObserver()
  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  document.addEventListener('pointerup', handleDocumentPointerUp, true)
  scheduleFlyoutToolsUpdate()

  window.addEventListener('resize', handleResize)
})

watch(
  () => {
    const target = store.currentTarget
    const proc =
      target && target.type === 'procedure'
        ? store.project.procedures.proceduresDict[target.id]
        : null
    const procedureSig = Object.values(store.project.procedures.proceduresDict || {})
      .map(
        (item) =>
          `${item.id}:${item.type}:${item.name}:${(item.params || [])
            .map(
              (param) =>
                `${param.id}/${param.name}/${param.type}/${(param.options || []).join(',')}`
            )
            .join('|')}`
      )
      .join(';')
    const variableSig = Object.values(store.project.variables.variablesDict || {})
      .map(
        (item) =>
          `${item.id}:${item.name}:${item.type}:${item.currentEntityId || ''}`
      )
      .join(';')
    return `${target?.type}:${target?.id}:${proc?.type || ''}:${procedureSig}:${store.toolkitVersion}:${variableSig}`
  },
  () => {
    const workspace = store.workspaceSvg
    if (workspace) workspace.updateToolbox(buildToolbox())
    scheduleFlyoutToolsUpdate()
  }
)

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  document.removeEventListener('pointerup', handleDocumentPointerUp, true)
  if (flyoutObserver) flyoutObserver.disconnect()
  flyoutObserver = null
  if (flyoutFrame) cancelAnimationFrame(flyoutFrame)
  flyoutFrame = 0
  if (flyoutHostInfo && flyoutHostInfo.host) flyoutHostInfo.host.remove()
  flyoutHostInfo = null
  flyoutToolHost.value = null
})

function handleResize() {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => {
    if (store.workspaceSvg) Blockly.svgResize(store.workspaceSvg)
    scheduleFlyoutToolsUpdate()
  }, 120)
}
</script>

<style lang="less">
.kn-variable-dialog {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 420px;
  max-width: 100%;
}

.kn-variable-scope-readonly {
  font-size: 13px;
  color: var(--color-text-3);
}

.kn-variable-style-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.kn-variable-style-label {
  flex: none;
  padding-top: 3px;

  font-size: 13px;
  color: var(--color-text-3);
}

.kn-variable-initial {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.kn-flyout-tool-host {
  overflow: visible;
  pointer-events: none;
}

.kn-flyout-tool-host-inner {
  position: relative;

  width: 100%;
  height: 100%;

  pointer-events: none;
}

.kn-flyout-tool-layer {
  position: absolute;
  inset: 0;
  z-index: 900;

  pointer-events: none;
}

.kn-flyout-tool-btn {
  position: absolute;

  display: flex;
  align-items: center;
  justify-content: center;

  width: 20px;
  height: 20px;
  padding: 0;

  font-size: 15px;
  color: var(--color-text-2);

  cursor: pointer;
  user-select: none;
  background: transparent;
  border: none;
  border-radius: 4px;

  pointer-events: auto;

  &:hover {
    color: var(--color-text-1);
    background: var(--color-fill-3);
  }
}

.kn-flyout-menu {
  position: absolute;
  z-index: 901;

  min-width: 180px;
  padding: 6px 0;

  background: var(--color-bg-popup);
  border: 1px solid var(--color-border-2);
  border-radius: 8px;
  box-shadow: 0 4px 12px rgb(0 0 0 / 12%);

  pointer-events: auto;
}

.kn-flyout-menu-item {
  display: flex;
  gap: 8px;
  align-items: center;

  width: 100%;
  padding: 8px 14px;

  font-size: 13px;
  color: var(--color-text-1);
  text-align: left;

  cursor: pointer;
  user-select: none;
  background: transparent;
  border: none;

  &:hover {
    background: var(--color-fill-2);
  }

  &.is-danger {
    color: rgb(var(--danger-6));
  }
}

.blocklyDiv {
  width: 100%;
  height: 100%;
  text-align: left;

  > div.injectionDiv {
    > svg.blocklySvg {
      background-color: var(--color-bg-1);

      > g.blocklyWorkspace > rect.blocklyMainBackground {
        stroke: none;
      }
    }

    > svg.blocklyMainWorkspaceScrollbar {
      opacity: 0;
      transition: opacity ease 200ms;

      > g > rect.blocklyScrollbarHandle {
        fill: var(--color-fill-4);
      }
    }

    > svg.blocklyScrollbarHorizontal {
      margin-top: 1px;

      > g > rect.blocklyScrollbarHandle {
        height: 9px;
      }
    }

    > svg.blocklyScrollbarVertical {
      > g > rect.blocklyScrollbarHandle {
        width: 9px;
      }
    }
  }
}

.blocklyDiv:hover > div.injectionDiv > svg.blocklyMainWorkspaceScrollbar {
  opacity: 0.8;
}

div.blocklyWidgetDiv {
  > div.blocklyMenu {
    padding: 4px 0;
    background-color: var(--color-bg-popup);
    border: 1px solid var(--color-fill-3);
    border-radius: var(--border-radius-medium);
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.1);

    > div.blocklyMenuItem {
      color: var(--color-text-1);
      padding: 0 12px;
      font-size: 14px;
      line-height: 36px;
      text-align: left;
      background-color: transparent;

      > div.blocklyMenuItemContent {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
    }

    > div.blocklyMenuItem.blocklyMenuItemDisabled {
      color: var(--color-text-4);
    }

    > div.blocklyMenuItem:not(.blocklyMenuItemDisabled):hover {
      background: var(--color-fill-2);
    }
  }

  > div.blocklyMenu.blocklyFocused {
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.1);
  }
}

body {
  > div.blocklyDropDownDiv {
    border: 1px solid var(--color-fill-3);
    border-radius: var(--border-radius-medium);
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.1);

    > div.blocklyDropDownContent > div.blocklyMenu > div.blocklyMenuItem {
      border-radius: var(--border-radius-medium);
    }
  }

  > div.blocklyDropDownDiv.blocklyFocused {
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.1);
  }
}
</style>
