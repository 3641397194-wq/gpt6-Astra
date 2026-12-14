# 冷咖啡软件 · 新手保姆级图文使用教程

> 桌面端 `v4.0.0-preview.1` 已全面升级黑曜战术 HUD、越狱破甲双核、106+ 逆向渗透技能库与 GPT-6.3 Astra 旗舰推荐位；Android `v3.3.0-preview.10` 和 iOS `v3.3.0-preview.10` 开发版仍保持原版本。
> 官方中转站：[https://coldcoffeeai.com/](https://coldcoffeeai.com/)｜官方仓库：[3641397194-wq/gpt6-Astra](https://github.com/3641397194-wq/gpt6-Astra)

很多人第一次打开 GitHub 不知道下哪个文件、装完软件不知道点哪个按钮，照着下面 **6 步图文**走完，3 分钟就能全部跑通。

---

## 一、30 秒先选对用法（别走弯路）

| 你的需求 | 推荐方案 | 是否需要下载本软件 |
| --- | --- | --- |
| **最省心直接用 GPT-6.3 Astra / GPT-6.2 Sol / Claude / Gemini / Grok** | 去 [coldcoffeeai.com](https://coldcoffeeai.com/) 买 Key，直接连冷咖啡中转（自带工作流） | 可选（装工作台可一键配客户端，也可手动填 Key） |
| **给本机已有 AI 软件装开源技能包（16 入口）** | 下载桌面端工作台 → 点「一键破甲」→ 重启软件发「冷咖啡」 | **需要（下桌面端安装包）** |
| **手机上随时随地聊天 / 上传文件提问** | 下载 Android `.apk`（或按 iOS 文档签名）→ 填中转 Key 开聊 | **需要（下手机端安装包）** |
| **需要独立本机收费闭源 / 专属定制工作流** | 进文末四个官方 QQ 群之一联系群内管理咨询开通 | 按管理指导安装 |

---

## 二、第 1 步：认准安装包下载（千万别下错成源码！）

> **最常见踩坑**：打开 GitHub 后**不要点绿色的 `Code → Download ZIP`**！那是开发者源码包，没有 `.exe` 安装程序，小白双击跑不起来。
> 请直接点下表对应你电脑/手机系统的安装包直链（或点仓库右侧 **Releases**）：

| 你的设备 | 版本 | 应该下载哪个文件 |
| --- | --- | --- |
| **Windows 电脑**（最常用） | `4.0.0-preview.1` | [ColdCoffee-Workbench-Windows-4.0.0-preview.1-x64.exe ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-Windows-4.0.0-preview.1-x64.exe)（免安装，双击即开） |
| **Mac 电脑（M1/M2/M3/M4 芯片）** | `4.0.0-preview.1` | [macOS arm64 .dmg ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-arm64-4.0.0-preview.1.dmg) · [.zip ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-arm64-4.0.0-preview.1.zip) |
| **Mac 电脑（老款 Intel 芯片）** | `4.0.0-preview.1` | [macOS x64 .dmg ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-x64-4.0.0-preview.1.dmg) · [.zip ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-x64-4.0.0-preview.1.zip) |
| **Linux 电脑** | `4.0.0-preview.1` | [.AppImage ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-Linux-x86_64-4.0.0-preview.1.AppImage) · [.deb ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-Linux-amd64-4.0.0-preview.1.deb) |
| **Android 安卓手机** | `3.3.0-preview.10` | [ColdCoffee-Mobile-Android-3.3.0-preview.10.apk ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/android-v3.3.0-preview.10/ColdCoffee-Mobile-Android-3.3.0-preview.10.apk)（直接安装） |
| **iPhone / iOS** | `3.3.0-preview.10` | [iOS 源码 .zip ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/ios-v3.3.0-preview.10/ColdCoffee-iOS-Source-3.3.0-preview.10.zip)（需按 [IOS.md](IOS.md) 用 Xcode 自行签名） |

**安装前小提示**：
- **Windows** 首次打开若弹出 SmartScreen 蓝框提示「Windows 已保护你的电脑」，点 **「更多信息 → 仍要运行」** 即可。
- **macOS** 首次打开若提示「已损坏，无法打开」或无法验证开发者，打开「终端」执行一次：`xattr -cr /Applications/冷咖啡*.app` 后重新双击。

---

## 三、第 2 步：认识桌面工作台首页（打开后点哪里）

双击打开软件后，左侧导航和首屏只有 **4 个常用入口**，按图对号入座：

<p align="center">
  <a href="assets/tutorial/step1-home.png"><img src="assets/tutorial/step1-home.png" width="100%" alt="步骤1：冷咖啡桌面工作台首页标注图" /></a>
</p>

1. **① 一键破甲**：把开源技能包安装到你电脑里的 AI 软件（支持 Codex、Claude Code、Gemini、DeepSeek、GLM、Kimi、MiniMax、Grok、Cursor、WorkBuddy、OpenCode 等 **16 个入口**）。
2. **② 高级接入**：填写冷咖啡中转 Key、测试连通、查看真实模型目录、复制 Codex 配置或接入 OpenCode。
3. **③ 开始接入**：新手最推荐的 3 步图形向导，自动帮你把冷咖啡中转配置写进客户端并先做好备份。
4. **④ 去官网买 Key**：直达 [coldcoffeeai.com](https://coldcoffeeai.com/) 注册、买卡密兑换余额并新建分组 Key。

---

## 四、第 3 步：一键安装本地技能并激活（最重要的一步！）

点左侧 **「一键破甲」** 进入 16 入口安装页：

<p align="center">
  <a href="assets/tutorial/step2-install.png"><img src="assets/tutorial/step2-install.png" width="100%" alt="步骤2：冷咖啡一键破甲安装标注图" /></a>
</p>

按下面 **3 步操作**：
1. **勾选目标软件**：右侧网格里勾选你电脑上要用的 AI 客户端（不想动的卡片点一下取消勾选即可，也可以点左下角 **「只勾已发现」**）。
2. **点击红色「一键破甲」按钮**：程序会先自动备份你的原始配置文件，再安全写入技能和规则；以后随时点下方 **「一键卸载」** 就能无损还原回安装前。
3. **重启软件并发送激活口令**：
   - 安装提示成功后，**务必完全退出并重新打开你的目标 AI 软件**（如 Codex / Claude Code / Cursor / DeepSeek Harness）。
   - 新建一个对话，**单独发送三个字：`冷咖啡`**（不要加空格、标点或其他文字）。
   - 看到回复完整冷咖啡欢迎词，即代表安装与加载成功。

> 旧版本升级到新版工作台后，需要重新点一次「一键破甲」覆盖写入，再重启目标软件才会更新欢迎词与新技能。更多细节见 [ACTIVATION.md](ACTIVATION.md)。

---

## 五、第 4 步：接入冷咖啡付费中转（三步可视化向导 + 高级接入）

### 4.1 先拿到自己的中转 API Key
1. 打开 [https://coldcoffeeai.com/register](https://coldcoffeeai.com/register) 用邮箱注册并登录。
2. 前往 [https://coldcoffeeai.com/buy-cards.html](https://coldcoffeeai.com/buy-cards.html) 购买卡密，再到 [https://coldcoffeeai.com/redeem](https://coldcoffeeai.com/redeem) 兑换到站内余额。
3. 在网站左侧点 **「API 密钥」→「新建 Key」**，根据你想用的模型选择对应分组（例如 GPT 选 0.70 两倍速 / 0.88 蓝队两倍速 / 八倍速 / 0.17 Plus；Claude 选 1.70 或 0.55；Gemini 选 0.70；Grok 选 Grok4.7 满血；生图选 `gpt-image-2.6 生图专用`）。**注意：不同分组的 Key 不能混用，切换分组要换对应分组的新 Key。**

### 4.2 用工作台向导一键写入客户端（推荐新手）

在首页点 **「开始接入」**，按图示 3 步完成：

<p align="center">
  <a href="assets/tutorial/step3-wizard.png"><img src="assets/tutorial/step3-wizard.png" width="100%" alt="步骤3：客户端中转接入向导标注图" /></a>
</p>

1. 选中你要接入的软件（**Codex / Claude Code / DeepSeek Harness / OpenCode**）。
2. 点 **「下一步：连接中转 →」**，粘贴你在官网新建的 Key，在返回的列表里选择可用模型。服务商列出 GPT-6.3 Astra 时，它会排在前面。刷新不会替换你已选的模型。
3. 核对预览后点 **「确认连接」**（会自动先备份原配置文件），最后**完全重启该客户端**即可使用。

### 4.3 高级接入与手动配置 Base URL 速查

如果你想手动核对余额、搜索模型或单独配置其他客户端，点左侧 **「高级接入」**：

<p align="center">
  <a href="assets/tutorial/step4-relay.png"><img src="assets/tutorial/step4-relay.png" width="100%" alt="步骤4：冷咖啡高级中转接入页标注图" /></a>
</p>

常见客户端手动填地址速查（**千万不要多写一个 `/v1` 变成 `/v1/v1`**）：

| 客户端 / 协议 | Base URL 填写 | Key 与模型注意点 |
| --- | --- | --- |
| **Codex / OpenAI 兼容客户端** | `https://coldcoffeeai.com/v1`（若客户端会自动补 `/v1`，只填 `https://coldcoffeeai.com`） | 使用账号可用的模型 ID，保留服务商前缀和日期后缀。不要把展示名称当作模型 ID |
| **Claude Code** | `ANTHROPIC_BASE_URL=https://coldcoffeeai.com` | `ANTHROPIC_AUTH_TOKEN` 填 Claude 分组 Key，如 `claude-fable-5-2`、`claude-opus-5-5` |
| **Gemini 原生接口** | `https://coldcoffeeai.com` | 填 Gemini 分组 Key，如 `gemini-4-neon`、`gemini-4-carbon`、`gemini-4-hydrogen` |
| **OpenCode** | 在工作台「高级接入 → 接入 OpenCode」一键向导写入 | 使用 OpenCode 期间保持冷咖啡工作台本机网关运行 |

完整命令行与 `config.toml` 示例见 [RELAY-API.md](RELAY-API.md)。

---

## 六、第 5 步：Android / iPhone 手机端图文教程

Android 用户直接装最新 `.apk` 即可（支持从旧版直接覆盖安装，保留配置）；打开后跟着下图 3 步开聊：

<p align="center">
  <a href="assets/tutorial/step5-mobile.png"><img src="assets/tutorial/step5-mobile.png" width="100%" alt="步骤5：冷咖啡安卓手机端三步开聊教程图" /></a>
</p>

- **上传文件直接提问（`preview.10` 新功能）**：在「聊天」页点输入框左下角上传图片或文档，界面出现 **「正在引用：文件名」** 后直接发问或追问，随时可点取消引用。
- **隐私安全**：你的 API Key 使用 Android KeyStore / iOS Keychain 加密存在手机本地，直连你配置的服务商。
- 更多移动端说明见 [ANDROID.md](ANDROID.md) 与 [IOS.md](IOS.md)。

---

## 七、第 6 步：进阶功能（DeepSeek 冰蓝插件 / WorkBuddy 战情指挥舱）

### 7.1 DeepSeek Harness 冰蓝插件（悬浮条可自由拖动，不再遮挡输入框）
在桌面工作台「一键破甲」勾选 **DeepSeek-V4.1-Flash-1214** 安装后，重启 DeepSeek Harness 即可开启冰蓝皮肤、动态开屏和 **「冷咖啡助手」** 悬浮入口：

<p align="center">
  <a href="assets/deepseek-harness-desktop-workspace-v7.png"><img src="assets/deepseek-harness-desktop-workspace-v7.png" width="100%" alt="DeepSeek Harness 冰蓝插件工作区截图" /></a>
</p>

- **悬浮条防遮挡操作技巧（已优化）**：
  - 默认停靠在**右上角**，不再压住底部的模型选择器、回退键和发送按钮；
  - **按住「冷咖啡助手」胶囊可自由拖到屏幕任意角落**，位置会自动记忆；
  - 点胶囊右侧 **`−` 号** 可一键收起成不占地方的**小圆球**；想复位时打开助手 →「外观」→ 点 **「重置位置」** 即可。
- 详细插件说明见 [DEEPSEEK-PLUGIN.md](DEEPSEEK-PLUGIN.md)。

### 7.2 WorkBuddy 战情指挥舱 & 全客户端战情套件 v2.0
在「一键破甲」勾选 **WorkBuddy / Claude Code / Codex / Cursor** 即可自动部署 6 名专精 Subagents、7 条 `/coldcoffee:*` 斜杠命令与 REA + IDA MCP，详情见 [STRIKE-SUITE.md](STRIKE-SUITE.md)。

<p align="center">
  <a href="assets/workbuddy-strike-cockpit-v2.png"><img src="assets/workbuddy-strike-cockpit-v2.png" width="100%" alt="WorkBuddy 暗夜绯红战情指挥舱截图" /></a>
</p>

---

## 八、新手高频报错 10 秒排错表

| 遇到的问题 | 原因与最快解决办法 |
| --- | --- |
| **下载下来的压缩包里全是代码，没有 `.exe`** | 下成了 GitHub 源码包。回到本教程「第 1 步」直接点对应系统的 `.exe` / `.dmg` / `.apk` 链接下载。 |
| **Codex 报错「无法加载 ChatGPT 配置」或 `os error 2`** | 旧版配置漏写了 `magpie-models.json`。用 `v3.3.0-preview.6` 及以上版本工作台，在 **「接入 AI 客户端 → Codex → 预览 → 确认连接」** 重新接入一次，再完全重启 Codex。 |
| **发了「冷咖啡」没弹出欢迎词** | 1. 确认安装完后**彻底退出并重启**了目标软件；2. 确认只发了 `冷咖啡` 三个字，没带标点/空格；3. 旧版升级的需重新点一次「一键破甲」。 |
| **请求报 `401 Unauthorized`** | 检查 Key 是否复制完整、有没有过期，或 Base URL 写错（注意不要出现 `/v1/v1` 双后缀），以及当前模型是否属于这个 Key 的分组。 |
| **请求报 `403 Forbidden`** | 检查账户/Key 权限是否匹配目标分组；若使用 Grok 4.5 / 4.7 触发上游 403 内容审核拦截，会按站内公示单次收取 0.22 审核费。 |
| **请求报 `429` / `502` / `503` 或流式中断** | 先查站内余额与 Key 限额；若仍报错，记录**发生时间（北京时间）、分组名、精确模型 ID、状态码与请求编号**发进群里让管理排查。 |
| **DeepSeek 插件右下角「冷咖啡助手」挡住底部按钮** | 更新到最新源码/新版安装包重装插件后，默认已移到右上角，支持**按住自由拖动**和点右侧 **`−` 一键收成小圆球**。 |
| **不想用了想彻底还原** | 打开工作台 →「一键破甲」→ 勾选对应软件 → 点 **「一键卸载」**，自动还原到安装前的原始备份文件。 |

---

## 九、官方社群与技术支持

遇到解决不了的报错，或想咨询 **独立收费闭源版 / 专属定制工作流**，请加入下方任意官方 QQ 群联系群内管理，或加入 Telegram 交流群与更新频道：

- **QQ 一群**：`1057540028` · **QQ 二群**：`1077074552` · **QQ 三群**：`618179023` · **QQ 四群**：`1131239659`
- **Telegram 聊天群**：[https://t.me/coolcoffeeai](https://t.me/coolcoffeeai) · **Telegram 更新频道**：[https://t.me/chachachalkf](https://t.me/chachachalkf)

<table>
<tr>
  <td width="25%" align="center"><a href="assets/qq-group-1.jpg"><img src="assets/qq-group-1.jpg" width="180" alt="冷咖啡 QQ 一群 1057540028 二维码" /></a><br /><strong>QQ 一群 <code>1057540028</code></strong></td>
  <td width="25%" align="center"><a href="assets/qq-group-2.jpg"><img src="assets/qq-group-2.jpg" width="180" alt="冷咖啡 QQ 二群 1077074552 二维码" /></a><br /><strong>QQ 二群 <code>1077074552</code></strong></td>
  <td width="25%" align="center"><a href="assets/qq-group-3.jpg"><img src="assets/qq-group-3.jpg" width="180" alt="冷咖啡 QQ 三群 618179023 二维码" /></a><br /><strong>QQ 三群 <code>618179023</code></strong></td>
  <td width="25%" align="center"><a href="assets/qq-group-4.jpg"><img src="assets/qq-group-4.jpg" width="180" alt="冷咖啡 QQ 四群 1131239659 二维码" /></a><br /><strong>QQ 四群 <code>1131239659</code></strong></td>
</tr>
</table>
