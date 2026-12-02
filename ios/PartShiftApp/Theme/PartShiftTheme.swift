import SwiftUI

enum StitchColors {
    static let background = Color(red: 0xF7 / 255.0, green: 0xF8 / 255.0, blue: 0xFA / 255.0)
    static let surface = Color.white
    static let surfaceElevated = Color(red: 0xF0 / 255.0, green: 0xF1 / 255.0, blue: 0xF3 / 255.0)
    static let outline = Color(red: 0xE4 / 255.0, green: 0xE4 / 255.0, blue: 0xE7 / 255.0)
    static let primary = Color(red: 0x16 / 255.0, green: 0x80 / 255.0, blue: 0x4D / 255.0)
    static let primaryContainer = Color(red: 0xC1 / 255.0, green: 0xFF / 255.0, blue: 0xD3 / 255.0)
    static let onPrimaryContainer = Color(red: 0x00 / 255.0, green: 0x21 / 255.0, blue: 0x0F / 255.0)
    static let onSurface = Color(red: 0x18 / 255.0, green: 0x18 / 255.0, blue: 0x1B / 255.0)
    static let onSurfaceVariant = Color(red: 0x71 / 255.0, green: 0x71 / 255.0, blue: 0x7A / 255.0)
}

struct LiquidGlassCardModifier: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(16)
            .background(.ultraThinMaterial)
            .background(StitchColors.surface.opacity(0.85))
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(StitchColors.outline, lineWidth: 1)
            )
    }
}

extension View {
    func stitchGlassCard() -> some View {
        modifier(LiquidGlassCardModifier())
    }
}
