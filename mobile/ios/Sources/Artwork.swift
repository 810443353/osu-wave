import SwiftUI
import ImageIO

enum Art {
    // Load only the generated thumbnail. Image path lookup may fall back
    // from "hash.wav.jpg" to the full audio file if the cover is absent.
    static func cover(for audio: URL) -> UIImage? {
        guard let data = try? Data(contentsOf: audio.appendingPathExtension("jpg")) else { return nil }
        return UIImage(data: data)?.preparingForDisplay()
    }

    static func thumbnail(_ data: Data, edge: Int) -> Data? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: edge
              ] as CFDictionary) else { return nil }
        return UIImage(cgImage: image).jpegData(compressionQuality: 0.87)
    }
}

struct Jacket: View {
    let image: UIImage?
    let edge: CGFloat
    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Color(white: 0.10)
                Image(systemName: "opticaldisc").font(.system(size: edge * 0.53)).foregroundStyle(.pink)
            }
        }.frame(width: edge, height: edge)
            .clipShape(RoundedRectangle(cornerRadius: edge * 0.045))
            .overlay(RoundedRectangle(cornerRadius: edge * 0.045).stroke(.white.opacity(0.13)))
            .shadow(color: .black.opacity(0.45), radius: edge / 14, y: edge / 30)
    }
}

struct Sleeve: View {
    let image: UIImage?
    let edge: CGFloat
    var body: some View {
        ZStack(alignment: .leading) {
            ZStack {
                Circle().fill(AngularGradient(colors: [.black, Color(white: 0.23), .black, Color(white: 0.06), .black, Color(white: 0.24), .black], center: .center))
                ForEach(0..<18, id: \.self) { i in
                    Circle().stroke(.white.opacity(0.095), lineWidth: 0.55).padding(edge * (0.008 + CGFloat(i) * 0.018))
                }
                Circle().fill(Color(red: 1, green: 0.49, blue: 0.65)).frame(width: edge * 0.32)
                Circle().fill(.black).frame(width: edge * 0.045)
            }.frame(width: edge * 0.97, height: edge * 0.97).offset(x: edge * 0.48)
            Jacket(image: image, edge: edge)
        }.frame(width: edge * 1.45, alignment: .leading)
    }
}

struct NowPlaying<Heart: View>: View {
    @ObservedObject var player: Player
    @ViewBuilder var heart: () -> Heart
    @Environment(\.dismiss) private var dismiss
    @State private var drag: Double?
    private func time(_ seconds: Double) -> String {
        String(format: "%d:%02d", Int(seconds)/60, Int(seconds)%60)
    }
    private var detail: some View {
        VStack(spacing: 12) {
            Text(player.current?.title ?? "").font(.title.bold()).lineLimit(2).minimumScaleFactor(0.65)
            Text(player.current?.artist ?? "").font(.title3).foregroundStyle(.secondary).lineLimit(2)
            HStack(spacing: 32) {
                Button { player.skip(-1) } label: { Image(systemName: "backward.end.fill") }.disabled(!player.canSkip)
                Button { player.playing ? player.pause() : player.resume() } label: {
                    Image(systemName: player.playing ? "pause.fill" : "play.fill")
                        .foregroundStyle(.black).frame(width: 60, height: 60).background(.white, in: Circle())
                }
                Button { player.skip(1) } label: { Image(systemName: "forward.end.fill") }.disabled(!player.canSkip)
            }.font(.title2).foregroundStyle(.white).padding(.top, 12)
            TimelineView(.animation(minimumInterval: 0.5, paused: !player.playing)) { _ in
                let pos = drag ?? player.elapsed
                VStack(spacing: 2) {
                    Slider(value: Binding(get: { min(pos, player.length) }, set: { drag = $0 }),
                           in: 0...max(1, player.length), onEditingChanged: { editing in
                        if !editing, let value = drag { player.seek(value); drag = nil }
                    }).disabled(player.following)
                    HStack { Text(time(pos)); Spacer(); Text(time(player.length)) }
                        .font(.caption.monospacedDigit())
                }
            }.padding(.top, 12)
        }.multilineTextAlignment(.center).frame(maxWidth: 560)
    }
    var body: some View {
        GeometryReader { geo in
            let wide = geo.size.width > geo.size.height
            let size = min(wide ? geo.size.width * 0.38 : geo.size.width * 0.82,
                           geo.size.height * (wide ? 0.69 : 0.43), 520)
            VStack {
                HStack {
                    Button { dismiss() } label: { Image(systemName: "chevron.down").frame(width: 44, height: 44) }
                    Spacer()
                    Text("osu!wave").font(.headline)
                    Spacer()
                    heart()
                }
                Spacer(minLength: 0)
                let layout = wide ? AnyLayout(HStackLayout(spacing: 32)) : AnyLayout(VStackLayout(spacing: 28))
                layout {
                    Jacket(image: player.artwork, edge: size)
                    detail
                }
                Spacer(minLength: 0)
            }.padding(.horizontal, 22)
        }
        .background {
            ZStack {
                Color(white: 0.09)
                if let art = player.artwork {
                    Image(uiImage: art).resizable().scaledToFill().blur(radius: 44, opaque: true)
                }
                LinearGradient(colors: [.black.opacity(0.4), .black.opacity(0.94)], startPoint: .top, endPoint: .bottom)
            }.ignoresSafeArea()
        }.onChange(of: player.current) { song in
            drag = nil
            if song == nil { dismiss() }
        }
        #if DEBUG && targetEnvironment(simulator)
        .onAppear { if ProcessInfo.processInfo.arguments.contains("--preview-expanded") { player.seek(38) } }
        #endif
    }
}
