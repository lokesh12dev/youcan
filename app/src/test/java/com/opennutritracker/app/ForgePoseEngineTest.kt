package com.opennutritracker.app

import com.opennutritracker.app.forge.pose.ForgeLandmarkIds
import com.opennutritracker.app.forge.pose.ForgePoseMath
import com.opennutritracker.app.forge.pose.ForgePoseTracker
import com.opennutritracker.app.forge.pose.PoseLandmarkPoint
import com.opennutritracker.app.forge.pose.SupportedPoseExercise
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

class ForgePoseEngineTest {

    /**
     * Generates a synthetic 3-point landmark frame where interior angle at [bId] equals [angleDeg].
     */
    private fun makeAngleFrame(
        aId: Int,
        bId: Int,
        cId: Int,
        angleDeg: Float,
        confidence: Float = 0.92f
    ): Map<Int, PoseLandmarkPoint> {
        val rad = angleDeg.toDouble() * PI / 180.0
        val vertex = PoseLandmarkPoint(bId, 0.5f, 0.5f, confidence)
        val pointA = PoseLandmarkPoint(aId, 0.5f + 0.3f, 0.5f, confidence)
        val pointC = PoseLandmarkPoint(
            cId,
            0.5f + (0.3 * cos(rad)).toFloat(),
            0.5f + (0.3 * sin(rad)).toFloat(),
            confidence
        )
        return mapOf(aId to pointA, bId to vertex, cId to pointC)
    }

    @Test
    fun `angleDegrees computes right angle and straight line accurately`() {
        val a = PoseLandmarkPoint(1, 1f, 0f, 1f)
        val b = PoseLandmarkPoint(2, 0f, 0f, 1f)
        val cRight = PoseLandmarkPoint(3, 0f, 1f, 1f)
        val cStraight = PoseLandmarkPoint(3, -1f, 0f, 1f)

        assertEquals(90f, ForgePoseMath.angleDegrees(a, b, cRight), 0.1f)
        assertEquals(180f, ForgePoseMath.angleDegrees(a, b, cStraight), 0.1f)
    }

    @Test
    fun `bodyweight squat counts valid full-depth reps and records tempo`() {
        val tracker = ForgePoseTracker(SupportedPoseExercise.BODYWEIGHT_SQUAT)
        val angles = listOf(172f, 132f, 88f, 122f, 170f, 130f, 90f, 125f, 168f)
        var t = 1000L
        var last = tracker.processFrame(
            makeAngleFrame(ForgeLandmarkIds.LEFT_HIP, ForgeLandmarkIds.LEFT_KNEE, ForgeLandmarkIds.LEFT_ANKLE, angles.first()),
            t
        )
        for (angle in angles.drop(1)) {
            t += 900L
            last = tracker.processFrame(
                makeAngleFrame(ForgeLandmarkIds.LEFT_HIP, ForgeLandmarkIds.LEFT_KNEE, ForgeLandmarkIds.LEFT_ANKLE, angle),
                t
            )
        }
        assertEquals(2, last.validRepCount)
        assertEquals(0, last.shallowAttemptCount)
        assertTrue(last.bodyVisible)
        assertFalse(last.lowConfidenceFallback)

        val summary = tracker.buildSessionSummary()
        assertEquals(2, summary.totalReps)
        assertEquals("CAMERA_MLKIT", summary.source)
        assertTrue(summary.avgFormScore >= 90)
        assertTrue(summary.avgEccentricMs >= 600L)
    }

    @Test
    fun `shallow squat rejects partial ROM without incrementing valid rep count`() {
        val tracker = ForgePoseTracker(SupportedPoseExercise.BODYWEIGHT_SQUAT)
        val shallowSequence = listOf(170f, 130f, 118f, 165f)
        var t = 1000L
        var last = tracker.processFrame(
            makeAngleFrame(ForgeLandmarkIds.LEFT_HIP, ForgeLandmarkIds.LEFT_KNEE, ForgeLandmarkIds.LEFT_ANKLE, shallowSequence.first()),
            t
        )
        for (angle in shallowSequence.drop(1)) {
            t += 700L
            last = tracker.processFrame(
                makeAngleFrame(ForgeLandmarkIds.LEFT_HIP, ForgeLandmarkIds.LEFT_KNEE, ForgeLandmarkIds.LEFT_ANKLE, angle),
                t
            )
        }
        assertEquals(0, last.validRepCount)
        assertEquals(1, last.shallowAttemptCount)
        assertTrue(last.faultFlags.any { it.contains("Shallow", ignoreCase = true) })

        val summary = tracker.buildSessionSummary()
        assertEquals(0, summary.totalReps)
        assertEquals(0, summary.avgFormScore)
    }

