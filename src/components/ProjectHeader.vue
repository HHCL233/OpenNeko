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
      <a-button type="text" size="small" title="关于" @click="aboutVisible = true">
        <template #icon><icon-info-circle /></template>
      </a-button>
    </div>
  </header>
  <Settings ref="settingsRef" />
  <a-modal v-model:visible="aboutVisible" width="420px" :footer="false" title="关于">
    <div class="kn-about">
      <img class="kn-about-logo" alt="OpenNeko" src="../assets/openneko.png" />
      <div class="kn-about-name">OpenNeko</div>
      <div class="kn-about-version">版本 {{ appVersion }}</div>
      <div class="kn-about-rows">
        <div class="kn-about-row">
          <span>积木引擎</span>
          <span>Blockly 13.5.1</span>
        </div>
        <div class="kn-about-row">
          <span>界面框架</span>
          <span>Vue 3 · Arco Design</span>
        </div>
        <div class="kn-about-row">
          <span>开源协议</span>
          <span>Apache-2.0</span>
        </div>
        <div class="kn-about-row">
          <span>特别感谢</span>
          <a href="https://gitee.com/cocotais/boxy" target="_blank" rel="noopener noreferrer">Boxy</a>
        </div>
      </div>
      <p class="kn-about-note">本工具为第三方开源项目，与 KittenN 官方无关。</p>
    </div>
  </a-modal>
</template>

<script setup>
import { Message } from '@arco-design/web-vue'
import {
  IconFile,
  IconFolder,
  IconInfoCircle,
  IconSave,
  IconSettings,
} from '@arco-design/web-vue/es/icon'
import { ref, watch } from 'vue'

import { version as appVersion } from '../../package.json'
import { exportProject } from '../kitten/model'
import { useStore } from '../store/store'
import Settings from './Settings.vue'

const store = useStore()
const settingsRef = ref()
const aboutVisible = ref(false)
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
  if (store.aiLock.active) {
    Message.warning('AI 正在编辑，请先停止或等待完成')
    return
  }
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
  if (store.aiLock.active) {
    Message.warning('AI 正在编辑，请先停止或等待完成')
    return
  }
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

.kn-about {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px 0 4px;
  color: var(--color-text-1);
  text-align: center;

  .kn-about-logo {
    width: 64px;
    height: 64px;
    border-radius: 16px;
  }

  .kn-about-name {
    margin-top: 12px;
    font-size: 20px;
    font-weight: 600;
    line-height: 28px;
  }

  .kn-about-version {
    margin-top: 2px;
    font-size: 13px;
    color: var(--color-text-3);
  }

  .kn-about-rows {
    width: 100%;
    margin-top: 16px;
    padding: 4px 12px;
    box-sizing: border-box;
    background: var(--color-fill-2);
    border-radius: var(--border-radius-medium);
  }

  .kn-about-row {
    display: flex;
    justify-content: space-between;
    padding: 8px 0;
    font-size: 13px;

    span:first-child {
      color: var(--color-text-3);
    }

    span:last-child {
      color: var(--color-text-1);
    }

    a {
      color: rgb(var(--primary-6));
      text-decoration: none;

      &:hover {
        color: rgb(var(--primary-5));
        text-decoration: underline;
      }
    }
  }

  .kn-about-note {
    margin: 12px 0 0;
    font-size: 12px;
    color: var(--color-text-4);
  }
}
</style>
