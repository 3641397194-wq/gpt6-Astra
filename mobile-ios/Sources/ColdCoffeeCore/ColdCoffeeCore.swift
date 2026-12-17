// SPDX-License-Identifier: GPL-3.0-only
// ColdCoffee iOS core: original integration with an OpenAI-compatible relay.
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
#if canImport(Security)
import Security
#endif
#if canImport(UniformTypeIdentifiers)
import UniformTypeIdentifiers
#endif

public enum APIProtocol: String, Codable, CaseIterable, Sendable {
    case chat = "chat"
    case responses = "responses"
}

public struct Provider: Codable, Equatable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var baseURL: String
    public var apiProtocol: APIProtocol
    public var hasKey: Bool

    public init(id: String = UUID().uuidString, name: String, baseURL: String, apiProtocol: APIProtocol = .chat, hasKey: Bool = false) {
        self.id = id
        self.name = name
        self.baseURL = baseURL
        self.apiProtocol = apiProtocol
        self.hasKey = hasKey
    }
}

public struct PublicServices: Sendable {
    public static let website = URL(string: "https://coldcoffeeai.com/")!
    public static let api = URL(string: "https://coldcoffeeai.com/v1")!
    public static let telegram = URL(string: "https://t.me/coolcoffeeai")!
    public static let channel = URL(string: "https://t.me/chachachalkf")!
    public static let groups: [(name: String, number: String, image: String)] = [
        ("QQ 一群", "1057540028", "qq-group-1"),
        ("QQ 二群", "1077074552", "qq-group-2"),
        ("QQ 三群", "618179023", "qq-group-3"),
        ("QQ 四群", "1131239659", "qq-group-4")
    ]
}

public enum ColdCoffeeError: LocalizedError, Equatable {
    case invalidEndpoint
    case insecureEndpoint
    case credentialsInURL
    case missingKey
    case invalidResponse
    case provider(String)

    public var errorDescription: String? {
        switch self {
        case .invalidEndpoint: return "API 地址格式不正确"
        case .insecureEndpoint: return "请使用 HTTPS 接口地址"
        case .credentialsInURL: return "地址中不能包含账号、Key、查询参数或片段"
        case .missingKey: return "请先填写自己的 API Key"
        case .invalidResponse: return "服务商返回了无法解析的结果"
        case .provider(let message): return message
        }
    }
}

public enum EndpointNormalizer {
    public static func normalize(_ raw: String) throws -> URL {
        var value = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if value.isEmpty { throw ColdCoffeeError.invalidEndpoint }
        if !value.contains("://") { value = "https://" + value }
        guard var components = URLComponents(string: value), let scheme = components.scheme?.lowercased(), let host = components.host, !host.isEmpty else {
            throw ColdCoffeeError.invalidEndpoint
        }
        guard scheme == "https" else { throw ColdCoffeeError.insecureEndpoint }
        if components.user != nil || value.contains("@") || components.query != nil || components.fragment != nil {
            throw ColdCoffeeError.credentialsInURL
        }
        var path = components.path.replacingOccurrences(of: "/+\\z", with: "", options: .regularExpression)
        for suffix in ["/chat/completions", "/responses", "/models"] where path.hasSuffix(suffix) {
            path = String(path.dropLast(suffix.count))
        }
        if path.isEmpty { path = "/v1" }
        components.path = path
        components.query = nil
        components.fragment = nil
        guard let url = components.url else { throw ColdCoffeeError.invalidEndpoint }
        return url
    }

    public static func endpoint(for provider: Provider, path: String) throws -> URL {
        guard let base = URL(string: provider.baseURL) else { throw ColdCoffeeError.invalidEndpoint }
        let cleanPath = path.hasPrefix("/") ? path : "/" + path
        guard let url = URL(string: base.absoluteString.replacingOccurrences(of: "/+\\z", with: "", options: .regularExpression) + cleanPath) else {
            throw ColdCoffeeError.invalidEndpoint
        }
        guard url.scheme?.lowercased() == "https" else { throw ColdCoffeeError.insecureEndpoint }
        return url
    }
}

public enum ModelCatalog {
    public static let defaultModelID = "gpt-6.3-astra"
    public static let deprecatedDefaultModels: Set<String> = ["gpt-6-astra", "gpt-6-nano"]
    public static let featured = [
        "GPT-6.3 Astra",
        "GPT-6.2 Sol",
        "GLM-5.4",
        "Claude Fable 5.2",
        "Gemini 4",
        "Kimi K3.1 Pro",
        "MiniMax M4",
        "Qwen4-Max",
    ]
    public static let catalogFamilies: [String] = {
        var list = featured
        list.insert("GPT-6.2 Astra", at: 1)
        list.append("DeepSeek-V4.1-Flash-1214")
        list.append("DeepSeek-V4.1-Flash-1017")
        return list
    }()

