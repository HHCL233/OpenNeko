<template>
  <header class="kn-header">
    <div class="kn-header-left">
      <img class="kn-logo" alt="Logo" src="../assets/openneko.png" />
      <a-input
        v-model="projectName"
        class="kn-project-name"
        size="mini"
        @change="handleNameChange"
      />
    </div>
    <div class="kn-header-actions">
      <a-button type="text" size="small" @click="handleNew">
        <template #icon><icon-file /></template>
        新建
      </a-button>
      <a-button type="text" size="small" @click="handleOpen">
        <template #icon><icon-folder /></template>
        打开
      </a-button>
      <a-button type="text" size="small" @click="handleSave">
        <template #icon><icon-save /></template>
        保存
      </a-button>
      <a-divider direction="vertical" />
      <a-button type="text" size="small" @click="settingsRef?.handleClick()">
        <template #icon><icon-settings /></template>
      </a-button>
    </div>
  </header>
  <Settings ref="settingsRef" />
</template>

<script setup>
import { Message } from '@arco-design/web-vue'
import { IconFile, IconFolder, IconSave, IconSettings } from '@arco-design/web-vue/es/icon'
import { ref, watch } from 'vue'

import { exportProject } from '../kitten/model'
import { useStore } from '../store/store'
import Settings from './Settings.vue'

const store = useStore()
const settingsRef = ref()
const projectName = ref(store.project.projectName)

watch(
  () => store.project.projectName,
  (name) => {
    projectName.value = name
  }
)

function handleNameChange(value) {
  store.project.projectName = value || '我的作品'
}

function handleNew() {
  if (!window.confirm('新建作品会清空当前编辑内容，确定继续吗？')) return
  store.resetProject()
}

function handleSave() {
  store.saveCurrentWorkspace()
  const text = JSON.stringify(exportProject(store.project), null, 2)
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${store.project.projectName || '我的作品'}.bcmkn`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  Message.success('已保存到电脑')
}

function handleOpen() {
  const input = document.createElement('input')
  input.setAttribute('type', 'file')
  input.setAttribute('accept', '.bcmkn,.bcmkm,.json')
  input.addEventListener('change', function () {
    const file = this.files && this.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.addEventListener('load', function () {
      try {
        const project = JSON.parse(this.result)
        store.replaceProject(project)
        Message.success('作品已打开')
      } catch (e) {
        Message.error('打开失败：不是有效的 KittenN 作品文件')
      }
    })
    reader.readAsText(file)
  })
  input.click()
}
</script>

<style lang="less">
.kn-header {
  display: flex;
  align-items: center;
  justify-content: space-between;

  box-sizing: border-box;
  height: 56px;
  padding: 0 16px;

  background: var(--color-bg-2);
  border-bottom: 1px solid var(--color-border-2);
}

.kn-header-left {
  display: flex;
  gap: 10px;
  align-items: center;

  .kn-logo {
    width: 32px;
    height: 32px;
    border-radius: 8px;
  }

  .kn-project-name {
    width: 200px;
  }

  :deep(.arco-input-wrapper) {
    background: transparent;
  }
}

.kn-header-actions {
  display: flex;
  gap: 6px;
  align-items: center;
}
</style>
