import React from 'react';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import ListItemIcon from '@mui/material/ListItemIcon';
import Collapse from '@mui/material/Collapse';
import Typography from '@mui/material/Typography';
import Chip from '@mui/material/Chip';
import ExpandLess from '@mui/icons-material/ExpandLess';
import ExpandMore from '@mui/icons-material/ExpandMore';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import { COPY } from '../content/copy.js';

/* 章内单元目录（任务 4.8）：以列表呈现，可折叠；当前单元正文始终可见（不遮蔽） */
export function UnitOutline({ units, currentUnitId, onSelect }) {
  const [open, setOpen] = React.useState(true);
  if (!units || !units.length) return null;
  return (
    <List dense disablePadding sx={{ mb: 2 }}>
      <ListItemButton onClick={() => setOpen(v => !v)} sx={{ minHeight: 44 }}>
        <ListItemIcon sx={{ minWidth: 28 }}><ArticleOutlinedIcon fontSize="small" /></ListItemIcon>
        <ListItemText primary={<Typography variant="subtitle2">{COPY.textbook.unitLabel}</Typography>} />
        {open ? <ExpandLess fontSize="small" /> : <ExpandMore fontSize="small" />}
      </ListItemButton>
      <Collapse in={open}>
        <List dense disablePadding>
          {units.map(u => (
            <ListItemButton key={u.unitKey} sx={{ pl: 4, minHeight: 44 }}
              selected={u.unitKey === currentUnitId} onClick={() => onSelect(u.unitKey)}>
              <ListItemText primary={<Typography variant="body2">{u.order}. {u.title}</Typography>} />
              {u.hasVisualization && <Chip size="small" variant="outlined" label={COPY.viz.sectionLabel} sx={{ height: 18, fontSize: 11 }} />}
            </ListItemButton>
          ))}
        </List>
      </Collapse>
    </List>
  );
}