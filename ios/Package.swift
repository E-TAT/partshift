// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "PartShift",
    platforms: [
        .iOS(.v17)
    ],
    products: [
        .executable(name: "PartShiftApp", targets: ["PartShiftApp"])
    ],
    targets: [
        .executableTarget(
            name: "PartShiftApp",
            path: "PartShiftApp",
            exclude: ["Info.plist"],
            resources: [.process("Resources")]
        )
    ]
)
