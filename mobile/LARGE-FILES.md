# 手机 App 文件上传

打开手机 App 的 **对话 → 上传文件**。从系统文件选择器选好文件后，App 会立即上传，不用再点「发送」或选择上传方式。App 不按后缀筛选，也没有固定的单文件大小门槛。

- 确认上传成功后，对话显示文件名和编号。聊天草稿保持原样，不会自动发送。
- 上传失败会显示原因，选中的文件会保留。点 **重试上传** 即可重试；上传中可点 **暂停上传**。
- 照片提问仍是独立的聊天功能，不会自动存储文件。

实现沿用已选服务商的 [Files](https://developers.openai.com/api/reference/resources/files/methods/create) 和 [Uploads](https://developers.openai.com/api/reference/resources/uploads/methods/create) 接口。App 内部选择单次或分片传输，只在端点明确缺失时切换；不改中转，也不会把文件发送到其他服务商。

开发验收只使用本机合成数据。`npm test` 验证协议；`npm run test:ui` 验证发送、失败、续传和留存状态。可单独启用 `COLDCOFFEE_LARGE_PROBE=1` 执行 3 GiB 本机回环传输测试，无需服务商 Key。
