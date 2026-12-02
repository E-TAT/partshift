package com.partshift.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import com.partshift.app.data.SessionStore
import com.partshift.app.ui.PartShiftApp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SessionStore.init(applicationContext)
        setContent {
            MaterialTheme {
                PartShiftApp()
            }
        }
    }
}
