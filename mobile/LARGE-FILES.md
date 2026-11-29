# 手机 App 文件上传

在「对话」点回形针，选文件，再点「发送」。系统文件选择器不按扩展名过滤。小附件可沿用聊天接口；**超过 8 MiB 不再塞入聊天 JSON**，改用同一个服务商已有的上传接口。不会新建上传服务，也不会换别家存储发送文件。

1. 优先使用 [Uploads](https://developers.openai.com/api/reference/resources/uploads/methods/create)：`POST /uploads` 创建会话，`/uploads/ID/parts` 每片传最多 8 MiB，最后向 `/uploads/ID/complete` 提交有序分片编号。当前选中的原件可以从已确认的分片继续；退出 App、重新选文件或服务端会话过期后不保证续传。
2. 若服务商明确没有 Uploads 端点（HTTP 404、405、501），再用该服务商已有的 [Files](https://developers.openai.com/api/reference/resources/files/methods/create) 接口 `POST /files`。安卓直接读取原件并流式发送；iOS 单次上传需要手机有可用临时磁盘空间。单次上传停止后从头重试。
3. 服务商确认文件后，聊天中才显示已保存的附件及编号。提问草稿不自动提交，也不会给模型重传大文件或编号。上限、配额和格式接收规则由服务商决定；模型能否阅读是另一回事。若对方不支持，保持附件选中并提示原因。

开发验收只使用本机合成数据。`npm test` 验证协议；`npm run test:ui` 验证发送、失败、续传和留存状态。可单独启用 `COLDCOFFEE_LARGE_PROBE=1` 执行 3 GiB 本机回环传输测试，无需服务商 Key。
