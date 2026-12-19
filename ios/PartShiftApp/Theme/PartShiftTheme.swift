import SwiftUI
import CoreText
import UIKit

enum ThemeMode: String, CaseIterable, Identifiable {
    case system
    case light
    case dark

    var id: String { rawValue }

    var label: String {
        switch self {
        case .system: return "System"
        case .light: return "Light"
        case .dark: return "Dark"
        }
    }

    var colorScheme: ColorScheme? {
        switch self {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }
}

enum PartShiftFontWeight: String {
    case regular = "PlusJakartaSans-Regular"
    case medium = "PlusJakartaSans-Medium"
    case semiBold = "PlusJakartaSans-SemiBold"
    case bold = "PlusJakartaSans-Bold"
    case extraBold = "PlusJakartaSans-ExtraBold"
}

enum PartShiftFont {
    static func custom(_ weight: PartShiftFontWeight, size: CGFloat, relativeTo style: Font.TextStyle = .body) -> Font {
        Font.custom(weight.rawValue, size: size, relativeTo: style)
    }

    static func uiFont(_ weight: PartShiftFontWeight, size: CGFloat) -> UIFont {
        UIFont(name: weight.rawValue, size: size) ?? .systemFont(ofSize: size)
    }

    static let displayLarge = custom(.extraBold, size: 36, relativeTo: .largeTitle)
    static let displayMobile = custom(.extraBold, size: 32, relativeTo: .largeTitle)
    static let marketingHeadline = custom(.extraBold, size: 26, relativeTo: .title)
    static let brandStatement = custom(.extraBold, size: 19, relativeTo: .title3)

    static let pageHeading = custom(.bold, size: 24, relativeTo: .title2)
    static let sectionHeading = custom(.bold, size: 19, relativeTo: .title3)
    static let financialLarge = custom(.bold, size: 22, relativeTo: .title2)
    static let financialMedium = custom(.bold, size: 15, relativeTo: .subheadline)
    static let financialSmall = custom(.bold, size: 13, relativeTo: .footnote)

    static let titleMedium = custom(.semiBold, size: 16, relativeTo: .headline)
    static let button = custom(.semiBold, size: 15, relativeTo: .body)
    static let buttonSmall = custom(.semiBold, size: 13, relativeTo: .footnote)

    static let labelLarge = custom(.medium, size: 14, relativeTo: .subheadline)
    static let labelSmall = custom(.medium, size: 12, relativeTo: .caption)

    static let bodyMedium = custom(.regular, size: 15, relativeTo: .body)
    static let bodySmall = custom(.regular, size: 13, relativeTo: .footnote)

    static func registerBundledFonts() {
        let urls = (Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: nil) ?? [])
            + (Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: "Fonts") ?? [])
        for url in urls where url.lastPathComponent.hasPrefix("PlusJakartaSans") {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }

    static func configureNavigationAppearance() {
        let navAppearance = UINavigationBarAppearance()
        navAppearance.configureWithDefaultBackground()
        navAppearance.titleTextAttributes = [
            .font: uiFont(.bold, size: 17)
        ]
        navAppearance.largeTitleTextAttributes = [
            .font: uiFont(.bold, size: 30)
        ]
        UINavigationBar.appearance().standardAppearance = navAppearance
        UINavigationBar.appearance().scrollEdgeAppearance = navAppearance

        let tabItemAppearance = UITabBarItemAppearance()
        tabItemAppearance.normal.titleTextAttributes = [.font: uiFont(.medium, size: 11)]
        tabItemAppearance.selected.titleTextAttributes = [.font: uiFont(.medium, size: 11)]
        let tabAppearance = UITabBarAppearance()
        tabAppearance.configureWithDefaultBackground()
        tabAppearance.stackedLayoutAppearance = tabItemAppearance
        UITabBar.appearance().standardAppearance = tabAppearance
        UITabBar.appearance().scrollEdgeAppearance = tabAppearance
    }
}

