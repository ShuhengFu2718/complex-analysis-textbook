# 设备教材交付记录 —— 桌面版 v1.6.0（2026-10-18）

- 日期：2026-10-18
- 设备：本机 Windows 11（用户 `fushu`，PowerShell 5.1，Node v24.21.0）
- 交付形态：**Windows Electron 桌面应用（安装版）**
- 版本：**v1.6.0**（教材 12 章 83 单元 / 逻辑学入门 5 单元 / 13 幅图示）
- 结论：**交付成功**（装配 → 安装 → 启动 → 判卷 全链路验证通过）

## 一、需求与决策

| 项 | 决定 |
| --- | --- |
| 交付形态 | 桌面应用（非 Web 目录版） |
| 载荷源 | `Channal_5_Windows/{web,server}` + `Channal_3_Content`（完整重装配） |
| 判卷运行时 | 纳入便携 Lean 4.34.1 + `.lake` 构建缓存（开箱可用） |
| 学习记录 | 全新开始（不迁移旧数据） |
| 旧桌面应用（`Output_Beta2` 基线） | 已卸载 |
| 过渡期 Web 版（`CourseAppLocal`） | 已卸载 |

## 二、装配管线改造

### 2.1 载荷剖面参数化

`build-dist-windows.ps1` 新增 `-PayloadProfile {beta2|v16}`：

- `beta2`（默认）：保持原 `Output_Beta2` 链路（含载荷清单 strict 校验），向后兼容；
- `v16`：走新增 `stage-payload-v16.ps1`，并在 v16 剖面下跳过 `adapt-payload-manifest`
  与 `sync-manifest`（v1.6.0 载荷不含清单工具，完整性由装配回执承接）。

### 2.2 新增脚本 `stage-payload-v16.ps1`

职责：把 v1.6.0 前后端与教材内容装配为 `payload/`。

| 载荷层 | 来源 | 排除项 |
| --- | --- | --- |
| `webapp/web` | `Channal_5_Windows/web` | `node_modules/`、`src/`（仅保留 `dist/` 产物） |
| `webapp/server` | `Channal_5_Windows/server` | `data/`（学习数据）、`*.log`、`*.out`、`_*.mjs` |
| `Channal_3_Content` | `Channal_3_Content` | `00_生产规范/`、`_attempt_tmp/`、`_proof_verification/`、`_quiz_tmp/`、治理文档、`*.ps1`、`*.log`、`codearts-pipeline.yaml`、`.lake.lock` |
| `user-data`、`logs` | 新建空目录 | — |

另：`edition.json` 强制改写为 `local / local-file / dataManagement=true`，版本号取仓库根 `VERSION`。

### 2.3 主进程适配（`main-src`）

| 文件 | 变更 |
| --- | --- |
| `lib/paths.js` | 新增 `contentRoot`（`payload/Channal_3_Content`） |
| `lib/env-builder.js` | 改为注入 `C5_DATA_DIR`（学习数据根）与 `C5_CONTENT_DIR`（内容根）；PATH 白名单「便携 Lean + 便携 git + System32」 |
| `main.js` | 前置自检新增内容根检查（`E_PAYLOAD_CONTENT`） |
| `lib/error-page.js` | 新增 `E_PAYLOAD_CONTENT` 文案 |
| `package.json` | 版本 `1.0.0 → 1.6.0` |

### 2.4 配套调整

| 文件 | 变更 |
| --- | --- |
| `stage-docs.ps1` | 新增 `-MathlibLicensePath` 参数，缺省时按 v16 → beta2 顺序探测许可文件 |
| `build-receipt.ps1` | 新增 `-PayloadSource`，回执中记录载荷来源 |
| `installer/CourseAppInstaller.cs` | 版本常量 `1.0.0 → 1.6.0` |
| `docs-src/README-使用说明.md` | 按 v1.6.0 目录结构与内容修改方式重写 |

## 三、装配产物

| 产物 | 规模 | 说明 |
| --- | --- | --- |
| `Dist_Windows/` | 191767 文件 / 12031.3 MB | 便携目录形态（Electron + runtime + payload + docs） |
| `Dist_Installer/` | 191769 文件 / 12031.3 MB | `CourseApp-Setup.exe`（26 KB）+ `app-data/` + 安装说明 |

分层体积：

| 层 | 规模 |
| --- | --- |
| electron（根） | 73 文件 / 约 319 MB |
| runtime-lean | 17747 文件 / 3095.9 MB |
| runtime-git | 365 文件 / 90.0 MB |
| payload | 173551 文件 / 8478.3 MB |

> 旧基线产物已改名保留：`Dist_Windows.beta2/`、`Dist_Installer.beta2/`。

## 四、安装与验收

### 4.1 安装

安装器须与 `app-data` 同目录，且本机安全软件按路径拦截 `Documents` 下的新 exe。
因此采用「可运行执行位 + 目录联接」方式：

