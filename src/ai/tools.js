import {
  createActor,
  createVariable,
  isListVariable,
  removeActor,
  removeVariable,
  renameVariable,
  setVariableStyle,
  setVariableValue,
  setVariableVisible,
  VARIABLE_TYPES,
} from '../kitten/model'
import { useStore } from '../store/store'
import { runSandbox } from './sandbox'
import {
  addBlockTree,
  attachBlock,
  deleteBlock,
  describeBlockType,
  detachBlock,
  listBlockTypes,
  summarizeWorkspace,
  updateBlock,
} from './workspace'

/* ------------------------------ 沙箱素材 ------------------------------ */

let assetSeq = 0
const assetRegistry = new Map()

function registerAsset(asset) {
  assetSeq += 1
  const assetId = `asset_${assetSeq}`
  assetRegistry.set(assetId, {
    assetId,
    name: asset.name || 'asset',
    mime: asset.mime || '',
    dataUrl: asset.dataUrl || '',
  })
  return assetId
}

function getAsset(assetId) {
  if (!assetId) return null
  return assetRegistry.get(String(assetId)) || null
}

/* ------------------------------ 结果裁剪 ------------------------------ */

function truncateText(text, max = 6000) {
  const str = String(text ?? '')
  if (str.length <= max) return str
  return `${str.slice(0, max)}\n…（已截断，共 ${str.length} 字符）`
}

function trimLogs(logs) {
  if (!Array.isArray(logs)) return []
  const lines = logs.slice(-20).map((line) => truncateText(line, 500))
  if (logs.length > 20) lines.unshift(`…前 ${logs.length - 20} 条日志已省略`)
  return lines
}

function safeValue(value) {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return truncateText(value, 4000)
  try {
    const text = JSON.stringify(value)
    if (text.length > 4000) return `${text.slice(0, 4000)}…（已截断）`
    return JSON.parse(text)
  } catch (e) {
    return String(value)
  }
}

/* ------------------------------ 工具定义 ------------------------------ */

const NODE_DESC =
  '积木节点：{ type: "积木类型", fields?: {字段名:值}, inputs?: {输入名: 积木节点 | 常量}, statements?: {语句输入名: 积木节点}, next?: 积木节点, mutation?: "<mutation .../>", procedure?: "函数id或函数名", paramName?: "参数名" }。inputs 里的常量会写入该输入的默认影子（如 value: 5）；子积木用完整节点表示。'

const NODE_SCHEMA = {
  type: 'object',
  description: NODE_DESC,
  properties: {
    type: { type: 'string', description: '积木类型，例如 start_on_click、self_move_to' },
    fields: {
      type: 'object',
      description: '字段值，例如 {"NUM":"10"} 或 {"sprite":"--self"}',
      additionalProperties: true,
    },
    inputs: {
      type: 'object',
      description: '取值输入：值为积木节点或常量（常量会写进默认影子）',
      additionalProperties: true,
    },
    statements: {
      type: 'object',
      description: '语句输入（C 形槽）：值为积木节点，例如 {"DO": {...}}',
      additionalProperties: true,
    },
    next: {
      type: 'object',
      description: '接在后面的下一个积木节点',
      additionalProperties: true,
    },
    mutation: { type: 'string', description: '可选的 <mutation .../> XML 字符串' },
    procedure: { type: 'string', description: '调用函数时：函数 id 或函数名' },
    paramName: { type: 'string', description: '参数引用积木对应的参数名' },
  },
  required: ['type'],
}

