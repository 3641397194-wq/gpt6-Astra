# 冷咖啡 iOS 客户端

这是冷咖啡的 SwiftUI iPhone/iPad 客户端，按 GPL-3.0-only 发布。它支持冷咖啡付费 API 中转，也允许用户填写其他 OpenAI 兼容服务商：

- HTTPS Base URL 校验与模型列表读取；
- Chat Completions / Responses 流式输出、停止和重试；
- Keychain 保存用户自己填写的 API Key；
- 会话记录、文件与照片附件、字号与主题入口；
- 手机工作台：REA 逆向、红队渗透、API 审计、游戏客户端研究、样本取证和证据报告；
- 冷咖啡中转、四个 QQ 群、Telegram 群与频道、闭源工作流和定制服务入口。

在 macOS + Xcode 中打开 `ColdCoffeeIOS.xcodeproj`，选择 iPhone Simulator 运行。签名、TestFlight 和 App Store 发布流程见仓库的 [iOS 发布说明](../docs/IOS-MARKETING.md)。

公开源码包不包含 Apple 证书、Provisioning Profile、App Store Connect 私钥、顾客 Key、聊天记录或本机路径。

## 发文件

打开「对话」，点击回形针，从「文件」或「照片」选取附件。大文件使用「从文件选择」，接受 APK、ZIP、PDF、Office 等任意扩展名。小文件可随对话提交，超过 **8 MiB** 时改用所选服务商的 [现有文件接口](../mobile/LARGE-FILES.md)，不限制选取大小。

分片模式下保持原件选中，断线后可从已确认的分片继续。若只支持单次文件接口，则使用临时空间准备上传，停止后可从头重试。传完只保留文件名和凭证，输入框里的提问不会自动发给模型。能传多大由服务商决定，不要求改中转配置。
