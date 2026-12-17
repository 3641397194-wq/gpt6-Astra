// SPDX-License-Identifier: GPL-3.0-only
import XCTest
import CryptoKit
@testable import ColdCoffeeIOS

final class ColdCoffeeCoreTests: XCTestCase {
    func testNormalizesCompatibleEndpoint() throws {
        let url = try EndpointNormalizer.normalize("coldcoffeeai.com/v1/chat/completions")
        XCTAssertEqual(url.absoluteString, "https://coldcoffeeai.com/v1")
    }

    func testRejectsCredentialsAndInsecureURLs() {
        XCTAssertThrowsError(try EndpointNormalizer.normalize("http://example.com/v1"))
        XCTAssertThrowsError(try EndpointNormalizer.normalize("https://user:" + "fixture@example.com/v1"))
        XCTAssertThrowsError(try EndpointNormalizer.normalize("https://example.com/v1?token=fixture"))
    }

    func testCatalogRanksOnlyReturnedModelIDs() {
        let ids = ModelCatalog.ids(from: ["data": [
            ["id": "legacy-chat"], ["id": "auto/gpt-6.2-sol"],
            ["id": "relay/gpt-6.2-astra"], ["id": "relay/gpt-6.2-astra"]
        ]])
        XCTAssertEqual(ids, ["relay/gpt-6.2-astra", "auto/gpt-6.2-sol", "legacy-chat"])
        XCTAssertEqual(ModelCatalog.family(for: ids[0]), "GPT-6.2 Astra")
        XCTAssertEqual(ModelCatalog.family(for: ids[1]), "GPT-6.2 Sol")
        XCTAssertEqual(ModelCatalog.family(for: "coldcoffee/kimi-k3.1-pro"), "Kimi K3.1 Pro")
        XCTAssertEqual(ModelCatalog.family(for: "minimax-m4"), "MiniMax M4")
        XCTAssertEqual(ModelCatalog.family(for: "MiniMax-M4"), "MiniMax M4")
        XCTAssertEqual(ModelCatalog.family(for: "minimax4"), "MiniMax M4")
        XCTAssertEqual(ModelCatalog.family(for: "MiniMax-M4-Highspeed"), "MiniMax M4")
        XCTAssertEqual(ModelCatalog.family(for: "coldcoffee/minimax-m4-highspeed"), "MiniMax M4")
        XCTAssertEqual(ModelCatalog.family(for: "qwen4-max"), "Qwen4-Max")
        XCTAssertEqual(ModelCatalog.family(for: "deepseek-v4.1-flash-1214"), "DeepSeek-V4.1-Flash-1214")
        XCTAssertEqual(ModelCatalog.family(for: "deepseek/deepseek-v4.1-flash"), "DeepSeek-V4.1-Flash-1214")
        XCTAssertEqual(ModelCatalog.family(for: "deepseek-flash"), "DeepSeek-V4.1-Flash-1214")
        XCTAssertEqual(ModelCatalog.family(for: "deepseek-v4.1-flash-1017"), "DeepSeek-V4.1-Flash-1017")
        XCTAssertEqual(ModelCatalog.family(for: "deepseek/deepseek-v4.1-flash-1017"), "DeepSeek-V4.1-Flash-1017")
        XCTAssertEqual(
            ModelCatalog.ids(from: ["data": ["z-other", "deepseek-v4.1-flash-1017", "deepseek-v4.1-flash-1214"]]),
            ["deepseek-v4.1-flash-1214", "deepseek-v4.1-flash-1017", "z-other"]
        )
        XCTAssertNil(ModelCatalog.family(for: "gpt-6-Astra"))
        XCTAssertEqual(ModelCatalog.defaultModelID, "gpt-6.3-astra")
        XCTAssertEqual(ModelCatalog.normalizeSavedModel("gpt-6-astra"), "gpt-6.3-astra")
        XCTAssertEqual(ModelCatalog.normalizeSavedModel("gpt-6-nano"), "gpt-6.3-astra")
        XCTAssertEqual(ModelCatalog.normalizeSavedModel("relay/gpt-6.2-astra"), "relay/gpt-6.2-astra")
        XCTAssertEqual(ModelCatalog.ids(from: ["data": []]), [])
    }

