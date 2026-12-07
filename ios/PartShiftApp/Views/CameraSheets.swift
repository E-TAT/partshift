import SwiftUI
import AVFoundation
import CoreImage.CIFilterBuiltins
import Vision

struct QRCodeView: View {
    let payload: String
    private let context = CIContext()
    private let filter = CIFilter.qrCodeGenerator()

    var body: some View {
        if let image = generateQRCode(from: payload) {
            Image(uiImage: image)
                .interpolation(.none)
                .resizable()
                .scaledToFit()
                .frame(width: 176, height: 176)
                .padding(14)
                .background(Color.white)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .accessibilityLabel("Manager check-in QR code")
        }
    }

    private func generateQRCode(from string: String) -> UIImage? {
        filter.message = Data(string.utf8)
        filter.correctionLevel = "M"
        guard let outputImage = filter.outputImage else { return nil }
        let scaled = outputImage.transformed(by: CGAffineTransform(scaleX: 8, y: 8))
        guard let cgImg = context.createCGImage(scaled, from: scaled.extent) else { return nil }
        return UIImage(cgImage: cgImg)
    }
}

struct QRScannerSheet: UIViewControllerRepresentable {
    let onDetected: (String) -> Void

    func makeUIViewController(context: Context) -> QRScannerController {
        let vc = QRScannerController()
        vc.onDetected = onDetected
        return vc
    }

    func updateUIViewController(_ uiViewController: QRScannerController, context: Context) {}
}

final class QRScannerController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var onDetected: ((String) -> Void)?
    private var session: AVCaptureSession?
    private var didEmit = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let captureSession = AVCaptureSession()
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              captureSession.canAddInput(input) else { return }

        captureSession.addInput(input)
        let output = AVCaptureMetadataOutput()
        if captureSession.canAddOutput(output) {
            captureSession.addOutput(output)
            output.setMetadataObjectsDelegate(self, queue: .main)
            output.metadataObjectTypes = [.qr]
        }

        let preview = AVCaptureVideoPreviewLayer(session: captureSession)
        preview.frame = view.bounds
        preview.videoGravity = .resizeAspectFill
        view.layer.addSublayer(preview)
        self.session = captureSession
        DispatchQueue.global(qos: .userInitiated).async {
            captureSession.startRunning()
        }
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput metadataObjects: [AVMetadataObject], from connection: AVCaptureConnection) {
        guard !didEmit,
              let obj = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
              let val = obj.stringValue else { return }
        didEmit = true
        session?.stopRunning()
        onDetected?(val)
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        session?.stopRunning()
    }
}

struct SelfieLivenessSheet: View {
    let onCapturedBase64: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var faceDetected = false
    @State private var triggerCapture = false

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                Text(faceDetected ? "Face detected — ready for liveness capture" : "Center your face and blink naturally")
                    .font(PartShiftFont.labelLarge)
                    .foregroundStyle(faceDetected ? .green : .secondary)

                SelfieCameraRepresentable(
                    triggerCapture: $triggerCapture,
                    onFaceStatus: { faceDetected = $0 },
                    onCaptured: { data in
                        let b64 = "data:image/jpeg;base64," + data.base64EncodedString()
                        onCapturedBase64(b64)
                        dismiss()
                    }
                )
                .frame(height: 360)
                .clipShape(RoundedRectangle(cornerRadius: 18))

                Button("Capture Live Selfie") {
                    triggerCapture = true
                }
                .font(PartShiftFont.button)
                .buttonStyle(.borderedProminent)
                .disabled(!faceDetected)
            }
            .padding()
            .navigationTitle("Selfie Liveness")
            .toolbar { Button("Cancel") { dismiss() } }
        }
    }
}

struct SelfieCameraRepresentable: UIViewControllerRepresentable {
    @Binding var triggerCapture: Bool
    let onFaceStatus: (Bool) -> Void
    let onCaptured: (Data) -> Void

    func makeUIViewController(context: Context) -> SelfieCameraController {
        let vc = SelfieCameraController()
        vc.onFaceStatus = onFaceStatus
        vc.onCaptured = onCaptured
        return vc
    }

    func updateUIViewController(_ uiViewController: SelfieCameraController, context: Context) {
        if triggerCapture {
            DispatchQueue.main.async { self.triggerCapture = false }
            uiViewController.capturePhoto()
        }
    }
}

final class SelfieCameraController: UIViewController, AVCaptureVideoDataOutputSampleBufferDelegate, AVCapturePhotoCaptureDelegate {
    var onFaceStatus: ((Bool) -> Void)?
    var onCaptured: ((Data) -> Void)?
    private var session: AVCaptureSession?
    private let photoOutput = AVCapturePhotoOutput()