    public static func normalizeSavedModel(_ id: String) -> String {
        let clean = id.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return "" }
        if deprecatedDefaultModels.contains(clean.lowercased()) { return defaultModelID }
        return clean
    }

    public static func family(for id: String) -> String? {
        let leaf = String(id.split(separator: "/", omittingEmptySubsequences: false).last ?? "")
        let key = leaf.lowercased()
            .replacingOccurrences(of: #"(astra|sol)-[0-9]{4}-[0-9]{2}-[0-9]{2}$"#, with: "$1", options: .regularExpression)
            .filter { !"-. _".contains($0) }
        switch key {
        case "gpt63astra": return "GPT-6.3 Astra"
        case "gpt62sol": return "GPT-6.2 Sol"
        case "gpt62astra": return "GPT-6.2 Astra"
        case "deepseekv41flash1214", "deepseekv41flash", "deepseekflash": return "DeepSeek-V4.1-Flash-1214"
        case "deepseekv41flash1017": return "DeepSeek-V4.1-Flash-1017"
        default: break
        }
        let rules: [(String, String)] = [
            ("^(?:[^/]+/)?glm[-_ ]?5[.\\-_ ]?4(?:$|[.\\-_ ])", "GLM-5.4"),
            ("^(?:[^/]+/)?(?:claude[-_ ]?)?fable[-_ ]?5[.\\-_ ]?2(?:$|[.\\-_ ])", "Claude Fable 5.2"),
            ("^(?:[^/]+/)?gemini[-_ ]?4(?:[-_ ]?(?:carbon|neon|hydrogen|argon))?(?:$|[.\\-_ ])", "Gemini 4"),
            ("^(?:[^/]+/)?kimi[-_ ]?k?3[.\\-_ ]?1[-_ ]?pro(?:$|[.\\-_ ])", "Kimi K3.1 Pro"),
            ("^(?:[^/]+/)?minimax[-_ ]?m?4(?:$|[.\\-_ ])", "MiniMax M4"),
            ("^(?:[^/]+/)?qwen[-_ ]?4[-_ ]?max(?:$|[.\\-_ ])", "Qwen4-Max"),
        ]
        for (pattern, label) in rules {
            if id.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil { return label }
        }
        return nil
    }

    public static func ids(from json: [String: Any]) -> [String] {
        let raw = (json["data"] as? [Any]) ?? (json["models"] as? [Any]) ?? []
        let ids = raw.compactMap { item -> String? in
            if let id = item as? String { return id }
            if let item = item as? [String: Any] { return (item["id"] as? String) ?? (item["name"] as? String) }
            return nil
        }.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        return Array(Set(ids)).sorted { left, right in
            let leftRank = family(for: left).flatMap { catalogFamilies.firstIndex(of: $0) } ?? catalogFamilies.count
            let rightRank = family(for: right).flatMap { catalogFamilies.firstIndex(of: $0) } ?? catalogFamilies.count
            return leftRank == rightRank ? left < right : leftRank < rightRank
        }
    }
}

public final class KeychainStore: @unchecked Sendable {
    private let service: String
    #if !canImport(Security)
    private static var memory: [String: String] = [:]
    #endif

    public init(service: String = "com.coldcoffee.ios") { self.service = service }

    public func set(_ value: String, for key: String) throws {
        #if canImport(Security)
        let data = Data(value.utf8)
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key]
        SecItemDelete(query as CFDictionary)
        var item = query
        item[kSecValueData as String] = data
        let status = SecItemAdd(item as CFDictionary, nil)
        guard status == errSecSuccess else { throw ColdCoffeeError.provider("Keychain 保存失败：\(status)") }
        #else
        Self.memory["\(service):\(key)"] = value
        #endif
    }

    public func get(_ key: String) -> String? {
        #if canImport(Security)
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
        #else
        return Self.memory["\(service):\(key)"]
        #endif
    }

    public func delete(_ key: String) {
        #if canImport(Security)
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key]
        SecItemDelete(query as CFDictionary)
        #else
        Self.memory.removeValue(forKey: "\(service):\(key)")
        #endif
    }
}

/// Attachment bytes stay in memory only for the current send, not in chat history.
public struct ChatAttachment: Equatable, Sendable {
    public static let maxBytes = 8 * 1024 * 1024
    public let name: String
    public let mime: String
    public let data: Data

    public init(name: String, mime: String, data: Data) throws {
        guard !data.isEmpty else { throw ColdCoffeeError.provider("不能发送空文件") }
        guard data.count <= Self.maxBytes else { throw ColdCoffeeError.provider("超过 8 MiB 请从「文件」选择原件，使用服务商的文件接口") }
        self.name = Self.displayName(name)
        let type = mime.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
        self.mime = type.range(of: "^[a-z0-9!#$&^_.+-]+/[a-z0-9!#$&^_.+-]+\\z", options: .regularExpression) != nil
            ? type : "application/octet-stream"
        self.data = data
    }

    public var isImage: Bool { ["image/png", "image/jpeg", "image/webp"].contains(mime) }

    static func displayName(_ value: String) -> String {
        let leaf = value.replacingOccurrences(of: "\\", with: "/").split(separator: "/").last.map(String.init) ?? ""
        let disallowed = CharacterSet.controlCharacters.union(CharacterSet(charactersIn: "\u{202A}\u{202B}\u{202C}\u{202D}\u{202E}\u{2066}\u{2067}\u{2068}\u{2069}"))
        let clean = leaf.components(separatedBy: disallowed).joined().trimmingCharacters(in: .whitespacesAndNewlines)
        if clean.isEmpty { return "附件" }
        guard clean.count > 180 else { return clean }
        let suffix = (clean as NSString).pathExtension
        if !suffix.isEmpty && suffix.count <= 16 { return String(clean.prefix(179 - suffix.count)) + "." + suffix }
        return String(clean.prefix(180))
    }

    public static func readFile(_ url: URL) throws -> ChatAttachment {
        switch try selectFile(url) {
        case .inline(let attachment): return attachment
        case .large: throw ColdCoffeeError.provider("超过 8 MiB 的附件需使用文件接口")
        }
    }

    public static func selectFile(_ url: URL) throws -> ChatFileSelection {
        let selection = try selectDocument(url)
        if let inline = selection.inline { return .inline(inline) }
        return .large(selection.original)
    }

    public static func selectDocument(_ url: URL) throws -> ChatDocumentSelection {
        try withReadableURL(url) { try selectContents($0, originalURL: url) }
    }

    // Selection for upload only retains a coordinated file reference; it does
    // not decode, preview or buffer the file as a chat attachment.
    public static func selectUpload(_ url: URL) throws -> LargeChatAttachment {
        try withReadableURL(url) { try reference($0, originalURL: url) }
    }

