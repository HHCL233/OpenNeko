<template>
  <div class="sprite-panel">
    <div class="sprite-switch">
      <button :class="{ active: tab === 'actors' }" @click="tab = 'actors'">角色</button>
      <button :class="{ active: tab === 'scenes' }" @click="tab = 'scenes'">背景</button>
      <button :class="{ active: tab === 'audios' }" @click="tab = 'audios'">声音</button>
      <button :class="{ active: tab === 'procedures' }" @click="tab = 'procedures'">函数</button>
    </div>

    <div v-show="tab === 'actors'" class="sprite-list">
      <div
        v-for="actor in actors"
        :key="actor.id"
        class="sprite-item"
        :class="{ selected: store.selectedActorId === actor.id }"
        @click="store.selectActor(actor.id)"
      >
        <div class="sprite-thumb">
          <img v-if="thumb(actor.currentStyleId)" :src="thumb(actor.currentStyleId)" alt="" />
          <span v-else class="sprite-placeholder">?</span>
        </div>
        <span class="sprite-name">{{ actor.name }}</span>
      </div>
      <button class="sprite-add" @click="handleAddActor">
        <span class="sprite-add-thumb"><icon-plus /></span>
        <span>添加角色</span>
      </button>
    </div>

    <div v-show="tab === 'scenes'" class="sprite-list">
      <div
        v-for="scene in scenes"
        :key="scene.id"
        class="sprite-item scene-item"
        :class="{ selected: store.selectedSceneId === scene.id }"
        @click="store.selectScene(scene.id)"
      >
        <div class="sprite-thumb scene-thumb">
          <img v-if="thumb(scene.currentStyleId)" :src="thumb(scene.currentStyleId)" alt="" />
          <span v-else class="sprite-placeholder">?</span>
        </div>
        <span class="sprite-name">{{ scene.name }}</span>
      </div>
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
      v-if="tab === 'actors' && selectedActor"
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
            <a-popconfirm content="确定删除这个角色吗？" @ok="handleDeleteActor">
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
              :max="400"
              :show-tooltip="false"
              @change="handleActorScale"
            />
            <span class="props-size-value">{{ actorScale }}%</span>
          </div>
        </div>
      </div>

      <div class="props-section">
        <div class="props-section-head">
          <span class="props-section-title">造型</span>
          <span class="props-section-count">{{ selectedActor.styles.length }}</span>
        </div>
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
            </div>
            <button class="costume-add" title="添加造型" @click="handleAddCostume">
              <icon-plus />
            </button>
          </div>
        </a-scrollbar>
      </div>
    </div>
    <div
      v-else-if="tab === 'scenes' && selectedScene"
      :key="'scene-' + selectedScene.id"
      class="costume-panel"
    >
      <div class="costume-header">
        <span class="scene-label">背景：{{ selectedScene.name }}</span>
        <a-space>
          <a-tooltip content="添加背景图片">
            <a-button type="text" size="mini" @click="handleAddSceneStyle">
              <template #icon><icon-plus /></template>
            </a-button>
          </a-tooltip>
        </a-space>
      </div>
      <a-scrollbar style="overflow: auto; max-height: 120px">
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
          </div>
        </div>
      </a-scrollbar>
    </div>
    <div
      v-else-if="tab === 'procedures' && selectedProcedure"
      :key="'procedure-' + selectedProcedure.id"
      class="costume-panel"
    >
      <div class="costume-header">
        <span class="scene-label">函数：{{ selectedProcedure.name }}</span>
        <a-space>
          <span class="proc-param-label">{{ procedureParamText }}</span>
          <a-popconfirm content="确定删除这个函数吗？" @ok="handleDeleteProcedure">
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
          <a-popconfirm content="确定删除这个声音吗？" @ok="handleDeleteAudio">
            <a-button type="text" size="mini" status="danger">
              <template #icon><icon-delete /></template>
            </a-button>
          </a-popconfirm>
        </a-space>
      </div>
    </div>
  </div>
</template>

<script setup>
import { IconDelete, IconPlayArrow, IconPlus } from '@arco-design/web-vue/es/icon'
import * as Blockly from 'blockly'
import { computed, ref, watch } from 'vue'