    override func viewDidLoad() {
        super.viewDidLoad()
        let captureSession = AVCaptureSession()
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front),
              let input = try? AVCaptureDeviceInput(device: device),
              captureSession.canAddInput(input) else { return }
        captureSession.addInput(input)
        if captureSession.canAddOutput(photoOutput) { captureSession.addOutput(photoOutput) }

        let videoOutput = AVCaptureVideoDataOutput()
        videoOutput.setSampleBufferDelegate(self, queue: DispatchQueue(label: "partshift.vision.liveness"))
        if captureSession.canAddOutput(videoOutput) { captureSession.addOutput(videoOutput) }

        let preview = AVCaptureVideoPreviewLayer(session: captureSession)
        preview.frame = view.bounds
        preview.videoGravity = .resizeAspectFill
        view.layer.addSublayer(preview)
        self.session = captureSession
        DispatchQueue.global(qos: .userInitiated).async { captureSession.startRunning() }
    }

    func capturePhoto() {
        photoOutput.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        guard let data = photo.fileDataRepresentation() else { return }
        session?.stopRunning()
        DispatchQueue.main.async { self.onCaptured?(data) }
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        let req = VNDetectFaceRectanglesRequest { [weak self] request, _ in
            let hasFace = !(request.results?.isEmpty ?? true)
            DispatchQueue.main.async { self?.onFaceStatus?(hasFace) }
        }
        try? VNImageRequestHandler(cvPixelBuffer: pixelBuffer, options: [:]).perform([req])
    }
}

struct IdFrontCameraSheet: View {
    let docType: String
    let onCapturedBase64: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var triggerCapture = false

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                Text("Align the front of your \(docType) card inside the frame")
                    .font(PartShiftFont.labelLarge)
                    .foregroundStyle(StitchColors.onSurfaceVariant)

                BackDocumentCameraRepresentable(
                    triggerCapture: $triggerCapture,
                    onCaptured: { data in
                        let b64 = "data:image/jpeg;base64," + data.base64EncodedString()
                        onCapturedBase64(b64)
                        dismiss()
                    }
                )
                .frame(height: 320)
                .clipShape(RoundedRectangle(cornerRadius: 18))

                Button("Capture \(docType) Front") {
                    triggerCapture = true
                }
                .font(PartShiftFont.button)
                .buttonStyle(.borderedProminent)
                .frame(minHeight: 44)
            }
            .padding()
            .navigationTitle("ID Front Capture")
            .toolbar { Button("Cancel") { dismiss() } }
        }
    }
}

struct BackDocumentCameraRepresentable: UIViewControllerRepresentable {
    @Binding var triggerCapture: Bool
    let onCaptured: (Data) -> Void

    func makeUIViewController(context: Context) -> BackDocumentCameraController {
        let vc = BackDocumentCameraController()
        vc.onCaptured = onCaptured
        return vc
    }

    func updateUIViewController(_ uiViewController: BackDocumentCameraController, context: Context) {
        if triggerCapture {
            DispatchQueue.main.async { self.triggerCapture = false }
            uiViewController.capturePhoto()
        }
    }
}

final class BackDocumentCameraController: UIViewController, AVCapturePhotoCaptureDelegate {
    var onCaptured: ((Data) -> Void)?
    private var session: AVCaptureSession?
    private let photoOutput = AVCapturePhotoOutput()

    override func viewDidLoad() {
        super.viewDidLoad()
        let captureSession = AVCaptureSession()
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              let input = try? AVCaptureDeviceInput(device: device),
              captureSession.canAddInput(input) else { return }
        captureSession.addInput(input)
        if captureSession.canAddOutput(photoOutput) { captureSession.addOutput(photoOutput) }

        let preview = AVCaptureVideoPreviewLayer(session: captureSession)
        preview.frame = view.bounds
        preview.videoGravity = .resizeAspectFill
        view.layer.addSublayer(preview)
        self.session = captureSession
        DispatchQueue.global(qos: .userInitiated).async { captureSession.startRunning() }
    }

    func capturePhoto() {
        photoOutput.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        guard let rawData = photo.fileDataRepresentation(),
              let uiImg = UIImage(data: rawData),
              let jpegData = uiImg.jpegData(compressionQuality: 0.8) else { return }
        session?.stopRunning()
        DispatchQueue.main.async { self.onCaptured?(jpegData) }
    }
}
