import { createTheme } from '@mui/material/styles';

/* 设计 token 单一来源（v1.5：整体换用莫兰迪色调）
 *
 * 设计原则：低饱和、中高明度的灰调色板；仅色彩变化，形状 / 断点 / 状态层 / 动效 token 保持不变。
 * 色彩取值域按 v15-registry.json 登记（未裁定时以实测可读性为准），核验脚本据此断言。
 */

/* T3 形状分档：xs4 / s8 / m12 / l16 / xl28（保持不变） */
export const RADIUS = { xs: 4, s: 8, m: 12, l: 16, xl: 28 };

/* T6 size classes 断点 token（保持不变） */
export const BREAKPOINTS = { compact: 600, medium: 840, expanded: 1200 };

/* 四层教学语义 token（角色命名浅深两套各自取值，自动跟随主题）
   L1=secondary-container、L2=primary-container、L3=固定低饱和深底代码面板（声明式例外）、L4=tertiary-container */
export const LAYER_TONE = {
  L1: { bg: 'secondary.container', fg: 'secondary.onContainer' },
  L2: { bg: 'primary.container', fg: 'primary.onContainer' },
  L3: { bg: 'code.panelBg', fg: 'code.panelFg' },
  L4: { bg: 'tertiary.container', fg: 'tertiary.onContainer' }
};

/* 门禁锁定呈现：on-surface-variant + 38% 透明度（保持不变） */
export const LOCKED_TONE = { fg: 'text.secondary', alpha: 0.38 };

/* 莫兰迪色板（浅色）：低饱和灰调，饱和度与明度落登记取值域 */
const MORANDI_LIGHT = {
  primary: { main: '#7d8c8f', light: '#e6ebec', dark: '#5d6b6e', contrastText: '#ffffff', container: '#dde5e6', onContainer: '#38474a' },
  secondary: { main: '#a08b78', light: '#efe8e1', dark: '#7d6a58', contrastText: '#ffffff', container: '#ece2d8', onContainer: '#4a3f34' },
  tertiary: { main: '#8b8299', light: '#ebe8ef', dark: '#6b6378', contrastText: '#ffffff', container: '#e6e1ec', onContainer: '#42394f' },
  success: { main: '#7f9179', container: '#e4eae1', onContainer: '#3c4a38' },
  warning: { main: '#b2a07a', container: '#efe9dc', onContainer: '#544a33' },
  info: { main: '#7d8c8f' },
  error: { main: '#b08484', container: '#f0e3e3', onContainer: '#573b3b' },
  background: { default: '#f2f1ee', paper: '#faf9f7' },
  text: { primary: '#3a3a38', secondary: '#6f6e6a' },
  divider: '#dcd9d4',
  surfaceContainer: '#eae8e4',
  surfaceContainerHigh: '#e3e1dc',
  surfaceContainerHighest: '#dbd8d3'
};

/* 莫兰迪色板（深色）：低饱和深灰表达层次，不用纯黑 */
const MORANDI_DARK = {
  primary: { main: '#a8b6b8', light: '#2f383a', dark: '#8b999b', contrastText: '#20292b', container: '#3d4a4d', onContainer: '#cdd8d9' },
  secondary: { main: '#c2ac96', light: '#3a3229', dark: '#a08b78', contrastText: '#2c251d', container: '#4d4235', onContainer: '#ddcfbe' },
  tertiary: { main: '#b3aac0', light: '#332f39', dark: '#948aa4', contrastText: '#26222c', container: '#463f50', onContainer: '#d4cee0' },
  success: { main: '#a3b49c', container: '#333d31', onContainer: '#c2d0bb' },
  warning: { main: '#c8b993', container: '#403a2c', onContainer: '#dcd2b6' },
  info: { main: '#a8b6b8' },
  error: { main: '#c79b9b', container: '#432f2f', onContainer: '#dcc0c0' },
  background: { default: '#232322', paper: '#2b2b29' },
  text: { primary: '#e5e3de', secondary: '#a5a29b' },
  divider: '#3d3c39',
  surfaceContainer: '#323230',
  surfaceContainerHigh: '#3a3a37',
  surfaceContainerHighest: '#43423f'
};

const typography = {
  fontFamily: '"Google Sans", "Roboto", "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif',
  h5: { fontWeight: 600 },
  h6: { fontWeight: 600 },
  subtitle1: { fontWeight: 500 },
  subtitle2: { fontWeight: 600 },
  body1: { fontSize: '1rem' },
  body2: { fontSize: '0.875rem' },
  button: { textTransform: 'none', fontWeight: 500 }
};

/* T4 状态层：hover 8% / focus 8% / pressed(activated) 12%（保持不变） */
const ACTION = { hoverOpacity: 0.08, focusOpacity: 0.08, selectedOpacity: 0.08, activatedOpacity: 0.12 };

