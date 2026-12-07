package com.partshift.app.location

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.os.Build
import androidx.core.content.ContextCompat
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

sealed class LocationResult {
    data class Success(val lat: Double, val lng: Double, val isMock: Boolean) : LocationResult()
    data object PermissionDenied : LocationResult()
    data class Unavailable(val reason: String = "Unable to acquire a live GPS fix.") : LocationResult()
}

data class FeedCoordinates(
    val lat: Double,
    val lng: Double,
    val usingCityFallback: Boolean,
    val statusNote: String? = null,
)

object LocationPolicy {
    fun hasLocationPermission(context: Context): Boolean {
        val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    fun resolveFeedCoordinates(
        result: LocationResult,
        cityLat: Double,
        cityLng: Double,
        cityName: String,
    ): FeedCoordinates = when (result) {
        is LocationResult.Success -> FeedCoordinates(
            lat = result.lat,
            lng = result.lng,
            usingCityFallback = false,
            statusNote = null,
        )
        is LocationResult.PermissionDenied -> FeedCoordinates(
            lat = cityLat,
            lng = cityLng,
            usingCityFallback = true,
            statusNote = "Location permission denied — showing shifts near $cityName. Enable GPS for distance sorting and on-site check-in.",
        )
        is LocationResult.Unavailable -> FeedCoordinates(
            lat = cityLat,
            lng = cityLng,
            usingCityFallback = true,
            statusNote = "Live GPS unavailable — browsing shifts near $cityName.",
        )
    }

    fun canUseForAttendance(result: LocationResult): Boolean =
        result is LocationResult.Success && !result.isMock

    fun attendanceBlockedMessage(result: LocationResult): String = when (result) {
        is LocationResult.PermissionDenied ->
            "Location permission is required for 100m geofenced check-in/out. Grant location access in Settings and retry."
        is LocationResult.Unavailable ->
            "${result.reason} Move to an open area or enable High Accuracy GPS before checking in."
        is LocationResult.Success ->
            if (result.isMock) "Mock GPS location detected. Disable mock location apps to check in."
            else ""
    }
}

class LocationHelper(private val context: Context) {
    private val fusedClient = LocationServices.getFusedLocationProviderClient(context)

    fun hasPermission(): Boolean = LocationPolicy.hasLocationPermission(context)

    @SuppressLint("MissingPermission")
    suspend fun fetchCurrentLocation(): LocationResult {
        if (!hasPermission()) {
            return LocationResult.PermissionDenied
        }
        return suspendCancellableCoroutine { cont ->
            fusedClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
                .addOnSuccessListener { loc: Location? ->
                    if (!cont.isActive) return@addOnSuccessListener
                    if (loc != null) {
                        val mock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                            loc.isMock
                        } else {
                            @Suppress("DEPRECATION")
                            loc.isFromMockProvider
                        }
                        cont.resume(LocationResult.Success(loc.latitude, loc.longitude, mock))
                    } else {
                        cont.resume(LocationResult.Unavailable("GPS returned no fix yet. Ensure device location is turned on."))
                    }
                }
                .addOnFailureListener { err ->
                    if (!cont.isActive) return@addOnFailureListener
                    cont.resume(LocationResult.Unavailable(err.message ?: "GPS provider error."))
                }
        }
    }
}