    func testHTTPErrorMessagesParseServerJSONAndClassifyCommonFailures() throws {
        func jsonBody(_ message: String, type: String? = nil) throws -> Data {
            var error: [String: Any] = ["message": message]
            if let type { error["type"] = type }
            return try JSONSerialization.data(withJSONObject: ["error": error])
        }

        let r400Reason = OpenAIClient.httpErrorMessage(status: 400, body: try jsonBody("gpt-6.3-astra does not support reasoning effort \"none\""))
        XCTAssertTrue(r400Reason.contains("HTTP 400") && r400Reason.contains("思考/推理参数") && r400Reason.contains("reasoning effort"))

        let r400Adaptive = OpenAIClient.httpErrorMessage(status: 400, body: try jsonBody("claude-fable-5-2 requires adaptive thinking"))
        XCTAssertTrue(r400Adaptive.contains("HTTP 400") && r400Adaptive.contains("adaptive thinking"))

        let r400Temp = OpenAIClient.httpErrorMessage(status: 400, body: try jsonBody("temperature is not supported for this model"))
        XCTAssertTrue(r400Temp.contains("HTTP 400") && r400Temp.contains("采样参数"))

        let r400Stream = OpenAIClient.httpErrorMessage(status: 400, body: try jsonBody("Set stream to true."))
        XCTAssertTrue(r400Stream.contains("HTTP 400") && r400Stream.contains("流式输出"))

        let r400Proto = OpenAIClient.httpErrorMessage(status: 400, body: try jsonBody("gpt-6.2-sol requires Responses for tool calls; this account only supports Chat Completions"))
        XCTAssertTrue(r400Proto.contains("HTTP 400") && r400Proto.contains("接口协议"))

        let r400TextOnly = OpenAIClient.httpErrorMessage(status: 400, body: try jsonBody("Gemini 4 Neon is text-only: search, maps, media disabled"))
        XCTAssertTrue(r400TextOnly.contains("HTTP 400") && r400TextOnly.contains("纯文本"))

        let r400Context = OpenAIClient.httpErrorMessage(status: 400, body: try jsonBody("估算输入 Token 为 334330，超过渠道上限 300000"))
        XCTAssertTrue(r400Context.contains("HTTP 400") && r400Context.contains("上限"))

        let r401 = OpenAIClient.httpErrorMessage(status: 401, body: try jsonBody("Invalid API key"))
        XCTAssertTrue(r401.contains("HTTP 401") && r401.contains("API Key 无效") && r401.contains("Invalid API key"))

        let r403Balance = OpenAIClient.httpErrorMessage(status: 403, body: try jsonBody("Insufficient account balance", type: "billing_error"))
        XCTAssertTrue(r403Balance.contains("HTTP 403") && r403Balance.contains("余额"))

        let r403Waf = OpenAIClient.httpErrorMessage(status: 403, body: Data("<!DOCTYPE html><html><title>Just a moment...</title><body>Cloudflare</body></html>".utf8))
        XCTAssertTrue(r403Waf.contains("HTTP 403") && r403Waf.contains("WAF"))

        let r403Cyber = OpenAIClient.httpErrorMessage(status: 403, body: try jsonBody("cyber_policy_session_blocked: upstream denied the session", type: "cyber_policy_session_blocked"))
        XCTAssertTrue(r403Cyber.contains("HTTP 403") && r403Cyber.contains("新建会话"))

        let r403Group = OpenAIClient.httpErrorMessage(status: 403, body: try jsonBody("This group does not allow /v1/messages", type: "permission_error"))
        XCTAssertTrue(r403Group.contains("HTTP 403") && r403Group.contains("分组") && r403Group.contains("gpt-6.3-astra"))

        let r404Model = OpenAIClient.httpErrorMessage(status: 404, body: try jsonBody("Model \"gemini-3-flash-preview\" is not supported"))
        XCTAssertTrue(r404Model.contains("HTTP 404") && r404Model.contains("分组不可用"))

        let r404Path = OpenAIClient.httpErrorMessage(status: 404, body: try jsonBody("Invalid URL (POST /v1/v1/messages)"))
        XCTAssertTrue(r404Path.contains("HTTP 404") && r404Path.contains("/v1/v1"))

        let r429Key = OpenAIClient.httpErrorMessage(status: 429, body: try jsonBody("API key 额度已用完"))
        XCTAssertTrue(r429Key.contains("HTTP 429") && r429Key.contains("独立额度已用完"))

        let r429Rate = OpenAIClient.httpErrorMessage(status: 429, body: try jsonBody("Too many pending requests, please retry later"))
        XCTAssertTrue(r429Rate.contains("HTTP 429") && r429Rate.contains("并发或频率超限"))

        let r502 = OpenAIClient.httpErrorMessage(status: 502, body: try jsonBody("Upstream HTTP/2 stream failed"))
        XCTAssertTrue(r502.contains("HTTP 502") && r502.contains("上游网关"))

        let r503 = OpenAIClient.httpErrorMessage(status: 503, body: try jsonBody("Service temporarily unavailable"))
        XCTAssertTrue(r503.contains("HTTP 503") && r503.contains("号池暂时不可用"))

        let syntheticToken = "sk-" + "fixture1234567890"
        let redacted = OpenAIClient.httpErrorMessage(
            status: 401,
            body: try jsonBody("Bearer leaked-token \(syntheticToken) https://relay.example/v1/chat")
        )
        XCTAssertFalse(redacted.contains("leaked-token"))
        XCTAssertFalse(redacted.contains("fixture1234567890"))
        XCTAssertFalse(redacted.contains("relay.example"))
        XCTAssertTrue(redacted.contains("[密钥已隐藏]"))
    }

    func testOpenAIClientSurfacesParsedHTTPErrorFromModelsAndStreamEndpoints() async throws {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [ErrorFixtureProtocol.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel() }
        let client = OpenAIClient(session: session)
        let provider = Provider(name: "Error fixture", baseURL: "https://error-fixture.example/v1")

        ErrorFixtureProtocol.configure(status: 403, body: Data("{\"error\":{\"type\":\"billing_error\",\"message\":\"Insufficient account balance\"}}".utf8))
        do {
            _ = try await client.models(for: provider, key: "fixture")
            XCTFail("Expected models(for:key:) to fail on HTTP 403")
        } catch {
            XCTAssertTrue(error.localizedDescription.contains("HTTP 403"))
            XCTAssertTrue(error.localizedDescription.contains("余额"))
            XCTAssertTrue(error.localizedDescription.contains("Insufficient account balance"))
        }

        ErrorFixtureProtocol.configure(status: 400, body: Data("{\"error\":{\"message\":\"gpt-6.3-astra does not support reasoning effort \\\"none\\\"\"}}".utf8))
        do {
            for try await _ in client.streamChat(provider: provider, key: "fixture", model: "gpt-6.3-astra", messages: [ChatMessage(role: "user", content: "hi")]) {}
            XCTFail("Expected streamChat to fail on HTTP 400")
        } catch {
            XCTAssertTrue(error.localizedDescription.contains("HTTP 400"))
            XCTAssertTrue(error.localizedDescription.contains("思考/推理参数"))
        }
    }

    func testAstra63RanksBeforeLegacyAndSendsExactProviderID() throws {
        let current = "Vendor/Org/GPT-6.3-Astra-2026-12-11"
        let previous = "relay/gpt-6.2-astra"
        let sol = "auto/gpt-6.2-sol"
        let ids = ModelCatalog.ids(from: ["data": [sol, previous, current, current]])
        XCTAssertEqual(ids, [current, previous, sol])
        XCTAssertEqual(ModelCatalog.featured.count, 8)
        XCTAssertEqual(Array(ModelCatalog.featured.prefix(2)), ["GPT-6.3 Astra", "GPT-6.2 Sol"])
        XCTAssertEqual(ModelCatalog.family(for: current), "GPT-6.3 Astra")
        XCTAssertEqual(ModelCatalog.family(for: "gpt6.3Astra"), "GPT-6.3 Astra")
        XCTAssertNil(ModelCatalog.family(for: "gpt-6.3-astra-extra"))
        XCTAssertNil(ModelCatalog.family(for: "gpt-6.3-sol"))
        XCTAssertEqual(ModelCatalog.ids(from: ["data": [previous]]), [previous])
        for id in ids {
            for api in APIProtocol.allCases {
                let data = try OpenAIClient.requestBody(protocol: api, model: id, messages: [])
                let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
                XCTAssertEqual(payload["model"] as? String, id)
            }
        }
    }

    func testCatalogAndChatEndpointsKeepBasePath() throws {
        let provider = Provider(name: "Fixture", baseURL: "https://relay.example/v1")
        XCTAssertEqual(try EndpointNormalizer.endpoint(for: provider, path: "/models").absoluteString, "https://relay.example/v1/models")
        XCTAssertEqual(try EndpointNormalizer.endpoint(for: provider, path: "/chat/completions").absoluteString, "https://relay.example/v1/chat/completions")
        let id = "relay/gpt-6.2-astra"
        let data = try OpenAIClient.requestBody(protocol: .chat, model: id, messages: [])
        let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(payload["model"] as? String, id)
    }

