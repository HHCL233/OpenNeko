<script setup>
import { useMutationObserver } from '@vueuse/core'
import { useCookies } from '@vueuse/integrations/useCookies'
import * as Blockly from 'blockly'
import { onMounted } from 'vue'

import superellipse from '../assets/superellipse.svg'

// https://blocklycodelabs.dev/codelabs/custom-toolbox/index.html?index=..%2F..index#0

class ToolCategory extends Blockly.ToolboxCategory {
  /**
   * 类标签选中样式。
   * @method
   * @param {boolean} isSelected
   */
  setSelected = (isSelected) => {
    if (!this.rowDiv_) return
    // Blockly 13 的类名是 blocklyToolboxCategoryLabel，旧版是 blocklyTreeLabel。
    const labelDom =
      this.labelDom_ ||
      this.rowDiv_.querySelector(
        '.blocklyToolboxCategoryLabel, .blocklyTreeLabel'
      )
    if (isSelected) {
      this.rowDiv_.style.backgroundColor = 'rgb(var(--primary-5))'
      if (labelDom) labelDom.style.color = 'var(--color-white)'
    } else {
      this.rowDiv_.style.backgroundColor = ''
      if (labelDom) labelDom.style.color = ''
    }

    Blockly.utils.aria.setState(this.htmlDiv_, Blockly.utils.aria.State.SELECTED, isSelected)
  }

  /**
   * 创建 iconpark 的 DOM。
   * @method
   * @returns {HTMLElement} 返回一个 iconpark 标签。
   * @private
   */
  createIconDom_ = () => {
    const img = document.createElement('iconpark-icon')
    img.name = this.toolboxItemDef_.categorystyle
    img.size = '18'
    img.style = `
      -webkit-mask-size: 100% 100%;
      -webkit-mask-image: url(${superellipse});
      mask-size: 100% 100%;
      mask-image: url(${superellipse});
      color: white;
    `
    return img
  }

  /**
   * 覆盖 iconpark 的颜色。
   * @param colour
   * @private
   */
  addColourBorder_(colour) {
    const icon = this.iconDom_ || this.rowDiv_?.children[0]?.children[0]
    if (icon && colour) icon.style.backgroundColor = colour
  }
}

// 注册用户工具箱。
Blockly.registry.register(
  Blockly.registry.Type.TOOLBOX_ITEM,
  Blockly.ToolboxCategory.registrationName,
  ToolCategory,
  true
)

/**
 * 覆盖原始方法。
 * @private
 */
Blockly.VerticalFlyout.prototype['reflowInternal_'] = function () {
  this.workspace_.scale = 0.8 // 实现 toolbox 大小锁死。
  let flyoutWidth = 0
  const items = this.getContents()
  for (const item of items) {
    const element = item.getElement()
    if (!element) continue
    let width = element.getBoundingRectangle().getWidth()
    if (element.outputConnection) {
      width -= this.tabWidth_
    }
    flyoutWidth = Math.max(flyoutWidth, width)
  }
  flyoutWidth += this.MARGIN * 1.5 + this.tabWidth_
  flyoutWidth *= this.workspace_.scale
  flyoutWidth += Blockly.Scrollbar.scrollbarThickness

  if (this.width_ !== flyoutWidth) {
    for (const item of items) {
      if (!this.RTL) break
      // With the flyoutWidth known, right-align the blocks.
      const element = item.getElement()
      if (!element) continue
      const rect = element.getBoundingRectangle()
      const oldX = rect.left
      let newX =
        flyoutWidth / this.workspace_.scale -
        rect.getWidth() -
        this.MARGIN -
        this.tabWidth_
      if (!element.outputConnection) {
        newX -= this.tabWidth_
      }
      element.moveBy(newX - oldX, 0)
    }

    if (
      this.targetWorkspace.toolboxPosition === this.toolboxPosition_ &&
      this.toolboxPosition_ === Blockly.utils.toolbox.Position.LEFT &&
      !this.targetWorkspace.getToolbox()
    ) {
      // This flyout is a simple toolbox. Reposition the workspace so that
      // (0,0) is in the correct position relative to the new absolute edge
      // (ie toolbox edge).
      this.targetWorkspace.translate(
        this.targetWorkspace.scrollX + flyoutWidth,
        this.targetWorkspace.scrollY
      )
    }
    this.width_ = flyoutWidth
    this.position()
    this.targetWorkspace.recordDragTargets()
  }
}

