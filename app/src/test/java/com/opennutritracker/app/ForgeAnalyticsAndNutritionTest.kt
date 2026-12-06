package com.opennutritracker.app

import com.opennutritracker.app.data.local.UserProfileEntity
import com.opennutritracker.app.domain.calc.BMICalc
import com.opennutritracker.app.domain.calc.CalorieGoalCalc
import com.opennutritracker.app.domain.calc.TDEECalc
import com.opennutritracker.app.domain.model.BmiStatus
import com.opennutritracker.app.domain.model.Gender
import com.opennutritracker.app.domain.model.PalCategory
import com.opennutritracker.app.domain.model.WeightGoal
import com.opennutritracker.app.forge.data.ForgeClerkBridge
import com.opennutritracker.app.forge.data.ForgeMediaHelper
import com.opennutritracker.app.forge.model.ForgeOnboardingGoal
import com.opennutritracker.app.forge.model.ForgeOnboardingProfile
import com.opennutritracker.app.forge.model.ForgeWorkoutAnalytics
import com.opennutritracker.app.forge.model.WorkoutCategory
import com.opennutritracker.app.forge.model.WorkoutExerciseLog
import com.opennutritracker.app.forge.model.WorkoutSessionRecord
import com.opennutritracker.app.forge.model.WorkoutSetLog
import com.opennutritracker.app.forge.model.WorkoutStatus
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.DayOfWeek
import java.time.LocalDate

class ForgeAnalyticsAndNutritionTest {

    @Test
    fun `iso Monday week start always lands on Monday`() {
        val wednesday = LocalDate.of(2026, 12, 2)
        val sunday = LocalDate.of(2026, 12, 6)
        assertEquals(DayOfWeek.MONDAY, ForgeWorkoutAnalytics.startOfWeekMonday(wednesday).dayOfWeek)
        assertEquals(DayOfWeek.MONDAY, ForgeWorkoutAnalytics.startOfWeekMonday(sunday).dayOfWeek)
        assertEquals(LocalDate.of(2026, 11, 30), ForgeWorkoutAnalytics.startOfWeekMonday(sunday))
    }

    @Test
    fun `epley 1RM returns exact weight for single rep and scales multi-rep`() {
        assertEquals(100.0, ForgeWorkoutAnalytics.epley1Rm(100.0, 1), 0.001)
        assertEquals(120.0, ForgeWorkoutAnalytics.epley1Rm(100.0, 6), 0.001)
        assertEquals(0.0, ForgeWorkoutAnalytics.epley1Rm(0.0, 5), 0.001)
    }

    @Test
    fun `met calorie estimation returns 0 for REST and scales for training`() {
        assertEquals(0, ForgeWorkoutAnalytics.estimateCaloriesBurned(WorkoutCategory.REST, 3600, 75.0))
        assertEquals(0, ForgeWorkoutAnalytics.estimateCaloriesBurned(WorkoutCategory.PUSH, 0, 75.0))
        // 5.0 MET * 75 kg * 1 hr = 375 kcal
        assertEquals(375, ForgeWorkoutAnalytics.estimateCaloriesBurned(WorkoutCategory.PUSH, 3600, 75.0))
    }

    @Test
    fun `barbell plate loader splits symmetric per-side plates`() {
        val (total, plates) = ForgeWorkoutAnalytics.computeBarbellPlates(100.0, barKg = 20.0)
        assertEquals(100.0, total, 0.001)
        assertEquals(listOf(25.0, 15.0), plates)

        val (emptyTotal, emptyPlates) = ForgeWorkoutAnalytics.computeBarbellPlates(15.0, barKg = 20.0)
        assertEquals(20.0, emptyTotal, 0.001)
        assertTrue(emptyPlates.isEmpty())
    }

    @Test
    fun `progressive overload hint skips warmup sets and advises reps or load`() {
        val history = listOf(
            WorkoutSessionRecord(
                id = "s1",
                clientId = "s1",
                title = "Push",
                category = WorkoutCategory.PUSH.name,
                status = WorkoutStatus.COMPLETED.name,
                performedDate = "2026-12-01",
                exercises = listOf(
                    WorkoutExerciseLog(
                        id = "e1",
                        exerciseName = "Bench Press",
                        sets = listOf(
                            WorkoutSetLog("st1", 1, 15, 20.0, isWarmup = true, completed = true),
                            WorkoutSetLog("st2", 2, 12, 60.0, isWarmup = false, completed = true)
                        )
                    )
                )
            )
        )
        val hint = ForgeWorkoutAnalytics.progressiveOverloadHint("Bench Press", history)
        assertEquals("Last: 60 kg x 12 · Try +2.5 kg", hint)
        assertNull(ForgeWorkoutAnalytics.progressiveOverloadHint("Back Squat", history))
    }