enum StitchColors {
    private static func adaptive(light: UIColor, dark: UIColor) -> Color {
        Color(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark ? dark : light
        })
    }

    static let background = adaptive(
        light: UIColor(red: 0xF7 / 255.0, green: 0xF8 / 255.0, blue: 0xFA / 255.0, alpha: 1),
        dark: UIColor(red: 0x10 / 255.0, green: 0x11 / 255.0, blue: 0x12 / 255.0, alpha: 1)
    )
    static let surface = adaptive(
        light: UIColor.white,
        dark: UIColor(red: 0x1B / 255.0, green: 0x1D / 255.0, blue: 0x1F / 255.0, alpha: 1)
    )
    static let surfaceElevated = adaptive(
        light: UIColor(red: 0xF0 / 255.0, green: 0xF1 / 255.0, blue: 0xF3 / 255.0, alpha: 1),
        dark: UIColor(red: 0x29 / 255.0, green: 0x2C / 255.0, blue: 0x30 / 255.0, alpha: 1)
    )
    static let outline = adaptive(
        light: UIColor(red: 0xE4 / 255.0, green: 0xE4 / 255.0, blue: 0xE7 / 255.0, alpha: 1),
        dark: UIColor(red: 0x30 / 255.0, green: 0x32 / 255.0, blue: 0x36 / 255.0, alpha: 1)
    )
    static let primary = adaptive(
        light: UIColor(red: 0x16 / 255.0, green: 0x80 / 255.0, blue: 0x4D / 255.0, alpha: 1),
        dark: UIColor(red: 0x35 / 255.0, green: 0xB8 / 255.0, blue: 0x7F / 255.0, alpha: 1)
    )
    static let primaryContainer = adaptive(
        light: UIColor(red: 0xC1 / 255.0, green: 0xFF / 255.0, blue: 0xD3 / 255.0, alpha: 1),
        dark: UIColor(red: 0x00 / 255.0, green: 0x38 / 255.0, blue: 0x22 / 255.0, alpha: 1)
    )
    static let onPrimaryContainer = adaptive(
        light: UIColor(red: 0x00 / 255.0, green: 0x21 / 255.0, blue: 0x0F / 255.0, alpha: 1),
        dark: UIColor(red: 0x7E / 255.0, green: 0xFA / 255.0, blue: 0xBB / 255.0, alpha: 1)
    )
    static let onSurface = adaptive(
        light: UIColor(red: 0x18 / 255.0, green: 0x18 / 255.0, blue: 0x1B / 255.0, alpha: 1),
        dark: UIColor(red: 0xF5 / 255.0, green: 0xF5 / 255.0, blue: 0xF5 / 255.0, alpha: 1)
    )
    // PS-16 contrast-safe Zinc 600 (#52525B) in light mode (>6.5:1 on #F7F8FA)
    static let onSurfaceVariant = adaptive(
        light: UIColor(red: 0x52 / 255.0, green: 0x52 / 255.0, blue: 0x5B / 255.0, alpha: 1),
        dark: UIColor(red: 0xA1 / 255.0, green: 0xA1 / 255.0, blue: 0xAA / 255.0, alpha: 1)
    )
    static let errorText = adaptive(
        light: UIColor(red: 0xB9 / 255.0, green: 0x1C / 255.0, blue: 0x1C / 255.0, alpha: 1),
        dark: UIColor(red: 0xF8 / 255.0, green: 0x71 / 255.0, blue: 0x71 / 255.0, alpha: 1)
    )
    static let errorContainer = adaptive(
        light: UIColor(red: 0xFE / 255.0, green: 0xE2 / 255.0, blue: 0xE2 / 255.0, alpha: 1),
        dark: UIColor(red: 0x45 / 255.0, green: 0x0A / 255.0, blue: 0x0A / 255.0, alpha: 1)
    )
}

struct LiquidGlassCardModifier: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .padding(16)
            .background(
                Group {
                    if reduceMotion {
                        StitchColors.surface
                    } else {
                        StitchColors.surface.opacity(0.92)
                    }
                }
            )
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(StitchColors.outline, lineWidth: 1)
            )
    }
}

struct SkeletonCardView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pulsing = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                RoundedRectangle(cornerRadius: 6)
                    .fill(StitchColors.surfaceElevated)
                    .frame(width: 170, height: 18)
                Spacer()
                RoundedRectangle(cornerRadius: 6)
                    .fill(StitchColors.surfaceElevated)
                    .frame(width: 68, height: 18)
            }
            RoundedRectangle(cornerRadius: 6)
                .fill(StitchColors.surfaceElevated)
                .frame(height: 14)
            RoundedRectangle(cornerRadius: 6)
                .fill(StitchColors.surfaceElevated)
                .frame(width: 140, height: 14)
            RoundedRectangle(cornerRadius: 10)
                .fill(StitchColors.surfaceElevated)
                .frame(width: 110, height: 34)
        }
        .frame(height: 120)
        .stitchGlassCard()
        .opacity(reduceMotion ? 0.85 : (pulsing ? 0.55 : 0.95))
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) {
                pulsing = true
            }
        }
        .accessibilityHidden(true)
    }
}

extension View {
    func stitchGlassCard() -> some View {
        modifier(LiquidGlassCardModifier())
    }
}
