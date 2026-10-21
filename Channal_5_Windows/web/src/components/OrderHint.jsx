import React from 'react';
import Alert from '@mui/material/Alert';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { COPY } from '../content/copy.js';

/* 学习顺序提示（v1.5 任务 5.3）：首次进入知识点时提示"先读教材、再同步形式化"，不遮蔽内容 */
export function OrderHint({ show = true }) {
  if (!show) return null;
  return (
    <Alert icon={<InfoOutlinedIcon fontSize="inherit" />} severity="info" variant="outlined" sx={{ borderRadius: 2 }}>
      <b>{COPY.guide.orderHintTitle}</b>　{COPY.guide.orderHintBody}
    </Alert>
  );
}