    @Test
    fun `bmi and calorie goal calculations stay accurate`() {
        val bmi = BMICalc.getBmi(72.0, 180.0)
        assertEquals(22.222, bmi, 0.01)
        assertEquals(BmiStatus.NORMAL_WEIGHT, BMICalc.getStatus(bmi))

        val profile = UserProfileEntity(
            id = "u1",
            name = "Test",
            birthdayEpochDay = LocalDate.now().minusYears(28).toEpochDay(),
            heightCm = 178.0,
            weightKg = 75.0,
            gender = Gender.MALE,
            pal = PalCategory.ACTIVE,
            goal = WeightGoal.MAINTAIN_WEIGHT
        )
        val tdee = TDEECalc.getTdeeKcal(profile)
        assertTrue(tdee > 2200.0 && tdee < 3500.0)
        val breakdown = CalorieGoalCalc.computeBreakdown(
            user = profile,
            activityBurnedKcal = 300.0,
            userOffsetKcal = 0.0,
            carbsPct = 0.5,
            fatPct = 0.25,
            proteinPct = 0.25
        )
        assertEquals(tdee + 300.0, breakdown.totalGoalKcal, 0.01)
    }

    @Test
    fun `cloudinary media helper builds f_auto q_auto urls and rejects traversal`() {
        val imgUrl = ForgeMediaHelper.buildImageUrl(
            publicIdOrUrl = "forge/exercises/squat",
            widthPx = 640,
            cloudName = "c-afa9046b1abc4a383e94d0fe0c500b"
        )
        assertEquals(
            "https://res.cloudinary.com/c-afa9046b1abc4a383e94d0fe0c500b/image/upload/f_auto,q_auto,w_640/forge/exercises/squat",
            imgUrl
        )

        val posterUrl = ForgeMediaHelper.buildVideoPosterUrl(
            publicId = "/forge/exercises/deadlift.mp4",
            widthPx = 720,
            cloudName = "c-afa9046b1abc4a383e94d0fe0c500b"
        )
        assertEquals(
            "https://res.cloudinary.com/c-afa9046b1abc4a383e94d0fe0c500b/video/upload/so_0,f_auto,q_auto,w_720/forge/exercises/deadlift.jpg",
            posterUrl
        )

        assertNull(ForgeMediaHelper.buildImageUrl("../secret", 640, "demo"))
        assertNull(ForgeMediaHelper.buildImageUrl("http://insecure.example/a.png", 640, "demo"))
        assertEquals(R.drawable.forge_avt_04, ForgeMediaHelper.avatarDrawableRes("avt_08_04"))
        assertEquals(R.drawable.forge_avt_01, ForgeMediaHelper.avatarDrawableRes("unknown"))
    }

    @Test
    fun `clerk bridge stays disabled by default and onboarding profile roundtrips json`() {
        assertFalse(ForgeClerkBridge.isConfiguredAndEnabled(enabled = false, publishableKey = "pk_test_1234567890123456"))
        assertFalse(ForgeClerkBridge.isConfiguredAndEnabled(enabled = true, publishableKey = ""))
        assertFalse(ForgeClerkBridge.isConfiguredAndEnabled(enabled = true, publishableKey = "sk_test_never_allow_secret"))
        assertTrue(ForgeClerkBridge.isConfiguredAndEnabled(enabled = true, publishableKey = "pk_test_valid_key_12345"))
        assertTrue(ForgeClerkBridge.statusSummary(enabled = false, publishableKey = "").contains("NOT CONNECTED"))

        val profile = ForgeOnboardingProfile(
            goal = ForgeOnboardingGoal.STRENGTH.apiValue,
            daysPerWeek = 5,
            artworkAvatarId = "avt_08_06",
            completed = true
        )
        val encoded = Json.encodeToString(profile)
        val decoded = Json.decodeFromString<ForgeOnboardingProfile>(encoded)
        assertEquals(profile, decoded)
    }
}
