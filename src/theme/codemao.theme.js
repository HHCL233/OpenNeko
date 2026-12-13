import * as Blockly from 'blockly'

/**
 * 颜色取自 KittenN（kn.codemao.cn）的 NEKO_THEME：
 * 积木 fill/border 对应 block_color，分类图标用各分类的 iconColor。
 */
const BLOCK_COLORS = {
  events: ['#608fee', '#496eb8'], // BLUE_3
  control: ['#68cdff', '#53a2c9'], // BLUE_1
  control_value: ['#39a4ff', '#2880cb'], // BLUE_7（遍历当前数字）
  actions: ['#f46767', '#bf5050'], // RED_2
  appearance: ['#e76cea', '#b353b5'], // PURPLE_1
  animation: ['#ff895f', '#c96c4b'], // RED_1
  interaction: ['#c769ff', '#9e53c9'], // PURPLE_2（对话/询问）
  audio: ['#a073ff', '#7e5bc9'], // PURPLE_3（声音）
  pen: ['#2bc9a7', '#1f947b'], // GREEN_6
  sensing: ['#77d657', '#51ad2f'], // GREEN_3
  operator: ['#feae8a', '#e58b63'], // ORANGE_3
  variable: ['#fdab3d', '#c99342'], // ORANGE_2
  variable_script: ['#fc942c', '#c77422'], // ORANGE_5
  list: ['#f3c220', '#d1a100'], // ORANGE_1
  function: ['#723fff', '#5123d4'], // PROCEDURE_1
  function_param: ['#39a4ff', '#2880cb'], // PARAM_BLOCK_COLOR
  utility: ['#cac7d8', '#a9a4bd'], // GRAY_1
}

/** 工具箱分类图标的颜色（KittenN 各分类的 iconColor）。 */
const CATEGORY_COLORS = {
  events: '#608fee',
  control: '#68cdff',
  actions: '#f46767',
  appearance: '#f982ce',
  animation: '#ff895f',
  interaction: '#c769ff',
  audio: '#a073ff',
  pen: '#50d0bc',
  sensing: '#91d644',
  operator: '#ffa57c',
  variable: '#feb344',
  list: '#f9cc37',
  function: '#717cee',
  utility: '#cac7d8',
}

const blockStyles = {}
const categoryStyles = {}
Object.entries(BLOCK_COLORS).forEach(([name, [primary, tertiary]]) => {
  blockStyles[name] = { colourPrimary: primary, colourTertiary: tertiary }
})
Object.entries(CATEGORY_COLORS).forEach(([name, colour]) => {
  categoryStyles[name] = { colour }
})

let codemaoTheme = Blockly.Theme.defineTheme('codemao', {
  base: Blockly.Themes.Zelos,
  blockStyles,
  categoryStyles,
})

export default codemaoTheme