const cookies = useCookies(['flyout'])

onMounted(() => {
  const flyoutElement = document.querySelector(
    '.blocklyDiv > div > svg.blocklyFlyout'
  )

  useMutationObserver(
    flyoutElement,
    () => {
      const flyout = cookies.get('flyout')
      const flyoutElementWidth = Math.max(parseInt(flyoutElement.getAttribute('width')), 320)
      const displayBlock = flyoutElement.style.display === 'block'
      flyoutElement.style.width = flyout === 'fixed' || !displayBlock ? '320px' : `${flyoutElementWidth}px`
      flyoutElement.style.transform = displayBlock
        ? 'translate(60px, 0px)'
        : `translate(${60 - (flyout === 'full' ? flyoutElementWidth : 320)}px, 0px)`
    },
    { attributeFilter: ['style'] }
  )

  flyoutElement.addEventListener('mouseenter', () => {
    if (cookies.get('flyout') === 'fixed') {
      flyoutElement.style.minWidth = flyoutElement.getAttribute('width') + 'px'
    }
  })

  flyoutElement.addEventListener('mouseleave', () => {
    if (cookies.get('flyout') === 'fixed') {
      flyoutElement.style.minWidth = '320px'
    }
  })
})
</script>

<style lang="less">
div.injectionDiv {
  > div.blocklyToolbox,
  > div.blocklyToolboxDiv {
    z-index: 4;
    top: 0;

    box-sizing: border-box;
    width: 60px;
    height: 100% !important;
    padding: 0 0 12px;

    overflow-x: hidden;
    overflow-y: auto;

    background: var(--color-bg-2);

    &::-webkit-scrollbar {
      width: 3px;
    }

    &::-webkit-scrollbar-thumb {
      background: var(--color-fill-4);
      border-radius: 2px;
    }

    .blocklyToolboxCategoryContainer:focus,
    .blocklyToolboxCategoryContainer:focus-visible,
    .blocklyToolboxCategoryContainer.blocklyActiveFocus {
      outline: none;
    }

    .blocklyToolboxCategory {
      height: initial;
      margin: 0 4px;
      padding: 0 !important;
      border-radius: 4px;

      transition: background-color 150ms ease;

      > .blocklyTreeRowContentContainer {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 6px 0 4px;

        > .blocklyToolboxCategoryLabel {
          padding: 1px 0;

          font: 12px sans-serif !important;
          line-height: 1.15;
          color: var(--color-text-1);
          text-align: center;
          white-space: pre-line;
        }
      }
    }

    @media (any-hover: hover) {
      .blocklyToolboxCategory:not(.blocklyToolboxSelected):hover {
        background-color: rgb(var(--primary-1));
      }
    }
  }

  > svg.blocklyFlyout {
    position: absolute;
    z-index: 3;
    transform: translate(-260px, 0);

    overflow: hidden;
    display: block !important;

    width: 320px;
    height: 100%;
    min-width: 320px;

    background: var(--color-bg-2);
    border-right: 1px solid var(--color-border);

    transition:
      width cubic-bezier(0.34, 0.69, 0.1, 1) 300ms,
      min-width cubic-bezier(0.34, 0.69, 0.1, 1) 300ms,
      transform cubic-bezier(0.34, 0.69, 0.1, 1) 300ms;

    > path.blocklyFlyoutBackground {
      fill: var(--color-bg-2);
      fill-opacity: 0;
    }

    > g > g > g {
      fill: rgb(var(--primary-6));
      transition: fill cubic-bezier(0.34, 0.69, 0.1, 1) 300ms;

      > rect.blocklyFlyoutButtonShadow {
        display: none;
      }
    }

    > g > g > g:hover {
      fill: rgb(var(--primary-5));
    }

    > g > g > g:active {
      fill: rgb(var(--primary-7));
    }
  }

  > svg.blocklyScrollbarVertical.blocklyFlyoutScrollbar {
    display: none;
  }
}
</style>