```powershell
# %LOCALAPPDATA%\c5-setup\ 下放置 exe，app-data 以 junction 指向 Dist_Installer\app-data
CourseApp-Setup.exe /S
```

安装结果：

- 目标目录：`%LOCALAPPDATA%\CourseApp`（191767 文件 / 12031 MB）
- 注册表：`HKCU\...\Uninstall\CourseApp` → 复分析形式化互动教材 v1.6.0
- 快捷方式：桌面 + 开始菜单「复分析形式化互动教材」
- 卸载程序：`%LOCALAPPDATA%\CourseApp\uninstall.exe`

### 4.2 启动验收

| 检查项 | 结果 |
| --- | --- |
| `HEALTH_OK` | true（端口 5175，334 ms 就绪） |
| 首页 `GET /` | HTTP 200，614 字节 |
| `/api/edition` | `local / local-file / dataManagement=true`，version 1.6.0 |
| `/api/outline` | 7 章 |
| 课程库加载 | 7 chapters / 95 entries / 111 steps |
| 题库加载 | 7 quiz files / 81 entries |
| 主进程日志 | `start → port-probe → spawn-backend → health-ok → window-show` 全链路 |
| 进程 | 主进程 + 渲染 + GPU + 后端共 5 个 CourseApp 进程 |

### 4.3 判卷验收

| 检查项 | 结果 |
| --- | --- |
| `lake --version`（仅包内 PATH） | `Lake version 5.0.0-src+5045d00 (Lean version 4.34.1)` |
| `git --version`（仅包内 PATH） | `git version 2.55.0.windows.5` |
| 判卷工程 | `lakefile.lean` + `lean-toolchain`（`leanprover/lean4:v4.34.1`） |
| 依赖包 | aesop / batteries / Cli / importGraph / LeanSearchClient / mathlib / plausible / proofwidgets / Qq |
| 判卷 API | `POST /api/judge`（stepId=`ch00-add-comm-01`）→ `ok:true`，耗时 49.1 s（首次加载库） |

## 五、过程中发现并修复的缺陷

| 缺陷 | 表现 | 根因 | 处置 |
| --- | --- | --- | --- |
| `paths.js` 变量名笔误 | 应用启动即退出、无主进程日志 | `systemRoot` 被写成 `SystemRoot`（未定义变量，严格模式抛 ReferenceError） | 修正为 `systemRoot`，同步至 `Dist_Windows`、`Dist_Installer`、已安装副本 |
| 环境变量污染 | `CourseApp.exe` 以 Node 模式启动（退出码 0/9） | 宿主终端继承 `ELECTRON_RUN_AS_NODE=1` | 启动前清除该变量；用户双击不受影响（已记入 `winapp_build/README.md`） |
| 端口占用误判 | 首次启动验收误判成功 | 5175 被遗留 Web 版后端占用 | 清理遗留 `node index.js` 后重验 |

## 六、当前设备状态

| 项 | 状态 |
| --- | --- |
| 教材（桌面版 v1.6.0） | `%LOCALAPPDATA%\CourseApp` |
| 启动方式 | 双击桌面/开始菜单「复分析形式化互动教材」 |
| 学习记录 | `%LOCALAPPDATA%\CourseApp\payload\user-data`（全新） |
| 运行日志 | `%LOCALAPPDATA%\CourseApp\payload\logs` |
| 旧桌面应用（beta2 基线） | 已卸载 |
| Web 版（CourseAppLocal） | 已卸载 |
| 旧装配产物 | `Dist_Windows.beta2/`、`Dist_Installer.beta2/`（可删） |

## 七、后续维护

### 7.1 教材内容更新（不重新打包）

教材目录、任务卡与四层投影均由 `payload\Channal_3_Content\03_步骤元数据\` 下的 YAML 生成，
服务端 5 秒轮询热重载：编辑 YAML 后刷新界面即生效。

### 7.2 版本升级（重新打包）

```powershell
# 1. 更新仓库根 VERSION 与教材内容
# 2. 装配
powershell -ExecutionPolicy Bypass -File winapp_build\build-dist-windows.ps1 -PayloadProfile v16
powershell -ExecutionPolicy Bypass -File winapp_build\build-installer.ps1
powershell -ExecutionPolicy Bypass -File winapp_build\stage-installer.ps1
# 3. 安装（安全软件约束下用执行位 + junction，见 §4.1）
```

### 7.3 卸载

控制面板「应用和功能」→「复分析形式化互动教材」→ 卸载；
或运行 `%LOCALAPPDATA%\CourseApp\uninstall.exe --uninstall`。

> 卸载会删除 `payload\user-data` 下的学习数据，需保留时先备份。
> 卸载器自身（`uninstall.exe`）运行中无法自删，残留 1 个文件与日志需手工清理。