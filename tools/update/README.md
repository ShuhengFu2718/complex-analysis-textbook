# 发布操作手册（维护者）

本手册面向维护者，说明如何从仓库生成一次发布、如何校验、如何上传。使用者请看仓库根目录与安装目录内的说明文件。

## 一、发布前置

1. **移走开发机的学习记录**：把 `Channal_5_Windows/server/data` 整体移到仓库外（例如用户目录下的备份文件夹）。发布完成后可以移回。
   - 源数据目录非空时，打包脚本会以 `E_SOURCE_DATA_DIRTY` 拒绝执行，这是有意设计。
2. **确认许可证**：仓库根目录需存在许可证文件（当前为 MIT，`LICENSE`）。文件缺失时，发布前检查会阻断（见"常见失败与处置"）。
3. **确认版本号**：只修改仓库根目录的 `VERSION` 一处，内容为三段式（例如 `1.6.0`），不带 `v` 前缀。
4. **确认前端产物**：`Channal_5_Windows/web/dist/index.html` 存在；缺失时打包脚本会尝试调用既有构建脚本。

## 二、发布步骤

```powershell
# 1. 写更新说明（四段：本次新增 / 本次修复 / 判卷准备状态 / 更新步骤摘要）
#    文件路径：release/notes/vX.Y.Z.md

# 2. 生成发布包与校验值清单
powershell -NoProfile -ExecutionPolicy Bypass -File tools\update\pack-release.ps1 -Version X.Y.Z

# 3. 发布前检查（不写入版本记录）
powershell -NoProfile -ExecutionPolicy Bypass -File tools\update\publish.ps1 -Version X.Y.Z

# 4. 记录与发布（有 gh 时自动创建标签与 Release；无 gh 时生成待上传目录）
powershell -NoProfile -ExecutionPolicy Bypass -File tools\update\publish.ps1 -Version X.Y.Z -Publish -Repo <owner>/<repo>

# 5. 一致性复核（离线）
node tools\update\verify-release.mjs --local build\release-upload
```

## 三、附件清单（四项）

| 附件 | 说明 |
| --- | --- |
| `Channel5-Local-vX.Y.Z.zip` | 全量发布包（解压即用） |
| `checksums.sha256` | 校验值清单（整包 + 逐文件） |
| `vX.Y.Z-notes.md` | 更新说明（与包内说明同源） |
| `apply-update.ps1` | 更新程序（**包外分发**，不放入 zip） |

## 四、无 `gh` 时的手工上传

1. 打开 `build/release-upload/`，确认四项附件齐备。
2. 在代码托管平台创建标签 `vX.Y.Z`（与 `VERSION` 一致）。
3. 新建 Release，标题与更新说明首段保持一致，正文粘贴更新说明。
4. 上传四项附件。
5. 运行 `node tools\update\verify-release.mjs --local build\release-upload` 做离线一致性复核。

## 五、常见失败与处置

| 现象 | 原因 | 处置 |
| --- | --- | --- |
| `E_SOURCE_DATA_DIRTY` | 开发机学习记录未移走 | 把数据目录移出仓库后重试 |
| `E_VERSION_FORMAT` | 版本号不是三段式 | 改为 `X.Y.Z`，不带 `v` 前缀 |
| `E_VERSION_CONFLICT` | 版本号不高于已发布版本 | 提升版本号 |
| `E_NOTES_MISSING` | 说明缺失、缺段或含内部术语 | 按模板补齐四段，并运行说明净化检查 |
| `E_BOUNDARY_VIOLATION` | 包内出现数据区或缓存区路径 | 检查打包参数，确认未使用调试模式 |
| `E_CONTENT_CATEGORY_MISSING` | 教材、可视化或题库缺失 | 补齐内容后重试 |
| `E_MANIFEST_MISMATCH` | 清单与包不一致 | 重新生成包与清单，不要手工改动 zip |
| `E_PORT_BUSY` | 断言端口被占用 | 关闭占用端口的程序后重试 |
| 许可证未指定 | 仓库根缺少许可证文件 | 先确定许可证类型并提交文件 |

## 六、不要提交的内容

`build/`、`Channel5-Local/`、`Channel5-Local.prev/`、`.update-state/`、任何 `server/data/`、任何 `.lake/`。

## 七、下一版本需要重复的动作

1. 修改 `VERSION`；
2. 新建 `release/notes/vX.Y.Z.md`；
3. 运行 `pack-release.ps1`；
4. 运行 `publish.ps1` 检查；
5. 发布并上传四项附件；
6. 运行 `verify-release.mjs` 复核。
## 八、遗留事项与边界

| 事项 | 当前状态 | 处置 |
| --- | --- | --- |
| 开源许可证 | 已指定：MIT（根目录 `LICENSE`，根说明「许可证」一节同步） | 更换许可证类型时两处同步修改 |
| 校验耗时上限 | 已实测并登记（994 文件 / 5.06 MB，单次 309–351 ms，登记上限 2000 ms） | 包体显著增大时重新实测并更新登记值 |
| 受保护数据区清单 | 已按实测目录枚举登记 | 新增数据文件时同步更新登记清单 |
| 发布客户端缺失 | 已提供离线兜底（生成待上传目录与手工步骤） | 可选安装后改用自动发布 |
| 网页版更新 | 明确不覆盖，由使用者自行部署 | 后续如需，另立规格，不在本系统扩张 |
| 更新器签名 | 明确不做，仅单层校验 | 如未来需要，另立规格 |