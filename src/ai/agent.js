import { reactive } from 'vue'

import { aiConfig, isAiConfigured } from '../store/ai'
import { useStore } from '../store/store'
import { requestChatCompletion } from './client'
import { AI_TOOLS, executeTool } from './tools'

const MAX_ROUNDS = 30

const SYSTEM_PROMPT = `你是 OpenNeko 的 AI 编程助手。OpenNeko 是一个 KittenN 风格的图形化积木编程编辑器。
你必须像人一样使用提供的工具来查看和编辑作品：先观察，再动手，通过工具拼接积木和修改作品。不要声称已经修改却没有调用工具，也不要让用户自己粘贴 JSON。

## 工作流程
1. 调用 get_project 了解作品：屏幕、角色、函数、变量/列表（记住它们的 id）、音频、舞台与当前编辑目标。
2. 用 open_target 打开要编辑的角色 / 背景 / 函数的工作区（相当于在左侧点击对应卡片）。
3. 用 list_block_types（可按分类或关键词）找到合适的积木类型，再用 describe_block_type(type) 确认它的字段名、下拉可选值、输入名与默认影子。不要凭记忆猜字段名或选项值。
4. 用 read_workspace 查看当前工作区已有积木（返回 id、type、fields、inputs、statements、next、position）。
5. 用 add_block_tree 添加新的积木树；用 update_block / delete_block / attach_block / detach_block 修改或移动已有积木。
6. 编辑完成后用 read_workspace 再确认一次结果，最后用简短中文总结做了什么。

## 积木树格式（add_block_tree 的 tree）
{
  "type": "start_on_click",
  "fields": { "字段名": "值" },
  "inputs": { "输入名": 积木节点 或 常量 },
  "statements": { "语句输入名": 积木节点 },
  "next": 积木节点,
  "mutation": "<mutation .../>"
}
- fields：字段值，必须是 describe_block_type 返回的合法值（下拉字段填 option 的 value，不是显示文字）。
- inputs：取值输入。子积木写完整节点；常量（数字/字符串/布尔）会写入该输入默认影子的字段（例如 "value": 10）。
- statements：C 形语句槽，例如 repeat_n_times 的 DO、controls_if 的 DO0 与 ELSE、procedures_2_defnoreturn 的 STACK。
- next：同一条语句链的下一块积木，可以层层嵌套。
- 事件积木（start_on_click、self_listen、received_broadcast、start_as_a_mirror 等）自带起始帽，可直接作为顶层积木。
  注意：start_on_click、sprite_on_tap、on_keydown、on_swipe 的事件体是用 next 接在后面的；self_listen、on_bump_actor、when、start_as_a_mirror 才有语句输入 DO。以 describe_block_type 返回的 inputs 为准。
- 示例（字段/输入名务必先用 describe_block_type 确认）：当开始被点击时移到 x=150、y=0：
  {"type":"start_on_click","next":{"type":"self_move_to","inputs":{"x":150,"y":0}}}

## 变量、列表与函数
- 变量/列表字段（variable、list）存的是 id（从 get_project 的 variables 获取），不是名称。
- 变量积木：variables_set、change_variables、variables_get；列表积木：list_get、list_append 等。
- 新建变量/列表用 create_variable（作用域 global / actor / scene），修改用 update_variable，删除用 delete_variable。函数工作区只能使用全局变量。
- 新建函数用 create_procedure，会自动打开函数工作区并生成定义积木与返回积木。函数类型：NORMAL（执行类）、ROUND（输出数/字符）、HEXAGONAL（输出布尔值）。
- 调用函数：节点 type 用 procedures_2_callnoreturn（语句）或 procedures_2_callreturn（取值），并写 "procedure": 函数id 或函数名；inputs 的键可以用参数名或参数 id。
- 函数体内引用参数：节点 type 为 procedures_2_parameter，写 "paramName": 参数名。
- 定义函数/返回积木只能出现在函数工作区，不要在角色或背景工作区创建它们。
- 向函数定义块里添加积木：先 read_workspace 找到定义块或原语句块的 id，用 attach_block 并指定 input: "STACK" 可插到函数体最前面；不指定 input 时会把子积木追加到父积木所在语句链的末尾。

## 角色、造型与声音
- create_actor 新建角色并切换过去；update_actor 改位置/大小/旋转/显隐/名称；delete_actor 删除。
- 需要合成声音或图片时使用 run_js：代码在隔离的 Web Worker 沙箱里作为 async 函数体运行（没有 DOM 和网络，20 秒超时）。
  可用助手函数：
  - encodeWav(样本或声道数组, 采样率) → Uint8Array WAV 字节；样本取值 -1..1
  - createCanvas(w, h) / canvasToPng(canvas) → 生成图片（浏览器支持 OffscreenCanvas 时）
  - emit(名称, mime, 数据) 或 return { value, assets: [{ name, mime, data }] } 登记素材
  - toBase64(bytes)
  也可直接生成 SVG 文本（mime: image/svg+xml）。
- run_js 返回 assets 的 asset_id；用 add_audio（加入声音列表）、add_costume（加为角色/背景造型）、create_actor 的 asset_id 参数把素材放进作品。

## 注意事项
- 每次只操作当前打开的工作区；切换对象前先调用 open_target。
- 工具返回 warnings / error 时根据提示修正参数再试。
- 不要编造积木类型、字段名或 id；不确定就调用 list_block_types / describe_block_type / get_project。
- 回复保持简洁中文，重点说明修改了哪些角色/函数/积木。`

