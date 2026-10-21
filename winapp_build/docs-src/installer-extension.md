# 安装程序（setup.exe）扩展点说明

> 上游：`.codeartsdoer/specs/winapp_pkg/spec.md` R29、`tasks.md` T-4.4。
> 本版本（v1.0）交付形态为**便携目录**，不提供安装程序；本文档说明后续扩展方式。

## 一、当前形态

`Dist_Windows/` 为绿色便携目录：拷贝即用、删除即卸载、不写注册表与系统目录。
用户双击 `CourseApp.exe` 启动。

## 二、为何本阶段不做安装程序

| 原因 | 说明 |
| --- | --- |
| 体积 | 约 12 GB（含 `.lake`），安装包制作与安装耗时显著 |
| 判卷数据落位 | 后端判卷临时目录 `webapp/server/data` 由代码内 `__dirname/data` 硬编码，**无法在不改后端的前提下重定向**；安装到 `Program Files`（只读）会导致判卷失败 |
| 交付对象 | 本阶段面向内部交付，便携形态已满足"双击即用" |

## 三、后续扩展路径（如需 setup.exe）

### 3.1 前置改造（必需）

必须先解决"只读安装目录下判卷数据不可写"问题，二选一：

- **方案 A（推荐）**：为后端新增 `DATA_DIR` 配置项（`config.js` + `store.js`/`compile.js`/`index.js`
  消费），允许将判卷临时目录重定向到 `%LOCALAPPDATA%`。属业务代码变更，须走独立规格流程。
- **方案 B**：安装后以脚本创建目录联接（junction）：
  `mklink /J "<InstallDir>\payload\webapp\server\data" "%LOCALAPPDATA%\PhysicalMathCourse\data"`。

### 3.2 安装器选型

| 工具 | 适用性 |
| --- | --- |
| Inno Setup | 推荐：脚本简单、支持大文件、可做自定义动作（建快捷方式/写卸载项） |
| NSIS | 可选：体积小、脚本灵活 |
| MSIX | 不推荐：12 GB 载荷不适合打包为 MSIX |

### 3.3 安装器需完成的动作

1. 复制 `Dist_Windows/**` 到目标目录（如 `%LOCALAPPDATA%\CourseApp\`）。
2. 创建开始菜单项与桌面快捷方式，指向 `CourseApp.exe`。
3. 写入卸载项（控制面板可见），卸载时删除安装目录（保留用户数据可选）。
4. 可选：注册 `.qmd` 文件关联。

### 3.4 代码签名（可选但推荐）

对外分发时建议购买代码签名证书并对 `CourseApp.exe` 与安装包签名，
以消除 Windows SmartScreen 警告。

## 四、结论

本阶段以便携目录交付并保留上述扩展点；若后续需要 `setup.exe`，
应先完成 §3.1 的数据目录重定向改造（独立规格流程），再实施 §3.2/§3.3。