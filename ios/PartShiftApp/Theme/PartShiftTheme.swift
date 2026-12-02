import SwiftUI
import CoreText
import UIKit

enum PartShiftFontWeight: String {
    case regular = "PlusJakartaSans-Regular"      // 400: Body text and descriptions
    case medium = "PlusJakartaSans-Medium"        // 500: Navigation and secondary labels
    case semiBold = "PlusJakartaSans-SemiBold"    // 600: Buttons, job titles and component headings
    case bold = "PlusJakartaSans-Bold"            // 700: Page headings, section headings and financial values
    case extraBold = "PlusJakartaSans-ExtraBold"  // 800: Marketing headlines and major brand statements
}

enum PartShiftFont {
    static func custom(_ weight: PartShiftFontWeight, size: CGFloat, relativeTo style: Font.TextStyle = .body) -> Font {
        Font.custom(weight.rawValue, size: size, relativeTo: style)
    }

    static func uiFont(_ weight: PartShiftFontWeight, size: CGFloat) -> UIFont {
        UIFont(name: weight.rawValue, size: size) ?? .systemFont(ofSize: size)
    }

    // ExtraBold 800: Marketing headlines & major brand statements
    static let displayLarge = custom(.extraBold, size: 36, relativeTo: .largeTitle)
    static let displayMobile = custom(.extraBold, size: 32, relativeTo: .largeTitle)
    static let marketingHeadline = custom(.extraBold, size: 26, relativeTo: .title)
    static let brandStatement = custom(.extraBold, size: 19, relativeTo: .title3)

    // Bold 700: Page headings, section headings & financial values
    static let pageHeading = custom(.bold, size: 24, relativeTo: .title2)
    static let sectionHeading = custom(.bold, size: 19, relativeTo: .title3)
    static let financialLarge = custom(.bold, size: 22, relativeTo: .title2)
    static let financialMedium = custom(.bold, size: 15, relativeTo: .subheadline)
    static let financialSmall = custom(.bold, size: 13, relativeTo: .footnote)

    // SemiBold 600: Buttons, job titles & component headings
    static let titleMedium = custom(.semiBold, size: 16, relativeTo: .headline)
    static let button = custom(.semiBold, size: 15, relativeTo: .body)
    static let buttonSmall = custom(.semiBold, size: 13, relativeTo: .footnote)

    // Medium 500: Navigation & secondary labels
    static let labelLarge = custom(.medium, size: 14, relativeTo: .subheadline)
    static let labelSmall = custom(.medium, size: 12, relativeTo: .caption)

    // Regular 400: Body text & descriptions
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
