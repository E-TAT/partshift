import Foundation
import CoreLocation

final class LocationManager: NSObject, ObservableObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()

    @Published var liveLat: Double? = nil
    @Published var liveLng: Double? = nil
    @Published var hasLiveFix: Bool = false
    @Published var isSimulated: Bool = false
    @Published var authorizationStatus: CLAuthorizationStatus = .notDetermined

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        authorizationStatus = manager.authorizationStatus
        if authorizationStatus == .authorizedWhenInUse || authorizationStatus == .authorizedAlways {
            manager.startUpdatingLocation()
        }
    }

    func requestPermissionAndRefresh() {
        if manager.authorizationStatus == .notDetermined {
            manager.requestWhenInUseAuthorization()
        } else if manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways {
            manager.startUpdatingLocation()
            manager.requestLocation()
        }
    }

    var isPermissionDenied: Bool {
        authorizationStatus == .denied || authorizationStatus == .restricted
    }

    var canUseForAttendance: Bool {
        !isPermissionDenied && hasLiveFix && liveLat != nil && liveLng != nil && !isSimulated
    }

    var attendanceBlockedMessage: String {
        if isPermissionDenied || authorizationStatus == .notDetermined {
            return "Location permission is required for 100m geofenced check-in/out. Allow location access in Settings and retry."
        }
        if isSimulated {
            return "Simulated GPS detected. Disable mock location to check in."
        }
        if !hasLiveFix || liveLat == nil || liveLng == nil {
            return "Waiting for a live GPS fix. Ensure Location Services are enabled and retry."
        }
        return ""
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        DispatchQueue.main.async {
            self.authorizationStatus = manager.authorizationStatus
            if manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .authorizedAlways {
                manager.startUpdatingLocation()
            } else {
                self.hasLiveFix = false
                self.liveLat = nil
                self.liveLng = nil
            }
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last else { return }
        DispatchQueue.main.async {
            self.liveLat = loc.coordinate.latitude
            self.liveLng = loc.coordinate.longitude
            self.hasLiveFix = true
            if #available(iOS 15.0, *) {
                self.isSimulated = loc.sourceInformation?.isSimulatedBySoftware ?? false
            }
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        DispatchQueue.main.async {
            self.hasLiveFix = false
        }
    }
}
