import Foundation

// The WebView runs packaged scripts only. Keep the message receiver weak so
// cancellation and releasing the player also release the RTC connection.
@MainActor final class DirectPC: NSObject {
    private final class Job {
        var data = Data()
        let limit: Int
        let continuation: CheckedContinuation<Data, Error>
        var timeout: Task<Void, Never>?
        init(_ limit: Int, _ continuation: CheckedContinuation<Data, Error>) {
            self.limit = limit
            self.continuation = continuation
        }
    }
    private var jobs = [Int:Job]()
    private var next = 0
    private var ready: Bool { web.ready }
    private var closed = false
    private let web = WaveScript()
    override init() {
        super.init()
        web.received = { [weak self] text in self?.receive(text) }
        web.terminated = { [weak self] in self?.close() }
        web.start()
    }
    private func finish(_ id: Int, _ data: Data? = nil) {
        guard let job = jobs.removeValue(forKey: id) else { return }
        job.timeout?.cancel()
        if let data { job.continuation.resume(returning: data) }
        else { job.continuation.resume(throwing: URLError(.cannotConnectToHost)) }
    }
    private func receive(_ text: String) {
        guard text.utf8.count < 34000,
              let fields = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [Any],
              fields.count == 2, let id = fields[0] as? Int, let job = jobs[id] else { return }
        guard let part = fields[1] as? String else { finish(id); return }
        if part.isEmpty { finish(id, job.data); return }
        guard let bytes = Data(base64Encoded: part), job.data.count + bytes.count <= job.limit else { finish(id); return }
        job.data.append(bytes)
    }
    func read(_ path: String, token: String, limit: Int) async throws -> Data {
        for _ in 0..<160 {
            if ready || closed { break }
            try await Task.sleep(nanoseconds: 50_000_000)
        }
        guard ready, !closed else { throw URLError(.cannotConnectToHost) }
        next += 1
        let id = next
        return try await withTaskCancellationHandler(operation: {
            try Task.checkCancellation()
            return try await withCheckedThrowingContinuation { continuation in
                let job = Job(limit, continuation)
                jobs[id] = job
                job.timeout = Task { [weak self] in
                    do { try await Task.sleep(nanoseconds: path.hasPrefix("/prepare/") ? 215_000_000_000 : 55_000_000_000) }
                    catch { return }
                    self?.finish(id)
                }
                web.send(["id":id, "path":path, "token":token, "limit":limit]) { [weak self] ok in
                    if !ok { self?.finish(id) }
                }
            }
        }, onCancel: { [weak self] in Task { @MainActor in self?.finish(id) } })
    }
    func close() {
        guard !closed else { return }
        closed = true
        for id in Array(jobs.keys) { finish(id) }
        web.close()
    }
}
