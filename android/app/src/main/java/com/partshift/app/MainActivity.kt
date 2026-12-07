package com.partshift.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.partshift.app.data.SessionStore
import com.partshift.app.data.ThemeMode
import com.partshift.app.data.ThemePreferenceStore
import com.partshift.app.ui.PartShiftApp
import com.partshift.app.ui.PartShiftTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SessionStore.init(applicationContext)
        val themeStore = ThemePreferenceStore.create(applicationContext)
        setContent {
            var themeMode by remember { mutableStateOf(themeStore.load()) }
            PartShiftTheme(themeMode = themeMode) {
                PartShiftApp(
                    themeMode = themeMode,
                    onThemeChange = { next: ThemeMode ->
                        themeMode = next
                        themeStore.save(next)
                    },
                )
            }
        }
    }
}
