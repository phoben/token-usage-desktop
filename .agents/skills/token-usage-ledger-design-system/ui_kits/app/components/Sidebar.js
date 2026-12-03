// 项目导航沿用原型筛选逻辑，并补充首尾键盘定位。
export function mountSidebar() {
  const list = document.querySelector('#project-list');
  if (!list) return;
  list.addEventListener('keydown', event => {
    if (event.key !== 'Home' && event.key !== 'End') return;
    const buttons = [...list.querySelectorAll('.project-select')];
    if (!buttons.length) return;
    event.preventDefault();
    buttons[event.key === 'Home' ? 0 : buttons.length - 1].focus();
  });
}
