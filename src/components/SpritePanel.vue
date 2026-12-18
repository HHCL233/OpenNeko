<template>
  <div class="sprite-panel">
    <div class="sprite-switch">
      <button :class="{ active: tab === 'actors' }" @click="tab = 'actors'">角色</button>
      <button :class="{ active: tab === 'screens' }" @click="tab = 'screens'">屏幕</button>
      <button :class="{ active: tab === 'audios' }" @click="tab = 'audios'">声音</button>
      <button :class="{ active: tab === 'procedures' }" @click="tab = 'procedures'">函数</button>
    </div>

    <div v-show="tab === 'actors'" class="sprite-list">
      <div
        v-for="actor in actors"
        :key="actor.id"
        class="sprite-item"
        :class="{ selected: store.selectedActorId === actor.id, 'is-hidden': actor.visible === false }"
        @click="store.selectActor(actor.id)"
      >
        <div class="sprite-thumb">
          <img v-if="thumb(actor.currentStyleId)" :src="thumb(actor.currentStyleId)" alt="" />
          <span v-else class="sprite-placeholder">?</span>
          <span v-if="actor.visible === false" class="sprite-hidden-badge">
            <icon-eye-invisible />
          </span>
        </div>
        <span class="sprite-name">{{ actor.name }}</span>
      </div>
      <div
        v-if="scene"
        class="sprite-item scene-item"
        :class="{ selected: store.selectedSceneId === scene.id }"
        @click="store.selectScene(scene.id)"
      >
        <div class="sprite-thumb scene-thumb">
          <img v-if="thumb(scene.currentStyleId)" :src="thumb(scene.currentStyleId)" alt="" />
          <span v-else class="sprite-placeholder">?</span>
        </div>
        <span class="sprite-name">{{ scene.name || '背景' }}</span>
      </div>
      <button class="sprite-add" @click="handleAddActor">
        <span class="sprite-add-thumb"><icon-plus /></span>
        <span>添加角色</span>
      </button>
    </div>

    <div v-show="tab === 'screens'" class="sprite-list">
      <div
        v-for="screen in scenes"
        :key="screen.id"
        class="sprite-item screen-item"
        :class="{ selected: project.scenes.currentSceneId === screen.id }"
        @click="store.selectScene(screen.id)"
      >
        <div class="sprite-thumb scene-thumb">
          <img v-if="thumb(screen.currentStyleId)" :src="thumb(screen.currentStyleId)" alt="" />
          <span v-else class="sprite-placeholder">?</span>
        </div>
        <span class="sprite-name">{{ screen.screenName }}</span>
      </div>
      <button class="sprite-add" @click="handleAddScreen">
        <span class="sprite-add-thumb"><icon-plus /></span>
        <span>新建屏幕</span>
      </button>
    </div>



    <div v-show="tab === 'audios'" class="sprite-list">
      <div
        v-for="audio in audioList"
        :key="audio.id"
        class="sprite-item audio-item"
        :class="{ selected: project.audios.currentAudioId === audio.id }"
        @click="handleSelectAudio(audio.id)"
      >
        <div class="sprite-thumb audio-thumb">♪</div>
        <span class="sprite-name">{{ audio.name }}</span>
      </div>
      <button class="sprite-add" @click="handleAddAudio">
        <span class="sprite-add-thumb"><icon-plus /></span>
        <span>上传声音</span>
      </button>
    </div>

    <div v-show="tab === 'procedures'" class="sprite-list">
      <div
        v-for="proc in procedures"
        :key="proc.id"
        class="sprite-item proc-item"
        :class="{ selected: store.selectedProcedureId === proc.id }"
        @click="store.selectProcedure(proc.id)"
      >
        <div class="sprite-thumb proc-thumb">ƒ</div>
        <span class="sprite-name">{{ proc.name }}</span>
      </div>
      <button class="sprite-add" @click="handleAddProcedure">
        <span class="sprite-add-thumb"><icon-plus /></span>
        <span>新建函数</span>
      </button>
    </div>

    <div
      v-if="tab === 'screens' && scene"
      :key="'screens-' + scene.id"
      class="costume-panel screen-manage"
    >
      <div class="costume-header screen-manage-header">
        <a-input
          v-model="screenNameInput"
          size="small"
          class="screen-name-input"
          :max-length="20"
          placeholder="请输入屏幕名称"
          @change="handleRenameScreen"
        />
        <a-space :size="2">
          <a-tooltip content="复制屏幕">
            <a-button type="text" size="mini" @click="handleDuplicateScreen">
              <template #icon><icon-copy /></template>
            </a-button>
          </a-tooltip>
          <a-tooltip content="向左移动">
            <a-button
              type="text"
              size="mini"
              :disabled="screenIndex <= 0"
              @click="store.moveScreen(screenIndex, screenIndex - 1)"
            >
              <template #icon><icon-left /></template>
            </a-button>
          </a-tooltip>
          <a-tooltip content="向右移动">
            <a-button
              type="text"
              size="mini"
              :disabled="screenIndex >= scenes.length - 1"
              @click="store.moveScreen(screenIndex, screenIndex + 1)"
            >
              <template #icon><icon-right /></template>
            </a-button>
          </a-tooltip>
          <a-popconfirm
            content="确定删除这个屏幕吗？"
            type="warning"
            :disabled="scenes.length <= 1"
            @ok="handleDeleteScreen"
          >
            <a-button
              type="text"
              size="mini"
              status="danger"
              :disabled="scenes.length <= 1"
            >
              <template #icon><icon-delete /></template>
            </a-button>
          </a-popconfirm>
        </a-space>
      </div>
      <div class="screen-meta">
        屏幕 {{ screenIndex + 1 }} / {{ scenes.length }} · 角色 {{ scene.actorIds.length }} ·
        名称最多 20 个字
      </div>
    </div>
    <div
      v-else-if="tab === 'actors' && selectedScene"
      :key="'scene-' + selectedScene.id"
      class="actor-props"
    >
      <div class="props-head">
        <div class="props-thumb">
          <img
            v-if="thumb(selectedScene.currentStyleId)"
            :src="thumb(selectedScene.currentStyleId)"
            alt=""
          />
          <span v-else class="sprite-placeholder">?</span>
        </div>
        <div class="props-main">
          <div class="props-name-row">
            <a-input
              v-model="sceneName"
              size="small"
              class="props-name"
              @change="handleRenameScene"
            />
          </div>
        </div>
      </div>

      <div class="props-section">
        <a-scrollbar style="overflow: auto; max-height: 124px">
          <div class="costume-list">
            <div
              v-for="styleId in selectedScene.styles"
              :key="styleId"
              class="costume-item"
              :class="{ selected: selectedScene.currentStyleId === styleId }"
              @click="handleSelectSceneStyle(styleId)"
            >
              <img v-if="thumb(styleId)" :src="thumb(styleId)" alt="" />
              <span v-else class="sprite-placeholder">?</span>
              <a-popconfirm
                v-if="selectedScene.styles.length > 1"
                content="确定删除这个背景吗？"
                type="warning"
                position="right"
                @ok="handleDeleteSceneStyle(styleId)"
              >
                <button class="costume-remove" type="button" title="删除背景" @click.stop>
                  <icon-delete />
                </button>
              </a-popconfirm>
            </div>
            <button class="costume-add" title="添加背景图片" @click="handleAddSceneStyle">
              <icon-plus />
            </button>
          </div>
        </a-scrollbar>
      </div>
    </div>
    <div
      v-else-if="tab === 'actors' && selectedActor"
      :key="'actor-' + selectedActor.id"
      class="actor-props"
    >
      <div class="props-head">
        <div class="props-thumb">
          <img v-if="thumb(selectedActor.currentStyleId)" :src="thumb(selectedActor.currentStyleId)" alt="" />
          <span v-else class="sprite-placeholder">?</span>
        </div>
        <div class="props-main">
          <div class="props-name-row">
            <a-input
              v-model="actorName"
              size="small"
              class="props-name"
              @change="handleRenameActor"
            />
            <a-tooltip :content="selectedActor.visible === false ? '显示角色' : '隐藏角色'">
              <a-button class="props-toggle" type="text" size="small" @click="handleToggleActorVisible">
                <template #icon>
                  <icon-eye-invisible v-if="selectedActor.visible === false" />
                  <icon-eye v-else />
                </template>
              </a-button>
            </a-tooltip>
            <a-popconfirm content="确定删除这个角色吗？" type="warning" @ok="handleDeleteActor">
              <a-button class="props-delete" type="text" size="small" status="danger">
                <template #icon><icon-delete /></template>
              </a-button>
            </a-popconfirm>
          </div>
          <div class="props-size">
            <span class="props-size-label">大小</span>
            <a-slider
              class="props-size-slider"
              :model-value="actorScale"
              :min="1"
              :max="Math.max(400, Math.ceil(actorScale))"
              :show-tooltip="false"
              @change="handleActorScale"
            />
            <span class="props-size-value">{{ actorScale }}%</span>
          </div>
        </div>
      </div>

      <div class="props-section">
        <div class="props-transform">
          <div class="props-field">
            <span class="props-field-label">X</span>
            <a-input-number
              class="props-field-input"
              size="small"
              :precision="1"
              :model-value="actorPos.x"
              hide-button
              @change="(value) => handleActorTransform('x', value)"
            />
          </div>
          <div class="props-field">
            <span class="props-field-label">Y</span>
            <a-input-number
              class="props-field-input"
              size="small"
              :precision="1"
              :model-value="actorPos.y"
              hide-button
              @change="(value) => handleActorTransform('y', value)"
            />
          </div>
          <div class="props-field">
            <span class="props-field-label">旋转</span>
            <a-input-number
              class="props-field-input"
              size="small"
              :precision="1"
              :model-value="actorPos.rotation"
              hide-button
              @change="(value) => handleActorTransform('rotation', value)"
            >
              <template #suffix>°</template>
            </a-input-number>
          </div>
        </div>
      </div>

      <div class="props-section">
        <a-scrollbar style="overflow: auto; max-height: 124px">
          <div class="costume-list">
            <div
              v-for="styleId in selectedActor.styles"
              :key="styleId"
              class="costume-item"
              :class="{ selected: selectedActor.currentStyleId === styleId }"
              @click="handleSelectCostume(styleId)"
            >
              <img v-if="thumb(styleId)" :src="thumb(styleId)" alt="" />
              <span v-else class="sprite-placeholder">?</span>
              <a-popconfirm
                v-if="selectedActor.styles.length > 1"
                content="确定删除这个造型吗？"
                type="warning"
                position="right"
                @ok="handleDeleteCostume(styleId)"
              >
                <button class="costume-remove" type="button" title="删除造型" @click.stop>
                  <icon-delete />
                </button>
              </a-popconfirm>
            </div>
            <button class="costume-add" title="添加造型" @click="handleAddCostume">
              <icon-plus />
            </button>
          </div>
        </a-scrollbar>
      </div>
    </div>
    <div
      v-else-if="tab === 'procedures' && selectedProcedure"
      :key="'procedure-' + selectedProcedure.id"
      class="costume-panel"
    >
      <div class="costume-header">
        <span class="scene-label">函数：{{ selectedProcedure.name }}</span>
        <a-space :size="2">
          <span class="proc-param-label">{{ procedureParamText }}</span>
          <a-tooltip content="编辑参数">
            <a-button type="text" size="mini" @click="handleEditProcedure">
              <template #icon><icon-edit /></template>
            </a-button>
          </a-tooltip>
          <a-popconfirm content="确定删除这个函数吗？" type="warning" @ok="handleDeleteProcedure">
            <a-button type="text" size="mini" status="danger">
              <template #icon><icon-delete /></template>
            </a-button>
          </a-popconfirm>
        </a-space>
      </div>
    </div>
    <div
      v-else-if="tab === 'audios' && selectedAudio"
      :key="'audio-' + selectedAudio.id"
      class="costume-panel"
    >
      <div class="costume-header">
        <span class="scene-label">声音：{{ selectedAudio.name }}</span>
        <a-space>
          <a-tooltip content="试听">
            <a-button type="text" size="mini" @click="handlePreviewAudio">
              <template #icon><icon-play-arrow /></template>
            </a-button>
          </a-tooltip>
          <a-popconfirm content="确定删除这个声音吗？" type="warning" @ok="handleDeleteAudio">
            <a-button type="text" size="mini" status="danger">
              <template #icon><icon-delete /></template>
            </a-button>
          </a-popconfirm>
        </a-space>
      </div>
    </div>
  </div>
  <a-modal
    v-model:visible="actorDialog.visible"
    title="新建角色"
    width="420px"
    :body-style="{ padding: '16px 20px' }"
    @ok="handleConfirmAddActor"
  >
    <div class="actor-create">
      <a-radio-group v-model="actorDialog.mode" direction="vertical" class="actor-create-options">
        <a-radio value="default">使用默认素材</a-radio>
        <a-radio value="file">选择本地文件</a-radio>
      </a-radio-group>
      <div v-if="actorDialog.mode === 'file'" class="actor-create-file">
        <a-button size="small" @click="pickActorFile">选择图片</a-button>
        <div class="actor-create-file-info">
          <span v-if="actorDialog.fileName" class="actor-create-filename">
            {{ actorDialog.fileName }}
          </span>
          <span v-else class="actor-create-hint">支持 PNG、JPG、GIF 等图片格式</span>
        </div>
        <img
          v-if="actorDialog.fileUrl"
          :src="actorDialog.fileUrl"
          class="actor-create-preview"
          alt=""
        />
      </div>
    </div>
  </a-modal>
