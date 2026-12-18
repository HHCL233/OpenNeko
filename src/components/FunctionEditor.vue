<template>
  <a-modal
    :visible="visible"
    :mask-closable="false"
    width="680px"
    :body-style="{ padding: 0 }"
    @cancel="handleCancel"
  >
    <template #title>
      <div class="fn-editor-title">
        <span>积木编辑：</span>
        <a-select
          v-model="draft.type"
          size="small"
          class="fn-type-select"
          style="width: 160px"
          :trigger-props="{ autoFitPopupMinWidth: true }"
        >
          <a-option value="NORMAL">执行类</a-option>
          <a-option value="ROUND">输出数/字符</a-option>
          <a-option value="HEXAGONAL">输出布尔值</a-option>
        </a-select>
      </div>
    </template>
    <div class="fn-editor-body">
      <div class="fn-preview">
        <div class="fn-block" :class="blockShapeClass">
          <span
            class="fn-chip fn-label fn-name"
            :class="{ selected: selectedIndex === 0 }"
            @click="selectParam(0)"
          >
            {{ funcNameText }}
          </span>
          <span
            v-for="item in extraParams"
            :key="item.param._key"
            class="fn-chip"
            :class="[chipClass(item.param), { selected: selectedIndex === item.index }]"
            @click="selectParam(item.index)"
          >
            {{ chipText(item.param) }}
            <span v-if="item.param.type === 'Custom'" class="fn-caret">▾</span>
          </span>
        </div>
        <div v-if="!extraParams.length" class="fn-preview-hint">
          点击下方按钮添加说明文本或参数
        </div>
      </div>

      <div v-if="selectedParam" class="fn-inspector">
        <div class="fn-inspector-row">
          <span v-if="isLabelParam(selectedParam)" class="fn-field-group">
            <span class="fn-field-label">说明文本</span>
            <a-input
              v-model="selectedParam.name"
              size="small"
              class="fn-input"
              :max-length="20"
              placeholder="请输入说明文本"
            />
          </span>
          <template v-else>
            <span class="fn-field-group">
              <span class="fn-field-label">参数名</span>
              <a-input
                v-model="selectedParam.name"
                size="small"
                class="fn-input"
                :max-length="20"
                placeholder="请输入参数名"
              />
            </span>
            <span v-if="selectedParam.type === 'Custom'" class="fn-field-group fn-field-group-wide">
              <span class="fn-field-label">选项</span>
              <a-input
                :model-value="optionsText(selectedParam)"
                size="small"
                class="fn-input fn-input-wide"
                placeholder="用逗号分隔，如：选项A,选项B"
                @update:model-value="(value) => setOptionsText(selectedParam, value)"
              />
            </span>
          </template>
          <a-button
            v-if="selectedIndex > 0"
            type="text"
            size="mini"
            status="danger"
            class="fn-remove"
            @click="removeParam(selectedIndex)"
          >
            <template #icon><icon-delete /></template>
          </a-button>
        </div>
      </div>

      <div class="fn-add-row">
        <button
          v-for="item in addItems"
          :key="item.type"
          type="button"
          class="fn-add-card"
          @click="addParam(item.type)"
        >
          <icon-plus class="fn-add-plus" />
          <span class="fn-add-label" :class="'is-' + item.kind">{{ item.label }}</span>
        </button>
      </div>
    </div>
    <template #footer>
      <a-button type="primary" class="fn-confirm" @click="handleConfirm">确认</a-button>
    </template>
  </a-modal>
</template>

<script setup>
import { Message } from '@arco-design/web-vue'
import { IconDelete, IconPlus } from '@arco-design/web-vue/es/icon'
import { computed, reactive, ref, watch } from 'vue'

import { useStore } from '../store/store'

const store = useStore()

const visible = computed(() => store.procedureEditor.visible)
const selectedIndex = ref(0)
let keySeed = 1

const draft = reactive({
  type: 'NORMAL',
  params: [],
})

const addItems = [
  { type: 'Label', label: '说明文本', kind: 'label' },
  { type: 'String', label: '数/字符', kind: 'string' },
  { type: 'Custom', label: '下拉菜单', kind: 'dropdown' },
  { type: 'Boolean', label: '布尔值', kind: 'boolean' },
]

const blockShapeClass = computed(() => ({
  'is-normal': draft.type === 'NORMAL',
  'is-round': draft.type === 'ROUND',
  'is-hex': draft.type === 'HEXAGONAL',
}))

const funcNameText = computed(() => {
  const first = draft.params[0]
  return (first && first.name) || '文本'
})

const extraParams = computed(() =>
  draft.params.slice(1).map((param, index) => ({ param, index: index + 1 }))
)

const selectedParam = computed(() => draft.params[selectedIndex.value] || null)

function isLabelParam(param) {
  return !!param && (param.type === 'Label' || param.type === 'Icon')
}

function chipClass(param) {
  if (isLabelParam(param)) return 'fn-label'
  if (param.type === 'Boolean') return 'fn-boolean'
  if (param.type === 'Custom') return 'fn-dropdown'
  return 'fn-param'
}

