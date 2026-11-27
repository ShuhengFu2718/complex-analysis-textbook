import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';
import Drawer from '@mui/material/Drawer';
import Snackbar from '@mui/material/Snackbar';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { CourseProvider, useCourse, useView } from './course-store.jsx';
import { api } from './api.js';
import { COPY } from './content/copy.js';
import { useSizeClass } from './hooks/useSizeClass.js';
import { TopBar } from './components/TopBar.jsx';
import { ToolRail } from './components/ToolRail.jsx';
import { OutlinePanel } from './components/OutlinePanel.jsx';
import { LogicPane } from './components/LogicPane.jsx';
import { StudyView } from './components/StudyView.jsx';
import { PracticeView } from './components/PracticeView.jsx';
import { ViewSwitch } from './components/ViewSwitch.jsx';
import { LearningEntrySelect } from './components/LearningEntrySelect.jsx';
import { LearningPathGuide } from './components/LearningPathGuide.jsx';
import { darkTheme, theme } from './theme.js';

/* 隐藏的视图层：脱离文档流但保留布局盒，切回时无需重新布局整棵子树 */
const HIDDEN_LAYER = {
  position: 'absolute', top: 0, left: 0, right: 0,
  visibility: 'hidden', pointerEvents: 'none'
};

/* 判卷环境降级指引条（design FE-7，配合 D2 载荷裁剪）：
   /api/health 的 compiler.mode='legacy' 且降级原因指向环境未配置（含「环境 / LEAN / 依赖」）
   —— 无 .lake 装机即此态 —— 时，在 TopBar 下方展示中性指引条，链接随包《环境配置指南》。
   不弹错误、不阻断阅读与逻辑段；health 不可达时不展示（后端不可用另有 Snackbar 呈现）。 */
