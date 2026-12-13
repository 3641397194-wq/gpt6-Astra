# 开源许可与第三方声明

冷咖啡原创的桌面界面、交互、客户端适配、事务式安装与恢复等代码按根目录 [MIT 许可证](LICENSE) 分发。独立组件、源代码快照、运行时、词典和第三方资料分别保留自己的许可证；根目录 MIT 许可证不覆盖这些作品。

**安卓客户端适用独立的 GPL-3.0-only 许可。** `mobile/` 实际复用 Chatbox `v1.24.4` 的公开 SSE 兼容代码，并以原创冷咖啡界面和原生 Android 工程进行集成。移动程序对应源码、构建脚本、依赖锁及许可证与每个 APK 同版发布；其范围、固定来源和修改说明见 [移动端版权声明](mobile/THIRD_PARTY_NOTICES.md)、[GPL 全文](mobile/LICENSE) 与 [来源清单](mobile/vendor/chatbox/SOURCE.json)。这不是 Chatbox 官方客户端，也不表示其作者为冷咖啡服务背书。独立收费闭源工作流与 API 服务不改变移动客户端的 GPL 许可。

**iOS 客户端适用独立的 GPL-3.0-only 许可。** `mobile-ios/` 是 SwiftUI 原生工程，使用 iOS Keychain 保存用户自己填写的 API Key，通过 HTTPS 访问用户选择的 OpenAI 兼容服务。iOS 源码、资源、构建说明和许可证随仓库发布；当前仓库不包含 Apple 签名证书、私钥、Provisioning Profile 或 App Store Connect 凭据。iOS 客户端不是 Chatbox 官方客户端，也不表示上游作者为冷咖啡服务背书。签名、TestFlight 和 App Store 审核状态见 [iOS 发布说明](docs/IOS-MARKETING.md)。

完整版权、许可和 NOTICE 原文汇编在 [随包开源声明](desktop/resources/legal/OPEN_SOURCE_NOTICES.txt)。软件中的「关于与开源许可」提供相同内容。这些文件是归属和许可记录，不表示上游作者为冷咖啡或收费服务背书。

