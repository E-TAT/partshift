import Foundation
import CoreLocation

final class LocationManager: NSObject, ObservableObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()

    // Defaults to Koramangala Bengaluru coordinates for Simulator testing
    @Published var lat: Double = 12.9352
    @Published var lng: Double = 77.6245
    @Published var isSimulated: Bool = false

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.requestWhenInUseAuthorization()
        manager.startUpdatingLocation()
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last else { return }
        DispatchQueue.main.async {
            self.lat = loc.coordinate.latitude
            self.lng = loc.coordinate.longitude
            if #available(iOS 15.0, *) {
                self.isSimulated = loc.sourceInformation?.isSimulatedBySoftware ?? false
            }
        }
    }
}