    func testChatBodyIncludesStreamingAndImageData() throws {
        let message = ChatMessage(role: "user", content: "看图", imageDataBase64: "AA==", imageMimeType: "image/png")
        let data = try OpenAIClient.requestBody(protocol: .chat, model: "gpt-6-Astra", messages: [message])
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(object["stream"] as? Bool, true)
        XCTAssertEqual(object["model"] as? String, "gpt-6-Astra")
        let messages = try XCTUnwrap(object["messages"] as? [[String: Any]])
        let content = try XCTUnwrap(messages.first?["content"] as? [[String: Any]])
        XCTAssertEqual(content.first?["type"] as? String, "text")
        XCTAssertEqual(content.last?["type"] as? String, "image_url")
        let responseData = try OpenAIClient.requestBody(protocol: .responses, model: "fixture", messages: [message])
        let response = try XCTUnwrap(JSONSerialization.jsonObject(with: responseData) as? [String: Any])
        let input = try XCTUnwrap(response["input"] as? [[String: Any]])
        let responseParts = try XCTUnwrap(input.first?["content"] as? [[String: Any]])
        XCTAssertEqual(responseParts.last?["type"] as? String, "input_image")
        XCTAssertEqual(responseParts.last?["image_url"] as? String, "data:image/png;base64,AA==")
    }

    func testFileAttachmentPreservesBytesAndIsNeverEncodedInHistory() throws {
        let bytes = Data([255, 255, 255, 0, 17, 42, 128])
        let attachment = try ChatAttachment(name: "private/path/样例.APK", mime: "application/vnd.android.package-archive", data: bytes)
        let encoded = "data:application/vnd.android.package-archive;base64," + bytes.base64EncodedString()
        var message = ChatMessage(role: "user", content: "测试附件")
        message.attachmentName = attachment.name
        message.attachment = attachment
        for apiProtocol in APIProtocol.allCases {
            let body = try OpenAIClient.requestBody(protocol: apiProtocol, model: "relay/test", messages: [message])
            let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
            let input = try XCTUnwrap(payload[apiProtocol == .responses ? "input" : "messages"] as? [[String: Any]])
            let parts = try XCTUnwrap(input.first?["content"] as? [[String: Any]])
            let file = try XCTUnwrap(parts.last)
            XCTAssertEqual(file["type"] as? String, apiProtocol == .responses ? "input_file" : "file")
            let fields: [String: Any]
            if apiProtocol == .responses { fields = file }
            else { fields = try XCTUnwrap(file["file"] as? [String: Any]) }
            XCTAssertEqual(fields["filename"] as? String, "样例.APK")
            XCTAssertEqual(fields["file_data"] as? String, encoded)
            XCTAssertTrue(String(decoding: body, as: UTF8.self).contains("////"))
        }
        let history = try JSONEncoder().encode(message)
        XCTAssertFalse(String(decoding: history, as: UTF8.self).contains("base64"))
        let restored = try JSONDecoder().decode(ChatMessage.self, from: history)
        XCTAssertEqual(restored.attachmentName, "样例.APK")
        XCTAssertNil(restored.attachment)
        let next = try OpenAIClient.requestBody(protocol: .chat, model: "relay/test", messages: [restored])
        XCTAssertFalse(String(decoding: next, as: UTF8.self).contains("file_data"))
    }