| 组件 | 固定版本与来源 | 随包记录与修改说明 |
| --- | --- | --- |
| 网关核心 | [yetone/magpie](https://github.com/yetone/magpie)，0.1.3186，提交 `f9a88c4fbeec771f71f2d05fbb77ce1a6239d035`，MIT，Copyright (c) 2026 yetone | 上游二进制未修改，构建时按 SHA-256 验证；[LICENSE](desktop/resources/magpie/LICENSE)、[THIRD_PARTY_NOTICES](desktop/resources/magpie/THIRD_PARTY_NOTICES) 原样保留。冷咖啡主界面及集成为独立实现，接入范围见 [集成说明](docs/MAGPIE-INTEGRATION.md)。 |
| REA 源码和运行资源 | [morluto/rea](https://github.com/morluto/rea)，源码提交 `833136507dd79d959340b09862a53af344e4f1b3`，运行资源 `rea-agents@6.7.0`，主体 MIT | [固定来源清单](desktop/resources/upstream-skills/catalog.json) 记录逐包摘要；完整源码、MIT、第三方 NOTICE、`licenses/` 和子项目许可保留在对应 `.bundle.json.gz`，安装时完整还原。REA 内的第三方作品按原许可分发。 |
| reverse-skill | [zhaoxuya520/reverse-skill](https://github.com/zhaoxuya520/reverse-skill)，准确提交与摘要见固定来源清单，主体 MIT | 完整源码和许可证保留在 `reverse-skill.bundle.json.gz`。其中 `CTF-Sandbox-Orchestrator/` 是独立 GPL-3.0 子项目，GPL 全文与对应源码完整随包分发；`skills/pentest-tools/src-hunter/` 保留 MyuriKanao 的 MIT 声明。各自归属保持独立。 |
| Grok Bot 协议参考与源码快照 | [Lniosy/souhun](https://github.com/Lniosy/souhun)，提交 `b8fb8ed08d0657cb07675f31d5110b2da4c8744b`，MIT，Copyright (c) 2026 lniosy | [说明](desktop/resources/grok-memory/NOTICE.md)、[MIT 原文](desktop/resources/grok-memory/LICENSE.souhun.txt)、完整源码归档与逐文件清单随包保留。冷咖啡界面与 Node/Electron 集成独立编写，不执行归档里的脚本。 |
| IDA 中文词典及插件 | `tools/ida-zh-cn`；词典参考 0x-focus/IDA-Pro-9.0-Chinese-Translation 与 tuxi/ida-i18n，MIT | 原始版权与 MIT 原文见 [NOTICE](tools/ida-zh-cn/NOTICE.md) 与 [LICENSE](tools/ida-zh-cn/LICENSE)。插件本体和整合文档独立实现；本项目不分发 IDA 主程序。 |
| 桌面运行依赖 | `jsonc-parser@3.3.1`（MIT）、`smol-toml@1.9.0`（BSD-3-Clause）、`yaml@2.9.0`（ISC） | 精确锁定版本、版权与许可全文纳入随包开源声明；依赖图见 `desktop/package-lock.json`。 |
| 桌面运行框架 | Electron 及其 Chromium/Node 组件 | 对应运行时的 `LICENSE.electron.txt` 与 `LICENSES.chromium.html` 随平台安装包分发，保留其原始第三方声明；不以本项目许可证替代。 |
| iOS 客户端 | SwiftUI / Foundation / Security / URLSession，系统提供 | 代码位于 `mobile-ios/`，按 `mobile-ios/LICENSE` 的 GPL-3.0-only 发布；系统框架不作为第三方二进制随包分发。 |

REA 保留了上游记录的许可信息缺口和补充说明；`burp-mcp-full/` 在固定来源中没有独立许可证文件，保持来源根许可证与原记录，不虚构额外授权。

**外部逆向与安全评估生态兼容声明（仅作协议互操作说明，无背书或推广关系）：** 冷咖啡 Strike Suite v3.0 技能正文与工作台 MCP 配置生成器中提及的开源与商业工具名称及标准协议接口（包括但不限于 IDA Pro / IDA Pro MCP、Ghidra / GhidraMCP、radare2 / radare2-mcp、Binary Ninja、Frida、JADX、Nuclei、Burp Suite、Model Context Protocol 等）仅用于说明本机环境互操作与用户侧配置格式兼容。冷咖啡工作台**不捆绑、不分发**上述外部工具主程序或非宽松许可源码；用户如需联动对应外部工具，须自行从官方渠道安装并遵守其各自许可证与使用条款。

**严禁使用个人闭源资料与合规边界：** 本公开仓库及全部发行包仅包含冷咖啡原创公开代码与上述已固定 SHA-256 校验的开源快照，绝不包含任何个人闭源资料、私人凭证或未授权目标数据。所有技能与工具链仅供合法合规学习研究、CTF 与本人有权操作的隔离授权环境使用。

完整技能来源快照以 gzip 压缩 JSON 保存；每个条目包含相对路径、原始字节的 Base64、大小和 SHA-256。还原方法及可复现工具见 [技能说明](docs/UPSTREAM-SKILLS.md) 和 `tools/vendor_upstream_skills.py`。GPL 子项目的对应源码与许可证就在同一分发物中，不依赖未来提供源码的承诺。

原画、图标与布偶猫路由角色为冷咖啡生成的原创视觉，来源参数和摘要见 `desktop/assets/brand-v6/provenance.json` 与 `desktop/assets/route-ragdoll/provenance.json`。产品名称和商标属于各自权利人；本项目与上述第三方无隶属或官方背书关系。付费 API 中转、闭源工作流和定制服务的收费说明，不改变已开源部分及第三方组件的许可权利。
