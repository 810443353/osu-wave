import SwiftUI
import UniformTypeIdentifiers

struct Crop {
    var x = 0.5, y = 0.5, zoom = 1.0
    func overflow(_ frame: CGSize, _ image: CGSize) -> CGSize {
        let scale = max(frame.width/image.width, frame.height/image.height) * zoom
        return CGSize(width: max(0, image.width * scale - frame.width), height: max(0, image.height * scale - frame.height))
    }
    func view(_ image: UIImage, _ frame: CGSize) -> some View {
        let extra = overflow(frame, image.size)
        return Image(uiImage: image).resizable()
            .frame(width: frame.width + extra.width, height: frame.height + extra.height)
            .offset(x: (0.5 - x) * extra.width, y: (0.5 - y) * extra.height)
            .frame(width: frame.width, height: frame.height).clipped()
    }
    static func key(_ frame: CGSize) -> String { frame.width > frame.height ? "landscape" : "portrait" }
    static func load(_ frame: CGSize) -> Crop {
        guard let values = UserDefaults.standard.array(forKey: key(frame)) as? [Double], values.count == 3 else { return Crop() }
        return Crop(x: values[0], y: values[1], zoom: values[2])
    }
}

final class Wallpaper: ObservableObject {
    @Published var image: UIImage?
    private var file: URL { Player.folder.appendingPathComponent("wallpaper.jpg") }
    func load() {
        let path = file.path
        DispatchQueue.global(qos: .utility).async {
            let value = UIImage(contentsOfFile: path)?.preparingForDisplay()
            DispatchQueue.main.async { self.image = value }
        }
    }
    func save(_ data: Data?, _ crop: Crop, _ size: CGSize) throws {
        if let data {
            try data.write(to: file, options: .atomic)
            for key in ["landscape", "portrait"] { UserDefaults.standard.removeObject(forKey: key) }
        }
        UserDefaults.standard.set([crop.x, crop.y, crop.zoom], forKey: Crop.key(size))
        load()
    }
    func remove() throws {
        try FileManager.default.removeItem(at: file)
        image = nil
    }
    @ViewBuilder func backdrop(_ size: CGSize) -> some View {
        if let image { Crop.load(size).view(image, size).overlay(Color.black.opacity(0.73)) }
        else { LinearGradient(colors: [Color(red: 0.18, green: 0.12, blue: 0.19), Color(white: 0.06)], startPoint: .topLeading, endPoint: .bottomTrailing) }
    }
}

struct WallpaperEditor: View {
    @ObservedObject var model: Wallpaper
    @Environment(\.dismiss) private var dismiss
    @State private var draft: UIImage?
    @State private var bytes: Data?
    @State private var picker = false
    @State private var loading = false
    @State private var failed = false
    @State private var crop = Crop()
    @State private var start: Crop?
    private func read(_ url: URL) {
        loading = true
        DispatchQueue.global(qos: .userInitiated).async {
            let access = url.startAccessingSecurityScopedResource()
            defer { if access { url.stopAccessingSecurityScopedResource() } }
            var preview: Data?
            if let n = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, n <= 16 << 20,
               let data = try? Data(contentsOf: url) { preview = Art.thumbnail(data, edge: 1600) }
            let result = preview
            DispatchQueue.main.async {
                loading = false
                if let result, let image = UIImage(data: result) { bytes = result; draft = image; crop = Crop() }
                else { failed = true }
            }
        }
    }
    var body: some View {
        GeometryReader { geo in
            let size = geo.size
            ZStack {
                Color.black.ignoresSafeArea()
                if let image = draft ?? model.image {
                    crop.view(image, size).contentShape(Rectangle()).gesture(DragGesture()
                        .onChanged { event in
                            let base = start ?? crop
                            start = base
                            let extra = crop.overflow(size, image.size)
                            if extra.width > 0 { crop.x = min(1,max(0,base.x - event.translation.width / extra.width)) }
                            if extra.height > 0 { crop.y = min(1,max(0,base.y - event.translation.height / extra.height)) }
                        }.onEnded { _ in start = nil })
                } else { Text(L("Выбери картинку из «Файлов»", "Choose an image from Files")).foregroundStyle(.secondary) }
                VStack {
                    HStack {
                        Button(L("Отмена", "Cancel")) { dismiss() }
                        Spacer()
                        Button(L("Готово", "Done")) {
                            do { try model.save(bytes, crop, size); dismiss() } catch { failed = true }
                        }.disabled(loading || (draft ?? model.image) == nil)
                    }.padding().background(.black.opacity(0.78))
                    Spacer()
                    if loading { ProgressView() }
                    VStack {
                        if (draft ?? model.image) != nil {
                            Text(L("Перетащи картинку пальцем", "Drag to reposition")).font(.caption)
                            Slider(value: $crop.zoom, in: 1...3)
                        }
                        HStack {
                            Button(L("Выбрать", "Choose")) { picker = true }
                            Spacer()
                            Button(L("По центру", "Center")) { crop = Crop() }
                            if model.image != nil {
                                Spacer()
                                Button(L("Убрать", "Remove")) {
                                    do { try model.remove(); dismiss() } catch { failed = true }
                                }
                            }
                        }
                    }.padding().background(.black.opacity(0.78))
                }
            }.onAppear { crop = Crop.load(size) }
                .onChange(of: Crop.key(size)) { _ in crop = draft == nil ? Crop.load(size) : Crop() }
        }
        .fileImporter(isPresented: $picker, allowedContentTypes: [.image]) { result in
            if let url = try? result.get() { read(url) }
        }.alert(L("Не удалось открыть или сохранить обои. Выбери изображение до 16 МБ.", "Could not open or save your wallpaper. Choose an image under 16 MB."), isPresented: $failed) { Button("OK") {} }
    }
}