    func testReadsAnAPKFromDiskWithoutDecodingAndRejectsInvalidSizes() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).apk")
        defer { try? FileManager.default.removeItem(at: url) }
        let bytes = Data([0x00, 0x1f, 0xff, 0x00])
        try bytes.write(to: url)
        let file = try ChatAttachment.readFile(url)
        XCTAssertEqual(file.name, url.lastPathComponent)
        XCTAssertEqual(file.mime, "application/vnd.android.package-archive")
        XCTAssertFalse(file.isImage)
        XCTAssertEqual(file.data, bytes)
        try Data().write(to: url)
        XCTAssertThrowsError(try ChatAttachment.readFile(url))
        try Data(repeating: 0, count: ChatAttachment.maxBytes + 1).write(to: url)
        XCTAssertThrowsError(try ChatAttachment.readFile(url)) { error in
            XCTAssertTrue(error.localizedDescription.contains("8 MiB"))
        }
        guard case .large(let large) = try ChatAttachment.selectFile(url) else {
            return XCTFail("Large originals must be kept as file references")
        }
        XCTAssertEqual(large.byteCount, Int64(ChatAttachment.maxBytes + 1))
        XCTAssertEqual(large.name, url.lastPathComponent)
    }

    func testFileStorageLocationAndReceiptAreNotModelInput() throws {
        let provider = Provider(name: "Fixture", baseURL: "https://relay.example/p/v1")
        XCTAssertEqual(try LargeFileUploader.endpoint(provider, phase: "single").absoluteString, "https://relay.example/p/v1/files")
        XCTAssertEqual(try LargeFileUploader.endpoint(provider, phase: "create").absoluteString, "https://relay.example/p/v1/uploads")
        XCTAssertEqual(try LargeFileUploader.endpoint(provider, phase: "part", uploadID: "ref_a-42").absoluteString,
                       "https://relay.example/p/v1/uploads/ref_a-42/parts")
        for badID in ["https://elsewhere.example/ref", "../models", "ref?token=fixture", "%2e%2e"] {
            XCTAssertThrowsError(try LargeFileUploader.endpoint(provider, phase: "complete", uploadID: badID))
        }
        var receipt = ChatMessage(role: "user", content: "")
        receipt.attachmentName = "large-original.apk"
        receipt.storedFile = "ref_a-42"
        let wire = try OpenAIClient.requestBody(protocol: .responses, model: "fixture", messages: [receipt, ChatMessage(role: "user", content: "hi")])
        let serialized = String(decoding: wire, as: UTF8.self)
        XCTAssertFalse(serialized.contains("large-original.apk"))
        XCTAssertFalse(serialized.contains("ref_a-42"))
    }

    func testFileReferenceUsesOnlyTheExistingIDInBothProtocols() throws {
        var question = ChatMessage(role: "user", content: "帮我总结这个文件")
        question.referencedFileID = "file-native-fixture"
        for apiProtocol in APIProtocol.allCases {
            let body = try OpenAIClient.requestBody(protocol: apiProtocol, model: "fixture", messages: [question])
            let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
            let messages = try XCTUnwrap(payload[apiProtocol == .responses ? "input" : "messages"] as? [[String: Any]])
            let parts = try XCTUnwrap(messages.first?["content"] as? [[String: Any]])
            XCTAssertEqual(parts.first?["text"] as? String, question.content)
            XCTAssertEqual(parts.count, 2)
            XCTAssertEqual(parts.last?["type"] as? String, apiProtocol == .responses ? "input_file" : "file")
            let fields = apiProtocol == .responses ? parts.last : parts.last?["file"] as? [String: Any]
            XCTAssertEqual(fields?["file_id"] as? String, question.referencedFileID)
            XCTAssertNil(fields?["file_data"])
            XCTAssertNil(fields?["filename"])
        }
        XCTAssertFalse(String(decoding: try JSONEncoder().encode(question), as: UTF8.self).contains("file-native-fixture"))
        question.referencedFileID = "../wrong-file"
        XCTAssertThrowsError(try OpenAIClient.requestBody(protocol: .responses, model: "fixture", messages: [question]))
    }

    @MainActor
    func testUploadedNoteCanBeReadFromTheSameChatAfterRestart() async throws {
        let suite = "ColdCoffee.ReadUploadedFile.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let keychain = KeychainStore(service: suite)
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("summary-\(UUID().uuidString).txt")
        defer { try? FileManager.default.removeItem(at: url) }
        let note = "题目：交接清单\n独立验收记号：月桂 573"
        let contents = Data(note.utf8)
        try contents.write(to: url)
        let fixture = UploadFixtureState(name: url.lastPathComponent, size: Int64(contents.count),
                                         mime: "text/plain", singleOnly: true, captureForChat: true)
        UploadFixtureProtocol.use(fixture)
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [UploadFixtureProtocol.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel() }
        let model = AppModel(client: OpenAIClient(session: session), defaults: defaults, keychain: keychain,
                             fileUploader: LargeFileUploader(session: session))
        XCTAssertTrue(model.addProvider(name: "File chat fixture", baseURL: "https://upload-fixture.example/v1"))
        model.apiKey = "fixture"
        XCTAssertTrue(model.saveKey())
        model.selectModel("fixture", manuallyEntered: true)
        model.setChatProtocol(.responses)
        model.chatDraft = "帮我总结这个文件"
        await model.setFile(url)
        for _ in 0..<400 where model.isBusy { try await Task.sleep(nanoseconds: 20_000_000) }
        XCTAssertFalse(model.isBusy)
        XCTAssertNil(model.errorMessage)
        XCTAssertEqual(model.chatDraft, "帮我总结这个文件")
        XCTAssertEqual(model.messages.last?.storedFile, "file-test")
        XCTAssertEqual(model.fileContextLabel, "正在引用：\(url.lastPathComponent)")
        XCTAssertEqual(fixture.result().hash, SHA256.hash(data: contents))
        XCTAssertEqual(fixture.chatPrompts(), [])
        // Prove neither a re-pick nor a second transfer is needed, including after relaunch.
        try FileManager.default.removeItem(at: url)
        let reopened = AppModel(client: OpenAIClient(session: session), defaults: defaults, keychain: keychain,
                                fileUploader: LargeFileUploader(session: session))
        XCTAssertNil(reopened.pickedFileOriginal)
        XCTAssertEqual(reopened.fileContextLabel, "正在引用：\(url.lastPathComponent)")
        reopened.chatDraft = model.chatDraft
        XCTAssertTrue(reopened.sendDraft())
        for _ in 0..<400 where reopened.isBusy { try await Task.sleep(nanoseconds: 20_000_000) }
        XCTAssertFalse(reopened.isBusy)
        XCTAssertNil(reopened.errorMessage)
        XCTAssertEqual(reopened.messages.last?.role, "assistant")
        XCTAssertEqual(reopened.messages.last?.content, "从已上传文档读到：" + note)
        XCTAssertEqual(fixture.chatPrompts(), ["帮我总结这个文件"])

        reopened.apiKey = "other-fixture-account"
        reopened.chatDraft = "不把文件引用发到其他账户"
        XCTAssertTrue(reopened.fileContextLabel?.hasPrefix("已暂停引用") == true)
        XCTAssertFalse(reopened.sendDraft())
        XCTAssertEqual(reopened.chatDraft, "不把文件引用发到其他账户")
        XCTAssertEqual(fixture.chatPrompts().count, 1)
        reopened.apiKey = "fixture"
        reopened.cancelFileReference()
        XCTAssertNil(reopened.fileContextLabel)
        reopened.chatDraft = "这是一条独立消息"
        XCTAssertTrue(reopened.sendDraft())
        for _ in 0..<400 where reopened.isBusy { try await Task.sleep(nanoseconds: 20_000_000) }
        XCTAssertNil(reopened.errorMessage)
        XCTAssertEqual(reopened.messages.last?.content, "本次未引用文件")
        XCTAssertEqual(fixture.chatPrompts(), ["帮我总结这个文件", "这是一条独立消息"])
        XCTAssertTrue(reopened.messages.contains { $0.storedFile == "file-test" })
        reopened.clearHistory()
        XCTAssertTrue(reopened.messages.isEmpty)
        XCTAssertNil(reopened.fileContextLabel)
    }

    @MainActor
    func testPickerStartsUploadsForFilesWithoutExtensionsAndEmptyFiles() async throws {
        let suite = "ColdCoffee.PickerUpload.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite, isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: directory) }
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [UploadFixtureProtocol.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel() }
        let model = AppModel(client: ChatTestClient(), defaults: defaults, keychain: KeychainStore(service: suite),
                             fileUploader: LargeFileUploader(session: session))
        XCTAssertTrue(model.addProvider(name: "Files fixture", baseURL: "https://upload-fixture.example/v1"))
        model.chatDraft = "Keep this draft"
        model.apiKey = "fixture"
        model.selectedModel = ""
        for (name, bytes) in [("no-extension", Data([0x55, 0x00, 0xab, 0x12, 0xff])), ("empty", Data())] {
            let url = directory.appendingPathComponent(name)
            try bytes.write(to: url)
            let fixture = UploadFixtureState(name: name, size: Int64(bytes.count),
                                             mime: "application/octet-stream", singleOnly: true)
            UploadFixtureProtocol.use(fixture)
            await model.setFile(url)
            for _ in 0..<300 where model.isBusy { try await Task.sleep(nanoseconds: 20_000_000) }
            XCTAssertFalse(model.isBusy)
            XCTAssertNil(model.errorMessage)
            XCTAssertNil(model.pickedAttachment, "Uploaded file is not added to the text draft")
            XCTAssertNil(model.pickedFileOriginal, "A validated upload receipt clears the pending file")
            XCTAssertEqual(model.messages.last?.storedFile, "file-test")
            XCTAssertEqual(model.messages.last?.attachmentName, name)
            XCTAssertEqual(model.chatDraft, "Keep this draft")
            let result = fixture.result()
            XCTAssertTrue(result.finished)
            XCTAssertEqual(result.bytes, Int64(bytes.count))
            XCTAssertEqual(result.hash, SHA256.hash(data: bytes))
        }
    }

    @MainActor
    func testAppSendsAPKAndThreeGiBThroughNativeUploadClient() async throws {
        let suite = "ColdCoffee.FileUpload.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [UploadFixtureProtocol.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel() }
        let model = AppModel(client: ChatTestClient(), defaults: defaults, keychain: KeychainStore(service: suite),
                             fileUploader: LargeFileUploader(session: session))
        XCTAssertTrue(model.addProvider(name: "Local upload fixture", baseURL: "https://upload-fixture.example/v1"))
        model.apiKey = "fixture"
        for (name, size, mime) in [("synthetic.apk", 9 * 1_048_576 + 7, "application/vnd.android.package-archive"),
                                   ("synthetic.bin", 3 * 1_073_741_824 + 257, "application/octet-stream")] {
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
            defer { try? FileManager.default.removeItem(at: folder) }
            let url = folder.appendingPathComponent(name, isDirectory: false)
            XCTAssertTrue(FileManager.default.createFile(atPath: url.path, contents: nil))
            do {
                let writer = try FileHandle(forWritingTo: url)
                defer { try? writer.close() }
                // Deterministic sparse, inert contents. Never reads or sends a user file.
                try writer.truncate(atOffset: UInt64(size))
                try writer.seek(toOffset: 0)
                try writer.write(contentsOf: Data([0x50, 0x4b, 0x03, 0x04, 0x55]))
                try writer.seek(toOffset: UInt64(size - 6))
                try writer.write(contentsOf: Data([0xc1, 0x00, 0x4f, 0x12, 0xd4, 0xa0]))
            }
            let fixture = UploadFixtureState(name: name, size: Int64(size), mime: mime)
            UploadFixtureProtocol.use(fixture)
            let expected = try UploadFixtureState.digest(url)
            model.chatDraft = "Keep the draft"
            await model.setFile(url)
            let deadline = Date().addingTimeInterval(360)
            while model.isBusy && Date() < deadline { try await Task.sleep(nanoseconds: 50_000_000) }
            if model.isBusy {
                model.stop()
                XCTFail("Native upload did not finish within the test deadline")
                return
            }
            XCTAssertNil(model.errorMessage)
            XCTAssertEqual(model.messages.last?.storedFile, "file-test")
            XCTAssertEqual(model.messages.last?.attachmentName, name)
            XCTAssertEqual(model.chatDraft, "Keep the draft")
            let result = fixture.result()
            XCTAssertEqual(result.bytes, Int64(size))
            XCTAssertEqual(result.hash, expected)
            XCTAssertLessThanOrEqual(result.largestPart, 8 * 1_048_576)
            XCTAssertTrue(result.finished, "Success requires the final provider receipt")
            if model.errorMessage == nil, model.messages.last?.storedFile == "file-test",
               result.bytes == Int64(size), result.hash == expected, result.finished {
                print("Verified iOS fixture \(name): \(result.bytes) bytes matched SHA-256")
            }
        }
    }

    func testChatUsesShortUTF8TextForTextOnlyProviders() throws {
        var message = ChatMessage(role: "user", content: "请查看记录")
        message.attachment = try ChatAttachment(name: "记录.txt", mime: "text/plain", data: Data("你好冷咖啡".utf8))
        let data = try OpenAIClient.requestBody(protocol: .chat, model: "fixture", messages: [message])
        let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        let input = try XCTUnwrap(payload["messages"] as? [[String: Any]])
        XCTAssertEqual(input.first?["content"] as? String, "请查看记录\n\n文本附件（记录.txt）：\n你好冷咖啡")
    }

    @MainActor
    func testRejectedAutomaticUploadCanRetryWithoutDroppingTheDocumentOrDraft() async throws {
        let suite = "ColdCoffee.UploadRetry.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).apk")
        defer { try? FileManager.default.removeItem(at: url) }
        let bytes = Data([0x00, 0x1e, 0xef, 0xff])
        try bytes.write(to: url)
        let fixture = UploadFixtureState(name: url.lastPathComponent, size: Int64(bytes.count),
                                         mime: "application/vnd.android.package-archive",
                                         singleOnly: true, rejectSingleOnce: true)
        UploadFixtureProtocol.use(fixture)
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [UploadFixtureProtocol.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel() }
        let model = AppModel(client: ChatTestClient(), defaults: defaults, keychain: KeychainStore(service: suite),
                             fileUploader: LargeFileUploader(session: session))
        XCTAssertTrue(model.addProvider(name: "Files fixture", baseURL: "https://upload-fixture.example/v1"))
        model.apiKey = "fixture"
        model.chatDraft = "附件提问"
        await model.setFile(url)
        for _ in 0..<300 where model.isBusy { try await Task.sleep(nanoseconds: 20_000_000) }
        XCTAssertFalse(model.isBusy)
        XCTAssertTrue(model.attachmentFeedback?.contains("HTTP 403") == true)
        XCTAssertEqual(model.pickedFileOriginal?.name, url.lastPathComponent)
        XCTAssertTrue(model.messages.isEmpty)
        XCTAssertEqual(model.chatDraft, "附件提问")
        XCTAssertTrue(model.uploadPickedFile())
        for _ in 0..<300 where model.isBusy { try await Task.sleep(nanoseconds: 20_000_000) }
        XCTAssertFalse(model.isBusy)
        XCTAssertNil(model.errorMessage)
        XCTAssertNil(model.pickedFileOriginal)
        XCTAssertEqual(model.messages.last?.storedFile, "file-test")
        XCTAssertEqual(model.chatDraft, "附件提问")
        XCTAssertEqual(fixture.result().hash, SHA256.hash(data: bytes))
    }

    @MainActor
    func testRejectedSendKeepsTheDraftForRetry() async throws {
        let name = "ColdCoffeeIOS.Test.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        defer { defaults.removePersistentDomain(forName: name) }
        let model = AppModel(client: ChatTestClient(), defaults: defaults, keychain: KeychainStore(service: name))
        model.chatDraft = "Typed before setup"
        model.tab = .chat
        model.apiKey = "  "

        XCTAssertFalse(model.sendDraft())
        XCTAssertEqual(model.chatDraft, "Typed before setup")
        XCTAssertEqual(model.tab, .home)
        XCTAssertTrue(model.messages.isEmpty)
        XCTAssertNil(model.loadModels())
        XCTAssertNotNil(model.errorMessage)

        model.apiKey = "fixture"
        XCTAssertFalse(model.sendDraft())
        XCTAssertEqual(model.chatDraft, "Typed before setup")
        XCTAssertTrue(model.messages.isEmpty)
        XCTAssertNotNil(model.errorMessage)
    }

    @MainActor
    func testProviderKeysAreBoundToCanonicalEndpoints() async throws {
        let name = "ColdCoffeeIOS.Test.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        defer { defaults.removePersistentDomain(forName: name) }
        let keychain = KeychainStore(service: name)
        let model = AppModel(client: ChatTestClient(), defaults: defaults, keychain: keychain)
        model.apiKey = " fixture-official "
        XCTAssertTrue(model.saveKey())
        XCTAssertEqual(model.apiKey, "fixture-official")

        XCTAssertTrue(model.addProvider(name: "Other", baseURL: "https://relay.example/v1"))
        XCTAssertTrue(model.apiKey.isEmpty)
        XCTAssertFalse(model.provider.hasKey)
        model.apiKey = "fixture-other"
        XCTAssertTrue(model.saveKey())

        XCTAssertTrue(model.addProvider(name: "Official", baseURL: "https://COLDCOFFEEAI.COM:443/v1/models/"))
        XCTAssertEqual(model.apiKey, "fixture-official")
        XCTAssertEqual(model.provider.baseURL, "https://coldcoffeeai.com/v1")
        XCTAssertTrue(model.addProvider(name: "Other path", baseURL: "https://relay.example/v2"))
        XCTAssertTrue(model.apiKey.isEmpty)
        XCTAssertTrue(model.addProvider(name: "Other", baseURL: "https://relay.example/v1/"))
        XCTAssertEqual(model.apiKey, "fixture-other")

        let restored = AppModel(client: ChatTestClient(), defaults: defaults, keychain: keychain)
        XCTAssertEqual(restored.apiKey, "fixture-other")
        XCTAssertEqual(restored.provider.baseURL, "https://relay.example/v1")
        let settings = try XCTUnwrap(defaults.data(forKey: "coldcoffee.ios.settings.v1"))
        XCTAssertFalse(String(decoding: settings, as: UTF8.self).contains("fixture-other"))
        XCTAssertFalse(String(decoding: settings, as: UTF8.self).contains("fixture-official"))
    }

    @MainActor
    func testUnboundLegacyKeyIsRetainedButNotUsedForRequests() async throws {
        let name = "ColdCoffeeIOS.Test.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        defer { defaults.removePersistentDomain(forName: name) }
        let keychain = KeychainStore(service: name)
        try keychain.set("fixture-legacy", for: "primary")
        let model = AppModel(client: ChatTestClient(), defaults: defaults, keychain: keychain)
        XCTAssertTrue(model.apiKey.isEmpty)
        XCTAssertFalse(model.provider.hasKey)
        XCTAssertTrue(model.status.contains("重新填写"))
        XCTAssertEqual(keychain.get("primary"), "fixture-legacy")
        XCTAssertNil(model.loadModels())

        model.apiKey = "fixture-scoped"
        XCTAssertTrue(model.saveKey())
        let restored = AppModel(client: ChatTestClient(), defaults: defaults, keychain: keychain)
        XCTAssertEqual(restored.apiKey, "fixture-scoped")
        XCTAssertEqual(keychain.get("primary"), "fixture-legacy")
        XCTAssertTrue(restored.addProvider(name: "Different", baseURL: "https://another.example/v1"))
        XCTAssertTrue(restored.apiKey.isEmpty)
        let switched = AppModel(client: ChatTestClient(), defaults: defaults, keychain: keychain)
        XCTAssertTrue(switched.apiKey.isEmpty)
        XCTAssertEqual(keychain.get("primary"), "fixture-legacy")
    }

    @MainActor
    func testInvalidProviderSwitchPreservesCurrentConnectionAndDraft() async throws {
        let name = "ColdCoffeeIOS.Test.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        defer { defaults.removePersistentDomain(forName: name) }
        let model = AppModel(client: ChatTestClient(), defaults: defaults, keychain: KeychainStore(service: name))
        model.apiKey = "fixture-current"
        model.chatDraft = "Keep this message"
        model.selectModel("relay/chat/current", manuallyEntered: true)
        let provider = model.provider
        for invalid in ["", "http://relay.example/v1", "https://user:" + "fixture@relay.example/v1"] {
            XCTAssertFalse(model.addProvider(name: "Invalid", baseURL: invalid))
            XCTAssertEqual(model.provider, provider)
            XCTAssertEqual(model.apiKey, "fixture-current")
            XCTAssertEqual(model.selectedModel, "relay/chat/current")
            XCTAssertEqual(model.chatDraft, "Keep this message")
            XCTAssertNotNil(model.errorMessage)
        }
    }

    @MainActor
    func testObsoleteCatalogRequestCannotOverwriteLatestResult() async throws {
        let name = "ColdCoffeeIOS.Test.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        defer { defaults.removePersistentDomain(forName: name) }
        let firstStarted = expectation(description: "First catalog request started")
        let secondStarted = expectation(description: "Second catalog request started")
        let gate = ModelRequestGate(observations: [firstStarted, secondStarted])
        let client = ChatTestClient(catalog: { _ in try await gate.request() })
        let model = AppModel(client: client, defaults: defaults, keychain: KeychainStore(service: name))
        model.apiKey = " fixture "

        let first = try XCTUnwrap(model.loadModels())
        await fulfillment(of: [firstStarted], timeout: 3)
        let second = try XCTUnwrap(model.loadModels())
        await fulfillment(of: [secondStarted], timeout: 3)
        guard await gate.complete(2, with: ["relay/chat/new"]) else {
            await gate.cancelPending()
            return XCTFail("The second request did not reach the client")
        }
        await second.value
        guard await gate.complete(1, with: ["relay/chat/old"]) else {
            return XCTFail("The first request was not pending")
        }
        await first.value

        XCTAssertEqual(model.models, ["relay/chat/new"])
        XCTAssertEqual(model.selectedModel, "relay/chat/new")
        XCTAssertNil(model.errorMessage)
    }

    @MainActor
    func testStoppingRemovesEmptyReplyAndDoesNotPoisonNextSend() async throws {
        let name = "ColdCoffeeIOS.Test.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        defer { defaults.removePersistentDomain(forName: name) }
        let started = expectation(description: "First stream started")
        let ended = expectation(description: "Second stream produced text")
        let client = ChatTestClient(stream: { messages in
            AsyncThrowingStream { continuation in
                if messages.last?.content == "First" {
                    started.fulfill()
                } else {
                    continuation.yield("Reply")
                    continuation.finish()
                    ended.fulfill()
                }
            }
        })
        let model = AppModel(client: client, defaults: defaults, keychain: KeychainStore(service: name))
        model.apiKey = "fixture"
        model.selectModel("relay/chat/default", manuallyEntered: true)
        model.chatDraft = "First"
        XCTAssertTrue(model.sendDraft())
        XCTAssertTrue(model.chatDraft.isEmpty)
        await fulfillment(of: [started], timeout: 3)
        model.stop()
        XCTAssertFalse(model.isBusy)
        XCTAssertEqual(model.status, "已停止")
        XCTAssertEqual(model.messages.map(\.content), ["First"])
        XCTAssertNil(model.errorMessage)

        model.chatDraft = "Second"
        XCTAssertTrue(model.sendDraft())
        await fulfillment(of: [ended], timeout: 3)
        for _ in 0..<300 where model.isBusy {
            try await Task.sleep(nanoseconds: 10_000_000)
        }
        XCTAssertFalse(model.isBusy)
        XCTAssertEqual(model.status, "已完成")
        XCTAssertEqual(model.messages.map(\.content), ["First", "Second", "Reply"])
        XCTAssertNil(model.errorMessage)
    }
}

