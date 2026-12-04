import { Dropdown, type MenuProps } from 'antd'
import type { ReactElement, ReactNode } from 'react'

type SidebarContextMenuProps = {
  menu: MenuProps
  disabled?: boolean
  children: ReactNode
}

export function SidebarContextMenu({ menu, disabled = false, children }: SidebarContextMenuProps): ReactElement {
  if (disabled) {
    return <>{children}</>
  }
  return (
    <Dropdown menu={menu} trigger={['contextMenu']} destroyOnHidden>
      <span className="block w-full min-w-0">{children}</span>
    </Dropdown>
  )
}