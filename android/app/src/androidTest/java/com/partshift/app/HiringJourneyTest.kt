package com.partshift.app

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.net.URL
import java.time.LocalDate

// Run only on a disposable emulator with a loopback QA server and synthetic identities.
class HiringJourneyTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()

    private fun waitFor(m: SemanticsMatcher): SemanticsNodeInteraction {
        try {
            ui.waitUntil(25000) { ui.onAllNodes(m).fetchSemanticsNodes().isNotEmpty() }
        } catch (e: Throwable) {
            throw AssertionError("Missing $m " + ui.onRoot().printToString(5), e)
        }
        return ui.onAllNodes(m).onFirst()
    }

    private fun tap(label: String) = waitFor(hasText(label) and hasClickAction()).performClick()
    private fun logout() = waitFor(hasContentDescription("Sign out")).performClick()
    private fun login(business: Boolean) {
        val phone = if (business) "919888800001" else "919777700001"
        tap(if (business) "Business Manager" else "Worker Mode")
        waitFor(hasContentDescription("Mobile number input")).performTextReplacement("+$phone")
        tap("Send Verification OTP")
        val field = waitFor(hasContentDescription("6-digit OTP input"))
        val code = URL("http://10.0.2.2:4328/$phone").readText()
        check(code.length == 6)
        field.performTextReplacement(code)
        tap("Verify OTP & Continue")
        waitFor(hasContentDescription("Sign out"))
    }

    @Test fun hiringJourney() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("hiringQA") == "true")
        login(true)
        tap("Post Shift")
        waitFor(hasText("Venue"))
        val title = "Mobile college event"
        fun fill(label: String, value: String) {
            waitFor(hasSetTextAction() and hasText(label)).performScrollTo().performTextReplacement(value)
        }
        fill("Shift Title", title)
        fill("Role Name (e.g. Event Crew)", "Event staff")
        fill("Duties & Description", "Assist with registration and seating guests")
        fill("Date (YYYY-MM-DD)", LocalDate.now().plusDays(3).toString())
        fill("Headcount", "1")
        waitFor(hasContentDescription("Instant Book")).assertIsOff()
        val review = waitFor(hasText("Review & Publish Shift") and hasClickAction())
        ui.waitUntil(15000) { !review.fetchSemanticsNode().config.contains(androidx.compose.ui.semantics.SemanticsProperties.Disabled) }
        review.performScrollTo().performClick()
        tap("Confirm & Publish")
        waitFor(hasText("Published!", substring = true))
        logout()
        login(false)
        waitFor(hasText(title))
        tap("Apply")
        waitFor(hasText("APPLIED", substring = true))
        logout()
        login(true)
        waitFor(hasText("Aarav Sharma · APPLIED"))
        tap("Accept")
        waitFor(hasText("Aarav Sharma · CONFIRMED"))
        logout()
        login(false)
        tap("Applications")
        waitFor(hasText(title))
        waitFor(hasText("Status: CONFIRMED"))
    }
}
