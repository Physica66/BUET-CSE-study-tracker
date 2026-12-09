import Foundation
import PDFKit
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

// Usage: render_pdf_page <pdf_path> <page_1_based> <output_png_path> [ymin xmin ymax xmax]
// Bounding box coordinates are normalized 0..1000 with origin at top-left.

let args = CommandLine.arguments
guard args.count >= 4 else {
    fputs("Usage: render_pdf_page <pdf_path> <page_1_based> <output_png_path> [ymin xmin ymax xmax]\n", stderr)
    exit(2)
}

let pdfPath = args[1]
let pageIndex = (Int(args[2]) ?? 1) - 1
let outPath = args[3]

let pdfURL = URL(fileURLWithPath: pdfPath)
guard let doc = PDFDocument(url: pdfURL) else {
    fputs("Failed to open PDF: \(pdfPath)\n", stderr)
    exit(3)
}

guard pageIndex >= 0 && pageIndex < doc.pageCount, let page = doc.page(at: pageIndex) else {
    fputs("Page out of bounds: \(pageIndex + 1) of \(doc.pageCount)\n", stderr)
    exit(4)
}

let bounds = page.bounds(for: .mediaBox)
let scale: CGFloat = 2.0
let fullWidth = max(1, Int(ceil(bounds.width * scale)))
let fullHeight = max(1, Int(ceil(bounds.height * scale)))

let colorSpace = CGColorSpaceCreateDeviceRGB()
guard let ctx = CGContext(
    data: nil,
    width: fullWidth,
    height: fullHeight,
    bitsPerComponent: 8,
    bytesPerRow: 0,
    space: colorSpace,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
) else {
    fputs("Failed to create CGContext\n", stderr)
    exit(5)
}

ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
ctx.fill(CGRect(x: 0, y: 0, width: fullWidth, height: fullHeight))

ctx.saveGState()
ctx.scaleBy(x: scale, y: scale)
ctx.translateBy(x: -bounds.origin.x, y: -bounds.origin.y)
page.draw(with: .mediaBox, to: ctx)
ctx.restoreGState()

guard var image = ctx.makeImage() else {
    fputs("Failed to render CGImage\n", stderr)
    exit(6)
}

// Optional normalized crop [ymin, xmin, ymax, xmax] in 0..1000 (top-left origin)
if args.count >= 8,
   let yminRaw = Double(args[4]),
   let xminRaw = Double(args[5]),
   let ymaxRaw = Double(args[6]),
   let xmaxRaw = Double(args[7]),
   ymaxRaw > yminRaw + 20,
   xmaxRaw > xminRaw + 20 {
    // Add generous 3.5% margin so diagram labels/axes are never clipped
    let margin = 35.0
    let y0 = max(0.0, min(1000.0, yminRaw - margin)) / 1000.0
    let x0 = max(0.0, min(1000.0, xminRaw - margin)) / 1000.0
    let y1 = max(0.0, min(1000.0, ymaxRaw + margin)) / 1000.0
    let x1 = max(0.0, min(1000.0, xmaxRaw + margin)) / 1000.0

    let cropRect = CGRect(
        x: floor(x0 * Double(image.width)),
        y: floor(y0 * Double(image.height)),
        width: max(80.0, ceil((x1 - x0) * Double(image.width))),
        height: max(80.0, ceil((y1 - y0) * Double(image.height)))
    ).intersection(CGRect(x: 0, y: 0, width: image.width, height: image.height))

    if cropRect.width >= 60 && cropRect.height >= 60, let cropped = image.cropping(to: cropRect) {
        image = cropped
    }
}

let outURL = URL(fileURLWithPath: outPath)
try? FileManager.default.createDirectory(
    at: outURL.deletingLastPathComponent(),
    withIntermediateDirectories: true
)

guard let dest = CGImageDestinationCreateWithURL(outURL as CFURL, UTType.png.identifier as CFString, 1, nil) else {
    fputs("Failed to create PNG destination\n", stderr)
    exit(7)
}

CGImageDestinationAddImage(dest, image, nil)
if !CGImageDestinationFinalize(dest) {
    fputs("Failed to write PNG\n", stderr)
    exit(8)
}

print("OK \(image.width)x\(image.height)")