</template>

<script setup>
import { Message } from '@arco-design/web-vue'
import {
  IconCopy,
  IconDelete,
  IconEdit,
  IconEye,
  IconEyeInvisible,
  IconLeft,
  IconPlayArrow,
  IconPlus,
  IconRight,
} from '@arco-design/web-vue/es/icon'
import { computed, reactive, ref, watch } from 'vue'

import { createActor, removeActor } from '../kitten/model'
import { useStore } from '../store/store'

const store = useStore()
const tab = ref('actors')
const actorName = ref('')
const sceneName = ref('')
const screenNameInput = ref('')
const actorDialog = reactive({
  visible: false,
  mode: 'default',
  fileName: '',
  fileUrl: '',
})

const project = computed(() => store.project)
const scene = computed(() => project.value.scenes.scenesDict[project.value.scenes.currentSceneId])
const actors = computed(() => {
  const list = []
  ;(scene.value?.actorIds || []).forEach((id) => {
    const a = project.value.actors.actorsDict[id]
    if (a) list.push(a)
  })
  return list
})
const scenes = computed(() =>
  project.value.scenes.sortList
    .map((id) => project.value.scenes.scenesDict[id])
    .filter(Boolean)
)
const procedures = computed(() => Object.values(project.value.procedures.proceduresDict || {}))
const selectedActor = computed(() =>
  store.selectedActorId ? project.value.actors.actorsDict[store.selectedActorId] : null
)
const selectedScene = computed(() =>
  store.selectedSceneId ? project.value.scenes.scenesDict[store.selectedSceneId] : null
)
const selectedProcedure = computed(() =>
  store.selectedProcedureId
    ? project.value.procedures.proceduresDict[store.selectedProcedureId]
    : null
)
const screenIndex = computed(() =>
  scene.value ? project.value.scenes.sortList.indexOf(scene.value.id) : -1
)
const audioList = computed(() => {
  const audios = project.value.audios || {}
  const dict = audios.audiosDict || {}
  const ids = audios.sortList && audios.sortList.length ? audios.sortList : Object.keys(dict)
  return ids.map((id) => dict[id]).filter(Boolean)
})
const selectedAudio = computed(() => {
  const audios = project.value.audios || {}
  return (audios.audiosDict || {})[audios.currentAudioId] || null
})
const actorScale = computed(() =>
  selectedActor.value ? Math.round(selectedActor.value.scale || 100) : 100
)
const actorPos = computed(() => {
  const actor = selectedActor.value
  const position = (actor && actor.position) || { x: 0, y: 0 }
  return {
    x: Number.isFinite(Number(position.x)) ? Number(position.x) : 0,
    y: Number.isFinite(Number(position.y)) ? Number(position.y) : 0,
    rotation: actor && Number.isFinite(Number(actor.rotation)) ? Number(actor.rotation) : 0,
  }
})
const procedureParamText = computed(() => {
  const proc = selectedProcedure.value
  if (!proc) return ''
  const typeLabel =
    proc.type === 'ROUND' ? '输出数/字符' : proc.type === 'HEXAGONAL' ? '输出布尔值' : '执行类'
  const params = proc.params || []
  const names = params
    .filter((param) => param.type !== 'Label' && param.type !== 'Icon')
    .map((param) => param.name)
  return names.length ? `${typeLabel} · ${names.join('、')}` : `${typeLabel} · 无参数`
})

