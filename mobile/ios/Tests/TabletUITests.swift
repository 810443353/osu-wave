import XCTest
import UIKit

final class TabletUITests: XCTestCase {
    @MainActor func testLandscapePlayback() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-waveLanguage", "ru", "--preview-play"]
        app.launch()
        let expand = app.buttons["player.expand"]
        XCTAssertTrue(expand.waitForExistence(timeout: 20))
        let device = XCUIDevice.shared
        defer { device.orientation = .portrait }
        device.orientation = .landscapeLeft
        for _ in 0..<24 {
            if app.frame.width > app.frame.height { break }
            Thread.sleep(forTimeInterval: 0.5)
        }
        XCTAssertGreaterThan(app.frame.width, app.frame.height)
        XCTAssertTrue(expand.waitForExistence(timeout: 10))
        for _ in 0..<20 {
            if expand.isHittable { break }
            Thread.sleep(forTimeInterval: 0.3)
        }
        XCTAssertTrue(expand.isHittable,app.debugDescription)
        snapshot("iPad-landscape")
        expand.tap()
        let close = app.buttons["player.close"]
        XCTAssertTrue(close.waitForExistence(timeout: 8))
        snapshot("iPad-theater")
        // Taking a screenshot on a busy simulator may outlast the idle timer.
        // Exercise cover auto-hide and wake it before selecting Visualizer.
        Thread.sleep(forTimeInterval: 4)
        XCTAssertFalse(close.exists)
        let center = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        center.tap()
        let meter = app.buttons["player.visualizer"]
        XCTAssertTrue(meter.waitForExistence(timeout: 5), app.debugDescription)
        meter.tap()
        let spectrum = app.descendants(matching: .any)["player.spectrum"]
        XCTAssertTrue(spectrum.waitForExistence(timeout: 3))
        snapshot("iPad-visualizer")
        Thread.sleep(forTimeInterval: 4)
        snapshot("iPad-idle")
        XCTAssertTrue(spectrum.exists)
        XCTAssertFalse(close.exists)
        center.tap()
        XCTAssertTrue(close.waitForExistence(timeout: 5))
        close.tap()
        XCTAssertTrue(expand.waitForExistence(timeout: 8))
    }

    @MainActor private func snapshot(_ name: String) {
        // Wait for the rotation, transition and blur animations to settle.
        Thread.sleep(forTimeInterval: 1)
        let shot = XCUIScreen.main.screenshot()
        XCTAssertGreaterThan(shot.image.size.width, shot.image.size.height)
        // Simulator PNG data can be portrait with orientation metadata. Store the displayed pixels.
        let format = UIGraphicsImageRendererFormat()
        format.scale = shot.image.scale
        format.opaque = true
        let image = UIGraphicsImageRenderer(size: shot.image.size, format: format).pngData { _ in
            shot.image.draw(at: .zero)
        }
        let attachment = XCTAttachment(data: image, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
