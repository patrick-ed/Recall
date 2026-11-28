import AppKit

// Draws the Recall app icon and writes an .icns file.
let out = CommandLine.arguments[1]

func render(_ px: Int, points: Int) -> Data {
    let s = CGFloat(px)
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                               colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: points, height: points)  // @2x images get 144 dpi
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let inset = s * 0.1
    let bg = NSBezierPath(roundedRect: NSRect(x: inset, y: inset, width: s - 2 * inset, height: s - 2 * inset),
                          xRadius: s * 0.18, yRadius: s * 0.18)
    NSGradient(colors: [NSColor(red: 0.20, green: 0.45, blue: 0.95, alpha: 1),
                        NSColor(red: 0.45, green: 0.25, blue: 0.85, alpha: 1)])!.draw(in: bg, angle: -60)
    // Back card
    let back = NSBezierPath(roundedRect: NSRect(x: s * 0.30, y: s * 0.36, width: s * 0.44, height: s * 0.30),
                            xRadius: s * 0.04, yRadius: s * 0.04)
    var t = AffineTransform(); t.translate(x: s * 0.52, y: s * 0.51); t.rotate(byDegrees: 12); t.translate(x: -s * 0.52, y: -s * 0.51)
    back.transform(using: t)
    NSColor.white.withAlphaComponent(0.55).setFill(); back.fill()
    // Front card
    let front = NSBezierPath(roundedRect: NSRect(x: s * 0.26, y: s * 0.30, width: s * 0.46, height: s * 0.32),
                             xRadius: s * 0.04, yRadius: s * 0.04)
    NSColor.white.setFill(); front.fill()
    // Check mark
    let check = NSBezierPath()
    check.move(to: NSPoint(x: s * 0.39, y: s * 0.46))
    check.line(to: NSPoint(x: s * 0.46, y: s * 0.39))
    check.line(to: NSPoint(x: s * 0.60, y: s * 0.53))
    check.lineWidth = s * 0.045
    check.lineCapStyle = .round; check.lineJoinStyle = .round
    NSColor(red: 0.20, green: 0.70, blue: 0.40, alpha: 1).setStroke(); check.stroke()
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

// Write an .icns file directly (PNG-encoded entries).
let entries: [(String, Int)] = [("icp4", 16), ("icp5", 32), ("ic11", 32), ("ic07", 128), ("ic12", 64),
                                ("ic08", 256), ("ic13", 256), ("ic09", 512), ("ic14", 512), ("ic10", 1024)]
func be32(_ v: Int) -> Data { var x = UInt32(v).bigEndian; return Data(bytes: &x, count: 4) }
var body = Data()
for (type, px) in entries {
    let png = render(px, points: px)
    body.append(type.data(using: .ascii)!); body.append(be32(png.count + 8)); body.append(png)
}
var icns = "icns".data(using: .ascii)!
icns.append(be32(body.count + 8)); icns.append(body)
try! icns.write(to: URL(fileURLWithPath: out))