watch(
  selectedActor,
  (actor) => {
    actorName.value = actor ? actor.name : ''
  },
  { immediate: true }
)

watch(
  selectedScene,
  (s) => {
    sceneName.value = s ? s.name || '' : ''
  },
  { immediate: true }
)

function thumb(styleId) {
  const style = project.value.styles.stylesDict[styleId]
  return style ? style.url : ''
}

watch(
  scene,
  (s) => {
    screenNameInput.value = s ? s.screenName || '' : ''
  },
  { immediate: true }
)

function handleAddScreen() {
  if (store.running) {
    Message.warning('运行中无法新建屏幕')
    return
  }
  store.addScreen()
}

function handleDuplicateScreen() {
  if (!scene.value) return
  if (store.running) {
    Message.warning('运行中无法复制屏幕')
    return
  }
  const copy = store.duplicateScreen(scene.value.id)
  if (copy) Message.success(`已复制为「${copy.screenName}」`)
}

function handleDeleteScreen() {
  if (!scene.value) return
  const ok = store.deleteScreen(scene.value.id)
  if (!ok) Message.warning('至少需要保留一个屏幕')
}

function handleRenameScreen(value) {
  if (!scene.value) return
  const result = store.renameCurrentScreen(scene.value.id, value)
  if (!result.ok) {
    Message.warning(result.error)
    screenNameInput.value = scene.value.screenName || ''
  }
}