export const aiState = reactive({
  messages: [],
  isRunning: false,
  statusText: '',
})

let abortController = null
let runToken = 0

function newId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function buildApiMessages() {
  const out = [{ role: 'system', content: SYSTEM_PROMPT }]
  aiState.messages.forEach((message) => {
    if (message.role === 'user') {
      out.push({ role: 'user', content: message.content })
    } else if (message.role === 'assistant') {
      const entry = { role: 'assistant', content: message.content || '' }
      if (message.tool_calls && message.tool_calls.length) {
        entry.content = message.content || null
        entry.tool_calls = message.tool_calls
      }
      out.push(entry)
    } else if (message.role === 'tool') {
      out.push({
        role: 'tool',
        tool_call_id: message.tool_call_id,
        content: message.content || '',
      })
    }
  })
  return out
}

function summarizeArgs(args, parseError) {
  if (parseError) return '参数解析失败'
  if (!args || typeof args !== 'object') return ''
  if (typeof args.code === 'string') {
    if (args.description) return args.description
    const flat = args.code.replace(/\s+/g, ' ').trim()
    return flat.length > 60 ? `${flat.slice(0, 60)}…` : flat
  }
  if (args.tree && typeof args.tree === 'object') {
    const rest = { ...args }
    rest.tree = `<${args.tree.type || 'tree'}>`
    try {
      const text = JSON.stringify(rest)
      return text.length > 110 ? `${text.slice(0, 110)}…` : text
    } catch (e) {
      return `<${args.tree.type || 'tree'}>`
    }
  }
  try {
    const text = JSON.stringify(args)
    return text.length > 110 ? `${text.slice(0, 110)}…` : text
  } catch (e) {
    return ''
  }
}

function finishTool(entry, result) {
  entry.result = result
  entry.status = result && result.ok === false ? 'error' : 'done'
  entry.content = JSON.stringify(result)
  entry.resultSummary = result && result.ok === false ? result.error || '执行失败' : ''
}

/**
 * 发送一条用户消息并运行 Agent 循环（调用 OpenAI 兼容接口 + 工具）。
 */
export async function sendMessage(text) {
  const content = String(text ?? '').trim()
  if (!content || aiState.isRunning) return
  if (!isAiConfigured()) {
    throw new Error('请先配置 AI 接口（Base URL 与模型）')
  }
  const store = useStore()
  aiState.messages.push({ id: newId('u'), role: 'user', content })
  const token = ++runToken
  aiState.isRunning = true
  aiState.statusText = '正在思考…'
  abortController = new AbortController()
  store.lockAiTarget(store.currentTarget)

  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      if (token !== runToken) break
      aiState.statusText = round === 0 ? '正在思考…' : '继续处理…'
      const reply = await requestChatCompletion({
        messages: buildApiMessages(),
        tools: AI_TOOLS,
        signal: abortController.signal,
        config: aiConfig,
      })
      if (token !== runToken) break

      const toolCalls = reply.toolCalls || []
      aiState.messages.push({
        id: newId('a'),
        role: 'assistant',
        content: reply.content || '',
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      })

      if (!toolCalls.length) break

      for (const call of toolCalls) {
        if (token !== runToken) break
        const name = call.function.name
        let args = {}
        let parseError = ''
        try {
          const raw = call.function.arguments
          args = raw && raw.trim() ? JSON.parse(raw) : {}
        } catch (e) {
          parseError = `工具参数不是有效 JSON：${(e && e.message) || e}`
        }
        const entry = reactive({
          id: newId('t'),
          role: 'tool',
          tool_call_id: call.id,
          name,
          argsText: summarizeArgs(args, parseError),
          content: '',
          status: 'running',
          result: null,
          resultSummary: '',
        })
        aiState.messages.push(entry)
        aiState.statusText = `调用工具 ${name}…`

        if (parseError) {
          finishTool(entry, { ok: false, error: parseError })
        } else {
          store.aiLock.bypass = true
          let result
          try {
            result = await executeTool(name, args)
          } catch (e) {
            result = { ok: false, error: `工具 ${name} 执行出错：${(e && e.message) || e}` }
          } finally {
            store.aiLock.bypass = false
          }
          finishTool(entry, result)
          aiState.statusText = '正在思考…'
          if (token === runToken) store.lockAiTarget(store.currentTarget)
        }
      }
    }
  } catch (e) {
    if (token === runToken) {
      if (e && e.name === 'AbortError') {
        aiState.messages.push({ id: newId('s'), role: 'system', content: '已停止' })
      } else {
        aiState.messages.push({
          id: newId('e'),
          role: 'error',
          content: (e && e.message) || String(e),
        })
      }
    }
  } finally {
    if (token === runToken) {
      aiState.isRunning = false
      aiState.statusText = ''
      abortController = null
      store.unlockAiTarget()
    }
  }
}

/** 停止当前 AI 任务并释放编辑锁。 */
export function stopAgent() {
  if (!aiState.isRunning && !abortController) return
  runToken += 1
  if (abortController) {
    try {
      abortController.abort()
    } catch (e) {
      /* ignore */
    }
    abortController = null
  }
  aiState.isRunning = false
  aiState.statusText = ''
  aiState.messages.push({ id: newId('s'), role: 'system', content: '已停止' })
  try {
    useStore().unlockAiTarget()
  } catch (e) {
    /* ignore */
  }
}

export function clearConversation() {
  if (aiState.isRunning) return
  aiState.messages.splice(0, aiState.messages.length)
}
