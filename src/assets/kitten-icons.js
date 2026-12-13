/* 为 KittenN 的积木分类补充 iconpark 图标。 */
(function () {
  window.__iconpark__ = window.__iconpark__ || {}
  const icons = {
    events: '<path fill="currentColor" d="M40 10 22 40h12l-4 22 20-30H38l2-22Z"/>',
    control:
      '<path fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" d="M24 28a12 12 0 1 1 4 9"/><path fill="currentColor" d="M20 48l12-3-7-10z"/>',
    actions: '<path fill="currentColor" d="M14 34h34l-9-9 4-4 16 16-16 16-4-4 9-9H14z"/>',
    appearance:
      '<path fill="currentColor" d="M36 18c12 0 21 9 24 18-3 9-12 18-24 18S15 45 12 36c3-9 12-18 24-18Zm0 8a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z"/>',
    animation:
      '<path fill="currentColor" d="M36 8l5 16 16 5-16 5-5 16-5-16-16-5 16-5 5-16Zm18 30 3 8 8 3-8 3-3 8-3-8-8-3 8-3 3-8Z"/>',
    sensing:
      '<path fill="none" stroke="currentColor" stroke-width="5" d="M36 20a16 16 0 1 0 0 32 16 16 0 0 0 0-32Z"/><path fill="currentColor" d="M36 30a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z"/>',
    operator:
      '<path fill="currentColor" d="M32 14h8v18h18v8H40v18h-8V40H14v-8h18V14Z"/>',
    pen: '<path fill="currentColor" d="M46 10l16 16-30 30-18 2 2-18 30-30Zm0 12L22 46l9 9 24-24-9-9Z"/>',
    audio:
      '<path fill="currentColor" d="M12 28h12l14-12v40L24 44H12V28Zm32-2a14 14 0 0 1 0 20v-6a7 7 0 0 0 0-8v-6Z"/>',
    variable:
      '<path fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" d="M20 16l32 40M52 16 20 56"/>',
    list: '<path fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" d="M18 22h36M18 36h36M18 50h24"/>',
    function:
      '<path fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" d="M46 16c-8 0-12 4-12 12v28M20 34h26"/>',
  }
  Object.entries(icons).forEach(([name, content]) => {
    window.__iconpark__[name] = { viewBox: '0 0 72 72', fill: 'none', content }
  })
  if (!customElements.get('iconpark-icon') && window.IconparkIconElement) {
    customElements.define('iconpark-icon', window.IconparkIconElement)
  }
})()
