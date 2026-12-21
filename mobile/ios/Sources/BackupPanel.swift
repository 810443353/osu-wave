import SwiftUI
import UniformTypeIdentifiers

// Let Files copy the finished archive without loading a second copy into memory.
private struct SaveBackup: UIViewControllerRepresentable {
    let file: URL
    let finish: (Bool) -> Void
    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        let finish: (Bool) -> Void
        init(_ finish: @escaping (Bool) -> Void) { self.finish = finish }
        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { finish(!urls.isEmpty) }
        func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(false) }
    }
    func makeCoordinator() -> Coordinator { Coordinator(finish) }
    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
        picker.delegate = context.coordinator
        return picker
    }
    func updateUIViewController(_ picker: UIDocumentPickerViewController, context: Context) {}
}

struct BackupPanel: View {
    let catalog: Catalog
    let likes: Set<String>
    let plays: [String:Int]
    let incoming: URL?
    let restored: (LibraryBackup) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var processing = false
    @State private var fraction = 0.0
    @State private var choosing = false
    @State private var saving = false
    @State private var chosen: URL?
    @State private var export: URL?
    @State private var message = ""
    @State private var error = false
    @State private var opened = false
    @AppStorage("lastWaveBackup") private var last = 0.0

    private func run(_ source: URL?) {
        guard !processing else { return }
        processing = true
        fraction = 0
        message = ""
        error = false
        let folder = Player.folder
        let snapshot = catalog, favorites = likes, counts = plays
        DispatchQueue.global(qos: .userInitiated).async {
            func progress(_ index: Int, _ total: Int) {
                guard index == total || index.isMultiple(of: max(1, total/100)) else { return }
                DispatchQueue.main.async { fraction = Double(index) / Double(total) }
            }
            do {
                if let source {
                    let result = try LibraryBackup.restore(source, into: snapshot, folder: folder, progress: progress)
                    DispatchQueue.main.async {
                        restored(result)
                        processing = false
                        message = L("Копия восстановлена", "Backup restored")
                    }
                } else {
                    let temp = FileManager.default.temporaryDirectory.appendingPathComponent("WaveBackup-" + UUID().uuidString)
                    let date = DateFormatter()
                    date.locale = Locale(identifier: "en_US_POSIX")
                    date.dateFormat = "yyyy-MM-dd_HHmmss"
                    let url = temp.appendingPathComponent("osu-wave-" + date.string(from: Date()) + ".wavecopy")
                    try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: false)
                    do {
                        try LibraryBackup.create(from: snapshot, folder: folder, likes: favorites, plays: counts, at: url, progress: progress)
                    } catch {
                        try? FileManager.default.removeItem(at: temp)
                        throw error
                    }
                    DispatchQueue.main.async {
                        export = url
                        processing = false
                        saving = true
                    }
                }
            } catch {
                let reason: String
                switch error {
                case Catalog.Problem.lowSpace, CocoaError.fileWriteOutOfSpace: reason = PCText.space
                default: reason = L("Проверь файл и свободное место. Библиотека сохранена.", "Check the file and free space. Your library is unchanged.")
                }
                DispatchQueue.main.async { self.error = true; message = reason; processing = false }
            }
        }
    }

    private func action(_ title: String, _ symbol: String, _ task: @escaping () -> Void) -> some View {
        Button(action: task) {
            HStack(spacing: 14) {
                Image(systemName: symbol).frame(width: 24).foregroundStyle(WaveDesign.accent)
                Text(title).font(WaveDesign.font(16, 720)).multilineTextAlignment(.leading)
                Spacer()
                WaveGlyph("right",16).foregroundStyle(WaveDesign.muted)
            }.padding(17).frame(maxWidth: .infinity, minHeight: 60)
                .background(.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 16))
        }.buttonStyle(.plain)
    }

    var body: some View {
        ZStack {
            VinylSurface(name: "pc_paper").ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack {
                        Text(L("Резервная копия", "Library backup")).font(WaveDesign.font(24,790)).tracking(-0.7)
                        Spacer()
                        Button { dismiss() } label: {
                            Image(systemName: "xmark").frame(width:44,height:44).background(.white.opacity(0.06), in: Circle())
                        }.disabled(processing).accessibilityLabel(Text(L("Закрыть", "Close")))
                    }
                    HStack(spacing: 14) {
                        WaveGlyph("drive",30).foregroundStyle(WaveDesign.accent)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(L("Все треки", "All tracks") + " · \(Set(catalog.music.compactMap(\.file)).count)")
                            Text(L("Плейлисты", "Playlists") + " · \(catalog.lists.count)").foregroundStyle(WaveDesign.muted)
                        }.font(WaveDesign.font(15,690))
                    }.padding(.vertical,6)
                    Text(L("В копию входят треки на устройстве, обложки, плейлисты, избранное и счётчики прослушиваний. Музыку с ПК сначала скачай.", "Includes local tracks, covers, playlists, favorites and play counts. Download PC tracks first."))
                        .foregroundStyle(WaveDesign.muted)
                    if processing {
                        ProgressView(value: fraction).padding(.vertical)
                    } else {
                        action(L("Сохранить в «Файлы»", "Save to Files"), "square.and.arrow.up") { run(nil) }
                            .disabled(catalog.music.isEmpty && catalog.lists.isEmpty)
                            .opacity(catalog.music.isEmpty && catalog.lists.isEmpty ? 0.45 : 1)
                        if last > 0 {
                            Text(Date(timeIntervalSince1970: last).formatted(date: .abbreviated, time: .shortened))
                                .font(.footnote).foregroundStyle(WaveDesign.muted)
                        }
                        action(L("Восстановить из файла", "Restore from file"), "arrow.counterclockwise") { choosing = true }
                    }
                    if !message.isEmpty {
                        Label(message, systemImage: error ? "exclamationmark.triangle" : "checkmark.circle.fill")
                            .foregroundStyle(error ? WaveDesign.accent : .green)
                    }
                    Text(L("Файл .wavecopy содержит музыку. Сохрани его в личной папке вне приложения.", "The .wavecopy file contains music. Save it in a private folder outside the app."))
                        .font(.footnote).foregroundStyle(WaveDesign.muted)
                }.font(WaveDesign.font(15)).foregroundStyle(.white).padding(22)
            }
        }
        .interactiveDismissDisabled(processing)
        .onAppear { if !opened { opened = true; chosen = incoming } }
        .fileImporter(isPresented: $choosing, allowedContentTypes: [UTType(filenameExtension: "wavecopy") ?? .data]) { result in
            do { chosen = try result.get() }
            catch { self.error = true; message = L("Нет доступа к выбранному файлу", "Could not access the selected file") }
        }
        .alert(L("Восстановить из файла", "Restore from file"), isPresented: Binding(get: { chosen != nil },set: { if !$0 { chosen = nil } }), presenting: chosen) { file in
            Button(L("Восстановить", "Restore")) { run(file) }
            Button(L("Отмена", "Cancel"), role: .cancel) {}
        } message: { file in
            Text(file.lastPathComponent + "\n" + L("Треки и плейлисты добавятся к текущим. Существующие файлы останутся на месте.", "Tracks and playlists will be merged. Existing files will be kept."))
        }
        .sheet(isPresented: $saving, onDismiss: {
            if let export { try? FileManager.default.removeItem(at: export.deletingLastPathComponent()) }
            export = nil
        }) {
            if let export {
                SaveBackup(file: export) { saved in
                    saving = false
                    if saved { last = Date().timeIntervalSince1970; message = L("Копия сохранена", "Backup saved") }
                }
            }
        }
    }
}