function handleAddActor() {
  actorDialog.mode = 'default'
  actorDialog.fileName = ''
  actorDialog.fileUrl = ''
  actorDialog.visible = true
}

function pickActorFile() {
  const input = document.createElement('input')
  input.setAttribute('type', 'file')
  input.setAttribute('accept', 'image/*')
  input.addEventListener('change', function () {
    const file = this.files && this.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      actorDialog.fileName = file.name
      actorDialog.fileUrl = String(reader.result || '')
    })
    reader.readAsDataURL(file)
  })
  input.click()
}

function handleConfirmAddActor() {
  if (actorDialog.mode === 'file' && !actorDialog.fileUrl) {
    Message.warning('请选择本地图片')
    return
  }
  const options =
    actorDialog.mode === 'file'
      ? {
          url: actorDialog.fileUrl,
          styleName: actorDialog.fileName.replace(/\.[^.]+$/, '') || '造型1',
        }
      : {}
  const actor = createActor(project.value, '角色', options)
  actorDialog.visible = false
  store.refreshTargets()
  store.selectActor(actor.id)
}

function handleAddProcedure() {
  tab.value = 'procedures'
  store.openCreateProcedureEditor()
}

function handleEditProcedure() {
  store.openEditProcedureEditor(store.selectedProcedureId)
}

