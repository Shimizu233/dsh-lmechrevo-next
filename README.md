# dsh-lmechrevo-next

机械革命（Mechrevo）笔记本的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) Web UI 非官方插件。把原厂控制中心的性能模式做成四个常驻按钮，外加一个键盘灯开关；当某个会话需要你介入时，键盘灯会闪烁提醒。

> 与机械革命 / AISTONE 无隶属关系。插件只与本机已安装的原厂服务通信，协议事实来自公开逆向；使用风险自负。

## 功能

- **四档性能预设**：办公、均衡、静音狂暴、高能狂暴。当前档位显示为 `预设W / 预设B / 预设J / 预设M`，且只有原厂服务回读确认后才高亮。
- **键盘灯开关（`L`）**：只在「关」与「最大亮度」之间切换，固定多彩 `Rainbow` + 厂商七色，没有中间档。
- **接管提醒**：会话需要你时（提问待回答、授权请求、轮次结束含失败），键盘快闪 5 次（亮 280ms / 灭 240ms），结束后还原原来的亮度。子代理与你自己取消的轮次不闪。
- 新建会话页、无会话主页同样常驻，按钮排在原生控件左侧，不重叠。

## Requirements（环境要求）

- DeepSeek Harness `>=0.2.0`，Node.js `>=20`
- 机器已安装机械革命控制中心，且 **`GCUBridge` 与 `GCUService` 正在运行**（插件连本机 `127.0.0.1:13688` 的 GCU MQTT）

## 安装（Windows x64 预构建包）

1. 从 [Releases](https://github.com/Shimizu233/dsh-lmechrevo-next/releases) 下载 `win32-x64.zip`、同名 `.sha256` 与 `.json`。
2. 解压到一个固定目录；目录根部应直接包含 `package.json`、`dist/` 和生产环境 `node_modules/`。
3. 可用 `Get-FileHash .\dsh-lmechrevo-next-<版本>-win32-x64.zip -Algorithm SHA256` 对照 `.sha256` 校验。
4. 执行 `dsh plugin add /绝对路径/dsh-lmechrevo-next`，或在插件面板中添加该解压目录。

预构建包已经包含编译产物与运行时依赖，**不需要执行 npm install、npm ci 或构建命令**。其它系统请使用下面的源码构建方式。

## 安装（源码 / 本机开发目录）

插件以本地 bundle 方式加载，不发布到 npm：

```sh
npm ci
npm run build
dsh plugin add /绝对路径/dsh-lmechrevo-next
```

或手动两步：

1. 在 profile 的 `package.json` 的 `dependencies` 加入
   `"dsh-lmechrevo-next": "link:/绝对路径/dsh-lmechrevo-next"`；
2. 在同一文件的 `dsh.profile.bundles` 数组末尾追加 `"dsh-lmechrevo-next"`。

随后重启 DSH，或在插件面板里「停用 → 启用」一次。

## 装载到另一台机器

前提：那台机器同样是机械革命笔记本，且原厂控制中心能正常切换模式。

1. **拷贝代码**：把本仓库整个目录拷到目标机（例如 `D:\plugins\dsh-lmechrevo-next`），不要带 `node_modules`。
2. **安装并构建**：在该目录执行 `npm ci && npm run build`；运行时只需要 `mqtt`，构建工具仅用于生成 `dist/`。
3. **确认原厂服务在跑**：任务管理器里能看到 `GCUBridge.exe`、`GCUService.exe`；否则先打开一次控制中心。
4. **自检**（可选但推荐）：`npm test` 全绿、`npm run doctor` 通过。
5. **接入 DSH**：按上面「安装」里的两种方式之一，把 `link:` 指向**目标机上的实际路径**（不要照抄本机的 `C:\Users\...`）。
6. **重启 DSH**，然后在会话头部确认：
   - 四个档位按钮出现；
   - 当前档位带「预设」前缀且高亮；
   - 点一次目标档，状态会先变「切换中」，回读确认后高亮才移动。
7. **键盘灯**：点 `L` 应能点亮/熄灭；若按钮是灰的，说明原厂服务没连上（`/lmechrevo/status` 里 `connected=false`）。

## 行为与边界

- 使用 broker 的 `PluginClient_0` 槽位，不会顶掉官方 UI 或社区控制台。
- 模式切换串行执行、分阶段确认（先主档、再狂暴子档）；超时只会重新查询状态，不会盲目重复写入，也不会自动回滚。
- 控制器在多次重载间共享、断线按 5 秒重连、每 15 秒自愈刷新，因此不完整的 `Fan/Status` 帧不会把界面清空。
- **刻意不做**：自定义档、任意 ProfileIndex、超频、风扇曲线、EC/WMI 直写、NVAPI、驱动安装、服务管理。
- 无遥测、无外网请求；唯一连接是本机原厂 broker。

## 开发

```sh
npm ci
npm run typecheck # TypeScript 严格检查
npm run build     # 编译到 dist，并检查 Host 导入与 Client 脚本外壳
npm test          # 构建后运行 dist/test 中的全部测试
npm run doctor    # dsh-plugin doctor
npm run verify    # 打包与安装检查（本插件另由测试覆盖 Header 挂载）
npm run package:release # 生成当前平台的 ZIP + SHA-256 + JSON，并解压复验
```

仓库只包含插件源码、测试、清单与文档。逆向产物、参考仓库、一次性探测脚本一律放在 `.inner/`（已被 Git 忽略），不随仓库分发。

## 许可

MIT，见 [LICENSE](LICENSE)。