private enum UploadFixtureError: Error { case unexpectedRequest }

private final class UploadFixtureState: @unchecked Sendable {
    let name: String
    let size: Int64
    let mime: String
    let singleOnly: Bool
    private let lock = NSLock()
    private var bytes: Int64 = 0
    private var biggest = 0
    private var parts: [String] = []
    private var sha = SHA256()
    private var finished = false
    private var rejectSingleOnce: Bool
    private let captureForChat: Bool
    private var uploadedNote: Data?
    private var prompts: [String] = []

    init(name: String, size: Int64, mime: String, singleOnly: Bool = false, rejectSingleOnce: Bool = false, captureForChat: Bool = false) {
        self.name = name
        self.size = size
        self.mime = mime
        self.singleOnly = singleOnly
        self.rejectSingleOnce = rejectSingleOnce
        self.captureForChat = captureForChat
    }

    func responseStatus(for request: URLRequest) -> Int {
        lock.lock(); defer { lock.unlock() }
        guard request.url?.path == "/v1/files", rejectSingleOnce else { return 200 }
        rejectSingleOnce = false
        return 403
    }

    static func digest(_ url: URL) throws -> SHA256.Digest {
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        var sha = SHA256()
        while let chunk = try handle.read(upToCount: 1_048_576), !chunk.isEmpty { sha.update(data: chunk) }
        return sha.finalize()
    }