    private static func withReadableURL<T>(_ url: URL, read: (URL) throws -> T) throws -> T {
        guard url.isFileURL else { throw ColdCoffeeError.provider("请选择系统「文件」里可读取的文件") }
        #if os(iOS) || os(macOS)
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        var coordinationError: NSError?
        var result: Result<T, Error>?
        NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordinationError) { readableURL in
            result = Result { try read(readableURL) }
        }
        if let coordinationError { throw coordinationError }
        guard let result else { throw ColdCoffeeError.provider("文件暂时不可读取，请重新选择") }
        return try result.get()
        #else
        return try read(url)
        #endif
    }

    private static func reference(_ url: URL, originalURL: URL) throws -> LargeChatAttachment {
        let stamp = try LargeChatAttachment.stamp(url)
        return LargeChatAttachment(url: originalURL, name: displayName(originalURL.lastPathComponent),
                                   byteCount: stamp.bytes, modifiedAt: stamp.modified)
    }

    private static func selectContents(_ url: URL, originalURL: URL) throws -> ChatDocumentSelection {
        let original = try reference(url, originalURL: originalURL)
        if original.byteCount > Int64(maxBytes) {
            return ChatDocumentSelection(inline: nil, original: original)
        }
        let reader = try FileHandle(forReadingFrom: url)
        defer { try? reader.close() }
        var data = Data()
        while let chunk = try reader.read(upToCount: 64 * 1024), !chunk.isEmpty {
            guard chunk.count <= maxBytes - data.count else {
                throw ColdCoffeeError.provider("文件读取期间大小发生变化，请重新选取原件")
            }
            data.append(chunk)
        }
        guard Int64(data.count) == original.byteCount else {
            throw ColdCoffeeError.provider("文件读取期间大小发生变化，请重新选取原件")
        }
        let inline = try ChatAttachment(name: original.name, mime: mimeType(for: originalURL), data: data)
        return ChatDocumentSelection(inline: inline, original: original)
    }

    static func mimeType(for url: URL) -> String {
        let ext = url.pathExtension.lowercased()
        let explicit = ["apk": "application/vnd.android.package-archive", "zip": "application/zip",
                        "bin": "application/octet-stream",
                        "pdf": "application/pdf", "log": "text/plain", "yaml": "text/yaml", "yml": "text/yaml",
                        "txt": "text/plain", "md": "text/markdown", "csv": "text/csv", "tsv": "text/tab-separated-values",
                        "json": "application/json", "xml": "application/xml", "webp": "image/webp"]
        #if canImport(UniformTypeIdentifiers)
        let inferred = UTType(filenameExtension: ext)?.preferredMIMEType
        #else
        let inferred: String? = nil
        #endif
        let value = explicit[ext] ?? inferred ?? "application/octet-stream"
        return value.range(of: "^[a-zA-Z0-9!#$&^_.+-]+/[a-zA-Z0-9!#$&^_.+-]+\\z", options: .regularExpression) != nil
            ? value : "application/octet-stream"
    }

    fileprivate func contentPart(for apiProtocol: APIProtocol) -> [String: Any] {
        if apiProtocol == .chat, data.count <= 64 * 1024,
           ["text/plain", "text/markdown", "text/csv", "text/tab-separated-values", "text/yaml",
            "text/xml", "application/json", "application/xml", "application/yaml"].contains(mime),
           let text = String(data: data, encoding: .utf8), !text.contains("\0"),
           !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return ["type": "text", "text": "文本附件（\(name)）：\n\(text)"]
        }
        let encoded = "data:\(mime);base64,\(data.base64EncodedString())"
        if apiProtocol == .responses {
            return ["type": "input_file", "filename": name, "file_data": encoded]
        }
        return ["type": "file", "file": ["filename": name, "file_data": encoded]]
    }
}

public enum ChatFileSelection: Sendable {
    case inline(ChatAttachment)
    case large(LargeChatAttachment)
}

public struct ChatDocumentSelection: Sendable {
    public let inline: ChatAttachment?
    public let original: LargeChatAttachment
}

public struct LargeChatAttachment: Sendable {
    let url: URL
    public let name: String
    public let byteCount: Int64
    let modifiedAt: Date?

    static func stamp(_ url: URL) throws -> (bytes: Int64, modified: Date?) {
        // A picker or file coordinator can reuse a URL across reads. Ask for
        // fresh metadata so a replaced file cannot reuse its old size or mtime.
        var freshURL = url
        freshURL.removeAllCachedResourceValues()
        let values = try freshURL.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey, .contentModificationDateKey])
        guard values.isRegularFile == true, values.isSymbolicLink != true else {
            throw ColdCoffeeError.provider("请选择单个文件，文件夹请先压缩")
        }
        if let size = values.fileSize {
            guard size >= 0 else { throw ColdCoffeeError.provider("文件大小读取失败，请重新选择") }
            return (Int64(size), values.contentModificationDate)
        }
        let reader = try FileHandle(forReadingFrom: url)
        defer { try? reader.close() }
        let size = try reader.seekToEnd()
        guard let count = Int64(exactly: size) else {
            throw ColdCoffeeError.provider("无法确定文件大小，请将原件下载到本机后重选")
        }
        return (count, values.contentModificationDate)
    }

    func openUnchanged() throws -> FileHandle {
        let current = try Self.stamp(url)
        guard current.bytes == byteCount, current.modified == modifiedAt else {
            throw ColdCoffeeError.provider("原件已变化，请移除后重新选择")
        }
        return try FileHandle(forReadingFrom: url)
    }
}

public final class LargeFileUploader: Sendable {
    public struct Checkpoint: Sendable {
        let id: String
        var parts: [String]
        var offset: Int64
        let expiresAt: Int64?
    }

    static let partBytes = 8 * 1024 * 1024
    private static let unsupported = [404, 405, 501]
    private static let replyLimit = 128 * 1024
    private let session: URLSession

    public init(session: URLSession = .shared) { self.session = session }

    static func validID(_ id: String) -> Bool {
        id.range(of: "^[A-Za-z0-9_-]{1,128}\\z", options: .regularExpression) != nil
    }

    static func endpoint(_ provider: Provider, phase: String, uploadID: String = "") throws -> URL {
        let base = try EndpointNormalizer.normalize(provider.baseURL)
        let path: String
        switch phase {
        case "single": path = "/files"
        case "create": path = "/uploads"
        case "part", "complete":
            guard validID(uploadID) else { throw ColdCoffeeError.invalidEndpoint }
            path = "/uploads/" + uploadID + (phase == "part" ? "/parts" : "/complete")
        default: throw ColdCoffeeError.invalidEndpoint
        }
        guard let url = URL(string: base.absoluteString + path) else { throw ColdCoffeeError.invalidEndpoint }
        return url
    }

    private static func json(_ fields: [String: Any]) throws -> Data {
        try JSONSerialization.data(withJSONObject: fields, options: [.withoutEscapingSlashes])
    }