    @Test
    fun `low confidence frames activate fallback and never fabricate reps`() {
        val tracker = ForgePoseTracker(SupportedPoseExercise.BODYWEIGHT_SQUAT)
        val angles = listOf(172f, 130f, 85f, 125f, 172f)
        var t = 1000L
        var last = tracker.processFrame(
            makeAngleFrame(ForgeLandmarkIds.LEFT_HIP, ForgeLandmarkIds.LEFT_KNEE, ForgeLandmarkIds.LEFT_ANKLE, angles.first(), confidence = 0.20f),
            t
        )
        for (angle in angles.drop(1)) {
            t += 800L
            last = tracker.processFrame(
                makeAngleFrame(ForgeLandmarkIds.LEFT_HIP, ForgeLandmarkIds.LEFT_KNEE, ForgeLandmarkIds.LEFT_ANKLE, angle, confidence = 0.20f),
                t
            )
        }
        assertEquals(0, last.validRepCount)
        assertTrue(last.lowConfidenceFallback)
        assertFalse(last.bodyVisible)
        assertEquals(0, tracker.buildSessionSummary().avgFormScore)
    }

    @Test
    fun `all remaining 4 validated exercises count clean reps deterministically`() {
        // 1. Push-Up (elbow angle: 165 -> 130 -> 85 -> 120 -> 165)
        val pushUp = ForgePoseTracker(SupportedPoseExercise.PUSH_UP)
        listOf(165f, 130f, 85f, 120f, 165f).forEachIndexed { idx, deg ->
            pushUp.processFrame(
                makeAngleFrame(ForgeLandmarkIds.LEFT_SHOULDER, ForgeLandmarkIds.LEFT_ELBOW, ForgeLandmarkIds.LEFT_WRIST, deg),
                1000L + idx * 800L
            )
        }
        assertEquals(1, pushUp.buildSessionSummary().totalReps)

        // 2. Dumbbell Biceps Curl (elbow angle: 160 -> 120 -> 50 -> 95 -> 160)
        val curl = ForgePoseTracker(SupportedPoseExercise.DUMBBELL_BICEPS_CURL)
        listOf(160f, 120f, 50f, 95f, 160f).forEachIndexed { idx, deg ->
            curl.processFrame(
                makeAngleFrame(ForgeLandmarkIds.RIGHT_SHOULDER, ForgeLandmarkIds.RIGHT_ELBOW, ForgeLandmarkIds.RIGHT_WRIST, deg),
                1000L + idx * 800L
            )
        }
        assertEquals(1, curl.buildSessionSummary().totalReps)

        // 3. Shoulder Press (elbow angle starts low <= 92 -> presses >= 154 -> returns <= 92)
        val press = ForgePoseTracker(SupportedPoseExercise.SHOULDER_PRESS)
        listOf(82f, 118f, 162f, 122f, 80f).forEachIndexed { idx, deg ->
            press.processFrame(
                makeAngleFrame(ForgeLandmarkIds.LEFT_SHOULDER, ForgeLandmarkIds.LEFT_ELBOW, ForgeLandmarkIds.LEFT_WRIST, deg),
                1000L + idx * 800L
            )
        }
        assertEquals(1, press.buildSessionSummary().totalReps)

        // 4. Lunges (knee flexion: 168 -> 130 -> 90 -> 125 -> 165)
        val lunges = ForgePoseTracker(SupportedPoseExercise.LUNGES)
        listOf(168f, 130f, 90f, 125f, 165f).forEachIndexed { idx, deg ->
            lunges.processFrame(
                makeAngleFrame(ForgeLandmarkIds.RIGHT_HIP, ForgeLandmarkIds.RIGHT_KNEE, ForgeLandmarkIds.RIGHT_ANKLE, deg),
                1000L + idx * 800L
            )
        }
        assertEquals(1, lunges.buildSessionSummary().totalReps)
    }
}
