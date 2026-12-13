<template>
  <aside class="codespace">
    <div class="codespace-header">
      <span>作品数据</span>
      <a-button type="text" size="mini" @click="store.hasLayoutSider = false">
        <template #icon><icon-close /></template>
      </a-button>
    </div>
    <a-scrollbar class="codespace-body" style="overflow: auto">
      <pre>{{ code }}</pre>
    </a-scrollbar>
  </aside>
</template>

<script setup>
import { IconClose } from '@arco-iconbox/vue-boxy'
import { computed } from 'vue'

import { useStore } from '../store/store'

const store = useStore()

const code = computed(() => {
  const target = store.targetData()
  if (!target) return '未选择角色'
  return JSON.stringify(
    {
      target: store.currentTarget,
      blocks: target.nekoBlockJsonList || [],
      comments: target.comments || {},
    },
    null,
    2
  )
})
</script>

<style lang="less">
.codespace {
  display: flex;
  flex-direction: column;

  width: 34%;
  min-width: 280px;
  max-width: 60%;
  height: 100%;

  background: var(--color-bg-2);
  border-left: 1px solid var(--color-border-2);
}

.codespace-header {
  display: flex;
  align-items: center;
  justify-content: space-between;

  padding: 8px 10px 8px 16px;

  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-2);

  border-bottom: 1px solid var(--color-border-2);
}

.codespace-body {
  flex: 1;
  padding: 12px 16px;

  pre {
    margin: 0;

    font-family: JetBrainsMono, ui-monospace, monospace;
    font-size: 12px;
    line-height: 1.5;
    color: var(--color-text-2);
    white-space: pre-wrap;
    word-break: break-all;
  }
}
</style>
