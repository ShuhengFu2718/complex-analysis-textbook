# 设备教材更新执行记录（v1.6.0）

- 日期：2026-10-18
- 设备：本机 Windows 11（用户 `fushu`，PowerShell 5.1）
- 目标：把设备上的《复分析形式化互动教材》从内容基线 `Output_Beta2` 更新到最新教材版本 **v1.6.0**，清空学习记录（全新开始），更新完成后卸载旧桌面应用。
- 结论：**更新成功**（更新工具首次安装，九阶段全过、退出码 0；自检四项必需全通过；旧桌面应用已卸载）。

## 一、形态适配分析与关键结论

| 项 | 旧形态（已卸载） | 本次安装的新形态 |
| --- | --- | --- |
| 产品形态 | Electron 桌面应用 | Web 目录版 |
| 安装位置 | `%LOCALAPPDATA%\CourseApp` | `%LOCALAPPDATA%\CourseAppLocal` |
| 启动入口 | `CourseApp.exe`（开始菜单快捷方式） | `start.ps1`（调用浏览器） |
| 数据区 | `payload\user-data` | `server\data` |
| 内容基线 | `Output_Beta2` | v1.6.0 |
| 完整性机制 | `payload\docs\manifest.json` 载荷清单 | `release\registry.json` + `checksums.sha256` |

**关键结论**：现成更新工具 `tools\update\apply-update.ps1` 的对象判据为「顶层存在 `server\index.js` + `VERSION`，数据保护区为 `server\data`」，即**只适用于 Web 目录版**；桌面应用（`CourseApp.exe` + `payload/...`）目录布局、入口与数据区判定均不同，**不在更新工具管理范围**。因此本次以「更新工具首次安装」方式，在设备上部署 v1.6.0 Web 目录版，而非给桌面应用打补丁（桌面应用改为按用户要求卸载）。

## 二、执行步骤与证据

### 2.1 前置检查

- 运行时：node `v24.21.0`（`C:\Program Files\nodejs\node.exe`）；PowerShell 5.1。
- 端口：5175–5200 无监听。
- 进程：无 `CourseApp` 进程（另有两个 `bing-cn-mcp` 的 node 进程，与本任务无关）。
- 发布包完整性：
  `powershell -File tools\update\checksums.ps1 -Action Verify -Target build\release-upload\Channel5-Local-v1.6.0.zip -Manifest build\release-upload\checksums.sha256`
  → `整包 + 995 个文件校验通过（耗时 330 ms）`，退出码 0。

### 2.2 首次安装（更新工具）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\update\apply-update.ps1 `
  -Package   build\release-upload\Channel5-Local-v1.6.0.zip `
  -Checksums build\release-upload\checksums.sha256 `
  -InstallDir "$env:LOCALAPPDATA\CourseAppLocal"
```

九阶段全部通过（退出码 0）：

| 阶段 | 结果 |
| --- | --- |
| [1/9] 预检 | 首次安装（无既有版本） |
| [2/9] 包校验 | 整包 331 ms + 解压后逐文件 482 ms，均通过 |
| [3/9] 数据快照 | 首次安装跳过（数据区按空集） |
| [4/9] 上一版本副本 | 首次安装跳过 |
| [5/9] 覆盖安装 | 写入 995 个文件，跳过 0，清理 0 |
| [6/9] 数据复核 | 数据区与构建缓存一致 |
| [7/9] 更新后自检 | 1-purity pass / 2-content pass / 3-capability pass / 4-regression pass；5-judge not-applicable |
| [8/9] 结论 | success |
| [9/9] 更新留档 | `.update-state\update-log.jsonl` |

留档记录：

```json
{"fromVersion":null,"toVersion":"1.6.0","at":"2026-10-18T01:35:10Z","verify":{"package":true,"files":true},
 "selfCheck":{"purity":"pass","content":"pass","capability":"pass","regression":"pass","judge":"not-applicable"},
 "result":"success","dataRecheck":"consistent","repeat":false}
```

### 2.3 安装产物验证

- `VERSION` = `1.6.0`。
- 顶层结构：`Channal_3_Content` / `release` / `runtime` / `server` / `tools` / `web` / `start.ps1` / `UPDATE-NOTES.md` / `VERSION`。
- 学习记录区 `server\data` 为空（全新开始，无历史数据）。
- 逻辑学新内容就位：`Channal_3_Content\03_步骤元数据\quiz-bank\logic-bank` + `logic-u01..u05.yaml`。
- 服务端加载日志：`7 chapters, 95 entries, 111 steps`；`7 quiz files, 81 entries`。

### 2.4 启动冒烟测试

以隔离数据目录启动 `node server\index.js`：

- `/api/health` → ok。
- `GET /` → HTTP 200（614 字节，前端首页可服务）。
- 测试后进程已停止、临时数据已清理，`server\data` 仍为空。

### 2.5 快捷方式

| 位置 | 名称 |
| --- | --- |
| 开始菜单 | `复分析互动教材（本地版）.lnk` |
| 桌面 | `复分析互动教材（本地版）.lnk` |

目标：`powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<安装目录>\start.ps1"`，工作目录为安装目录。

### 2.6 旧桌面应用卸载

- 命令：`"%LOCALAPPDATA%\CourseApp\uninstall.exe" --uninstall /S`（静默）。
- 结果：退出码 0，删除 11368 MB；注册表卸载项已移除；开始菜单旧快捷方式已移除。
- 残留 2 个文件（`uninstall.exe` 运行时无法自删 + `CourseApp-Setup.log`），已手工清理。
- 终验：旧目录不存在、注册表项不存在、旧快捷方式不存在。

## 三、当前设备状态

- 教材安装位置：`%LOCALAPPDATA%\CourseAppLocal`（v1.6.0）。
- 启动方式：双击桌面或开始菜单「复分析互动教材（本地版）」，或直接运行安装目录内 `start.ps1`。
- 访问地址：`http://localhost:5175`。
- 学习记录：全新（`server\data` 为空）。

## 四、遗留项与注意事项

1. **判卷未就绪**：本版不含判卷所需构建缓存，自检 `5-judge` 为 `not-applicable`。阅读教材、完成练习、记录笔记与数据管理全部可用；如需形式化判卷，需在本机准备判卷环境（在安装目录 `runtime\` 放置便携运行时，或由系统 PATH 提供 Lean 工具链与 `.lake` 缓存）。
2. **形态变更**：由「桌面应用」改为「Web 目录版 + 浏览器」；旧桌面应用已按用户要求卸载，避免两个入口混淆。
3. **仓库内参考实例**：仓库的 `Channel5-Local`（同为 v1.6.0）未受影响，可作为开发侧参考实例。
4. **后续版本更新**：复用 2.2 同一条命令，`-InstallDir` 指向 `%LOCALAPPDATA%\CourseAppLocal` 即走「同版本重复 / 版本升级」路径（会自动保留数据区 `server\data`，不必重建）。

## 五、可复用命令

```powershell
# 完整性校验
powershell -NoProfile -ExecutionPolicy Bypass -File tools\update\checksums.ps1 `
  -Action Verify -Target build\release-upload\Channel5-Local-v1.6.0.zip `
  -Manifest build\release-upload\checksums.sha256

# 首次安装 / 后续更新（InstallDir 指向目标安装目录）
powershell -NoProfile -ExecutionPolicy Bypass -File tools\update\apply-update.ps1 `
  -Package   build\release-upload\Channel5-Local-v1.6.0.zip `
  -Checksums build\release-upload\checksums.sha256 `
  -InstallDir "$env:LOCALAPPDATA\CourseAppLocal"
```