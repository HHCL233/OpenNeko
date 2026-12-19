<template>
  <a-modal v-model:visible="visible" width="auto" :footer="false">
    <template #title>设置</template>
    <div id="modal-content">
      <a-space>
        <p>积木盒宽度</p>
        <a-radio-group :model-value="flyoutMode" @change="handleFlyoutChange" type="button">
          <a-radio value="full">适应</a-radio>
          <a-radio value="fixed">固定</a-radio>
        </a-radio-group>
      </a-space>
      <a-space>
        <p>深浅设置</p>
        <a-select :model-value="themeMode" @change="handleThemeChange" style="text-align: justify">
          <a-option value="light">
            <template #icon>
              <IconLight />
            </template>
            <template #default>白天模式</template>
          </a-option>
          <a-option value="dark">
            <template #icon>
              <IconDark />
            </template>
            <template #default>黑夜模式</template>
          </a-option>
          <a-option value="auto">
            <template #icon>
              <IconAuto />
            </template>
            <template #default>跟随系统</template>
          </a-option>
        </a-select>
      </a-space>
      <a-space>
        <p>主题</p>
        <a-select
          :model-value="visualTheme"
          style="text-align: justify"
          @change="handleVisualThemeChange"
        >
          <a-option value="classic">经典</a-option>
          <a-option value="pop">流行</a-option>
          <a-option value="square">直角主义</a-option>
        </a-select>
      </a-space>
      <a-space>
        <p>播放器</p>
        <a-select :model-value="playerMode" style="width: 190px" @change="handlePlayerChange">
          <a-option value="none" label="无">
            <a-tooltip content="不使用播放器" position="right">
              <span class="player-option-label">无</span>
            </a-tooltip>
          </a-option>
          <a-option value="official" label="官方（实验性）">
            <a-tooltip content="官方" position="right">
              <span class="player-option-label">官方（实验性）</span>
            </a-tooltip>
          </a-option>
        </a-select>
      </a-space>
    </div>
    <template #footer>
      <span style="color: var(--color-text-4)">Powered By Boxy</span>
    </template>
  </a-modal>
</template>

<script setup>
import { IconAuto, IconDark, IconLight } from '@arco-iconbox/vue-boxy'
import { useCookies } from '@vueuse/integrations/useCookies'
import { onMounted, ref } from 'vue'

import { playerMode, setPlayerMode } from '../store/player'

const cookies = useCookies(['flyout', 'theme', 'visualTheme'])
const visible = ref(false)
const flyoutMode = ref(cookies.get('flyout') || 'full')
const themeMode = ref(cookies.get('theme') || 'auto')
const visualTheme = ref(cookies.get('visualTheme') || 'classic')

function handleClick() {
  visible.value = true
}

function setFlyout() {
  const flyout = document.querySelector('div.injectionDiv > svg.blocklyFlyout')
  if (flyout) {
    flyout.style.width = '320px'
  }
}

function handleFlyoutChange(value) {
  setFlyout()
  flyoutMode.value = value
  cookies.set('flyout', value)
}

function setTheme(value) {
  let theme = value
  if (value === 'auto') {
    theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  document.body.setAttribute('arco-theme', theme)
}

function handleThemeChange(value) {
  setTheme(value)
  themeMode.value = value
  cookies.set('theme', value)
}

function setVisualTheme(value) {
  document.body.setAttribute('data-kn-theme', ['pop', 'square'].includes(value) ? value : 'classic')
}

function handleVisualThemeChange(value) {
  setVisualTheme(value)
  visualTheme.value = value
  cookies.set('visualTheme', value)
}

function handlePlayerChange(value) {
  setPlayerMode(value)
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (event) {
  if (themeMode.value === 'auto') {
    setTheme(event.matches ? 'dark' : 'light')
  }
})

onMounted(() => {
  let style = document.createElement('style')
  style.innerHTML =
    '* { transition: color ease 50ms, background-color ease 200ms, border ease 300ms, border-radius ease 200ms, box-shadow ease 200ms; }'
  document.head.appendChild(style)
})

setTheme(cookies.get('theme') || 'auto')
setVisualTheme(cookies.get('visualTheme') || 'classic')

defineExpose({ handleClick })
</script>

<style>
#modal-content > div {
  justify-content: space-between;
  width: 100%;

  -webkit-tap-highlight-color: transparent;
}

.arco-select-dropdown .arco-select-option .arco-select-option-content:has(.player-option-label) {
  flex: 1;
}

.player-option-label {
  display: block;
  width: 100%;
}
</style>