function EnvBanner() {
  const [degraded, setDegraded] = useState(false);
  React.useEffect(() => {
    let alive = true;
    api.health()
      .then(h => {
        if (!alive) return;
        const c = h && h.compiler;
        /* QA-06-frontend-002：只匹配「环境未配置」专属短语——宽匹配（LEAN/环境）会把
           「按配置未启用（C5_LEAN_WORKERS=0）」等工作池管理态误判成装机缺环境。 */
        setDegraded(!!c && c.mode === 'legacy' && /环境未配置|缺少 \.lake|判卷不可用/.test(c.reason || ''));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!degraded) return null;
  return (
    <Alert severity="info" sx={{ mx: { xs: 2, md: 3 }, mt: 1, alignItems: 'center' }}>
      {COPY.tools.envBanner}
      <Button size="small" variant="outlined" component="a" href="docs/环境配置.md" target="_blank" rel="noreferrer"
        sx={{ ml: 1.5, flexShrink: 0 }}>
        {COPY.tools.envGuideLink}
      </Button>
    </Alert>
  );
}

function Shell() {
  const { error, setError, chapter, learningEntry, flash, setFlash, plan } = useCourse();
  const { view, setView, focusUnitKey } = useView();
  const sizeClass = useSizeClass();
  const [railOpen, setRailOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [backendDown, setBackendDown] = useState(false);
  const compact = sizeClass === 'compact';

  /* 逐视图记忆阅读位置：切换视图时回到上次位置，避免高度骤变造成的漂移 */
  const scrollRef = useRef(null);
  const scrollMem = useRef({ study: 0, practice: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const focusRef = useRef(focusUnitKey);
  focusRef.current = focusUnitKey;

  const handleScroll = useCallback(() => {
    const sc = scrollRef.current;
    if (sc) scrollMem.current[viewRef.current] = sc.scrollTop;
  }, []);

  useLayoutEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    /* 回到教材且带单元锚点时，位置由单元跳转逻辑接管（对齐单元正文顶端） */
    if (view === 'study' && focusRef.current) return;
    const want = scrollMem.current[view] || 0;
    if (sc.scrollTop !== want) sc.scrollTop = want;
  }, [view]);

  React.useEffect(() => {
    document.title = learningEntry === 'logic'
      ? '逻辑入门 · 复分析互动教材'
      : chapter ? `${chapter.title} · 复分析互动教材` : '复分析互动教材';
  }, [chapter, learningEntry]);

  /* 后端不可用可见化（api.js 广播；防抖动：出现后 8s 内不重复重置） */
  React.useEffect(() => {
    const h = () => setBackendDown(true);
    window.addEventListener('c5-backend-down', h);
    return () => window.removeEventListener('c5-backend-down', h);
  }, []);

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default', overflowX: 'hidden' }}>
      <TopBar compact={compact} onOpenRail={() => setRailOpen(true)} onOpenOutline={() => setOutlineOpen(true)} />
      <EnvBanner />
      <Box sx={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {!compact && <ToolRail />}
        <Box component="main" ref={scrollRef} onScroll={handleScroll}
          sx={{ flex: 1, minWidth: 0, overflowY: 'auto', overflowAnchor: 'none' }} id="study-scroll">
          <Box sx={{ px: { xs: 2, md: 3 }, pt: 2 }}>
            <LearningPathGuide sizeClass={sizeClass} />
          </Box>
          {learningEntry === 'logic' ? (
            <LogicPane />
          ) : (
            <>
              <Box sx={{ px: { xs: 2, md: 3 } }}>
                <ViewSwitch view={view} onChange={setView} proofCount={plan?.counts?.proof ?? 0} />
              </Box>
              {/* 两个视图都保持挂载且保持布局（隐藏者用绝对定位 + visibility，
                  不参与滚动溢出），切换只改显隐：保住已载入正文与作答内容，
                  避免卸载重挂造成的塌陷、空白闪烁与重复取数。 */}
              <Box sx={{ position: 'relative', overflow: 'hidden' }}>
                <Box sx={view === 'study' ? { position: 'static' } : HIDDEN_LAYER}>
                  <StudyView />
                </Box>
                <Box sx={view === 'practice' ? { position: 'static' } : HIDDEN_LAYER}>
                  <PracticeView />
                </Box>
              </Box>
            </>
          )}
        </Box>
        {!compact && <OutlinePanel sizeClass={sizeClass} />}
      </Box>
      {compact && (
        <>
          <Drawer anchor="left" open={railOpen} onClose={() => setRailOpen(false)} PaperProps={{ sx: { bgcolor: 'background.paper' } }}>
            <Box sx={{ width: 64, height: '100%' }} onClick={() => setRailOpen(false)}><ToolRail drawer /></Box>
          </Drawer>
          <Drawer anchor="right" open={outlineOpen} onClose={() => setOutlineOpen(false)} PaperProps={{ sx: { bgcolor: 'background.paper' } }}>
            <Box sx={{ width: '85vw', maxWidth: 400, height: '100%' }} onClick={() => setOutlineOpen(false)}>
              <OutlinePanel sizeClass="compact" fullWidth />
            </Box>
          </Drawer>
        </>
      )}
      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 2000 }}>
          {error}
        </Alert>
      )}
      <Snackbar
        open={backendDown}
        autoHideDuration={8000}
        onClose={() => setBackendDown(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="warning" variant="filled" onClose={() => setBackendDown(false)} sx={{ width: '100%' }}>
          后端服务暂不可用，部分操作不会生效；恢复后刷新页面即可
        </Alert>
      </Snackbar>
      <Snackbar
        open={!!flash}
        autoHideDuration={5000}
        onClose={() => setFlash(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity={flash?.severity || 'info'} variant="filled" onClose={() => setFlash(null)} sx={{ width: '100%' }}>
          {flash?.msg}
        </Alert>
      </Snackbar>
    </Box>
  );
}

/* 渲染错误可见化：崩溃时给可刷新提示，不白屏不静默 */
class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (this.state.err) {
      return (
        <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3 }}>
          <Alert severity="error" sx={{ maxWidth: 480 }} action={(
            <button onClick={() => window.location.reload()}>刷新重试</button>
          )}>
            页面渲染出现异常。请刷新页面重试（F5）；若反复出现，请告知开发者附下方信息。
            <Typography variant="caption" component="div" sx={{ mt: 1, wordBreak: 'break-all' }}>{String(this.state.err?.message || this.state.err)}</Typography>
          </Alert>
        </Box>
      );
    }
    return this.props.children;
  }
}

function Themed() {
  const { dark, entryLoaded, learningEntry } = useCourse();
  // 起点屏（未选学习起点）在 Shell 之外渲染，Shell 的标题 effect 不会执行；
  // 在此补回通用标题，避免返回首页后标题沿袭旧知识点名。
  React.useEffect(() => {
    if (entryLoaded && !learningEntry) document.title = '复分析互动教材';
  }, [entryLoaded, learningEntry]);
  if (!entryLoaded) {
    return (
      <ThemeProvider theme={dark ? darkTheme : theme}>
        <CssBaseline />
        <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'background.default' }}>
          <Typography variant="body2" color="text.secondary"><CircularProgress size={16} sx={{ mr: 1, verticalAlign: 'middle' }} />正在加载学习者状态…</Typography>
        </Box>
      </ThemeProvider>
    );
  }
  return (
    <ThemeProvider theme={dark ? darkTheme : theme}>
      <CssBaseline />
      {learningEntry ? <Shell /> : <LearningEntrySelect />}
    </ThemeProvider>
  );
}

export default function App() {
  return <CourseProvider><ErrorBoundary><Themed /></ErrorBoundary></CourseProvider>;
}