function handleRenameActor(value) {
  if (selectedActor.value) {
    selectedActor.value.name = value || '角色'
    store.refreshTargets()
  }
}

function handleRenameScene(value) {
  if (selectedScene.value) {
    selectedScene.value.name = value || '背景'
    store.refreshTargets()
  }
}

function handleDeleteActor() {
  if (!store.selectedActorId) return
  const id = store.selectedActorId
  removeActor(project.value, id)
  const next = scene.value.actorIds[0]
  if (next) store.selectActor(next)
  else store.selectScene(scene.value.id)
  store.refreshTargets()
}

function handleToggleActorVisible() {
  if (!selectedActor.value) return
  selectedActor.value.visible = selectedActor.value.visible === false
  store.touchStage()
}

function handleDeleteProcedure() {
  if (!store.selectedProcedureId) return
  store.deleteProcedure(store.selectedProcedureId)
}

function handleSelectCostume(styleId) {
  if (!selectedActor.value) return
  selectedActor.value.currentStyleId = styleId
  store.touchStage()
}

function handleSelectSceneStyle(styleId) {
  if (!selectedScene.value) return
  selectedScene.value.currentStyleId = styleId
  store.touchStage()
}

function handleActorScale(value) {
  if (!selectedActor.value) return
  const scale = Math.max(1, Number(value) || 100)
  selectedActor.value.scale = scale
  store.touchStage()
}

