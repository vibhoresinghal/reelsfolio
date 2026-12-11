// Writes the opening frame of a video (local path or https URL) as a PNG.
// Usage: swift scripts/poster-frame.swift <video> <out.png>
// Remote files are read with range requests, so the whole video is not downloaded.
import AVFoundation
import AppKit

let args = CommandLine.arguments
guard args.count == 3 else { FileHandle.standardError.write("usage: poster-frame <video> <out.png>\n".data(using: .utf8)!); exit(2) }
let source = args[1].hasPrefix("http") ? URL(string: args[1])! : URL(fileURLWithPath: args[1])
let generator = AVAssetImageGenerator(asset: AVURLAsset(url: source))
generator.appliesPreferredTrackTransform = true
// 0.01s matches the frame the page seeks to for its paused preview.
let time = CMTime(seconds: 0.01, preferredTimescale: 600)
var image: CGImage
do {
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero
    image = try generator.copyCGImage(at: time, actualTime: nil)
} catch {
    // Some files have no frame exactly there; take the nearest one instead.
    generator.requestedTimeToleranceBefore = .positiveInfinity
    generator.requestedTimeToleranceAfter = .positiveInfinity
    image = try generator.copyCGImage(at: time, actualTime: nil)
}
let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])!
try png.write(to: URL(fileURLWithPath: args[2]))
print("\(image.width)x\(image.height)")