    private static func check(_ status: Int) throws {
        switch status {
        case 200..<300: return
        case 401, 403: throw ColdCoffeeError.provider("当前账号未获文件上传权限（HTTP \(status)）")
        case 413: throw ColdCoffeeError.provider("超过服务商的文件大小限制（HTTP 413）")
        case 400, 415, 422: throw ColdCoffeeError.provider("服务商未接受该文件类型、大小或上传参数（HTTP \(status)）")
        case 429: throw ColdCoffeeError.provider("服务商的上传频率或额度受限（HTTP 429）")
        case 507: throw ColdCoffeeError.provider("服务商存储空间不足（HTTP 507）")
        default: throw ColdCoffeeError.provider("服务商没有确认，请稍后重试（HTTP \(status)）")
        }
    }

    private static func fileID(_ value: [String: Any]?, size: Int64) throws -> String {
        guard let value, value["object"] as? String == "file",
              let id = value["id"] as? String, validID(id), value["status"] as? String != "error",
              value["bytes"] == nil || value["bytes"] is NSNull || value["bytes"] as? Int64 == size else {
            throw ColdCoffeeError.provider("服务商未返回可核对的文件凭证，未标记上传成功")
        }
        return id
    }

    public func upload(file: LargeChatAttachment, provider: Provider, key: String, checkpoint: Checkpoint?,
                       onCheckpoint: @Sendable (Checkpoint) async -> Void,
                       onProgress: @escaping @Sendable (Int64, Int64) async -> Void) async throws -> String {
        guard !key.isEmpty else { throw ColdCoffeeError.missingKey }
        #if os(iOS) || os(macOS)
        let scoped = file.url.startAccessingSecurityScopedResource()
        defer { if scoped { file.url.stopAccessingSecurityScopedResource() } }
        #endif
        let reader = try file.openUnchanged()
        defer { try? reader.close() }
        let mime = ChatAttachment.mimeType(for: file.url)
        var resume = checkpoint
        if let expires = resume?.expiresAt, Double(expires) <= Date().timeIntervalSince1970 { resume = nil }
        let preferSingle = file.byteCount <= Int64(ChatAttachment.maxBytes)
        if resume == nil {
            if preferSingle {
                if let id = try await uploadSingle(file, provider: provider, key: key, reader: reader, mime: mime, progress: onProgress) {
                    return id
                }
                if file.byteCount == 0 {
                    throw ColdCoffeeError.provider("该服务商没有可用的文件上传接口，文件未保存")
                }
                try reader.seek(toOffset: 0)
            }
            let created = try await send(try Self.endpoint(provider, phase: "create"), key: key,
                type: "application/json", body: try Self.json([
                    "purpose": "user_data", "filename": file.name, "bytes": file.byteCount, "mime_type": mime
                ]))
            if Self.unsupported.contains(created.status) {
                guard !preferSingle, let id = try await uploadSingle(file, provider: provider, key: key, reader: reader,
                                                                     mime: mime, progress: onProgress) else {
                    throw ColdCoffeeError.provider("该服务商没有可用的文件上传接口，原件未保存")
                }
                return id
            }
            try Self.check(created.status)
            guard created.json["object"] as? String == "upload", created.json["status"] as? String == "pending",
                  let id = created.json["id"] as? String, Self.validID(id),
                  created.json["bytes"] as? Int64 == file.byteCount else {
                throw ColdCoffeeError.provider("服务商没有返回有效的分片会话，原件未发送")
            }
            let new = Checkpoint(id: id, parts: [], offset: 0, expiresAt: created.json["expires_at"] as? Int64)
            resume = new
            await onCheckpoint(new)
        }
        guard var progress = resume, progress.offset >= 0, progress.offset <= file.byteCount else {
            throw ColdCoffeeError.invalidResponse
        }
        try reader.seek(toOffset: UInt64(progress.offset))
        await onProgress(progress.offset, file.byteCount)
        while progress.offset < file.byteCount {
            try Task.checkCancellation()
            let count = Int(min(Int64(Self.partBytes), file.byteCount - progress.offset))
            let part = try Self.read(reader, count: count)
            let wrapper = FileMultipart(field: "data", name: "part.bin", mime: "application/octet-stream")
            var body = wrapper.prefix
            body.append(part)
            body.append(wrapper.suffix)
            let reply = try await send(try Self.endpoint(provider, phase: "part", uploadID: progress.id), key: key,
                                       type: wrapper.type, body: body)
            try Self.check(reply.status)
            guard reply.json["object"] as? String == "upload.part",
                  reply.json["upload_id"] as? String == progress.id,
                  let id = reply.json["id"] as? String, Self.validID(id), !progress.parts.contains(id) else {
                throw ColdCoffeeError.provider("服务商没有确认这一分片，未标记上传成功")
            }
            progress.parts.append(id)
            progress.offset += Int64(count)
            await onCheckpoint(progress)
            await onProgress(progress.offset, file.byteCount)
        }
        guard (try reader.read(upToCount: 1))?.isEmpty != false else {
            throw ColdCoffeeError.provider("原件在上传期间发生变化，请重新选择")
        }
        let completed = try await send(try Self.endpoint(provider, phase: "complete", uploadID: progress.id), key: key,
                                       type: "application/json", body: try Self.json(["part_ids": progress.parts]))
        try Self.check(completed.status)
        guard completed.json["object"] as? String == "upload", completed.json["id"] as? String == progress.id,
              completed.json["status"] as? String == "completed", completed.json["bytes"] as? Int64 == file.byteCount else {
            throw ColdCoffeeError.provider("服务商尚未确认文件完整保存")
        }
        return try Self.fileID(completed.json["file"] as? [String: Any], size: file.byteCount)
    }

    private static func read(_ reader: FileHandle, count: Int) throws -> Data {
        var buffer = Data()
        while buffer.count < count {
            guard let piece = try reader.read(upToCount: count - buffer.count), !piece.isEmpty else {
                throw ColdCoffeeError.provider("原件不可读取或已变化，请重新选择")
            }
            buffer.append(piece)
        }
        return buffer
    }

    private struct FileMultipart {
        let type: String
        let prefix: Data
        let suffix: Data

        init(field: String, name: String, mime: String) {
            let boundary = "ColdCoffee-" + UUID().uuidString
            type = "multipart/form-data; boundary=" + boundary
            let safeName = name.replacingOccurrences(of: "\"", with: "_").replacingOccurrences(of: "\\", with: "_")
            var head = "--\(boundary)\r\n"
            if field == "file" { head += "Content-Disposition: form-data; name=\"purpose\"\r\n\r\nuser_data\r\n--\(boundary)\r\n" }
            head += "Content-Disposition: form-data; name=\"\(field)\"; filename=\"\(safeName)\"\r\nContent-Type: \(mime)\r\n\r\n"
            prefix = Data(head.utf8)
            suffix = Data("\r\n--\(boundary)--\r\n".utf8)
        }
    }

