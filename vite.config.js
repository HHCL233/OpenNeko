/* eslint-env node */
import { vitePluginForArco } from '@arco-plugins/vite-vue'
import vue from '@vitejs/plugin-vue'
import copy from 'rollup-plugin-copy'
import visualizer from 'rollup-plugin-visualizer'
import { defineConfig } from 'vite'
import viteCompression from 'vite-plugin-compression'
import { VitePWA } from 'vite-plugin-pwa'

const rawBase = process.env.VITE_BASE || '/'
const base = `${rawBase.startsWith('/') ? rawBase : `/${rawBase}`}`.replace(/\/?$/, '/')

export default defineConfig({
  base,
  plugins: [
    vue(),
    vitePluginForArco({ theme: '@arco-themes/vue-boxy', style: true }),
    copy({
      targets: [
        { src: './src/assets/openneko.png', dest: './dist' },
        { src: './src/assets/openneko-maskable.png', dest: './dist' },
        { src: './src/assets/favicon.ico', dest: './dist' },
        { src: './node_modules/blockly/media/*', dest: './dist/media' }
      ],
      hook: 'writeBundle'
    }),
    VitePWA({
      mode: 'production',
      base,
      registerType: 'prompt',
      injectRegister: 'auto',
      workbox: {
        // 不要用预缓存的 index.html 响应所有导航：官方播放器 iframe 也是导航请求，
        // 被回退成编辑器页面后舞台上就会显示编辑器而非播放器
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: /.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'openneko-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 30
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      },
      manifest: {
        name: 'OpenNeko',
        short_name: 'OpenNeko',
        description: 'KittenN 风格的图形化编程编辑器，作品格式与 KittenN 互通。',
        theme_color: '#4062f6',
        start_url: base,
        id: 'openneko',
        icons: [
          {
            src: 'openneko.png',
            sizes: '512x512',
            purpose: 'any'
          },
          {
            src: 'openneko-maskable.png',
            sizes: '512x512',
            purpose: 'maskable'
          },
          {
            src: 'favicon.ico',
            sizes: '64x64'
          }
        ]
      }
    }),
    viteCompression({
      threshold: 1024 * 1024
    }),
    visualizer()
  ]
})