function chipText(param) {
  if (param.name) return param.name
  if (param.type === 'Boolean') return '布尔值'
  if (param.type === 'Custom') return '下拉菜单'
  if (isLabelParam(param)) return '说明文本'
  return '数/字符'
}

function optionsText(param) {
  return (param.options || []).join('，')
}

function setOptionsText(param, value) {
  param.options = String(value || '')
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function cloneParam(param) {
  const copy = {
    _key: keySeed++,
    id: param.id || '',
    name: String(param.name ?? ''),
    type: param.type || 'String',
    default_value: '',
  }
  if (Array.isArray(param.options)) copy.options = param.options.map(String)
  if (Array.isArray(param.imageOptions)) copy.imageOptions = param.imageOptions
  return copy
}

function defaultLabelText() {
  return '文本'
}

function initDraft() {
  keySeed = 1
  selectedIndex.value = 0
  const mode = store.procedureEditor.mode
  const proc =
    mode === 'edit'
      ? store.project.procedures.proceduresDict[store.procedureEditor.procId]
      : null
  if (proc) {
    draft.type = proc.type === 'ROUND' || proc.type === 'HEXAGONAL' ? proc.type : 'NORMAL'
    const params = (proc.params || []).map(cloneParam)
    const labelIndex = params.findIndex((param) => param.type === 'Label')
    if (labelIndex < 0) {
      params.unshift({
        _key: keySeed++,
        id: 'label',
        name: proc.name || defaultLabelText(),
        type: 'Label',
        default_value: '',
      })
    } else if (labelIndex > 0) {
      params.unshift(params.splice(labelIndex, 1)[0])
    }
    if (!params[0].name) params[0].name = proc.name || defaultLabelText()
    draft.params = params
  } else {
    draft.type = 'NORMAL'
    draft.params = [
      {
        _key: keySeed++,
        id: 'label',
        name: defaultLabelText(),
        type: 'Label',
        default_value: '',
      },
    ]
  }
}

watch(
  () => store.procedureEditor.visible,
  (value) => {
    if (value) initDraft()
  }
)

function selectParam(index) {
  if (index < 0 || index >= draft.params.length) return
  selectedIndex.value = index
}

function uniqueParamName(type) {
  const base =
    type === 'Label'
      ? '说明文本'
      : type === 'Boolean'
        ? '条件'
        : type === 'Custom'
          ? '选项'
          : '参数'
  const used = new Set(draft.params.map((param) => param.name).filter(Boolean))
  if (type === 'Label' && !used.has(base)) return base
  let index = 1
  let name = `${base}${index}`
  while (used.has(name)) {
    index++
    name = `${base}${index}`
  }
  return name
}

function addParam(type) {
  const param = {
    _key: keySeed++,
    id: '',
    name: uniqueParamName(type),
    type,
    default_value: '',
  }
  if (type === 'Custom') param.options = ['选项1', '选项2']
  draft.params.push(param)
  selectedIndex.value = draft.params.length - 1
}

function removeParam(index) {
  if (index <= 0 || index >= draft.params.length) return
  draft.params.splice(index, 1)
  if (selectedIndex.value >= draft.params.length) {
    selectedIndex.value = draft.params.length - 1
  } else if (selectedIndex.value > index) {
    selectedIndex.value--
  }
}

function cleanParam(param) {
  const out = {
    id: param.id || '',
    name: param.name,
    type: param.type,
    default_value: '',
  }
  if (Array.isArray(param.options)) out.options = param.options.map(String)
  if (Array.isArray(param.imageOptions)) out.imageOptions = param.imageOptions
  return out
}

function handleConfirm() {
  const params = draft.params
  if (!params.length || params[0].type !== 'Label') {
    Message.warning('最开始的说明文本不能为空')
    return
  }
  const name = String(params[0].name || '').trim()
  if (!name) {
    Message.warning('请输入说明文本')
    return
  }
  const cleaned = []
  const usedNames = new Set()
  for (let index = 0; index < params.length; index++) {
    const param = params[index]
    const out = cleanParam(param)
    const paramName = String(out.name || '').trim()
    if (!paramName) {
      Message.warning(isLabelParam(param) ? '说明文本不能为空' : '参数名称不能为空')
      return
    }
    out.name = paramName
    if (!isLabelParam(param)) {
      if (usedNames.has(paramName)) {
        Message.warning(`参数名重复：${paramName}`)
        return
      }
      usedNames.add(paramName)
    }
    if (out.type === 'Custom') {
      const options = (param.options || []).map((item) => String(item).trim()).filter(Boolean)
      if (!options.length) {
        Message.warning('下拉菜单至少需要一个选项')
        return
      }
      out.options = options
    }
    cleaned.push(out)
  }
  // 内部用最开始位置的说明文本作为函数在列表/下拉中的显示文字
  const config = { name, type: draft.type, params: cleaned }
  let result = null
  if (store.procedureEditor.mode === 'edit') {
    result = store.updateProcedure(store.procedureEditor.procId, config)
  } else {
    result = store.createProcedure(config)
  }
  if (!result) {
    Message.warning('函数保存失败，请稍后重试')
    return
  }
  store.closeProcedureEditor()
}

function handleCancel() {
  store.closeProcedureEditor()
}
</script>

<style scoped>
.fn-editor-title {
  display: flex;
  flex: none;
  gap: 2px;
  align-items: center;
  font-size: 16px;
  white-space: nowrap;
}

.fn-editor-title > span:first-child {
  flex: none;
}

.fn-type-select {
  flex: none;
}

.fn-editor-body {
  padding: 16px 20px 18px;
}

.fn-preview {
  display: flex;
  flex-direction: column;
  gap: 14px;
  align-items: center;
  justify-content: center;

  min-height: 270px;
  padding: 28px 20px;

  background: var(--color-fill-2);
  border-radius: 10px;
}

.fn-block {
  position: relative;
  display: inline-flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: center;

  max-width: 100%;
  padding: 12px 22px;

  font-size: 15px;
  color: #fff;

  background: #723fff;

  transition:
    border-radius 160ms ease,
    clip-path 160ms ease;
}

.fn-block.is-normal {
  border-radius: 10px;
}

.fn-block.is-round {
  padding-right: 26px;
  padding-left: 26px;
  border-radius: 999px;
}

.fn-block.is-hex {
  padding: 12px 34px;
  clip-path: polygon(
    16px 0,
    calc(100% - 16px) 0,
    100% 50%,
    calc(100% - 16px) 100%,
    16px 100%,
    0 50%
  );
}

.fn-chip {
  cursor: pointer;
  user-select: none;

  display: inline-flex;
  align-items: center;
  gap: 3px;

  padding: 3px 12px;

  font-size: 14px;
  line-height: 1.45;
  color: #fff;

  background: rgb(255 255 255 / 22%);
  border: 1px solid transparent;
  border-radius: 999px;

  transition:
    background-color 140ms ease,
    border-color 140ms ease;
}

.fn-chip:hover {
  background: rgb(255 255 255 / 30%);
}

.fn-chip.selected {
  background: rgb(255 255 255 / 34%);
  border-color: rgb(255 255 255 / 95%);
}

.fn-chip.fn-label {
  padding: 3px 5px;
  font-weight: 500;
  background: transparent;
  border-radius: 6px;
}

.fn-chip.fn-label:hover,
.fn-chip.fn-label.selected {
  background: rgb(255 255 255 / 16%);
}

.fn-chip.fn-boolean {
  padding: 3px 16px;
  border-radius: 0;
  clip-path: polygon(8px 0, calc(100% - 8px) 0, 100% 50%, calc(100% - 8px) 100%, 8px 100%, 0 50%);
}

.fn-chip.fn-dropdown {
  color: #4b23b8;
  background: rgb(255 255 255 / 92%);
}

.fn-chip.fn-dropdown:hover,
.fn-chip.fn-dropdown.selected {
  background: #fff;
  border-color: rgb(255 255 255 / 95%);
}

.fn-caret {
  font-size: 11px;
  line-height: 1;
}

.fn-preview-hint {
  font-size: 12px;
  color: var(--color-text-3);
}

.fn-inspector {
  margin-top: 12px;
  padding: 12px;

  background: var(--color-bg-1);
  border: 1px solid var(--color-border-2);
  border-radius: 8px;
}

.fn-inspector-row {
  display: flex;
  gap: 12px;
  align-items: center;
  min-height: 28px;
}

.fn-field-group {
  display: inline-flex;
  flex: none;
  gap: 6px;
  align-items: center;
}

.fn-field-group-wide {
  flex: 1;
  min-width: 0;
}

.fn-field-label {
  flex: none;
  font-size: 12px;
  color: var(--color-text-3);
  white-space: nowrap;
}

.fn-input {
  width: 120px;
}

.fn-input-wide {
  flex: 1;
  width: auto;
  min-width: 120px;
}

.fn-remove {
  margin-left: auto;
}

.fn-add-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-top: 16px;
}

.fn-add-card {
  cursor: pointer;

  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;

  height: 88px;

  color: var(--color-text-1);

  background: var(--color-bg-1);
  border: 1px solid var(--color-border-2);
  border-radius: 10px;

  transition:
    border-color 140ms ease,
    background-color 140ms ease;
}

.fn-add-card:hover {
  background: var(--color-fill-1);
  border-color: rgb(var(--primary-6));
}

.fn-add-plus {
  font-size: 16px;
  color: var(--color-text-3);
}

.fn-add-label {
  font-size: 13px;
  line-height: 1.4;
}

.fn-add-label.is-label {
  color: var(--color-text-1);
}

.fn-add-label.is-string {
  padding: 1px 12px;
  color: var(--color-text-2);
  background: var(--color-fill-2);
  border-radius: 999px;
}

.fn-add-label.is-dropdown {
  padding: 1px 10px;
  color: var(--color-text-2);
  border: 1px solid var(--color-border-3);
  border-radius: 4px;
}

.fn-add-label.is-boolean {
  color: var(--color-text-2);
}

.fn-confirm {
  min-width: 88px;
}
</style>