    func result() -> (bytes: Int64, hash: SHA256.Digest, largestPart: Int, finished: Bool) {
        lock.lock(); defer { lock.unlock() }
        return (bytes, sha.finalize(), biggest, finished)
    }

    func chatPrompts() -> [String] {
        lock.lock(); defer { lock.unlock() }
        return prompts
    }

    func chatReply(to request: URLRequest, body: Data) throws -> Data {
        lock.lock(); defer { lock.unlock() }
        guard captureForChat, request.httpMethod == "POST", request.value(forHTTPHeaderField: "Authorization") == "Bearer fixture",
              let payload = try JSONSerialization.jsonObject(with: body) as? [String: Any],
              let turns = payload["input"] as? [[String: Any]], let content = turns.last?["content"],
              turns.last?["role"] as? String == "user" else { throw UploadFixtureError.unexpectedRequest }
        let wire = String(decoding: body, as: UTF8.self)
        let answer: String
        if let parts = content as? [[String: Any]], parts.count == 2,
           parts[0]["text"] as? String == "帮我总结这个文件", parts[1]["type"] as? String == "input_file",
           parts[1]["file_id"] as? String == "file-test", parts[1]["file_data"] == nil,
           let bytes = uploadedNote, let note = String(data: bytes, encoding: .utf8),
           !wire.contains(note) {
            prompts.append("帮我总结这个文件")
            answer = "从已上传文档读到：" + note
        } else if let text = content as? String, text == "这是一条独立消息", !wire.contains("file-test"), !wire.contains("input_file") {
            prompts.append(text)
            answer = "本次未引用文件"
        } else { throw UploadFixtureError.unexpectedRequest }
        let head = answer.prefix(6)
        let parts = [String(head), String(answer.dropFirst(head.count))]
        var stream = ""
        for (index, part) in parts.enumerated() {
            let delta = try JSONSerialization.data(withJSONObject: ["type": "response.output_text.delta", "delta": part])
            let delimiter = index == 0 ? "\r\n\r\n" : "\n\n"
            stream += "data: " + String(decoding: delta, as: UTF8.self) + delimiter
        }
        stream += "data: {\"type\":\"response.completed\"}\n\n"
        return Data(stream.utf8)
    }