function handleActorTransform(key, value) {
  const actor = selectedActor.value
  if (!actor) return
  const num = Number(value)
  if (!Number.isFinite(num)) return
  if (key === 'rotation') {
    actor.rotation = num
  } else {
    actor.position = actor.position || { x: 0, y: 0 }
    actor.position[key] = num
  }
  store.touchStage()
}

function handleAddAudio() {
  const input = document.createElement('input')
  input.setAttribute('type', 'file')
  input.setAttribute('accept', 'audio/*')
  input.addEventListener('change', function () {
    const file = this.files && this.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.addEventListener('load', function () {
      const id = 'audio_' + Math.random().toString(36).slice(2, 12)
      const audios = project.value.audios
      audios.audiosDict[id] = {
        id,
        name: file.name.replace(/\.[^.]+$/, ''),
        url: this.result,
      }
      audios.sortList = audios.sortList || []
      if (!audios.sortList.includes(id)) audios.sortList.push(id)
      audios.currentAudioId = id
      store.touchToolkit()
    })
    reader.readAsDataURL(file)
  })
  input.click()
}

function handleSelectAudio(audioId) {
  project.value.audios.currentAudioId = audioId
}

function handlePreviewAudio() {
  const url = selectedAudio.value && selectedAudio.value.url
  if (!url) return
  try {
    new Audio(url).play()
  } catch (e) {
    /* ignore */
  }
}

function handleDeleteAudio() {
  const audios = project.value.audios
  const id = audios.currentAudioId
  if (!id) return
  delete audios.audiosDict[id]
  audios.sortList = (audios.sortList || []).filter((item) => item !== id)
  audios.currentAudioId = audios.sortList[0] || ''
  store.touchToolkit()
}

function addImageStyle(then) {
  const input = document.createElement('input')
  input.setAttribute('type', 'file')
  input.setAttribute('accept', 'image/*')
  input.addEventListener('change', function () {
    const file = this.files && this.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.addEventListener('load', function () {
      const id = 'style_' + Math.random().toString(36).slice(2, 12)
      project.value.styles.stylesDict[id] = {
        id,
        url: this.result,
        name: file.name.replace(/\.[^.]+$/, ''),
      }
      then(id)
      store.refreshTargets()
    })
    reader.readAsDataURL(file)
  })
  input.click()
}

function handleAddCostume() {
  if (!selectedActor.value) return
  addImageStyle((id) => {
    selectedActor.value.styles.push(id)
    selectedActor.value.currentStyleId = id
    store.touchStage()
  })
}

function handleAddSceneStyle() {
  if (!selectedScene.value) return
  addImageStyle((id) => {
    selectedScene.value.styles.push(id)
    selectedScene.value.currentStyleId = id
    store.touchStage()
  })
}

function deleteOwnerStyle(owner, styleId) {
  if (!owner || !Array.isArray(owner.styles)) return
  if (owner.styles.length <= 1) {
    Message.warning('至少保留一个造型')
    return
  }
  const index = owner.styles.indexOf(styleId)
  if (index < 0) return
  owner.styles.splice(index, 1)
  if (owner.currentStyleId === styleId) {
    owner.currentStyleId = owner.styles[Math.min(index, owner.styles.length - 1)]
  }
  const projectValue = project.value
  const usedElsewhere =
    Object.values(projectValue.actors.actorsDict || {}).some(
      (actor) => actor.id !== owner.id && (actor.styles || []).includes(styleId)
    ) ||
    Object.values(projectValue.scenes.scenesDict || {}).some(
      (sceneItem) => sceneItem.id !== owner.id && (sceneItem.styles || []).includes(styleId)
    )
  if (!usedElsewhere) delete projectValue.styles.stylesDict[styleId]
  store.refreshTargets()
}

function handleDeleteCostume(styleId) {
  deleteOwnerStyle(selectedActor.value, styleId)
}

function handleDeleteSceneStyle(styleId) {
  deleteOwnerStyle(selectedScene.value, styleId)
}
</script>