import { createActor, removeActor } from '../kitten/model'
import { useStore } from '../store/store'

const store = useStore()
const tab = ref('actors')
const actorName = ref('')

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
const procedureParamText = computed(() => {
  const params = (selectedProcedure.value && selectedProcedure.value.params) || []
  const names = params
    .filter((param) => param.type !== 'Label' && param.type !== 'Icon')
    .map((param) => param.name)
  if (!names.length) return '无参数'
  return names.join('、')
})

watch(
  selectedActor,
  (actor) => {
    actorName.value = actor ? actor.name : ''
  },
  { immediate: true }
)

function thumb(styleId) {
  const style = project.value.styles.stylesDict[styleId]
  return style ? style.url : ''
}

function handleAddActor() {
  const actor = createActor(project.value, '角色')
  store.refreshTargets()
  store.selectActor(actor.id)
}

function handleAddProcedure() {
  Blockly.dialog.prompt('函数名：', '函数1', (name) => {
    if (!name) return
    Blockly.dialog.prompt('参数（用逗号分隔，可留空）：', '', (paramText) => {
      const params = String(paramText || '')
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean)
      tab.value = 'procedures'
      store.createProcedure(name, params)
    })
  })
}

function handleRenameActor(value) {
  if (selectedActor.value) {
    selectedActor.value.name = value || '角色'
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
  const scale = Math.min(400, Math.max(1, Number(value) || 100))
  selectedActor.value.scale = scale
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
    border-color 150ms ease,
    box-shadow 150ms ease,
    transform 150ms ease;

  &:hover {
    background: var(--color-fill-2);
    box-shadow: 0 4px 10px rgb(15 23 42 / 8%);
    transform: translateY(-1px);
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
    border-color 150ms ease,
    box-shadow 150ms ease,
    transform 150ms ease;

  &:hover {
    color: rgb(var(--primary-6));
    border-color: rgb(var(--primary-5));
    box-shadow: 0 4px 10px rgb(15 23 42 / 8%);
    transform: translateY(-1px);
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
  padding-top: 8px;
  border-top: 1px solid var(--color-border-2);

  animation: sprite-panel-in 220ms ease both;
}

.props-head {
  display: flex;
  gap: 10px;
  align-items: flex-start;

  padding: 2px 2px 10px;
}

.props-thumb {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;

  width: 56px;
  height: 56px;

  background: var(--color-fill-2);
  border-radius: 10px;

  img {
    max-width: 50px;
    max-height: 50px;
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
  gap: 4px;
  align-items: center;
}

.props-name {
  flex: 1;
  min-width: 0;
}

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
  color: var(--color-text-2);
}

.props-size-slider {
  flex: 1;

  min-width: 60px;
}

.props-size-value {
  flex: none;

  box-sizing: border-box;
  min-width: 46px;
  padding: 1px 6px;

  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-2);
  text-align: center;

  background: var(--color-fill-2);
  border-radius: 6px;
}

.props-section {
  padding: 8px 2px 0;
  border-top: 1px dashed var(--color-border-2);
}

.props-section-head {
  display: flex;
  gap: 6px;
  align-items: baseline;

  margin-bottom: 6px;
}

.props-section-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-1);
}

.props-section-count {
  font-size: 11px;
  color: var(--color-text-3);
}

.costume-header {
  display: flex;
  align-items: center;
  justify-content: space-between;

  margin-bottom: 6px;

  .scene-label {
    font-size: 12px;
    color: var(--color-text-2);
  }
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

  display: flex;
  align-items: center;
  justify-content: center;

  width: 46px;
  height: 46px;

  background: var(--color-fill-2);
  border: 2px solid transparent;
  border-radius: 8px;

  transition:
    border-color 150ms ease,
    box-shadow 150ms ease,
    transform 150ms ease;

  &:hover {
    box-shadow: 0 4px 10px rgb(15 23 42 / 8%);
    transform: translateY(-1px);
  }

  &.selected {
    border-color: rgb(var(--primary-5));
  }

  img {
    max-width: 40px;
    max-height: 40px;
    object-fit: contain;
  }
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
</style>