    private func uploadSingle(_ file: LargeChatAttachment, provider: Provider, key: String, reader: FileHandle, mime: String,
                              progress: @escaping @Sendable (Int64, Int64) async -> Void) async throws -> String? {
        let form = FileMultipart(field: "file", name: file.name, mime: mime)
        if file.byteCount <= Int64(ChatAttachment.maxBytes) {
            try Task.checkCancellation()
            var body = form.prefix
            body.append(try Self.read(reader, count: Int(file.byteCount)))
            guard (try reader.read(upToCount: 1))?.isEmpty != false else {
                throw ColdCoffeeError.provider("原件在上传期间发生变化，请重新选择")
            }
            body.append(form.suffix)
            await progress(0, file.byteCount)
            let reply = try await send(try Self.endpoint(provider, phase: "single"), key: key, type: form.type, body: body)
            if Self.unsupported.contains(reply.status) { return nil }
            try Self.check(reply.status)
            let id = try Self.fileID(reply.json, size: file.byteCount)
            await progress(file.byteCount, file.byteCount)
            return id
        }
        let temporary = FileManager.default.temporaryDirectory.appendingPathComponent("coldcoffee-upload-" + UUID().uuidString)
        guard FileManager.default.createFile(atPath: temporary.path, contents: nil) else {
            throw ColdCoffeeError.provider("无法准备上传文件，请检查手机可用空间")
        }
        defer { try? FileManager.default.removeItem(at: temporary) }
        do {
            let staged = try FileHandle(forWritingTo: temporary)
            defer { try? staged.close() }
            try staged.write(contentsOf: form.prefix)
            var remaining = file.byteCount
            while remaining > 0 {
                try Task.checkCancellation()
                let size = Int(min(1_048_576, remaining))
                try staged.write(contentsOf: Self.read(reader, count: size))
                remaining -= Int64(size)
            }
            guard (try reader.read(upToCount: 1))?.isEmpty != false else {
                throw ColdCoffeeError.provider("原件在上传期间发生变化，请重新选择")
            }
            try staged.write(contentsOf: form.suffix)
        } catch let error as ColdCoffeeError { throw error }
        catch is CancellationError { throw CancellationError() }
        catch { throw ColdCoffeeError.provider("无法准备上传文件，请检查手机可用空间和原件") }

        await progress(0, file.byteCount)
        let request = makeRequest(try Self.endpoint(provider, phase: "single"), key: key, type: form.type)
        let (data, response) = try await session.upload(for: request, fromFile: temporary,
            delegate: AttachmentRedirectPolicy(onSent: { sent in
                let bytes = min(file.byteCount, max(0, sent - Int64(form.prefix.count)))
                Task { await progress(bytes, file.byteCount) }
            }))
        let status = try Self.status(response)
        if Self.unsupported.contains(status) { return nil }
        try Self.check(status)
        return try Self.fileID(Self.parse(data), size: file.byteCount)
    }

    private func makeRequest(_ url: URL, key: String, type: String) -> URLRequest {
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 120)
        request.httpMethod = "POST"
        request.httpShouldHandleCookies = false
        request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(type, forHTTPHeaderField: "Content-Type")
        return request
    }

    private static func status(_ response: URLResponse) throws -> Int {
        guard let http = response as? HTTPURLResponse else { throw ColdCoffeeError.invalidResponse }
        if (300..<400).contains(http.statusCode) {
            throw ColdCoffeeError.provider("文件接口发生跳转，未转发文件或 Key")
        }
        return http.statusCode
    }

    private static func parse(_ data: Data) throws -> [String: Any] {
        guard data.count <= replyLimit,
              let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              object["error"] == nil else {
            throw ColdCoffeeError.provider("服务商未返回文件接口结果，未标记上传成功")
        }
        return object
    }

    private func send(_ url: URL, key: String, type: String, body: Data) async throws -> (status: Int, json: [String: Any]) {
        try Task.checkCancellation()
        var request = makeRequest(url, key: key, type: type)
        request.httpBody = body
        let (bytes, response) = try await session.bytes(for: request, delegate: AttachmentRedirectPolicy())
        defer { bytes.task.cancel() }
        let status = try Self.status(response)
        guard (200..<300).contains(status) else { return (status, [:]) }
        var result = Data()
        for try await byte in bytes {
            guard result.count < Self.replyLimit else { throw ColdCoffeeError.invalidResponse }
            result.append(byte)
        }
        return (status, try Self.parse(result))
    }
}

public struct ChatMessage: Codable, Equatable, Identifiable, Sendable {
    public let id: UUID
    public let role: String
    public var content: String
    public var imageDataBase64: String?
    public var imageMimeType: String?
    public var attachmentName: String?
    public var storedFile: String?
    // Request-only; persisted receipts do not become model inputs by themselves.
    public var referencedFileID: String? = nil
    public var attachment: ChatAttachment? = nil
    public let createdAt: Date
    enum CodingKeys: String, CodingKey { case id, role, content, imageDataBase64, imageMimeType, attachmentName, storedFile, createdAt }
    public init(id: UUID = UUID(), role: String, content: String, imageDataBase64: String? = nil, imageMimeType: String? = nil, createdAt: Date = Date()) {
        self.id = id
        self.role = role
        self.content = content
        self.imageDataBase64 = imageDataBase64
        self.imageMimeType = imageMimeType
        self.createdAt = createdAt
    }
}

public final class OpenAIClient: Sendable {
    private let session: URLSession
    public init(session: URLSession = .shared) { self.session = session }