<style lang="less">
.sprite-panel {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;

  box-sizing: border-box;
  width: 100%;
  padding: 8px 10px 12px;
  overflow-y: auto;

  background: var(--color-bg-2);

  &,
  * {
    box-shadow: none !important;
    text-shadow: none !important;
  }
}

.sprite-switch {
  display: flex;
  flex: none;
  gap: 4px;
  padding: 0 2px 6px;

  button {
    cursor: pointer;
    flex: 1;

    padding: 6px 0;

    font-size: 12px;
    color: var(--color-text-2);

    background: transparent;
    border: none;
    border-radius: 6px;

    transition:
      color 150ms ease,
      background-color 150ms ease;
  }

  button:hover {
    background: var(--color-fill-2);
  }

  button.active {
    font-weight: 600;
    color: rgb(var(--primary-6));
    background: var(--color-fill-2);
  }
}

.sprite-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  align-content: flex-start;

  max-height: 150px;
  padding: 4px 2px;
  overflow-y: auto;

  animation: sprite-panel-in 220ms ease both;
}

.sprite-item {
  cursor: pointer;

  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: center;

  width: 72px;
  min-height: 71px;
  padding: 4px;

  border: 1px solid transparent;
  border-radius: 8px;

  transition:
    background-color 150ms ease,
    border-color 150ms ease;

  &:hover {
    background: var(--color-fill-2);
  }

  &.selected {
    background: rgba(var(--primary-1));
    border-color: rgb(var(--primary-5));
  }

  .sprite-name {
    overflow: hidden;

    width: 100%;

    font-size: 11px;
    color: var(--color-text-2);
    text-align: center;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.sprite-thumb {
  position: relative;

  display: flex;
  align-items: center;
  justify-content: center;

  width: 44px;
  height: 44px;

  background: var(--color-fill-2);
  border-radius: 8px;

  img {
    max-width: 40px;
    max-height: 40px;
    object-fit: contain;
  }
}

.sprite-item.is-hidden .sprite-thumb img {
  opacity: 0.35;
}

.sprite-hidden-badge {
  position: absolute;
  right: -3px;
  bottom: -3px;

  display: flex;
  align-items: center;
  justify-content: center;

  width: 16px;
  height: 16px;

  font-size: 10px;
  color: var(--color-text-3);

  background: var(--color-bg-2);
  border: 1px solid var(--color-border-2);
  border-radius: 50%;
}

.scene-thumb img {
  width: 40px;
  height: 40px;
  object-fit: cover;
  border-radius: 6px;
}

.proc-thumb {
  font-size: 20px;
  font-weight: 600;
  color: rgb(var(--primary-6));
}

.audio-thumb {
  font-size: 20px;
  color: rgb(var(--primary-6));
}

.proc-param-label {
  font-size: 12px;
  color: var(--color-text-3);
}

.sprite-placeholder {
  font-size: 18px;
  color: var(--color-text-4);
}

.sprite-add {
  cursor: pointer;

  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: center;

  width: 72px;
  min-height: 71px;
  padding: 4px;

  font-size: 11px;
  color: var(--color-text-3);

  background: transparent;
  border: 1px dashed var(--color-border-3);
  border-radius: 8px;

  transition:
    color 150ms ease,
    border-color 150ms ease;

  &:hover {
    color: rgb(var(--primary-6));
    border-color: rgb(var(--primary-5));
  }

  .sprite-add-thumb {
    display: flex;
    align-items: center;
    justify-content: center;

    width: 44px;
    height: 44px;

    font-size: 18px;

    border-radius: 8px;
  }
}

.costume-panel {
  padding-top: 8px;
  border-top: 1px solid var(--color-border-2);

  animation: sprite-panel-in 220ms ease both;
}

.actor-props {
  margin-top: 8px;
  padding: 10px;

  background: var(--color-fill-1);
  border: 1px solid var(--color-border-2);
  border-radius: 10px;

  animation: sprite-panel-in 220ms ease both;
}

.props-head {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.props-thumb {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;

  width: 52px;
  height: 52px;

  background: var(--color-bg-2);
  border: 1px solid var(--color-border-2);
  border-radius: 10px;

  img {
    max-width: 44px;
    max-height: 44px;
    object-fit: contain;
  }
}

.props-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;

  min-width: 0;
}

.props-name-row {
  display: flex;
  gap: 2px;
  align-items: center;
}

.props-name {
  flex: 1;
  min-width: 0;

  .arco-input {
    font-weight: 500;
  }
}

.props-toggle,
.props-delete {
  flex: none;
}

.props-size {
  display: flex;
  gap: 8px;
  align-items: center;
}

.props-size-label {
  flex: none;

  font-size: 12px;
  color: var(--color-text-3);
}

.props-size-slider {
  flex: 1;

  min-width: 60px;
}

.props-size-value {
  flex: none;

  box-sizing: border-box;
  min-width: 44px;
  padding: 1px 6px;

  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-2);
  text-align: center;

  background: var(--color-bg-2);
  border-radius: 6px;
}

.props-section {
  padding-top: 10px;
  margin-top: 10px;
  border-top: 1px dashed var(--color-border-2);
}

.props-transform {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.props-field {
  display: flex;
  flex-direction: column;
  gap: 4px;

  min-width: 0;
}

.props-field-label {
  padding-left: 2px;

  font-size: 11px;
  line-height: 1;
  color: var(--color-text-3);
}

.props-transform .props-field-input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding-right: 6px;
  padding-left: 6px;

  font-size: 12px;

  .arco-input {
    padding-right: 0;
    padding-left: 0;

    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .arco-input-suffix {
    padding-left: 2px;

    font-size: 11px;
    color: var(--color-text-3);
  }
}

.costume-header {
  display: flex;
  align-items: center;
  justify-content: space-between;

  margin-bottom: 6px;
}

.screen-manage-header {
  gap: 6px;
}

.screen-name-input {
  flex: 1;
  min-width: 0;
  max-width: 140px;
}

.screen-meta {
  margin-top: 8px;
  font-size: 12px;
  color: var(--color-text-3);
}

.scene-label {
  font-size: 12px;
  color: var(--color-text-2);
}

.costume-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;

  padding: 2px;
}

.costume-add {
  cursor: pointer;

  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;

  width: 46px;
  height: 46px;

  font-size: 16px;
  color: var(--color-text-3);

  background: transparent;
  border: 2px dashed var(--color-border-3);
  border-radius: 8px;

  transition:
    color 150ms ease,
    border-color 150ms ease,
    background-color 150ms ease;

  &:hover {
    color: rgb(var(--primary-6));
    background: var(--color-fill-1);
    border-color: rgb(var(--primary-5));
  }
}

.costume-item {
  cursor: pointer;
  position: relative;

  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;

  width: 46px;
  height: 46px;

  background: var(--color-bg-2);
  border: 1px solid var(--color-border-2);
  border-radius: 8px;

  transition: border-color 150ms ease;

  &:hover {
    border-color: rgb(var(--primary-3));
  }

  &.selected {
    border-color: rgb(var(--primary-5));
  }

  img {
    max-width: 38px;
    max-height: 38px;
    object-fit: contain;
  }
}

.costume-remove {
  cursor: pointer;

  position: absolute;
  top: 1px;
  right: 1px;

  display: flex;
  align-items: center;
  justify-content: center;

  width: 16px;
  height: 16px;
  padding: 0;

  font-size: 10px;
  color: var(--color-text-2);
  pointer-events: none;

  background: var(--color-bg-1);
  border: 1px solid var(--color-border-2);
  border-radius: 50%;

  opacity: 0;

  transition:
    opacity 120ms ease,
    color 120ms ease,
    border-color 120ms ease;
}

.costume-item:hover .costume-remove,
.costume-item.selected .costume-remove,
.costume-remove:focus-visible {
  pointer-events: auto;
  opacity: 1;
}

.costume-remove:hover {
  color: rgb(var(--danger-6));
  border-color: rgb(var(--danger-6));
}

@keyframes sprite-panel-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.actor-create {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.actor-create-options {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.actor-create-file {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;

  padding: 12px;

  background: var(--color-fill-2);
  border-radius: 8px;
}

.actor-create-file-info {
  flex: 1;
  min-width: 0;
  font-size: 12px;
}

.actor-create-filename {
  display: block;
  overflow: hidden;
  color: var(--color-text-1);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.actor-create-hint {
  color: var(--color-text-3);
}

.actor-create-preview {
  width: 100%;
  max-height: 140px;
  object-fit: contain;
}
</style>