    func reply(to request: URLRequest, body: Data) throws -> [String: Any] {
        lock.lock(); defer { lock.unlock() }
        guard request.httpMethod == "POST", request.value(forHTTPHeaderField: "Authorization") == "Bearer fixture",
              let path = request.url?.path else { throw UploadFixtureError.unexpectedRequest }
        let base: [String: Any] = ["object": "upload", "id": "upload_test", "bytes": size]
        var reply = base
        switch path {
        case "/v1/files":
            let prefix = "multipart/form-data; boundary="
            let type = request.value(forHTTPHeaderField: "Content-Type") ?? ""
            guard singleOnly, !finished, type.hasPrefix(prefix) else { throw UploadFixtureError.unexpectedRequest }
            let boundary = type.dropFirst(prefix.count)
            let header = Data(("--\(boundary)\r\nContent-Disposition: form-data; name=\"purpose\"\r\n\r\nuser_data\r\n"
                + "--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(name)\"\r\nContent-Type: \(mime)\r\n\r\n").utf8)
            let footer = Data("\r\n--\(boundary)--\r\n".utf8)
            guard body.starts(with: header), body.suffix(footer.count) == footer,
                  Int64(body.count - header.count - footer.count) == size else { throw UploadFixtureError.unexpectedRequest }
            let contents = body.dropFirst(header.count).dropLast(footer.count)
            if captureForChat { uploadedNote = Data(contents) }
            sha.update(data: contents)
            bytes = size
            finished = true
            return ["object": "file", "id": "file-test", "bytes": size]
        case "/v1/uploads":
            guard !singleOnly else { throw UploadFixtureError.unexpectedRequest }
            let fields = try JSONSerialization.jsonObject(with: body) as? [String: Any]
            guard fields?["bytes"] as? Int64 == size, fields?["filename"] as? String == name,
                  fields?["mime_type"] as? String == mime, fields?["purpose"] as? String == "user_data" else {
                // Only this isolated test receives these values; never log production requests.
                print("iOS upload fixture rejected create: expected \(name) \(size) \(mime); got "
                      + "\(String(describing: fields?["filename"])) \(String(describing: fields?["bytes"])) "
                      + "\(String(describing: fields?["mime_type"])) \(String(describing: fields?["purpose"]))")
                throw UploadFixtureError.unexpectedRequest
            }
            reply["status"] = "pending"
        case "/v1/uploads/upload_test/parts":
            let type = request.value(forHTTPHeaderField: "Content-Type") ?? ""
            let contentPrefix = "multipart/form-data; boundary="
            guard type.hasPrefix(contentPrefix), !finished else { throw UploadFixtureError.unexpectedRequest }
            let boundary = type.dropFirst(contentPrefix.count)
            let header = Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"data\"; filename=\"part.bin\"\r\nContent-Type: application/octet-stream\r\n\r\n".utf8)
            let footer = Data("\r\n--\(boundary)--\r\n".utf8)
            guard body.starts(with: header), body.suffix(footer.count) == footer,
                  body.count > header.count + footer.count else { throw UploadFixtureError.unexpectedRequest }
            let chunk = body.dropFirst(header.count).dropLast(footer.count)
            guard chunk.count <= 8 * 1_048_576, bytes + Int64(chunk.count) <= size else { throw UploadFixtureError.unexpectedRequest }
            bytes += Int64(chunk.count)
            sha.update(data: chunk)
            biggest = max(biggest, chunk.count)
            let id = "part_" + String(parts.count)
            parts.append(id)
            return ["object": "upload.part", "upload_id": "upload_test", "id": id]
        case "/v1/uploads/upload_test/complete":
            let fields = try JSONSerialization.jsonObject(with: body) as? [String: Any]
            guard bytes == size, fields?["part_ids"] as? [String] == parts else { throw UploadFixtureError.unexpectedRequest }
            finished = true
            reply["status"] = "completed"
            reply["file"] = ["object": "file", "id": "file-test", "bytes": size]
        default: throw UploadFixtureError.unexpectedRequest
        }
        return reply
    }
}

