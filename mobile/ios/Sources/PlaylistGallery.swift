import SwiftUI
import UniformTypeIdentifiers
import CryptoKit

struct PlaylistCover: View {
    let list: Playlist
    let index: Catalog.Index
    let revision: Int
    @State private var images: [UIImage] = []

    static func url(_ list: Playlist) -> URL {
        // Keep artwork separate from imported map covers. No user text in file paths.
        let key = [list.name, list.songs.first?.title ?? "", String(list.songs.count)].joined(separator: "\n")
        let name = SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()
        return Player.folder.appendingPathComponent("playlist-" + name + ".jpg")
    }
    var body: some View {
        Color.white.opacity(0.06).aspectRatio(1, contentMode: .fit)
            .overlay {
                GeometryReader { geo in
                    let edge = geo.size.width / (images.count > 1 ? 2 : 1)
                    if images.isEmpty {
                        WaveGlyph("playlists", 32).foregroundStyle(WaveDesign.muted)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    } else {
                        ForEach(0..<(images.count > 1 ? 4 : 1), id: \.self) { i in
                            Image(uiImage: images[i % images.count]).resizable().scaledToFill()
                                .frame(width: edge, height: edge).clipped()
                                .offset(x: CGFloat(i % 2)*edge, y: CGFloat(i / 2)*edge)
                        }
                    }
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 13))
            .task(id: revision) {
                let custom = Self.url(list)
                let paths = list.songs.prefix(4).compactMap { index.resolve($0).file }
                let loaded = await Task.detached(priority: .utility) { () -> [UIImage] in
                    if let image = UIImage(contentsOfFile: custom.path) { return [image] }
                    return paths.compactMap { Art.cover(for: Player.folder.appendingPathComponent($0)) }
                }.value
                if !Task.isCancelled { images = loaded }
            }
    }
}

struct PlaylistGallery: View {
    let lists: [Playlist]
    let index: Catalog.Index
    let current: Int
    let select: (Int) -> Void
    let add: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var target: URL?
    @State private var choosing = false
    @State private var revision = 0
    @State private var failed = false
    @AppStorage("vinylStyle") private var vinyl = false
    @AppStorage("desktopStyle") private var desktop = WaveDesign.initialDesktop

    private func pick(_ id: Int) { dismiss(); select(id) }
    private func save(_ url: URL) {
        guard let target else { return }
        Task {
            let ok = await Task.detached(priority: .userInitiated) {
                let access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                guard let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize,
                      size <= 16 << 20, let data = try? Data(contentsOf: url),
                      let image = Art.thumbnail(data, edge: 800) else { return false }
                do { try image.write(to: target, options: .atomic); return true }
                catch { return false }
            }.value
            if ok { revision += 1 } else { failed = true }
        }
    }
    private func tile(_ i: Int) -> some View {
        let item = lists[i]
        let title = item.desktopLikes == true ? PCText.favorites : item.name
        return VStack(spacing: 5) {
            Button { pick(i) } label: {
                PlaylistCover(list: item, index: index, revision: revision)
                    .overlay(RoundedRectangle(cornerRadius: 13).strokeBorder(current == i ? WaveDesign.accent : .clear, lineWidth: 2))
            }.accessibilityLabel(title)
            HStack(spacing: 0) {
                Button { pick(i) } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title).font(WaveDesign.font(14, 730)).lineLimit(1)
                        Label(String(item.songs.count), systemImage: "music.note").font(.caption).foregroundStyle(WaveDesign.muted)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }
                Menu {
                    Button(L("Выбрать обложку", "Choose cover")) {
                        target = PlaylistCover.url(item)
                        choosing = true
                    }
                    Button(L("Обложки треков", "Use track artwork")) {
                        try? FileManager.default.removeItem(at: PlaylistCover.url(item))
                        revision += 1
                    }
                } label: { WaveGlyph("palette", 19).frame(width: 42, height: 44) }
                    .accessibilityLabel(L("Выбрать обложку", "Choose cover"))
            }
        }
    }
    var body: some View {
        VStack(spacing: 14) {
            HStack {
                Button { dismiss() } label: { WaveGlyph("back").frame(width: 44,height: 44) }
                Text(L("Плейлисты", "Playlists")).font(WaveDesign.font(19, 730))
                Spacer()
                Button { dismiss(); add() } label: { WaveGlyph("import").frame(width: 44, height: 44) }
                    .accessibilityLabel(L("Импортировать файлы", "Import files"))
            }
            HStack(spacing: 12) {
                Button { pick(-1) } label: { Label(L("Вся музыка", "All music"), systemImage: "music.note.list").frame(maxWidth: .infinity, minHeight: 46)
                    .background(current == -1 ? WaveDesign.accent.opacity(0.15) : .white.opacity(0.05), in: RoundedRectangle(cornerRadius: 12)) }
                Button { pick(-2) } label: { Label(L("Любимые", "Favorites"), systemImage: "heart").frame(maxWidth: .infinity, minHeight: 46)
                    .background(current == -2 ? WaveDesign.accent.opacity(0.15) : .white.opacity(0.05), in: RoundedRectangle(cornerRadius: 12)) }
            }.font(WaveDesign.font(14, 700)).lineLimit(1).minimumScaleFactor(0.72)
            ScrollView {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 130, maximum: 215), spacing: 16)], spacing: 18) {
                    ForEach(lists.indices, id: \.self) { i in tile(i) }
                }
                if lists.isEmpty {
                    Button(L("Импортировать файлы", "Import files")) { dismiss(); add() }
                        .buttonStyle(.borderedProminent).tint(WaveDesign.accent).padding()
                }
            }
        }.buttonStyle(.plain).foregroundStyle(.white).padding(18)
            .background(VinylSurface(name: desktop ? "pc_paper" : vinyl ? "vinyl_paper" : "classic_paper"))
            .fileImporter(isPresented: $choosing, allowedContentTypes: [.image]) { result in
                if let url = try? result.get() { save(url) }
            }
            .alert(L("Ошибка сохранения обложки", "Could not save artwork"), isPresented: $failed) { Button("OK") {} }
    }
}
