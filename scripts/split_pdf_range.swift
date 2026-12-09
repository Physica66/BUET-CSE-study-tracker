import Foundation
import PDFKit

// Usage:
//   split_pdf_range info <pdf_path>
//   split_pdf_range slice <pdf_path> <start_1based> <end_1based> <output_pdf_path>

let args = CommandLine.arguments
guard args.count >= 3 else {
    fputs("Usage: split_pdf_range info <pdf_path> | slice <pdf_path> <start> <end> <out_pdf>\n", stderr)
    exit(2)
}

let cmd = args[1]
let pdfPath = args[2]
let pdfURL = URL(fileURLWithPath: pdfPath)

guard let doc = PDFDocument(url: pdfURL) else {
    fputs("Failed to open PDF: \(pdfPath)\n", stderr)
    exit(3)
}

if cmd == "info" {
    print(doc.pageCount)
    exit(0)
}

if cmd == "slice" {
    guard args.count >= 6,
          let startRaw = Int(args[3]),
          let endRaw = Int(args[4]) else {
        fputs("Usage: split_pdf_range slice <pdf_path> <start_1based> <end_1based> <out_pdf>\n", stderr)
        exit(2)
    }
    let outPath = args[5]
    let total = doc.pageCount
    if total == 0 {
        fputs("Empty PDF\n", stderr)
        exit(4)
    }
    let sIdx = max(0, min(total - 1, startRaw - 1))
    let eIdx = max(sIdx, min(total - 1, endRaw - 1))

    let outDoc = PDFDocument()
    var outPos = 0
    for i in sIdx...eIdx {
        if let page = doc.page(at: i) {
            outDoc.insert(page, at: outPos)
            outPos += 1
        }
    }

    let outURL = URL(fileURLWithPath: outPath)
    try? FileManager.default.createDirectory(
        at: outURL.deletingLastPathComponent(),
        withIntermediateDirectories: true
    )

    if !outDoc.write(to: outURL) {
        fputs("Failed to write sliced PDF: \(outPath)\n", stderr)
        exit(5)
    }
    print("OK \(sIdx + 1)-\(eIdx + 1)/\(total)")
    exit(0)
}

fputs("Unknown command: \(cmd)\n", stderr)
exit(2)
