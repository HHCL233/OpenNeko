import { useCookies } from '@vueuse/integrations/useCookies'
import { ref } from 'vue'

const cookies = useCookies(['player'])

/** 播放器设置：none / official cookie 保持同步（旧的 nekoc 等取值回退为 none）。 */
export const playerMode = ref(cookies.get('player') === 'official' ? 'official' : 'none')

export function setPlayerMode(value) {
  const mode = value === 'official' ? 'official' : 'none'
  playerMode.value = mode
  cookies.set('player', mode)
}
