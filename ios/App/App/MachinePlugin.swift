import Capacitor
import Foundation

/// The espresso machine on the local network: a Sanremo YOU, for now.
///
/// The YOU's Wi-Fi module answers plain HTTP on port 80 and pushes the shot
/// as JSON over a WebSocket on port 81. It is
/// made to be reached from the same Wi-Fi and nowhere else. The page cannot
/// reach it itself: the app loads https://fincacafe.casa, and WebKit refuses an
/// `http://` or `ws://` request from an HTTPS page as mixed content, local
/// address or not. So the page hands the request to this plugin, which is
/// native code and not bound by that rule, and gets the answer back.
///
/// That is also why the machine is an iOS-app feature and not a website one:
/// a browser has no equivalent of this file. See `src/lib/machine/` for the
/// page's side, which knows what the machine's messages mean; this file only
/// carries them.
///
/// Four calls:
///
/// - `request({ host, path, method, form? })` — one HTTP request, answered
///   with `{ status, body }`. One at a time: the module resets a connection
///   that arrives while it is still answering another, so they are queued.
/// - `open({ host })` — the WebSocket on port 81. Each message arrives on the
///   page as a `frame` event, and the socket's comings and goings as `state`
///   events (`open`, or `closed` with a reason). Opening again replaces the
///   old one.
/// - `send({ data })` — a text message on the open socket.
/// - `close()`.
///
/// Only addresses on the local network are accepted. The page is the live
/// site, and this plugin is a way out of the browser's rules; it should not be
/// a way to anywhere else.
///
/// iOS asks once whether Finca may look for devices on the local network
/// (`NSLocalNetworkUsageDescription` in Info.plist), the first time a request
/// goes out. If that is refused, every request fails as if offline, and the
/// page says where the switch is.
@objc(MachinePlugin)
public class MachinePlugin: CAPPlugin, CAPBridgedPlugin, URLSessionWebSocketDelegate {
    public let identifier = "MachinePlugin"
    public let jsName = "FincaMachine"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise),
    ]

    /// Short, because the machine is a few metres away: a request that has not
    /// been answered in four seconds is not going to be, and the page would
    /// rather say so than wait the system's minute.
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 4
        config.timeoutIntervalForResource = 8
        config.waitsForConnectivity = false
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    /// The HTTP queue, as a chain of tasks: each request waits for the one
    /// before it, so the module only ever sees one at a time.
    private var requestChain: Task<Void, Never>?
    private let chainLock = NSLock()

    /// The socket, and a count of how many have been opened, so that a late
    /// callback from a socket that has since been replaced is ignored rather
    /// than reported as the new one closing.
    private var socket: URLSessionWebSocketTask?
    private var generation = 0
    private let socketLock = NSLock()

    // MARK: HTTP

    @objc func request(_ call: CAPPluginCall) {
        guard let host = call.getString("host"), Self.isLocal(host) else {
            return call.reject("Not a local address")
        }
        guard let path = call.getString("path"), path.hasPrefix("/"),
              let url = URL(string: "http://\(host)\(path)") else {
            return call.reject("Bad path")
        }
        var request = URLRequest(url: url)
        request.httpMethod = call.getString("method") == "POST" ? "POST" : "GET"
        if let form = call.getObject("form") {
            request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
            request.httpBody = Self.formBody(form).data(using: .utf8)
        }

        chainLock.lock()
        let previous = requestChain
        requestChain = Task { [session] in
            await previous?.value
            do {
                let (data, response) = try await session.data(for: request)
                let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                let body = String(data: Self.gunzipIfNeeded(data), encoding: .utf8) ?? ""
                call.resolve(["status": status, "body": body])
            } catch {
                call.reject(Self.describe(error), Self.code(error))
            }
        }
        chainLock.unlock()
    }

    // MARK: WebSocket

    @objc func open(_ call: CAPPluginCall) {
        guard let host = call.getString("host"), Self.isLocal(host),
              let url = URL(string: "ws://\(Self.bareHost(host)):81/") else {
            return call.reject("Not a local address")
        }
        socketLock.lock()
        socket?.cancel(with: .goingAway, reason: nil)
        generation += 1
        let mine = generation
        let task = session.webSocketTask(with: url)
        task.taskDescription = String(mine)
        socket = task
        socketLock.unlock()
        task.resume()
        receive(on: task, generation: mine)
        closeOthers(than: mine)
        call.resolve()
    }

    /// Every WebSocket on the session but the current one, cancelled.
    ///
    /// The plugin keeps a reference to one socket and replaces it on `open`,
    /// which should be enough; but the sim once counted six sockets open from
    /// one phone at once (2026-11-25), each one another listener on a machine
    /// that serves one, and each, on the sim, a shot running six times too
    /// fast. So rather than trust the bookkeeping, the session is asked for
    /// everything it has and anything that is not the current socket goes.
    /// `nil` closes them all.
    private func closeOthers(than keep: Int?) {
        session.getAllTasks { tasks in
            for task in tasks {
                guard let socket = task as? URLSessionWebSocketTask else { continue }
                if let keep, socket.taskDescription == String(keep) { continue }
                socket.cancel(with: .goingAway, reason: nil)
            }
        }
    }

    @objc func send(_ call: CAPPluginCall) {
        guard let data = call.getString("data") else { return call.reject("Nothing to send") }
        socketLock.lock()
        let task = socket
        socketLock.unlock()
        guard let task else { return call.reject("Not connected") }
        task.send(.string(data)) { error in
            if let error {
                call.reject(Self.describe(error), Self.code(error))
            } else {
                call.resolve()
            }
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        socketLock.lock()
        generation += 1
        socket?.cancel(with: .normalClosure, reason: nil)
        socket = nil
        socketLock.unlock()
        closeOthers(than: nil)
        call.resolve()
    }

    private func current(_ generation: Int) -> Bool {
        socketLock.lock()
        defer { socketLock.unlock() }
        return generation == self.generation
    }

    /// One message at a time, for as long as the socket lasts: URLSession's
    /// WebSocket hands over a single message per `receive`, so each one asks
    /// for the next.
    private func receive(on task: URLSessionWebSocketTask, generation: Int) {
        task.receive { [weak self] result in
            guard let self, self.current(generation) else { return }
            switch result {
            case .success(let message):
                let text: String?
                switch message {
                case .string(let s): text = s
                case .data(let d): text = String(data: d, encoding: .utf8)
                @unknown default: text = nil
                }
                if let text { self.notifyListeners("frame", data: ["data": text]) }
                self.receive(on: task, generation: generation)
            case .failure(let error):
                self.closed(generation: generation, reason: Self.describe(error), code: Self.code(error))
            }
        }
    }

    private func closed(generation: Int, reason: String, code: String?) {
        socketLock.lock()
        let mine = generation == self.generation
        if mine { socket = nil }
        socketLock.unlock()
        guard mine else { return }
        var data: [String: Any] = ["state": "closed", "reason": reason]
        if let code { data["code"] = code }
        notifyListeners("state", data: data)
    }

    public func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
        guard let generation = Int(webSocketTask.taskDescription ?? ""), current(generation) else { return }
        notifyListeners("state", data: ["state": "open"])
    }

    public func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        guard let generation = Int(webSocketTask.taskDescription ?? "") else { return }
        closed(generation: generation, reason: "Closed by the machine (\(closeCode.rawValue))", code: nil)
    }

    // MARK: Helpers

    /// The host without a port, for the socket, which is always on 81.
    static func bareHost(_ host: String) -> String {
        host.split(separator: ":").first.map(String.init) ?? host
    }

    /// A private IPv4 address (10/8, 172.16/12, 192.168/16, link-local
    /// 169.254/16), or a `.local` name, optionally with a port. Nothing else:
    /// see the note at the top.
    static func isLocal(_ host: String) -> Bool {
        let parts = host.split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count <= 2, let name = parts.first, !name.isEmpty else { return false }
        if parts.count == 2 {
            guard let port = Int(parts[1]), (1...65535).contains(port) else { return false }
        }
        let lower = name.lowercased()
        if lower.hasSuffix(".local") {
            return lower.dropLast(6).allSatisfy { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "." }
        }
        let octets = lower.split(separator: ".").compactMap { Int($0) }
        guard octets.count == 4, lower.split(separator: ".").count == 4,
              octets.allSatisfy({ (0...255).contains($0) }) else { return false }
        switch (octets[0], octets[1]) {
        case (10, _): return true
        case (172, 16...31): return true
        case (192, 168): return true
        case (169, 254): return true
        default: return false
        }
    }

    static func formBody(_ form: JSObject) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return form.keys.sorted().map { key in
            let value: String
            switch form[key] {
            case let s as String: value = s
            case let n as NSNumber: value = n.stringValue
            default: value = ""
            }
            let k = key.addingPercentEncoding(withAllowedCharacters: allowed) ?? key
            let v = value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
            return "\(k)=\(v)"
        }.joined(separator: "&")
    }

    /// The module has been seen to gzip its answers without being asked and
    /// without always saying so, which URLSession only undoes when the header
    /// is there. A body that still starts with gzip's magic bytes is unpacked
    /// here: the header skipped, then the raw DEFLATE stream inflated (what
    /// Foundation calls `.zlib`).
    static func gunzipIfNeeded(_ data: Data) -> Data {
        let bytes = [UInt8](data)
        guard bytes.count > 18, bytes[0] == 0x1f, bytes[1] == 0x8b, bytes[2] == 8 else { return data }
        let flags = bytes[3]
        var index = 10
        if flags & 0x04 != 0, bytes.count > index + 2 {
            index += 2 + Int(bytes[index]) + Int(bytes[index + 1]) << 8
        }
        if flags & 0x08 != 0 { while index < bytes.count, bytes[index] != 0 { index += 1 }; index += 1 }
        if flags & 0x10 != 0 { while index < bytes.count, bytes[index] != 0 { index += 1 }; index += 1 }
        if flags & 0x02 != 0 { index += 2 }
        guard index < bytes.count - 8 else { return data }
        let deflated = Data(bytes[index..<(bytes.count - 8)])
        return (try? (deflated as NSData).decompressed(using: .zlib) as Data) ?? data
    }

    static func describe(_ error: Error) -> String {
        (error as NSError).localizedDescription
    }

    /// URLError's code as a string, for the page to tell "no route" (which is
    /// also what a refused Local Network permission looks like) from a
    /// timeout.
    static func code(_ error: Error) -> String? {
        let ns = error as NSError
        return ns.domain == NSURLErrorDomain ? String(ns.code) : nil
    }
}