const components = {
  MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
  MuiChip: { styleOverrides: { root: { fontWeight: 500 } } },
  MuiCard: { defaultProps: { variant: 'outlined' }, styleOverrides: { root: { borderRadius: RADIUS.l } } },
  MuiOutlinedInput: { styleOverrides: { root: { borderRadius: RADIUS.s } } },
  MuiDialog: { styleOverrides: { paper: { borderRadius: RADIUS.xl } } },
  /* 触控 44px 命中区（design FE-4，验收 A4）：按钮 / 图标按钮 / 页签统一最小命中框。
     双主题共用本 const（base.components 与 darkTheme 均 spread 此对象），一处生效。
     刻意紧凑的例外（TaskCard 层签 34px 等）按 design §FE-4 例外登记表在触控 QA 脚本豁免。 */
  MuiButton: { styleOverrides: { root: { minHeight: 44 } } },
  MuiIconButton: { styleOverrides: { root: { minWidth: 44, minHeight: 44 } } },
  MuiTab: { styleOverrides: { root: { minHeight: 44 } } }
};

/* T10 动效 token（保持不变） */
const transitions = { duration: { short: 150, medium: 300 }, easing: { emphasized: 'cubic-bezier(0.2, 0, 0, 1)' } };

/* 可视化配色 CSS 变量：由色板派生，SVG 以 var(--viz-*) 占位，保证单一颜色源 */
export const VIZ_VARS = {
  light: {
    '--viz-axis': '#8a8782', '--viz-object': '#6d8191', '--viz-result': '#8b8299',
    '--viz-emphasis': '#a08b78', '--viz-region': '#dde5e6', '--viz-grid': '#dcd9d4'
  },
  dark: {
    '--viz-axis': '#8f8c86', '--viz-object': '#9fb3c0', '--viz-result': '#b3aac0',
    '--viz-emphasis': '#c2ac96', '--viz-region': '#3d4a4d', '--viz-grid': '#3d3c39'
  }
};

/* T1 声明式例外：代码面板固定低饱和深底，不随主题翻转（白名单登记的唯一裸色值来源） */
const CODE = { panelBg: '#2c2c2a', panelFg: '#d8d5d0', ok: '#a3b49c', warn: '#c8b993', err: '#c79b9b' };

/* 受「莫兰迪取值域」约束的色板取样（背景与主色类；文字色 / contrastText 由对比度断言守护）：
   供 verify-v15.mjs 机械化核验；深色主题因暗底天然低明度，仅约束饱和度。 */
export const MORANDI_SWATCHES = {
  light: [
    MORANDI_LIGHT.primary.main, MORANDI_LIGHT.primary.light, MORANDI_LIGHT.primary.container,
    MORANDI_LIGHT.secondary.main, MORANDI_LIGHT.secondary.light, MORANDI_LIGHT.secondary.container,
    MORANDI_LIGHT.tertiary.main, MORANDI_LIGHT.tertiary.light, MORANDI_LIGHT.tertiary.container,
    MORANDI_LIGHT.background.default, MORANDI_LIGHT.background.paper,
    MORANDI_LIGHT.surfaceContainer, MORANDI_LIGHT.surfaceContainerHigh, MORANDI_LIGHT.surfaceContainerHighest
  ],
  dark: [
    MORANDI_DARK.primary.main, MORANDI_DARK.secondary.main, MORANDI_DARK.tertiary.main,
    MORANDI_DARK.primary.container, MORANDI_DARK.secondary.container, MORANDI_DARK.tertiary.container
  ]
};

const base = {
  typography,
  shape: { borderRadius: RADIUS.m },
  breakpoints: { values: { xs: 0, sm: BREAKPOINTS.compact, md: BREAKPOINTS.medium, lg: BREAKPOINTS.expanded, xl: 1536 } },
  transitions,
  components: {
    ...components,
    MuiCssBaseline: {
      styleOverrides: {
        /* 代码面板与诊断色以 CSS 变量暴露，组件统一以 var(--code-*) 取色（组件内零裸色值） */
        ':root': {
          '--code-panel-bg': CODE.panelBg,
          '--code-panel-fg': CODE.panelFg,
          '--code-ok': CODE.ok,
          '--code-warn': CODE.warn,
          '--code-err': CODE.err
        },
        /* 打印：正文强制浅底深字、隐藏交互控件与导航栏，图示保持线稿可读 */
        '@media print': {
          'body, #root': { background: '#ffffff !important', color: '#000000 !important' },
          '.no-print, header, nav, aside': { display: 'none !important' },
          'main': { overflow: 'visible !important' }
        }
      }
    }
  }
};

export const theme = createTheme({
  ...base,
  palette: {
    mode: 'light',
    ...MORANDI_LIGHT,
    /* T1 声明式例外：代码面板固定低饱和深底，不随主题翻转 */
    code: CODE,
    topbar: { bg: '#5d6b6e', fg: '#f4f3f0' },
    action: ACTION
  }
});

export const darkTheme = createTheme({
  ...base,
  components: {
    ...base.components,
    MuiDialog: { styleOverrides: { paper: { borderRadius: RADIUS.xl, backgroundColor: '#333331', backgroundImage: 'none', boxShadow: '0 8px 24px rgba(0,0,0,.5)' } } },
    MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: '#43423f' } } }
  },
  palette: {
    mode: 'dark',
    ...MORANDI_DARK,
    code: CODE,
    topbar: { bg: '#333230', fg: '#e5e3de' },
    action: ACTION
  }
});