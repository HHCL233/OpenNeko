<template>
  <div class="blocklyDiv" ref="blocklyDiv"></div>
  <a-modal
    v-model:visible="variableDialog.visible"
    :title="variableDialog.title"
    width="auto"
    @ok="confirmVariableDialog"
  >
    <div class="kn-variable-dialog">
      <a-input v-model="variableDialog.name" placeholder="请输入名称" />
      <a-radio-group v-model="variableDialog.scope" type="button">
        <a-radio value="global">全局</a-radio>
        <a-radio v-if="variableDialog.allowLocal" value="actor">
          {{ variableDialog.scopeLabel }}
        </a-radio>
      </a-radio-group>
    </div>
  </a-modal>
</template>

<script setup>
import '@blockly/block-plus-minus'

import { WorkspaceSearch } from '@blockly/plugin-workspace-search'
import * as Blockly from 'blockly'
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

import toolboxConfig from '../assets/toolbox.json'
import { installBlocks } from '../kitten/blocks'
import { buildCallBlockXml, DEF_TYPE, RETURN_TYPE } from '../kitten/blocks/procedures'
import { createVariable, VARIABLE_TYPES } from '../kitten/model'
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

// 新建变量 / 列表的弹窗：一次输入名称并选择作用域（全局 / 角色）
const variableDialog = reactive({
  visible: false,
  title: '新建变量',
  name: '',
  scope: 'global',
  scopeLabel: '当前角色',
  allowLocal: true,
  kind: 'variable',
  entityId: '',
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
  variableDialog.scopeLabel = actor
    ? `当前角色（${actor.name}）`
    : scene
      ? `当前背景（${scene.name}）`
      : '当前角色'
  variableDialog.visible = true
}

function confirmVariableDialog() {
  const name = String(variableDialog.name || '').trim()
  const { kind, entityId, scope } = variableDialog
  variableDialog.visible = false
  if (!name) return
  const isGlobal = scope === 'global' || !entityId
  const type =
    kind === 'list'
      ? isGlobal
        ? VARIABLE_TYPES.LIST
        : VARIABLE_TYPES.LOCAL_LIST
      : isGlobal
        ? VARIABLE_TYPES.VARIABLE
        : VARIABLE_TYPES.LOCAL_VARIABLE
  createVariable(store.project, { name, type, entityId: isGlobal ? '' : entityId })
  store.touchToolkit()
  refreshFlyout()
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
    return `${target?.type}:${target?.id}:${proc?.type || ''}:${procedureSig}`
  },
  () => {
    const workspace = store.workspaceSvg
    if (workspace) workspace.updateToolbox(buildToolbox())
  }
)

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
})

function handleResize() {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => {
    if (store.workspaceSvg) Blockly.svgResize(store.workspaceSvg)
  }, 120)
}
</script>

<style lang="less">
.kn-variable-dialog {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 260px;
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