    public func models(for provider: Provider, key: String) async throws -> [String] {
        guard !key.isEmpty else { throw ColdCoffeeError.missingKey }
        let request = try makeRequest(provider: provider, key: key, path: "/models", method: "GET", body: nil)
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw ColdCoffeeError.invalidResponse }
        guard (200..<300).contains(http.statusCode) else {
            throw ColdCoffeeError.provider(Self.httpErrorMessage(status: http.statusCode, body: data))
        }
        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw ColdCoffeeError.invalidResponse }
        return ModelCatalog.ids(from: json)
    }

    public func streamChat(provider: Provider, key: String, model: String, messages: [ChatMessage], system: String = "") -> AsyncThrowingStream<String, Error> {
        AsyncThrowingStream { continuation in
            let task = Task {
                do {
                    let body = try Self.requestBody(protocol: provider.apiProtocol, model: model, messages: messages, system: system)
                    let request = try makeRequest(provider: provider, key: key, path: provider.apiProtocol == .chat ? "/chat/completions" : "/responses", method: "POST", body: body)
                    let hasReference = messages.contains { $0.referencedFileID != nil }
                    let hasFile = hasReference || messages.contains { $0.attachment != nil }
                    let hasImage = messages.contains { $0.imageDataBase64 != nil || $0.attachment?.isImage == true }
                    let (bytes, response) = try await session.bytes(for: request, delegate: hasFile ? AttachmentRedirectPolicy() : nil)
                    defer { bytes.task.cancel() }
                    guard let http = response as? HTTPURLResponse else { throw ColdCoffeeError.invalidResponse }
                    guard (200..<300).contains(http.statusCode) else {
                        var errorData = Data()
                        if !(300..<400).contains(http.statusCode) {
                            for try await byte in bytes {
                                if errorData.count >= 64 * 1024 { break }
                                errorData.append(byte)
                            }
                        }
                        throw ColdCoffeeError.provider(Self.httpErrorMessage(
                            status: http.statusCode,
                            body: errorData,
                            hasImage: hasImage,
                            hasFile: hasFile,
                            hasReference: hasReference
                        ))
                    }
                    // AsyncBytes.lines drops blank lines, but a blank line is
                    // what commits an SSE frame. Keep the actual wire delimiters.
                    var frames = EventStreamFrames()
                    for try await byte in bytes {
                        guard let data = try frames.consume(byte) else { continue }
                        if data == Data("[DONE]".utf8) { break }
                        guard let frame = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { continue }
                        let event = frame["type"] as? String
                        if event == "response.completed" { break }
                        if (frame["error"] != nil && !(frame["error"] is NSNull)) || event == "error" || event == "response.failed" {
                            if hasReference {
                                throw ColdCoffeeError.provider("服务商未完成文件提问，请检查文件是否有效和模型是否支持文件引用")
                            }
                            if let detail = Self.extractStreamErrorMessage(from: frame), !detail.isEmpty {
                                throw ColdCoffeeError.provider("服务商返回生成错误：\(Self.redactError(detail))")
                            }
                            throw ColdCoffeeError.provider("服务商返回生成错误，请重试")
                        }
                        if let text = Self.delta(from: frame, protocol: provider.apiProtocol), !text.isEmpty { continuation.yield(text) }
                    }
                    continuation.finish()
                } catch is CancellationError { continuation.finish() }
                catch { continuation.finish(throwing: error) }
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    public static func redactError(_ message: String) -> String {
        var text = message.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return "请求失败" }
        text = text.replacingOccurrences(of: #"(?i)Bearer\s+\S+"#, with: "Bearer [已隐藏]", options: .regularExpression)
        text = text.replacingOccurrences(of: #"\b(?:sk|sk-proj|ghp|github_pat)-[a-zA-Z0-9_-]{8,}"#, with: "[密钥已隐藏]", options: .regularExpression)
        text = text.replacingOccurrences(of: #"https?://[^\s<>"']+"#, with: "[服务商地址]", options: .regularExpression)
        text = text.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
        if text.count > 360 { return String(text.prefix(360)) }
        return text
    }

    private static func matches(_ text: String, _ pattern: String) -> Bool {
        text.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil
    }

    private static func stringifyField(_ value: Any?) -> String {
        if let string = value as? String { return string.trimmingCharacters(in: .whitespacesAndNewlines) }
        if let number = value as? NSNumber { return number.stringValue }
        return ""
    }

    private static func extractStreamErrorMessage(from frame: [String: Any]) -> String? {
        if let error = frame["error"] as? String { return error.trimmingCharacters(in: .whitespacesAndNewlines) }
        if let error = frame["error"] as? [String: Any], let message = error["message"] as? String {
            return message.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if let response = frame["response"] as? [String: Any] {
            if let error = response["error"] as? String { return error.trimmingCharacters(in: .whitespacesAndNewlines) }
            if let error = response["error"] as? [String: Any], let message = error["message"] as? String {
                return message.trimmingCharacters(in: .whitespacesAndNewlines)
            }
        }
        if let message = frame["message"] as? String { return message.trimmingCharacters(in: .whitespacesAndNewlines) }
        return nil
    }

    private static func parseErrorPayload(_ data: Data) -> (message: String, type: String, code: String, isHTML: Bool) {
        guard !data.isEmpty, let raw = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else {
            return ("", "", "", false)
        }
        if let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
            var message = ""
            var type = ""
            var code = ""
            if let err = json["error"] as? String {
                message = err
            } else if let err = json["error"] as? [String: Any] {
                message = (err["message"] as? String) ?? ""
                type = stringifyField(err["type"])
                code = stringifyField(err["code"])
            }
            if message.isEmpty {
                message = (json["message"] as? String) ?? (json["detail"] as? String) ?? ""
            }
            if type.isEmpty { type = stringifyField(json["type"]) }
            if code.isEmpty { code = stringifyField(json["code"]) }
            return (message.trimmingCharacters(in: .whitespacesAndNewlines), type, code, false)
        }
        let isHTML = matches(raw, #"^<!doctype\s+html\b|^<html\b|<title>|<body\b"#)
            || (matches(raw, #"<[a-z][\s\S]*>"#) && matches(raw, #"cloudflare|just a moment|attention required|turnstile|cf-ray|waf|captcha|access denied|forbidden"#))
        return (isHTML ? "" : raw, "", "", isHTML)
    }

    public static func httpErrorMessage(status: Int, body: Data, hasImage: Bool = false, hasFile: Bool = false, hasReference: Bool = false) -> String {
        let info = parseErrorPayload(body)
        let detail = info.message.isEmpty ? "" : redactError(info.message)
        let suffix = detail.isEmpty ? "" : "（\(detail)）"
        let signal = "\(info.type) \(info.code) \(info.message)".lowercased()

        if hasFile && (300..<400).contains(status) {
            return "附件接口发生跳转，请填写最终的 HTTPS API 地址后重试"
        }
        if hasReference && [400, 404, 410, 413, 415, 422].contains(status) {
            return "服务商未接受文件引用（HTTP \(status)），请检查文件是否仍有效，以及所选模型、协议是否支持该文件"
        }
        if status == 413 {
            return "服务商限制了请求大小（HTTP 413），请减小附件或新建会话后再试\(suffix)"
        }
        if hasFile && [400, 415, 422].contains(status) {
            return "服务商未接受带附件的请求（HTTP \(status)），请核对模型、协议和文件格式"
        }
        if hasImage && (300..<400).contains(status) {
            return "图像请求发生跳转，请填写最终的 HTTPS API 地址后重试"
        }
        if hasImage && [400, 415, 422].contains(status) {
            return "HTTP \(status)：当前模型或接口未接受随消息发送的照片\(suffix)"
        }
        if status == 401 {
            return "HTTP 401：API Key 无效、已停用或未正确填入，请在接入设置中核对并重新保存 Key\(suffix)"
        }
        if status == 403 {
            if info.isHTML || matches(signal, #"cloudflare|turnstile|cf-ray|just a moment|attention required|\bwaf\b|captcha"#) {
                return "HTTP 403：请求被网页防火墙 / WAF 或人机验证拦截（非 API 正常响应），请切换代理节点或网络，并核对 API 地址是否包含正确的 /v1"
            }
            if matches(signal, #"insufficient[_\s-]*(?:account[_\s-]*)?balance|insufficient[_\s-]*quota|billing_error|余额不足|额度不足|balance"#) {
                return "HTTP 403：账户余额或可用额度不足（长上下文会按预扣门槛校验），请先前往中转站点查询余额并充值后重试\(suffix)"
            }
            if matches(signal, #"cyber_policy|session_blocked|denied the session|cyber risk"#) {
                return "HTTP 403：上游策略已锁定当前会话，请新建会话后重试，不要在原会话继续重发\(suffix)"
            }
            if matches(signal, #"/v1/messages|does not allow|permission_error|group|model|not allowed|not supported|分组|无权限|不支持"#) {
                return "HTTP 403：当前 Key 所属分组不支持此模型或接口协议（如旧默认模型 gpt-6-astra / gpt-6-nano 或跨组混用 Key），请重新读取模型列表改选本分组可用模型（如 \(ModelCatalog.defaultModelID)）或核对分组 Key\(suffix)"
            }
            return "HTTP 403：无权限访问（常见原因：账户余额不足、Key 分组与模型/协议不匹配，或网络节点被 WAF 拦截），请核对余额、分组 Key 与模型 ID（主力推荐 \(ModelCatalog.defaultModelID)）\(suffix)"
        }
        if status == 400 || status == 422 {
            if matches(signal, #"reasoning[_\s-]*effort|adaptive thinking|budget_tokens|\bthinking\b"#) {
                return "HTTP \(status)：思考/推理参数与当前模型不兼容（如 gpt-6.3-astra / gpt-6.1-sol / minimax-m4 不支持 reasoning_effort=none，claude-fable-5-2 需用 adaptive thinking），请调整或关闭思考参数后重试\(suffix)"
            }
            if matches(signal, #"\btemperature\b|\btop_p\b|sampling"#) {
                return "HTTP \(status)：采样参数（如 temperature / top_p）不被当前模型支持，请恢复默认或留空后重试\(suffix)"
            }
            if matches(signal, #"set stream to true|stream must be true|only supports streaming|streaming"#) {
                return "HTTP \(status)：当前分组要求开启流式输出（stream: true），请勿关闭流式\(suffix)"
            }
            if matches(signal, #"requires responses|chat completions|platform is not|unsupported endpoint|responses api|endpoint"#) {
                return "HTTP \(status)：接口协议与当前分组不匹配，请在接入设置中切换 Chat Completions / Responses 协议或核对分组平台\(suffix)"
            }
            if matches(signal, #"text-only|text only|search,\s*maps|media.*disabled"#) {
                return "HTTP \(status)：当前模型仅支持纯文本（如 Gemini 4 Neon），请移除图片、附件或联网工具，或改用支持多模态的模型\(suffix)"
            }
            if matches(signal, #"encrypted.*function output|no tool output|followup_task|namespace tool|这次请求没有被接受"#) {
                return "HTTP \(status)：当前会话的上下文或工具状态已失效，请新建会话后重试\(suffix)"
            }
            if matches(signal, #"context[_\s-]*length|maximum context|too long|超过渠道上限|token.*(?:limit|exceed|上限)|exceed.*token"#) {
                return "HTTP \(status)：请求上下文超过模型或渠道上限，请新建会话、精简历史消息或缩减附件后重试\(suffix)"
            }
            if matches(signal, #"role ['"]?system['"]?|system role|developer role"#) {
                return "HTTP \(status)：当前模型不支持该系统提示词角色，请调整系统提示词或切换模型后重试\(suffix)"
            }
            return "HTTP \(status)：请求参数或接口协议与当前模型不匹配（请核对 Chat Completions / Responses 协议、模型 ID 与上下文长度）\(suffix)"
        }
        if status == 404 {
            if matches(signal, #"model|not supported|does not exist|模型|不支持"#) {
                return "HTTP 404：所选模型在当前分组不可用或模型名拼写有误（请勿多加前缀、勿选已下线旧模型，先重新读取模型列表选择本组返回 ID）\(suffix)"
            }
            return "HTTP 404：接口路径或模型不存在，请检查 API 地址（避免重复 /v1/v1）与所选协议、模型 ID\(suffix)"
        }
        if status == 429 {
            if matches(signal, #"api key|额度已用完|key.*limit|quota"#) {
                return "HTTP 429：当前 API Key 独立额度已用完，请前往中转后台调高该 Key 限额或更换新 Key\(suffix)"
            }
            if matches(signal, #"concurrency|pending requests|rate[_\s-]*limit|too many"#) {
                return "HTTP 429：请求并发或频率超限，请稍等几秒降低频率后重试\(suffix)"
            }
            return "HTTP 429：请求频率受限、并发超限或单 Key 额度已用完，请稍后重试并查看服务商账户\(suffix)"
        }
        if status == 502 {
            if matches(signal, #"not supported|unsupported|模型"#) {
                return "HTTP 502：当前分组上游不支持此模型，请重新读取模型列表核对本组可用模型\(suffix)"
            }
            return "HTTP 502：上游网关或长流连接暂时波动，请稍后重试或切换同组备用模型\(suffix)"
        }
        if status == 503 {
            return "HTTP 503：中转路由或上游号池暂时不可用，请稍等片刻后重试\(suffix)"
        }
        if status >= 500 {
            return "HTTP \(status)：服务商暂时异常，请稍后重试\(suffix)"
        }
        return detail.isEmpty ? "模型请求失败（HTTP \(status)）" : "HTTP \(status)：\(detail)"
    }

    public static func requestBody(protocol apiProtocol: APIProtocol, model: String, messages: [ChatMessage], system: String = "") throws -> Data {
        guard !model.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw ColdCoffeeError.provider("请选择模型") }
        let clean: [[String: Any]] = try messages.filter { $0.storedFile == nil }.map { message in
            let type = apiProtocol == .responses ? "input_text" : "text"
            let imagePart: [String: Any]?
            if let image = message.imageDataBase64, let mime = message.imageMimeType {
                let url = "data:\(mime);base64,\(image)"
                imagePart = apiProtocol == .responses
                    ? ["type": "input_image", "image_url": url]
                    : ["type": "image_url", "image_url": ["url": url]]
            } else { imagePart = nil }
            if message.role == "user", let fileID = message.referencedFileID {
                guard LargeFileUploader.validID(fileID) else {
                    throw ColdCoffeeError.provider("文件引用无效，请取消引用或重新上传")
                }
                let filePart: [String: Any] = apiProtocol == .responses
                    ? ["type": "input_file", "file_id": fileID]
                    : ["type": "file", "file": ["file_id": fileID]]
                var parts: [[String: Any]] = [
                    ["type": type, "text": message.content.isEmpty ? "请查看所引用的文件。" : message.content],
                    filePart
                ]
                if let imagePart { parts.append(imagePart) }
                return ["role": message.role, "content": parts]
            }
            if message.role == "user", let file = message.attachment {
                let text = message.content.isEmpty ? "请查看我附加的文件。" : message.content
                let part = file.contentPart(for: apiProtocol)
                if part["type"] as? String == "text", let fileText = part["text"] as? String {
                    return ["role": message.role, "content": text + "\n\n" + fileText]
                }
                return [
                    "role": message.role,
                    "content": [
                        ["type": type, "text": text],
                        part
                    ]
                ]
            }
            if let imagePart {
                return [
                    "role": message.role,
                    "content": [
                        ["type": type, "text": message.content.isEmpty ? "请描述这张图片。" : message.content],
                        imagePart
                    ]
                ]
            }
            if let name = message.attachmentName {
                let label = "此前附件：\(ChatAttachment.displayName(name))（文件未随本次请求重传）"
                return ["role": message.role, "content": message.content.isEmpty ? label : message.content + "\n" + label]
            }
            return ["role": message.role, "content": message.content]
        }
        var payload: [String: Any] = ["model": model, "stream": true]
        if apiProtocol == .chat {
            var messagePayload = clean
            if !system.isEmpty {
                messagePayload.insert(["role": "system", "content": system], at: 0)
            }
            payload["messages"] = messagePayload
        } else {
            payload["input"] = clean
            if !system.isEmpty { payload["instructions"] = system }
        }
        let body = try JSONSerialization.data(withJSONObject: payload, options: [.withoutEscapingSlashes])
        guard body.count <= 12 * 1024 * 1024 else {
            throw ColdCoffeeError.provider("发送内容过大，请减小附件或清理会话后重试")
        }
        return body
    }

    private func makeRequest(provider: Provider, key: String, path: String, method: String, body: Data?) throws -> URLRequest {
        guard !key.isEmpty else { throw ColdCoffeeError.missingKey }
        var request = URLRequest(url: try EndpointNormalizer.endpoint(for: provider, path: path))
        request.httpMethod = method
        request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body { request.httpBody = body; request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type") }
        return request
    }

    private static func delta(from json: [String: Any], protocol apiProtocol: APIProtocol) -> String? {
        if apiProtocol == .responses { return json["delta"] as? String }
        let choices = json["choices"] as? [[String: Any]]
        return (choices?.first?["delta"] as? [String: Any])?["content"] as? String
    }
}

private struct EventStreamFrames {
    private static let dataPrefix = Data("data:".utf8)
    private var line = Data()
    private var event = Data()
    private var followingCR = false

    mutating func consume(_ byte: UInt8) throws -> Data? {
        if followingCR {
            followingCR = false
            if byte == 10 { return nil }
        }
        guard byte == 10 || byte == 13 else {
            guard line.count + event.count < 2 * 1024 * 1024 else {
                throw ColdCoffeeError.provider("单条流式消息过大，请重试")
            }
            line.append(byte)
            return nil
        }
        followingCR = byte == 13
        if line.isEmpty {
            guard !event.isEmpty else { return nil }
            let result = event
            event = Data()
            return result
        }
        defer { line.removeAll(keepingCapacity: true) }
        if line.starts(with: Self.dataPrefix) {
            let value = line.dropFirst(Self.dataPrefix.count)
            if !event.isEmpty { event.append(10) }
            event.append(contentsOf: value.first == 32 ? value.dropFirst() : value)
        }
        return nil
    }
}

private final class AttachmentRedirectPolicy: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    private let onSent: (@Sendable (Int64) -> Void)?
    private var lastSent: Int64 = 0

    init(onSent: (@Sendable (Int64) -> Void)? = nil) {
        self.onSent = onSent
        super.init()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64,
                    totalBytesSent: Int64, totalBytesExpectedToSend: Int64) {
        guard let onSent, totalBytesSent - lastSent >= 2 * 1024 * 1024 || totalBytesSent == totalBytesExpectedToSend else { return }
        lastSent = totalBytesSent
        onSent(totalBytesSent)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        // The user chose this endpoint; do not forward their file to a redirect.
        completionHandler(nil)
    }
}
