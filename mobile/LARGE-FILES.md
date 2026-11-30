# 手机 App 文件上传

打开手机 App 的 **对话 → 上传文件**。从系统文件选择器选好文件后，App 会立即上传，不用再点「发送」或选择上传方式。App 不按后缀筛选，也没有固定的单文件大小门槛。

- 确认上传成功后，输入框上方显示 **正在引用：文件名**。在同一对话里发送「帮我总结这个文件」即可；草稿不会自动发送，也不用再选。
- 当前对话默认引用最近一次成功上传的文件，可继续追问。点 **取消引用** 只影响新提问，不会删除文件。切换服务商或 Key 后不会把原账号的文件引用发出去。旧版本的上传记录仍可查看，未绑定账号的旧文件不会自动引用。
- 上传成功和模型能读是两件事。App 沿用所选聊天协议：Responses 通过 `input_file.file_id` 引用文件，Chat Completions 通过 `file.file_id` 引用。可读格式和大小由服务商及模型决定；例如 [OpenAI 的文件输入说明](https://developers.openai.com/api/docs/guides/file-inputs)中，Chat Completions 的文件输入为 PDF，TXT、Word 等文件走 Responses。
- 上传失败会显示原因，选中的文件会保留。点 **重试上传** 即可重试；上传中可点 **暂停上传**。
- 照片提问仍是独立的聊天功能，不会自动存储文件。

实现沿用已选服务商的 [Files](https://developers.openai.com/api/reference/resources/files/methods/create) 和 [Uploads](https://developers.openai.com/api/reference/resources/uploads/methods/create) 接口。App 内部选择单次或分片传输，只在端点明确缺失时切换；不改中转，也不会把文件发送到其他服务商。

开发验收只使用本机合成数据。`npm test` 验证协议；`npm run test:ui` 验证提问引用、会话隔离、失败重试、续传和草稿保留。可单独启用 `COLDCOFFEE_LARGE_PROBE=1` 执行 3 GiB 本机回环传输测试，无需服务商 Key。
