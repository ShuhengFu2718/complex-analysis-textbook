import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const DEBOUNCE_MS = 2000;

/* 实时审查状态机（v1.3，纯编译器信号，禁逐键触发）：
   Idle → Debouncing（停顿 ≥2s 且内容非空；停顿期内继续输入重置计时）
        → Requesting（单在途，新触发丢弃不排队）→ Result（版本不一致标 stale）→ …
   429/失败/超时一律静默（不弹错误，保留旧结果）；审查结果不写入完成状态 */
export function useLiveReview(taskKey, code, enabled) {
  const [review, setReview] = useState(null);
  const [state, setState] = useState('idle'); // idle | debouncing | requesting | done
  const timer = useRef(null);
  const version = useRef(0);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!enabled || !code || !code.trim()) { setState('idle'); return; }
    version.current += 1;
    setState('debouncing');
    const v = version.current;
    timer.current = setTimeout(() => {
      setState('requesting');
      api.viewReview(taskKey, code)
        .then(r => { setReview({ ...r, stale: v !== version.current }); setState('done'); })
        .catch(() => setState('done'));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer.current);
  }, [code, taskKey, enabled]);

  return { review, state };
}