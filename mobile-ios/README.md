# 冷咖啡 iOS 客户端

这是冷咖啡的 SwiftUI iPhone/iPad 客户端，按 GPL-3.0-only 发布。它支持冷咖啡付费 API 中转，也允许用户填写其他 OpenAI 兼容服务商：

- HTTPS Base URL 校验与模型列表读取。优先展示目录中的 GPT-6.3 Astra，保留 GPT-6.2 Sol 和旧版 Astra，发送时使用原始模型 ID。
- Chat Completions / Responses 流式输出、停止和重试；
- Keychain 保存用户自己填写的 API Key；
- 会话记录、文件与照片附件、字号与主题入口；
- 手机工作台：REA 逆向、红队渗透、API 审计、游戏客户端研究、样本取证和证据报告；
- 冷咖啡中转、四个 QQ 群、Telegram 群与频道、闭源工作流和定制服务入口。

在 macOS + Xcode 中打开 `ColdCoffeeIOS.xcodeproj`，选择 iPhone Simulator 运行。签名、TestFlight 和 App Store 发布流程见仓库的 [iOS 发布说明](../docs/IOS-MARKETING.md)。

公开源码包不包含 Apple 证书、Provisioning Profile、App Store Connect 私钥、顾客 Key、聊天记录或本机路径。

## 发文件

打开「对话 → 上传文件」，选好即上传。看到「正在引用：文件名」后，在同一对话里发送「帮我总结这个文件」即可。也可追问或点「取消引用」；草稿不会自动发送，文件原件也不会随提问重复上传。

App 不按格式或固定大小筛选上传，模型能读哪些格式由服务商和所选协议决定。查看[上传和文件提问说明](../mobile/LARGE-FILES.md)。照片提问保留独立入口。
