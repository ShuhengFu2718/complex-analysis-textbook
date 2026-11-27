import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const DEBOUNCE_MS = 2000;

/* 实时审查状态机（v1.3，纯编译器信号，禁逐键触发）：
   Idle → Debouncing（停顿 ≥2s 且内容非空；停顿期内继续输入重置计时）
        → Requesting（单在途，新触发丢弃不排队）→ Result（版本不一致标 stale）→ …
   429/失败/超时一律静默（不弹错误，保留旧结果）；审查结果不写入完成状态
   乱序防护（QA-05-frontend-001）：晚到的旧响应只有在「更新的结果尚未显示」时才以 stale 形式展示；
   若更新的结果已经显示（网络乱序），迟到者直接丢弃 —— 旧实现无条件 setReview，
   把新结果顶掉且无自愈，UI 永久停留在过期诊断上。
   骨架基线（QA-05-frontend-002）：打开练习视图时的初始骨架不是「用户输入」，
   全空挖空的骨架也非空 ⇒ 旧实现对 9 张 L3 卡各触发一次真实审查（零输入 9 次编译）；
   只有与骨架不同的代码才进入去抖。 */
export function useLiveReview(taskKey, code, enabled) {
  const [review, setReview] = useState(null);
  const [state, setState] = useState('idle'); // idle | debouncing | requesting | done
  const timer = useRef(null);
  const version = useRef(0);
  const shownVersion = useRef(0);
  const baseline = useRef({ task: null, code: undefined });

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (baseline.current.task !== taskKey) baseline.current = { task: taskKey, code };
    if (!enabled || !code || !code.trim() || code === baseline.current.code) { setState('idle'); return; }
    version.current += 1;
    setState('debouncing');
    const v = version.current;
    timer.current = setTimeout(() => {
      setState('requesting');
      api.viewReview(taskKey, code)
        .then(r => {
          if (v !== version.current) {
            /* 迟到响应：更新的结果尚未显示 ⇒ 以 stale 形式展示旧诊断（状态机既有语义）；
               更新的结果已显示（乱序）⇒ 丢弃，不得覆盖（QA-05-frontend-001） */
            if (v > shownVersion.current) {
              setReview({ ...r, stale: true });
              shownVersion.current = v;
            }
            setState('done');
            return;
          }
          setReview({ ...r, stale: false });
          shownVersion.current = v;
          setState('done');
        })
        .catch(() => setState('done'));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer.current);
  }, [code, taskKey, enabled]);

  return { review, state };
}
