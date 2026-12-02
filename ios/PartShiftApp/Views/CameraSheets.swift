import SwiftUI
import AVFoundation
import Vision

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