private final class UploadFixtureProtocol: URLProtocol, @unchecked Sendable {
    private static let lock = NSLock()
    private static var state: UploadFixtureState?
    static func use(_ fixture: UploadFixtureState) {
        lock.lock(); defer { lock.unlock() }
        state = fixture
    }
    override class func canInit(with request: URLRequest) -> Bool { request.url?.host == "upload-fixture.example" }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        do {
            Self.lock.lock()
            let fixture = Self.state
            Self.lock.unlock()
            guard let fixture, let url = request.url else { throw UploadFixtureError.unexpectedRequest }
            let body = try Self.readBody(request)
            let status = fixture.responseStatus(for: request)
            let response: Data
            let contentType: String
            if url.path == "/v1/responses" {
                response = try fixture.chatReply(to: request, body: body)
                contentType = "text/event-stream"
            } else {
                let fields: [String: Any]
                if status == 200 { fields = try fixture.reply(to: request, body: body) }
                else { fields = ["error": "fixture rejection"] }
                response = try JSONSerialization.data(withJSONObject: fields)
                contentType = "application/json"
            }
            guard let http = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1",
                                            headerFields: ["Content-Type": contentType]) else { throw UploadFixtureError.unexpectedRequest }
            client?.urlProtocol(self, didReceive: http, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: response)
            client?.urlProtocolDidFinishLoading(self)
        } catch { client?.urlProtocol(self, didFailWithError: error) }
    }

    private static func readBody(_ request: URLRequest) throws -> Data {
        if let data = request.httpBody { return data }
        guard let stream = request.httpBodyStream else { throw UploadFixtureError.unexpectedRequest }
        stream.open()
        defer { stream.close() }
        var result = Data(), buffer = [UInt8](repeating: 0, count: 64 * 1024)
        let cap = buffer.count
        while true {
            let count = stream.read(&buffer, maxLength: cap)
            guard count >= 0, result.count + count <= 9 * 1_048_576 else { throw UploadFixtureError.unexpectedRequest }
            if count == 0 { return result }
            result.append(contentsOf: buffer.prefix(count))
        }
    }
    override func stopLoading() {}
}

private final class ErrorFixtureProtocol: URLProtocol, @unchecked Sendable {
    private static let lock = NSLock()
    private static var responseStatus = 500
    private static var responseBody = Data()

    static func configure(status: Int, body: Data) {
        lock.lock(); defer { lock.unlock() }
        responseStatus = status
        responseBody = body
    }

    override class func canInit(with request: URLRequest) -> Bool { request.url?.host == "error-fixture.example" }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        Self.lock.lock()
        let status = Self.responseStatus
        let body = Self.responseBody
        Self.lock.unlock()
        guard let url = request.url,
              let http = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1",
                                         headerFields: ["Content-Type": "application/json"]) else {
            client?.urlProtocol(self, didFailWithError: UploadFixtureError.unexpectedRequest)
            return
        }
        client?.urlProtocol(self, didReceive: http, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: body)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}

private struct ChatTestClient: ChatServing {
    var catalog: @Sendable (String) async throws -> [String] = { _ in [] }
    var stream: @Sendable ([ChatMessage]) -> AsyncThrowingStream<String, Error> = { _ in AsyncThrowingStream { $0.finish() } }

    func models(for provider: Provider, key: String) async throws -> [String] {
        try await catalog(key)
    }

    func streamChat(provider: Provider, key: String, model: String, messages: [ChatMessage], system: String) -> AsyncThrowingStream<String, Error> {
        stream(messages)
    }
}

private actor ModelRequestGate {
    private var requests: [CheckedContinuation<[String], Error>?] = []
    private let observations: [XCTestExpectation]

    init(observations: [XCTestExpectation]) {
        self.observations = observations
    }

    func request() async throws -> [String] {
        try await withCheckedThrowingContinuation { continuation in
            let index = requests.count
            requests.append(continuation)
            if observations.indices.contains(index) { observations[index].fulfill() }
        }
    }

    func complete(_ index: Int, with result: [String]) -> Bool {
        guard requests.indices.contains(index - 1), let request = requests[index - 1] else { return false }
        requests[index - 1] = nil
        request.resume(returning: result)
        return true
    }

    func cancelPending() {
        for index in requests.indices {
            requests[index]?.resume(throwing: CancellationError())
            requests[index] = nil
        }
    }
}
