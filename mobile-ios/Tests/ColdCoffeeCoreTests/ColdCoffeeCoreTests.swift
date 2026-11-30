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
        XCTAssertNil(ModelCatalog.family(for: "gpt-6-Astra"))
        XCTAssertEqual(ModelCatalog.ids(from: ["data": []]), [])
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

    @MainActor
    func testSmallOriginalUsesFilesWithoutAModelAndPreservesTheDraft() async throws {
        let suite = "ColdCoffee.SmallUpload.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).bin")
        defer { try? FileManager.default.removeItem(at: url) }
        let bytes = Data([0x55, 0x00, 0xab, 0x12, 0xff])
        try bytes.write(to: url)
        let fixture = UploadFixtureState(name: url.lastPathComponent, size: Int64(bytes.count),
                                         mime: "application/octet-stream", singleOnly: true)
        UploadFixtureProtocol.use(fixture)
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [UploadFixtureProtocol.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel() }
        let model = AppModel(client: ChatTestClient(), defaults: defaults, keychain: KeychainStore(service: suite),
                             fileUploader: LargeFileUploader(session: session))
        XCTAssertTrue(model.addProvider(name: "Files fixture", baseURL: "https://upload-fixture.example/v1"))
        model.chatDraft = "Keep this draft"
        await model.setFile(url)
        XCTAssertEqual(model.pickedAttachment?.data, bytes)
        XCTAssertEqual(model.pickedFileOriginal?.byteCount, Int64(bytes.count))
        XCTAssertFalse(model.uploadPickedOriginal(), "Needs a service-provider key")
        XCTAssertNotNil(model.attachmentFeedback)
        XCTAssertEqual(model.pickedAttachment?.data, bytes)
        model.apiKey = "fixture"
        model.selectedModel = ""
        XCTAssertTrue(model.uploadPickedOriginal())
        for _ in 0..<300 where model.isBusy { try await Task.sleep(nanoseconds: 20_000_000) }
        XCTAssertFalse(model.isBusy)
        XCTAssertNil(model.errorMessage)
        XCTAssertEqual(model.messages.last?.storedFile, "file-test")
        XCTAssertEqual(model.messages.last?.attachmentName, url.lastPathComponent)
        XCTAssertEqual(model.chatDraft, "Keep this draft")
        let result = fixture.result()
        XCTAssertTrue(result.finished)
        XCTAssertEqual(result.bytes, Int64(bytes.count))
        XCTAssertEqual(result.hash, SHA256.hash(data: bytes))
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
            XCTAssertEqual(model.pickedLargeAttachment?.byteCount, Int64(size))
            XCTAssertTrue(model.sendDraft())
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
    func testRejectedAttachmentCanBeRemovedWithoutLosingDraft() async throws {
        let suite = "ColdCoffeeIOS.Test.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).apk")
        defer { try? FileManager.default.removeItem(at: url) }
        let testBytes = Data([0x00, 0x1e, 0xef, 0xff])
        try testBytes.write(to: url)
        let sent = expectation(description: "Sent only when requested")
        let client = ChatTestClient(stream: { messages in
            AsyncThrowingStream { continuation in
                XCTAssertEqual(messages.last?.attachment?.data, testBytes)
                sent.fulfill()
                continuation.finish(throwing: ColdCoffeeError.provider("服务商未接受带附件的请求"))
            }
        })
        let model = AppModel(client: client, defaults: defaults, keychain: KeychainStore(service: suite))
        model.apiKey = "fixture"
        model.selectModel("relay/default", manuallyEntered: true)
        model.chatDraft = "附件提问"
        await model.setFile(url)
        XCTAssertTrue(model.messages.isEmpty)
        XCTAssertEqual(model.pickedAttachment?.data, testBytes)
        XCTAssertTrue(model.sendDraft())
        await fulfillment(of: [sent], timeout: 3)
        for _ in 0..<300 where model.isBusy { try await Task.sleep(nanoseconds: 10_000_000) }
        XCTAssertFalse(model.isBusy)
        XCTAssertEqual(model.status, "请求失败")
        XCTAssertNotNil(model.errorMessage)
        XCTAssertEqual(model.chatDraft, "附件提问")
        XCTAssertEqual(model.pickedAttachment?.data, testBytes)
        XCTAssertTrue(model.messages.isEmpty)
        XCTAssertEqual(model.pickedFileOriginal?.name, url.lastPathComponent)
        XCTAssertTrue(model.attachmentFeedback?.contains("上传原件") == true)
        model.clearAttachment()
        XCTAssertNil(model.pickedAttachment)
        XCTAssertNil(model.pickedFileOriginal)
        XCTAssertEqual(model.chatDraft, "附件提问")
    }

    @MainActor
    func testLateRejectionDoesNotReplaceANewerPickedOriginal() async throws {
        let suite = "ColdCoffee.LateAttachment.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite, isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: directory) }
        let original = directory.appendingPathComponent("first.zip")
        let newer = directory.appendingPathComponent("replacement.bin")
        try Data([0x50, 0x4b, 0x03, 0x04]).write(to: original)
        try Data(repeating: 7, count: ChatAttachment.maxBytes + 1).write(to: newer)
        let (stream, continuation) = AsyncThrowingStream<String, Error>.makeStream()
        let started = expectation(description: "First attachment request started")
        let model = AppModel(client: ChatTestClient(stream: { _ in started.fulfill(); return stream }),
                             defaults: defaults, keychain: KeychainStore(service: suite))
        model.selectModel("fixture-model", manuallyEntered: true)
        model.apiKey = "fixture"
        await model.setFile(original)
        XCTAssertTrue(model.sendDraft())
        await fulfillment(of: [started], timeout: 3)
        await model.setFile(newer)
        continuation.finish(throwing: ColdCoffeeError.provider("Fixture rejected the first attachment"))
        for _ in 0..<300 where model.isBusy { try await Task.sleep(nanoseconds: 10_000_000) }
        XCTAssertFalse(model.isBusy)
        XCTAssertNil(model.pickedAttachment)
        XCTAssertEqual(model.pickedFileOriginal?.name, "replacement.bin")
        XCTAssertEqual(model.pickedLargeAttachment?.name, "replacement.bin")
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

    init(name: String, size: Int64, mime: String, singleOnly: Bool = false) {
        self.name = name
        self.size = size
        self.mime = mime
        self.singleOnly = singleOnly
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
            sha.update(data: body.dropFirst(header.count).dropLast(footer.count))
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
            let response = try JSONSerialization.data(withJSONObject: fixture.reply(to: request, body: body))
            guard let http = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                            headerFields: ["Content-Type": "application/json"]) else { throw UploadFixtureError.unexpectedRequest }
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
