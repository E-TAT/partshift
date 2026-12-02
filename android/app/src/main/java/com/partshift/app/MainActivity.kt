package com.partshift.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import com.partshift.app.data.SessionStore
import com.partshift.app.ui.PartShiftApp
import com.partshift.app.ui.PartShiftTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SessionStore.init(applicationContext)
        setContent {
            PartShiftTheme(darkTheme = true) {
                PartShiftApp()
            }
        }
    }
}