export const AI_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_project',
      description:
        '查看当前作品概览：屏幕、角色（含坐标/大小/旋转/造型）、函数（含参数 id）、变量/列表（含 id 与作用域）、广播、音频、舞台尺寸与当前编辑目标。编辑前先调用它了解全貌。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_target',
      description:
        '切换当前编辑目标（等同于人在左侧点击角色/背景/函数），切换后可用 read_workspace 查看它的积木。',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['actor', 'scene', 'procedure'] },
          id: { type: 'string', description: '角色/屏幕/函数的 id（从 get_project 获取）' },
        },
        required: ['type', 'id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_workspace',
      description:
        '读取当前编辑目标的积木树（顶层积木列表，含 id、type、fields、inputs、statements、next、position、comment 与默认影子信息）。用于查看已有脚本和确认编辑结果。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_block_types',
      description:
        '列出可用积木类型（可按分类或关键词过滤，关键词支持中文文案/英文类型名）。不确定用哪种积木时先查这里。',
      parameters: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            description: '分类名：事件/界面/控制/动作/外观/动画/侦测/运算/画笔/声音/变量/列表/函数',
          },
          query: { type: 'string', description: '关键词，匹配类型名或中文文案' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'describe_block_type',
      description:
        '查看某个积木类型的详细结构：字段名/当前值/下拉可选值、输入名（取值/语句、类型检查）、默认影子。创建积木前用它确认字段与输入名，不要凭记忆猜。',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', description: '积木类型，如 self_move_to' },
        },
        required: ['type'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_block_tree',
      description:
        '在当前工作区添加一棵新的积木树（放在顶层，不自动接到已有积木上）。tree 是积木节点，可包含 inputs / statements / next 形成完整脚本堆。返回新积木的 blockId，可再用 attach_block 拼接到其它积木上。',
      parameters: {
        type: 'object',
        properties: {
          tree: NODE_SCHEMA,
          x: { type: 'number', description: '可选，顶层积木的 x 坐标；不填自动放到已有积木右侧' },
          y: { type: 'number', description: '可选，顶层积木的 y 坐标' },
        },
        required: ['tree'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_block',
      description:
        '修改已有积木的字段值（fields）或输入默认影子的常量值（inputs）。例如改下拉字段、改数字/文本槽的默认值。',
      parameters: {
        type: 'object',
        properties: {
          block_id: { type: 'string', description: '要修改的积木 id' },
          fields: { type: 'object', additionalProperties: true, description: '要修改的字段，如 {"sprite":"--mouse"}' },
          inputs: {
            type: 'object',
            additionalProperties: true,
            description: '要修改的默认影子常量，如 {"value": 100}',
          },
        },
        required: ['block_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_block',
      description: '删除当前工作区中的积木（连同它的子积木）。不能删除函数定义块。',
      parameters: {
        type: 'object',
        properties: {
          block_id: { type: 'string', description: '积木 id' },
        },
        required: ['block_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'attach_block',
      description:
        '把已有积木 child 拼接到父积木 parent 上（像人拖动积木吸附）：指定 input 时接到该输入（语句输入会插到原内容前，取值输入会替换原内容）；不指定 input 时追加到 parent 所在语句链的末尾。',
      parameters: {
        type: 'object',
        properties: {
          parent_id: { type: 'string' },
          child_id: { type: 'string' },
          input: { type: 'string', description: '可选，父积木的输入名，如 DO、IF0、VALUE、value' },
        },
        required: ['parent_id', 'child_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'detach_block',
      description: '把积木从它当前连接的位置断开，保留它自己的后续链条（变成顶层积木）。',
      parameters: {
        type: 'object',
        properties: {
          block_id: { type: 'string' },
        },
        required: ['block_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_actor',
      description: '在当前屏幕新建角色并切换到它。可选传入 run_js 生成的图片 asset_id 作为初始造型。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '角色名称' },
          asset_id: { type: 'string', description: '可选，run_js 返回的素材 asset_id' },
        },
        required: ['name'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_actor',
      description: '修改角色属性：名称、位置（x/y）、大小（scale，百分比）、旋转角度（rotation，度）、显示隐藏（visible）。',
      parameters: {
        type: 'object',
        properties: {
          actor_id: { type: 'string' },
          name: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          scale: { type: 'number' },
          rotation: { type: 'number' },
          visible: { type: 'boolean' },
        },
        required: ['actor_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_actor',
      description: '删除角色（同时删除它的私有变量/列表与脚本）。',
      parameters: {
        type: 'object',
        properties: { actor_id: { type: 'string' } },
        required: ['actor_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_costume',
      description: '把 run_js 生成的图片素材（asset_id）加为角色或背景的一个新造型/背景图，并设为当前造型。',
      parameters: {
        type: 'object',
        properties: {
          owner_type: { type: 'string', enum: ['actor', 'scene'], description: '默认 actor' },
          owner_id: { type: 'string', description: '角色 id 或屏幕 id；不填用当前选中的角色/屏幕' },
          asset_id: { type: 'string', description: 'run_js 返回的素材 asset_id' },
          name: { type: 'string', description: '造型名称' },
        },
        required: ['asset_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_audio',
      description: '把 run_js 生成的音频素材（asset_id，如 WAV）加入作品的「声音」列表，之后可在声音积木的下拉里选择。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '声音名称' },
          asset_id: { type: 'string', description: 'run_js 返回的素材 asset_id' },
        },
        required: ['name', 'asset_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_procedure',
      description:
        '新建函数并切换到它的工作区（自动创建定义积木与返回积木）。type：NORMAL 执行类（无返回值）、ROUND 输出数/字符、HEXAGONAL 输出布尔值。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '函数显示名' },
          type: { type: 'string', enum: ['NORMAL', 'ROUND', 'HEXAGONAL'] },
          params: {
            type: 'array',
            description: '参数列表（不需要包含函数名说明文本）',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                type: {
                  type: 'string',
                  description: 'String（数/字符）、Number、Boolean、Custom（下拉菜单）等，默认 String',
                },
                options: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'type 为 Custom 时的下拉选项',
                },
              },
              required: ['name'],
            },
          },
        },
        required: ['name'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_procedure',
      description: '删除函数（包括定义积木与 proceduresDict 条目），调用它的积木不会自动删除。',
      parameters: {
        type: 'object',
        properties: { procedure_id: { type: 'string' } },
        required: ['procedure_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_variable',
      description:
        '新建变量或列表。scope 可为 global（全局）、actor（当前/指定角色私有）、scene（当前/指定背景私有）；函数工作区只能用 global。列表的 style 固定默认。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          kind: { type: 'string', enum: ['variable', 'list'], description: '默认 variable' },
          scope: { type: 'string', enum: ['global', 'actor', 'scene'], description: '默认 global' },
          entity_id: { type: 'string', description: 'scope 为 actor/scene 时的角色/屏幕 id，不填用当前对象' },
          initial_value: {
            description: '初始值：变量为数字/字符串/布尔，列表为数组或逗号分隔文本',
          },
          style: {
            type: 'string',
            description: '变量样式：default/icon_medal/icon_heart/icon_coin/icon_hourglass/text',
          },
          visible: {
            type: 'boolean',
            description: '是否显示监视器，默认 true；false 表示创建时隐藏',
          },
        },
        required: ['name'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_variable',
      description: '修改变量/列表的名称、初始值、样式或监视器显隐。',
      parameters: {
        type: 'object',
        properties: {
          variable_id: { type: 'string' },
          name: { type: 'string' },
          value: { description: '新的初始值' },
          style: { type: 'string' },
          visible: { type: 'boolean' },
        },
        required: ['variable_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_variable',
      description: '删除变量或列表。',
      parameters: {
        type: 'object',
        properties: { variable_id: { type: 'string' } },
        required: ['variable_id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_screen',
      description: '新建一个屏幕并切换过去（类似左侧「屏幕」页签的新建屏幕）。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_stage_orientation',
      description: '切换舞台横竖屏（portrait 562×900 / landscape 900×562）。',
      parameters: {
        type: 'object',
        properties: { orientation: { type: 'string', enum: ['portrait', 'landscape'] } },
        required: ['orientation'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_js',
      description:
        '在隔离沙箱（Web Worker，无 DOM、无网络）里运行 JavaScript，用于合成声音和图片。代码作为 async 函数体执行，可使用：encodeWav(样本或声道数组, 采样率) 返回 WAV 字节；createCanvas(w,h)/canvasToPng(canvas) 返回 PNG 字节（OffscreenCanvas）；emit(名称, mime, 数据) 登记素材；toBase64(bytes)。也可以直接 return { value, assets: [{ name, mime, data }] }，data 支持 Uint8Array/ArrayBuffer/Blob/字符串。生成的素材会返回 asset_id，可用 add_audio / add_costume / create_actor 引用。',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: '要执行的 JavaScript 代码（函数体）' },
          description: { type: 'string', description: '简单说明这段代码做什么' },
        },
        required: ['code'],
        additionalProperties: false,
      },
    },
  },
]

/* ------------------------------ 工具执行 ------------------------------ */

function actorSummary(actor) {
  return {
    id: actor.id,
    name: actor.name,
    position: { x: actor.position?.x ?? 0, y: actor.position?.y ?? 0 },
    scale: actor.scale,
    rotation: actor.rotation,
    visible: actor.visible !== false,
    styles: [...(actor.styles || [])],
    currentStyleId: actor.currentStyleId || '',
  }
}

function getProjectSummary(store) {
  store.saveCurrentWorkspace()
  const project = store.project
  const scene = project.scenes.scenesDict[project.scenes.currentSceneId]
  const actorName = (id) => project.actors.actorsDict[id]?.name || ''
  const sceneLabel = (id) => {
    const item = project.scenes.scenesDict[id]
    return item ? item.screenName || item.name || id : ''
  }
  const broadcasts = new Set()
  Object.values(project.broadcasts.broadcastsDict || {}).forEach((list) => {
    ;(list || []).forEach((name) => broadcasts.add(name))
  })
  return {
    projectName: project.projectName,
    stage: {
      width: project.stageSize.width,
      height: project.stageSize.height,
      orientation: store.stageOrientation,
    },
    currentTarget: { ...store.currentTarget },
    currentScreenId: project.scenes.currentSceneId,
    screens: (project.scenes.sortList || []).map((id) => {
      const item = project.scenes.scenesDict[id]
      if (!item) return null
      return {
        id,
        screenName: item.screenName,
        backgroundName: item.name,
        actorIds: [...(item.actorIds || [])],
        blockCount: (item.nekoBlockJsonList || []).length,
      }
    }).filter(Boolean),
    actors: (scene?.actorIds || [])
      .map((id) => project.actors.actorsDict[id])
      .filter(Boolean)
      .map((actor) => ({
        ...actorSummary(actor),
        onCurrentScene: true,
        blockCount: (actor.nekoBlockJsonList || []).length,
        costumeCount: (actor.styles || []).length,
      })),
    otherActors: Object.values(project.actors.actorsDict)
      .filter((actor) => !(scene?.actorIds || []).includes(actor.id))
      .map((actor) => ({
        ...actorSummary(actor),
        onCurrentScene: false,
        blockCount: (actor.nekoBlockJsonList || []).length,
      })),
    procedures: Object.values(project.procedures.proceduresDict || {}).map((proc) => ({
      id: proc.id,
      name: proc.name,
      type: proc.type,
      params: (proc.params || [])
        .filter((param) => param.type !== 'Label' && param.type !== 'Icon')
        .map((param) => ({
          id: param.id,
          name: param.name,
          type: param.type,
          ...(Array.isArray(param.options) ? { options: param.options } : {}),
        })),
      blockCount: (proc.nekoBlockJsonList || []).length,
    })),
    variables: Object.values(project.variables.variablesDict || {}).map((variable) => {
      const entityId = variable.currentEntityId || ''
      const isList = isListVariable(variable)
      const isActorEntity = Boolean(entityId && project.actors.actorsDict[entityId])
      return {
        id: variable.id,
        name: variable.name,
        kind: isList ? 'list' : 'variable',
        type: variable.type,
        scope: entityId ? (isActorEntity ? 'actor' : 'scene') : 'global',
        entityId,
        entityName: entityId
          ? isActorEntity
            ? actorName(entityId)
            : sceneLabel(entityId)
          : '',
        value: variable.value,
        visible: variable.visible !== false,
        style: variable.style || 'default',
      }
    }),
    broadcasts: [...broadcasts],
    audios: Object.values(project.audios.audiosDict || {}).map((audio) => ({
      id: audio.id,
      name: audio.name,
      isDataUrl: String(audio.url || '').startsWith('data:'),
    })),
  }
}

function summarizeVariable(variable) {
  return {
    id: variable.id,
    name: variable.name,
    kind: isListVariable(variable) ? 'list' : 'variable',
    type: variable.type,
    scope: variable.currentEntityId ? 'local' : 'global',
    entityId: variable.currentEntityId || '',
    value: variable.value,
    visible: variable.visible !== false,
    style: variable.style || 'default',
  }
}

/**
 * 执行一个 AI 工具调用。所有对作品/工作区的修改都通过这里完成（而不是让模型直接改 JSON）。
 */
export async function executeTool(name, rawArgs) {
  const store = useStore()
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {}
  try {
    switch (name) {
      case 'get_project':
        return { ok: true, ...getProjectSummary(store) }

      case 'open_target': {
        const type = String(args.type || '')
        const id = String(args.id || '')
        let opened = false
        if (type === 'actor') opened = store.selectActor(id)
        else if (type === 'scene') opened = store.selectScene(id)
        else if (type === 'procedure') opened = store.selectProcedure(id)
        else return { ok: false, error: 'type 只能是 actor / scene / procedure' }
        if (!opened) return { ok: false, error: `打不开 ${type} ${id}，请检查 id 是否存在` }
        return { ok: true, target: { ...store.currentTarget } }
      }

      case 'read_workspace':
        return {
          ok: true,
          target: { ...store.currentTarget },
          blocks: summarizeWorkspace(store.workspaceSvg),
        }

      case 'list_block_types':
        return { ok: true, ...listBlockTypes({ category: args.category, query: args.query }) }

      case 'describe_block_type':
        return describeBlockType(store.workspaceSvg, String(args.type || ''))

      case 'add_block_tree': {
        const result = addBlockTree(store.workspaceSvg, args.tree, {
          x: args.x,
          y: args.y,
          project: store.project,
          target: store.currentTarget,
        })
        if (result.ok) {
          store.saveCurrentWorkspace()
          store.touchToolkit()
        }
        return result
      }

      case 'update_block': {
        const result = updateBlock(store.workspaceSvg, {
          blockId: args.block_id,
          fields: args.fields,
          inputs: args.inputs,
        })
        if (result.ok) store.saveCurrentWorkspace()
        return result
      }

      case 'delete_block': {
        const result = deleteBlock(store.workspaceSvg, args.block_id)
        if (result.ok) {
          store.saveCurrentWorkspace()
          store.touchToolkit()
        }
        return result
      }

      case 'attach_block': {
        const result = attachBlock(store.workspaceSvg, {
          parentId: args.parent_id,
          childId: args.child_id,
          input: args.input,
        })
        if (result.ok) store.saveCurrentWorkspace()
        return result
      }

      case 'detach_block': {
        const result = detachBlock(store.workspaceSvg, args.block_id)
        if (result.ok) store.saveCurrentWorkspace()
        return result
      }

      case 'create_actor': {
        const asset = args.asset_id ? getAsset(args.asset_id) : null
        if (args.asset_id && !asset) return { ok: false, error: `找不到素材 ${args.asset_id}` }
        store.saveCurrentWorkspace()
        const options = asset
          ? { url: asset.dataUrl, styleName: String(args.name || '造型1') }
          : {}
        const actor = createActor(store.project, String(args.name || '角色').trim() || '角色', options)
        store.refreshTargets()
        store.selectActor(actor.id)
        return { ok: true, actorId: actor.id, name: actor.name }
      }

      case 'update_actor': {
        const actor = store.project.actors.actorsDict[args.actor_id]
        if (!actor) return { ok: false, error: `找不到角色 ${args.actor_id}` }
        if (args.name !== undefined && String(args.name).trim()) actor.name = String(args.name).trim()
        if (args.x !== undefined && Number.isFinite(Number(args.x))) {
          actor.position = actor.position || { x: 0, y: 0 }
          actor.position.x = Number(args.x)
        }
        if (args.y !== undefined && Number.isFinite(Number(args.y))) {
          actor.position = actor.position || { x: 0, y: 0 }
          actor.position.y = Number(args.y)
        }
        if (args.scale !== undefined && Number.isFinite(Number(args.scale))) {
          actor.scale = Math.max(1, Number(args.scale))
        }
        if (args.rotation !== undefined && Number.isFinite(Number(args.rotation))) {
          actor.rotation = Number(args.rotation)
        }
        if (args.visible !== undefined) actor.visible = Boolean(args.visible)
        store.touchStage()
        store.touchToolkit()
        return { ok: true, actor: actorSummary(actor) }
      }

      case 'delete_actor': {
        const actor = store.project.actors.actorsDict[args.actor_id]
        if (!actor) return { ok: false, error: `找不到角色 ${args.actor_id}` }
        const actorId = actor.id
        const wasCurrent =
          store.currentTarget.type === 'actor' && store.currentTarget.id === actorId
        removeActor(store.project, actorId)
        if (wasCurrent) {
          const scene = store.currentScene
          const next = scene && (scene.actorIds || [])[0]
          if (next) store.selectActor(next)
          else if (scene) store.selectScene(scene.id)
        }
        store.refreshTargets()
        return { ok: true, deletedActorId: actorId }
      }

      case 'add_costume': {
        const asset = getAsset(args.asset_id)
        if (!asset) return { ok: false, error: `找不到素材 ${args.asset_id}` }
        const ownerType = args.owner_type === 'scene' ? 'scene' : 'actor'
        let owner = null
        if (ownerType === 'scene') {
          const sceneId = args.owner_id || store.project.scenes.currentSceneId
          owner = store.project.scenes.scenesDict[sceneId]
        } else {
          const actorId =
            args.owner_id ||
            (store.currentTarget.type === 'actor' ? store.currentTarget.id : '') ||
            store.selectedActorId
          owner = store.project.actors.actorsDict[actorId]
        }
        if (!owner) return { ok: false, error: `${ownerType === 'scene' ? '屏幕' : '角色'}不存在` }
        const styleId = `style_${Math.random().toString(36).slice(2, 12)}`
        const styleName = String(args.name || asset.name || '造型1').trim() || '造型1'
        store.project.styles.stylesDict[styleId] = {
          id: styleId,
          url: asset.dataUrl,
          name: styleName,
        }
        owner.styles = owner.styles || []
        owner.styles.push(styleId)
        owner.currentStyleId = styleId
        store.touchStage()
        store.touchToolkit()
        return { ok: true, styleId, ownerType, ownerId: owner.id, name: styleName }
      }

      case 'add_audio': {
        const asset = getAsset(args.asset_id)
        if (!asset) return { ok: false, error: `找不到素材 ${args.asset_id}` }
        const audioName = String(args.name || asset.name || '声音').trim() || '声音'
        const id = `audio_${Math.random().toString(36).slice(2, 12)}`
        const audios = store.project.audios
        audios.audiosDict[id] = { id, name: audioName, url: asset.dataUrl }
        audios.sortList = audios.sortList || []
        if (!audios.sortList.includes(id)) audios.sortList.push(id)
        audios.currentAudioId = id
        store.touchToolkit()
        return { ok: true, audioId: id, name: audioName }
      }

      case 'create_procedure': {
        const rawParams = Array.isArray(args.params) ? args.params : []
        const allowedTypes = [
          'String',
          'Number',
          'Boolean',
          'Custom',
          'Actor',
          'Style',
          'Audio',
          'Broadcast',
          'Variable',
          'List',
          'CustomImage',
          'Icon',
          'Ranking',
        ]
        const params = rawParams
          .filter(Boolean)
          .map((param) => {
            if (typeof param === 'string') return { name: param.trim(), type: 'String' }
            const type = allowedTypes.includes(param.type) ? param.type : 'String'
            const item = { name: String(param.name ?? '').trim(), type }
            if (type === 'Custom') {
              item.options =
                Array.isArray(param.options) && param.options.length
                  ? param.options.map(String)
                  : ['选项1', '选项2']
            }
            return item
          })
          .filter((param) => param.name)
        const type = ['NORMAL', 'ROUND', 'HEXAGONAL'].includes(args.type) ? args.type : 'NORMAL'
        const proc = store.createProcedure({
          name: String(args.name || '函数').trim() || '函数',
          type,
          params,
        })
        if (!proc) return { ok: false, error: '创建函数失败' }
        return {
          ok: true,
          procedureId: proc.id,
          name: proc.name,
          type: proc.type,
          params: (proc.params || [])
            .filter((param) => param.type !== 'Label' && param.type !== 'Icon')
            .map((param) => ({
              id: param.id,
              name: param.name,
              type: param.type,
              ...(param.options ? { options: param.options } : {}),
            })),
        }
      }

      case 'delete_procedure': {
        const procId = String(args.procedure_id || '')
        if (!store.project.procedures.proceduresDict[procId]) {
          return { ok: false, error: `找不到函数 ${procId}` }
        }
        store.deleteProcedure(procId)
        return { ok: true, deletedProcedureId: procId }
      }

      case 'create_variable': {
        const project = store.project
        const kind = args.kind === 'list' ? 'list' : 'variable'
        const isList = kind === 'list'
        const scope = ['global', 'actor', 'scene'].includes(args.scope) ? args.scope : 'global'
        let entityId = ''
        if (scope === 'actor') {
          entityId =
            args.entity_id ||
            (store.currentTarget.type === 'actor' ? store.currentTarget.id : '') ||
            ''
          if (!project.actors.actorsDict[entityId]) {
            return { ok: false, error: `请提供有效的角色 entity_id（当前找不到 ${entityId || '角色'}）` }
          }
        } else if (scope === 'scene') {
          entityId = args.entity_id || project.scenes.currentSceneId
          if (!project.scenes.scenesDict[entityId]) {
            return { ok: false, error: `请提供有效的屏幕 entity_id（找不到 ${entityId}）` }
          }
        }
        const name = String(args.name || '').trim()
        if (!name) return { ok: false, error: '请输入变量名称' }
        const duplicated = Object.values(project.variables.variablesDict).some(
          (variable) =>
            variable &&
            isListVariable(variable) === isList &&
            (variable.currentEntityId || '') === entityId &&
            variable.name === name
        )
        if (duplicated) {
          return { ok: false, error: `当前作用域已存在同名${isList ? '列表' : '变量'}「${name}」` }
        }
        const type = isList
          ? entityId
            ? VARIABLE_TYPES.LOCAL_LIST
            : VARIABLE_TYPES.LIST
          : entityId
            ? VARIABLE_TYPES.LOCAL_VARIABLE
            : VARIABLE_TYPES.VARIABLE
        const variable = createVariable(project, {
          name,
          type,
          entityId,
          style: args.style || 'default',
        })
        if (args.initial_value !== undefined && args.initial_value !== null) {
          const text =
            typeof args.initial_value === 'string'
              ? args.initial_value
              : JSON.stringify(args.initial_value)
          setVariableValue(project, variable.id, text)
        }
        if (args.visible !== undefined) {
          setVariableVisible(project, variable.id, args.visible)
        }
        store.touchToolkit()
        return { ok: true, variable: summarizeVariable(variable) }
      }

      case 'update_variable': {
        const project = store.project
        const variable = project.variables.variablesDict[args.variable_id]
        if (!variable) return { ok: false, error: `找不到变量 ${args.variable_id}` }
        if (args.name !== undefined) {
          const result = renameVariable(project, variable.id, args.name)
          if (!result.ok) return { ok: false, error: result.error }
        }
        if (args.value !== undefined) {
          const text = typeof args.value === 'string' ? args.value : JSON.stringify(args.value)
          setVariableValue(project, variable.id, text)
        }
        if (args.style !== undefined && !isListVariable(variable)) {
          setVariableStyle(project, variable.id, args.style)
        }
        if (args.visible !== undefined) setVariableVisible(project, variable.id, args.visible)
        store.touchToolkit()
        return { ok: true, variable: summarizeVariable(variable) }
      }

      case 'delete_variable': {
        const project = store.project
        if (!project.variables.variablesDict[args.variable_id]) {
          return { ok: false, error: `找不到变量 ${args.variable_id}` }
        }
        removeVariable(project, args.variable_id)
        store.touchToolkit()
        return { ok: true, deletedVariableId: args.variable_id }
      }

      case 'add_screen': {
        const scene = store.addScreen()
        if (!scene) return { ok: false, error: '新建屏幕失败' }
        return { ok: true, screenId: scene.id, screenName: scene.screenName }
      }

      case 'set_stage_orientation': {
        const orientation = args.orientation === 'landscape' ? 'landscape' : 'portrait'
        store.setStageOrientation(orientation)
        return {
          ok: true,
          orientation: store.stageOrientation,
          width: store.project.stageSize.width,
          height: store.project.stageSize.height,
        }
      }

      case 'run_js': {
        const code = String(args.code || '')
        if (!code.trim()) return { ok: false, error: 'code 不能为空' }
        const result = await runSandbox(code, { timeoutMs: 20000 })
        if (!result.ok) {
          return { ok: false, error: result.error, logs: trimLogs(result.logs) }
        }
        const assets = (result.assets || []).map((asset) => {
          const assetId = registerAsset(asset)
          return {
            asset_id: assetId,
            name: asset.name,
            mime: asset.mime,
            size: asset.size,
          }
        })
        return {
          ok: true,
          value: safeValue(result.value),
          logs: trimLogs(result.logs),
          assets,
          ...(assets.length
            ? { hint: '用 asset_id 调用 add_audio / add_costume / create_actor 把素材放进作品' }
            : {}),
        }
      }

      default:
        return { ok: false, error: `未知工具：${name}` }
    }
  } catch (e) {
    return { ok: false, error: `工具 ${name} 执行出错：${(e && e.message) || e}` }
  }
}
