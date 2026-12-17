// Check the actual simulator frame. A successful simctl launch can still show
// the system launch screen for several seconds on a busy runner.
import Foundation
import CoreGraphics
import ImageIO

let url = URL(fileURLWithPath: CommandLine.arguments[1])
guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { exit(1) }
// At thumbnail size the thin pink text of the iPad sheet blends into the
// background. Sample the original pixels to preserve the color of small type.
let width = image.width, height = image.height
var bytes = [UInt8](repeating: 0, count: width * height * 4)
bytes.withUnsafeMutableBytes { raw in
    guard let ctx = CGContext(data: raw.baseAddress, width: width, height: height, bitsPerComponent: 8,
                              bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { exit(1) }
    ctx.draw(image, in: CGRect(x: 0, y: 0, width: CGFloat(width), height: CGFloat(height)))
}
var accent = 0, dark = 0
for i in stride(from: 0, to: bytes.count, by: 4) {
    let r = Int(bytes[i]), g = Int(bytes[i+1]), b = Int(bytes[i+2])
    if r > 165 && r-g > 55 && b-g > 14 { accent += 1 }
    if r+g+b < 300 { dark += 1 }
}
print("Screenshot: \(dark) dark pixels and \(accent) accent pixels")
guard dark > width * height / 3, accent >= 100 else { exit(1) }
