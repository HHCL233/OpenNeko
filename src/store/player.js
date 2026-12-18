import { useCookies } from '@vueuse/integrations/useCookies'
import { ref } from 'vue'

const cookies = useCookies(['player'])

/** 播放器设置：none / official cookie 保持同步。 */
export const playerMode = ref(cookies.get('player') || 'none')

export function setPlayerMode(value) {
  playerMode.value = value
  cookies.set('player', value)
}
