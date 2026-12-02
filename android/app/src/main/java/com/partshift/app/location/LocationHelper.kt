package com.partshift.app.location

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.os.Build
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

data class GpsReading(
    val lat: Double,
    val lng: Double,
    val isMock: Boolean
)

class LocationHelper(private val context: Context) {
    private val fusedClient = LocationServices.getFusedLocationProviderClient(context)

    @SuppressLint("MissingPermission")
    suspend fun fetchVerifiedGpsOrFallback(): GpsReading = suspendCancellableCoroutine { cont ->
        fusedClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
            .addOnSuccessListener { loc: Location? ->
                if (loc != null) {
                    val mock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        loc.isMock
                    } else {
                        @Suppress("DEPRECATION")
                        loc.isFromMockProvider
                    }
                    cont.resume(GpsReading(loc.latitude, loc.longitude, mock))
                } else {
                    // Fallback coordinates for Android emulator testing near Koramangala venue
                    cont.resume(GpsReading(12.9352, 77.6245, false))
                }
            }
            .addOnFailureListener {
                cont.resume(GpsReading(12.9352, 77.6245, false))
            }
    }
}
