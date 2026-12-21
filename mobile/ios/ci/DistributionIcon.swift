// Prepare the existing 1024px asset for the archive in the disposable checkout.
import Foundation
import CoreGraphics
import ImageIO

let file = URL(fileURLWithPath: CommandLine.arguments[1])
guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
      image.width == 1024, image.height == 1024,
      let context = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8,
                              bytesPerRow: 4096, space: CGColorSpaceCreateDeviceRGB(),
                              bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { exit(1) }
let frame = CGRect(x: 0, y: 0, width: 1024, height: 1024)
context.setFillColor(red: 0.08, green: 0.075, blue: 0.1, alpha: 1)
context.fill(frame)
context.draw(image, in: frame)
let data = NSMutableData()
guard let icon = context.makeImage(),
      let target = CGImageDestinationCreateWithData(data, "public.png" as CFString, 1, nil) else { exit(1) }
CGImageDestinationAddImage(target, icon, nil)
guard CGImageDestinationFinalize(target), data.length > 26,
      (data as Data)[25] == 2 else { exit(1) }
try (data as Data).write(to: file, options: .atomic)
