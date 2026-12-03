import { theme, type ThemeConfig } from 'antd'

const fontFamily = 'Inter, "Segoe UI", system-ui, sans-serif'
const fontFamilyCode = '"JetBrains Mono", "Cascadia Mono", Consolas, ui-monospace, monospace'

const shared: ThemeConfig['token'] = {
  fontFamily,
  fontFamilyCode,
  borderRadius: 8,
  borderRadiusLG: 12,
  controlHeight: 38,
  fontSize: 13,
}

export function createLedgerTheme(mode: 'light' | 'dark'): ThemeConfig {
  if (mode === 'light') {
    return {
      algorithm: theme.defaultAlgorithm,
      token: {
        ...shared,
        colorPrimary: '#0b7eb8',
        colorInfo: '#0b7eb8',
        colorSuccess: '#1f8f5b',
        colorWarning: '#a56b00',
        colorError: '#c43b3b',
        colorBgBase: '#f9f9f9',
        colorBgContainer: '#f3f3f4',
        colorBgElevated: '#f7f7f8',
        colorText: '#1f2022',
        colorTextSecondary: '#3d3e40',
        colorTextTertiary: '#5c5d5f',
        colorTextQuaternary: '#6e6f71',
        colorBorder: 'rgba(7, 8, 10, 0.12)',
        colorSplit: 'rgba(7, 8, 10, 0.08)',
      },
      components: componentTokens('#f3f3f4', '#e7e7e8', 'rgba(7, 8, 10, 0.06)', 'rgba(7, 8, 10, 0.12)'),
    }
  }

  return {
    algorithm: theme.darkAlgorithm,
    token: {
      ...shared,
      colorPrimary: '#57c1ff',
      colorInfo: '#57c1ff',
      colorSuccess: '#5ad18e',
      colorWarning: '#ffc233',
      colorError: '#ff6161',
      colorBgBase: '#07080a',
      colorBgContainer: '#101111',
      colorBgElevated: '#161719',
      colorText: '#f9f9f9',
      colorTextSecondary: '#cecece',
      colorTextTertiary: '#9c9c9d',
      colorTextQuaternary: '#6a6b6c',
      colorBorder: 'rgba(255, 255, 255, 0.08)',
      colorSplit: 'rgba(255, 255, 255, 0.08)',
    },
    components: componentTokens('#101111', '#161719', 'rgba(255, 255, 255, 0.06)', 'rgba(255, 255, 255, 0.08)'),
  }
}

function componentTokens(
  panelBg: string,
  headerBg: string,
  hoverBg: string,
  line: string,
): NonNullable<ThemeConfig['components']> {
  return {
    Button: {
      defaultShadow: 'none',
      primaryShadow: 'none',
      fontWeight: 600,
      defaultBg: panelBg,
      defaultHoverBg: hoverBg,
    },
    Table: {
      headerBg,
      headerColor: '#9c9c9d',
      headerSplitColor: 'transparent',
      headerBorderRadius: 0,
      borderColor: line,
      rowHoverBg: hoverBg,
      cellPaddingBlock: 0,
      cellPaddingInline: 0,
      footerBg: headerBg,
    },
    Modal: {
      contentBg: panelBg,
      headerBg: panelBg,
    },
    Select: {
      selectorBg: 'transparent',
    },
  }
}
