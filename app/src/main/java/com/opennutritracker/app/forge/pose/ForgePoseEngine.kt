package com.opennutritracker.app.forge.pose

import kotlin.math.PI
import kotlin.math.acos
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Pure-Kotlin biomechanical landmark indices matching ML Kit PoseLandmark constants
 * so the pose engine runs deterministically in both Android runtime and JVM unit tests.
 */
object ForgeLandmarkIds {
    const val LEFT_SHOULDER = 11
    const val RIGHT_SHOULDER = 12
    const val LEFT_ELBOW = 13
    const val RIGHT_ELBOW = 14
    const val LEFT_WRIST = 15
    const val RIGHT_WRIST = 16
    const val LEFT_HIP = 23
    const val RIGHT_HIP = 24
    const val LEFT_KNEE = 25
    const val RIGHT_KNEE = 26
    const val LEFT_ANKLE = 27
    const val RIGHT_ANKLE = 28

    val SKELETON_BONES: List<Pair<Int, Int>> = listOf(
        LEFT_SHOULDER to RIGHT_SHOULDER,
        LEFT_SHOULDER to LEFT_ELBOW,
        LEFT_ELBOW to LEFT_WRIST,
        RIGHT_SHOULDER to RIGHT_ELBOW,
        RIGHT_ELBOW to RIGHT_WRIST,
        LEFT_SHOULDER to LEFT_HIP,
        RIGHT_SHOULDER to RIGHT_HIP,
        LEFT_HIP to RIGHT_HIP,
        LEFT_HIP to LEFT_KNEE,
        LEFT_KNEE to LEFT_ANKLE,
        RIGHT_HIP to RIGHT_KNEE,
        RIGHT_KNEE to RIGHT_ANKLE
    )
}

enum class SupportedPoseExercise(
    val displayName: String,
    val cameraSetupCue: String,
    val primaryJointLabel: String,
    val safetyNote: String
) {
    BODYWEIGHT_SQUAT(
        displayName = "Bodyweight Squat",
        cameraSetupCue = "Place phone 2–2.5 m away at hip height, 45° side-profile so shoulders, hips, knees, and ankles stay in frame.",
        primaryJointLabel = "Knee Flexion",
        safetyNote = "Keep heels planted and knees tracking over toes. Stop immediately if you feel sharp knee or lower-back pain."
    ),
    PUSH_UP(
        displayName = "Push-Up",
        cameraSetupCue = "Place phone low on the floor in full side-profile showing shoulders, elbows, wrists, hips, and ankles.",
        primaryJointLabel = "Elbow Flexion",
        safetyNote = "Maintain a braced torso without sagging hips. Stop immediately on sharp wrist or anterior shoulder pain."
    ),
    DUMBBELL_BICEPS_CURL(
        displayName = "Dumbbell Biceps Curl",
        cameraSetupCue = "Stand 1.8–2 m away in 45° side-view with shoulders, elbows, wrists, and hips clearly visible.",
        primaryJointLabel = "Elbow Flexion",
        safetyNote = "Keep elbows pinned near your torso without swinging your lower back."
    ),
    SHOULDER_PRESS(
        displayName = "Shoulder Press",
        cameraSetupCue = "Stand or sit 2 m away facing front or 30° angle with full overhead reach visible in frame.",
        primaryJointLabel = "Overhead Elbow Extension",
        safetyNote = "Brace your core and avoid excessive lower-back arch. Stop if you feel shoulder impingement pain."
    ),
    LUNGES(
        displayName = "Lunges",
        cameraSetupCue = "Place phone 2.5 m away in clean side-profile showing torso, hips, both knees, and feet.",
        primaryJointLabel = "Front Knee Flexion",
        safetyNote = "Control knee descent gently above the floor. Stop immediately if you feel sharp patellar pain."
    )
}

enum class PoseMovementPhase(val label: String) {
    SETUP("Position Body"),
    READY("Ready"),
    ECCENTRIC("Lowering"),
    BOTTOM("Full Depth / Peak"),
    CONCENTRIC("Returning")
}

data class PoseLandmarkPoint(
    val type: Int,
    val x: Float,
    val y: Float,
    val inFrameLikelihood: Float
)

data class PoseFrameAnalysis(
    val exercise: SupportedPoseExercise,
    val phase: PoseMovementPhase,
    val bodyVisible: Boolean,
    val lowConfidenceFallback: Boolean,
    val averageConfidence: Float,
    val primaryAngleDeg: Float?,
    val validRepCount: Int,
    val shallowAttemptCount: Int,
    val lastEccentricMs: Long?,
    val lastConcentricMs: Long?,
    val liveCue: String,
    val faultFlags: List<String>
)

data class PoseSessionSummary(
    val exerciseName: String,
    val source: String,
    val totalReps: Int,
    val shallowAttempts: Int,
    val avgFormScore: Int,
    val avgConfidence: Float,
    val avgEccentricMs: Long,
    val avgConcentricMs: Long,
    val faults: List<String>
)

object ForgePoseMath {
    /**
     * Computes interior angle (0..180 degrees) at vertex [b] formed by segments b->a and b->c.
     */
    fun angleDegrees(a: PoseLandmarkPoint, b: PoseLandmarkPoint, c: PoseLandmarkPoint): Float {
        val bax = (a.x - b.x).toDouble()
        val bay = (a.y - b.y).toDouble()
        val bcx = (c.x - b.x).toDouble()
        val bcy = (c.y - b.y).toDouble()
        val magA = sqrt(bax * bax + bay * bay)
        val magC = sqrt(bcx * bcx + bcy * bcy)
        if (magA < 1e-5 || magC < 1e-5) return 0f
        val cosTheta = ((bax * bcx + bay * bcy) / (magA * magC)).coerceIn(-1.0, 1.0)
        return (acos(cosTheta) * 180.0 / PI).toFloat()
    }
}

/**
 * Deterministic on-device biomechanical pose analyzer and rep state machine for the
 * 5 validated FORGE exercises. Uses ML Kit landmark coordinates with explicit visibility
 * and confidence gating — never hallucinates reps when tracking confidence is low.
 */
class ForgePoseTracker(
    val exercise: SupportedPoseExercise,
    private val minConfidence: Float = 0.55f
) {
    private var phase: PoseMovementPhase = PoseMovementPhase.SETUP
    private var validReps: Int = 0
    private var shallowAttempts: Int = 0
    private var reachedTargetDepth: Boolean = false
    private var phaseStartMs: Long = 0L
    private var currentEccentricMs: Long = 0L
    private var lastEccentricMs: Long? = null
    private var lastConcentricMs: Long? = null
    private val eccentricHistoryMs = mutableListOf<Long>()
    private val concentricHistoryMs = mutableListOf<Long>()
    private val confidenceSamples = mutableListOf<Float>()
    private val recordedFaults = mutableSetOf<String>()

    fun reset() {
        phase = PoseMovementPhase.SETUP
        validReps = 0
        shallowAttempts = 0
        reachedTargetDepth = false
        phaseStartMs = 0L
        currentEccentricMs = 0L
        lastEccentricMs = null
        lastConcentricMs = null
        eccentricHistoryMs.clear()
        concentricHistoryMs.clear()
        confidenceSamples.clear()
        recordedFaults.clear()
    }

    fun processFrame(
        landmarks: Map<Int, PoseLandmarkPoint>,
        timestampMs: Long
    ): PoseFrameAnalysis {
        val resolved = resolveExerciseJoints(landmarks)
        if (resolved == null) {
            return PoseFrameAnalysis(
                exercise = exercise,
                phase = PoseMovementPhase.SETUP,
                bodyVisible = false,
                lowConfidenceFallback = true,
                averageConfidence = 0f,
                primaryAngleDeg = null,
                validRepCount = validReps,
                shallowAttemptCount = shallowAttempts,
                lastEccentricMs = lastEccentricMs,
                lastConcentricMs = lastConcentricMs,
                liveCue = "Step back so your full working side is clearly visible. Improve lighting or use Manual Rep fallback.",
                faultFlags = recordedFaults.toList()
            )
        }

        val (a, b, c, auxAngle) = resolved
        val avgConf = (a.inFrameLikelihood + b.inFrameLikelihood + c.inFrameLikelihood) / 3f
        if (avgConf < minConfidence) {
            return PoseFrameAnalysis(
                exercise = exercise,
                phase = phase,
                bodyVisible = false,
                lowConfidenceFallback = true,
                averageConfidence = avgConf,
                primaryAngleDeg = null,
                validRepCount = validReps,
                shallowAttemptCount = shallowAttempts,
                lastEccentricMs = lastEccentricMs,
                lastConcentricMs = lastConcentricMs,
                liveCue = "Low tracking confidence (${(avgConf * 100).roundToInt()}%). Adjust camera angle or log reps manually.",
                faultFlags = recordedFaults.toList()
            )
        }

        confidenceSamples.add(avgConf)
        val angle = ForgePoseMath.angleDegrees(a, b, c)
        val faultsNow = mutableListOf<String>()
        var cue: String

        when (exercise) {
            SupportedPoseExercise.BODYWEIGHT_SQUAT -> {
                // Standing ~165-180°, full squat depth <= 95°
                cue = evaluateLoweringRep(
                    angle = angle,
                    topThreshold = 155f,
                    descentTrigger = 140f,
                    targetBottomThreshold = 98f,
                    timestampMs = timestampMs,
                    readyCue = "Stand tall, brace core, and descend with control.",
                    loweringCue = "Keep descending until hips reach parallel.",
                    bottomCue = "Solid depth — drive through mid-foot to stand.",
                    shallowCue = "Shallow squat detected — aim slightly deeper next rep.",
                    shallowFaultTag = "Shallow squat ROM"
                )
            }
            SupportedPoseExercise.PUSH_UP -> {
                // Top plank ~155-180°, bottom chest near floor <= 92°
                if (auxAngle != null && auxAngle < 145f) {
                    faultsNow.add("Hip sag / pike alignment")
                    recordedFaults.add("Hip sag / pike alignment")
                }
                cue = evaluateLoweringRep(
                    angle = angle,
                    topThreshold = 152f,
                    descentTrigger = 138f,
                    targetBottomThreshold = 92f,
                    timestampMs = timestampMs,
                    readyCue = "Straight plank line — lower chest under control.",
                    loweringCue = "Lower elbows toward 90° while keeping core braced.",
                    bottomCue = "Good chest depth — press smoothly back to lockout.",
                    shallowCue = "Partial push-up depth — bend elbows closer to 90°.",
                    shallowFaultTag = "Shallow push-up ROM"
                )
            }
            SupportedPoseExercise.DUMBBELL_BICEPS_CURL -> {
                // Arms extended ~150-175°, peak curl contraction <= 58°
                cue = evaluateLoweringRep(
                    angle = angle,
                    topThreshold = 148f,
                    descentTrigger = 130f,
                    targetBottomThreshold = 60f,
                    timestampMs = timestampMs,
                    readyCue = "Start with elbows extended — curl smoothly without swinging.",
                    loweringCue = "Keep curling up toward full biceps contraction.",
                    bottomCue = "Full curl contraction — lower slowly with control.",
                    shallowCue = "Incomplete curl range — squeeze higher at top.",
                    shallowFaultTag = "Incomplete curl flexion"
                )
            }
            SupportedPoseExercise.SHOULDER_PRESS -> {
                // Start at shoulder level <= 88°, overhead lockout >= 155°
                cue = evaluatePressingRep(
                    angle = angle,
                    startLowThreshold = 92f,
                    pressTrigger = 108f,
                    targetLockoutThreshold = 154f,
                    timestampMs = timestampMs,
                    readyCue = "Weights at shoulder height — press smoothly overhead.",
                    pressingCue = "Drive elbows smoothly toward full overhead lockout.",
                    lockoutCue = "Strong overhead lockout — lower back to shoulders with control.",
                    shallowCue = "Incomplete overhead lockout — extend elbows cleanly at top.",
                    shallowFaultTag = "Incomplete overhead lockout"
                )
            }
            SupportedPoseExercise.LUNGES -> {
                // Standing ~160-180°, bottom lunge knee flexion <= 98°
                cue = evaluateLoweringRep(
                    angle = angle,
                    topThreshold = 154f,
                    descentTrigger = 138f,
                    targetBottomThreshold = 98f,
                    timestampMs = timestampMs,
                    readyCue = "Split stance balanced — lower back knee with control.",
                    loweringCue = "Drop hips straight down until front knee reaches ~90°.",
                    bottomCue = "Great lunge depth — drive through front heel to stand.",
                    shallowCue = "Shallow lunge — lower slightly deeper if knees feel comfortable.",
                    shallowFaultTag = "Shallow lunge depth"
                )
            }
        }

        if (faultsNow.isNotEmpty()) {
            cue = "${faultsNow.first()} — $cue"
        }

        return PoseFrameAnalysis(
            exercise = exercise,
            phase = phase,
            bodyVisible = true,
            lowConfidenceFallback = false,
            averageConfidence = avgConf,
            primaryAngleDeg = angle,
            validRepCount = validReps,
            shallowAttemptCount = shallowAttempts,
            lastEccentricMs = lastEccentricMs,
            lastConcentricMs = lastConcentricMs,
            liveCue = cue,
            faultFlags = recordedFaults.toList()
        )
    }

    private fun evaluateLoweringRep(
        angle: Float,
        topThreshold: Float,
        descentTrigger: Float,
        targetBottomThreshold: Float,
        timestampMs: Long,
        readyCue: String,
        loweringCue: String,
        bottomCue: String,
        shallowCue: String,
        shallowFaultTag: String
    ): String {
        return when (phase) {
            PoseMovementPhase.SETUP -> {
                if (angle >= topThreshold) {
                    phase = PoseMovementPhase.READY
                    phaseStartMs = timestampMs
                    readyCue
                } else {
                    "Start in the extended/standing start position to arm rep counter."
                }
            }
            PoseMovementPhase.READY -> {
                if (angle <= descentTrigger) {
                    phase = PoseMovementPhase.ECCENTRIC
                    reachedTargetDepth = angle <= targetBottomThreshold
                    phaseStartMs = timestampMs
                    if (reachedTargetDepth) {
                        phase = PoseMovementPhase.BOTTOM
                        bottomCue
                    } else {
                        loweringCue
                    }
                } else {
                    readyCue
                }
            }
            PoseMovementPhase.ECCENTRIC -> {
                if (angle <= targetBottomThreshold) {
                    reachedTargetDepth = true
                    currentEccentricMs = (timestampMs - phaseStartMs).coerceAtLeast(150L)
                    phase = PoseMovementPhase.BOTTOM
                    phaseStartMs = timestampMs
                    bottomCue
                } else if (angle >= topThreshold) {
                    // Returned without hitting full ROM
                    shallowAttempts++
                    recordedFaults.add(shallowFaultTag)
                    phase = PoseMovementPhase.READY
                    phaseStartMs = timestampMs
                    shallowCue
                } else {
                    loweringCue
                }
            }
            PoseMovementPhase.BOTTOM -> {
                if (angle > targetBottomThreshold + 12f) {
                    phase = PoseMovementPhase.CONCENTRIC
                    phaseStartMs = timestampMs
                    "Drive smoothly back to the start position."
                } else {
                    bottomCue
                }
            }
            PoseMovementPhase.CONCENTRIC -> {
                if (angle >= topThreshold) {
                    val concMs = (timestampMs - phaseStartMs).coerceAtLeast(150L)
                    if (reachedTargetDepth) {
                        validReps++
                        lastEccentricMs = currentEccentricMs.coerceAtLeast(150L)
                        lastConcentricMs = concMs
                        eccentricHistoryMs.add(lastEccentricMs!!)
                        concentricHistoryMs.add(concMs)
                        if (lastEccentricMs!! < 600L) {
                            recordedFaults.add("Fast eccentric tempo (<0.6s)")
                        }
                    }
                    reachedTargetDepth = false
                    phase = PoseMovementPhase.READY
                    phaseStartMs = timestampMs
                    "Rep $validReps counted cleanly! Reset and keep control."
                } else {
                    "Finish extending back to the top."
                }
            }
        }
    }

    private fun evaluatePressingRep(
        angle: Float,
        startLowThreshold: Float,
        pressTrigger: Float,
        targetLockoutThreshold: Float,
        timestampMs: Long,
        readyCue: String,
        pressingCue: String,
        lockoutCue: String,
        shallowCue: String,
        shallowFaultTag: String
    ): String {
        return when (phase) {
            PoseMovementPhase.SETUP -> {
                if (angle <= startLowThreshold) {
                    phase = PoseMovementPhase.READY
                    phaseStartMs = timestampMs
                    readyCue
                } else {
                    "Bring hands to shoulder height to arm the Shoulder Press tracker."
                }
            }
            PoseMovementPhase.READY -> {
                if (angle >= pressTrigger) {
                    phase = PoseMovementPhase.CONCENTRIC
                    reachedTargetDepth = angle >= targetLockoutThreshold
                    phaseStartMs = timestampMs
                    if (reachedTargetDepth) {
                        phase = PoseMovementPhase.BOTTOM
                        lockoutCue
                    } else {
                        pressingCue
                    }
                } else {
                    readyCue
                }
            }
            PoseMovementPhase.CONCENTRIC -> {
                if (angle >= targetLockoutThreshold) {
                    reachedTargetDepth = true
                    lastConcentricMs = (timestampMs - phaseStartMs).coerceAtLeast(150L)
                    concentricHistoryMs.add(lastConcentricMs!!)
                    phase = PoseMovementPhase.BOTTOM
                    phaseStartMs = timestampMs
                    lockoutCue
                } else if (angle <= startLowThreshold) {
                    shallowAttempts++
                    recordedFaults.add(shallowFaultTag)
                    phase = PoseMovementPhase.READY
                    phaseStartMs = timestampMs
                    shallowCue
                } else {
                    pressingCue
                }
            }
            PoseMovementPhase.BOTTOM -> {
                if (angle < targetLockoutThreshold - 15f) {
                    phase = PoseMovementPhase.ECCENTRIC
                    phaseStartMs = timestampMs
                    "Lower weights back toward shoulders with control."
                } else {
                    lockoutCue
                }
            }
            PoseMovementPhase.ECCENTRIC -> {
                if (angle <= startLowThreshold) {
                    val eccMs = (timestampMs - phaseStartMs).coerceAtLeast(150L)
                    if (reachedTargetDepth) {
                        validReps++
                        lastEccentricMs = eccMs
                        eccentricHistoryMs.add(eccMs)
                    }
                    reachedTargetDepth = false
                    phase = PoseMovementPhase.READY
                    phaseStartMs = timestampMs
                    "Rep $validReps counted cleanly! Brace before next press."
                } else {
                    "Lower fully to shoulder level."
                }
            }
        }
    }

    private data class ResolvedJoints(
        val a: PoseLandmarkPoint,
        val b: PoseLandmarkPoint,
        val c: PoseLandmarkPoint,
        val auxAngle: Float?
    )

    private fun resolveExerciseJoints(
        landmarks: Map<Int, PoseLandmarkPoint>
    ): ResolvedJoints? {
        fun bestSide(
            leftIds: Triple<Int, Int, Int>,
            rightIds: Triple<Int, Int, Int>
        ): Triple<PoseLandmarkPoint, PoseLandmarkPoint, PoseLandmarkPoint>? {
            val l1 = landmarks[leftIds.first]
            val l2 = landmarks[leftIds.second]
            val l3 = landmarks[leftIds.third]
            val r1 = landmarks[rightIds.first]
            val r2 = landmarks[rightIds.second]
            val r3 = landmarks[rightIds.third]
            val leftScore = if (l1 != null && l2 != null && l3 != null) {
                (l1.inFrameLikelihood + l2.inFrameLikelihood + l3.inFrameLikelihood) / 3f
            } else -1f
            val rightScore = if (r1 != null && r2 != null && r3 != null) {
                (r1.inFrameLikelihood + r2.inFrameLikelihood + r3.inFrameLikelihood) / 3f
            } else -1f
            return when {
                leftScore < 0f && rightScore < 0f -> null
                leftScore >= rightScore -> Triple(l1!!, l2!!, l3!!)
                else -> Triple(r1!!, r2!!, r3!!)
            }
        }

        return when (exercise) {
            SupportedPoseExercise.BODYWEIGHT_SQUAT,
            SupportedPoseExercise.LUNGES -> {
                val side = bestSide(
                    Triple(ForgeLandmarkIds.LEFT_HIP, ForgeLandmarkIds.LEFT_KNEE, ForgeLandmarkIds.LEFT_ANKLE),
                    Triple(ForgeLandmarkIds.RIGHT_HIP, ForgeLandmarkIds.RIGHT_KNEE, ForgeLandmarkIds.RIGHT_ANKLE)
                ) ?: return null
                ResolvedJoints(side.first, side.second, side.third, null)
            }
            SupportedPoseExercise.PUSH_UP -> {
                val arm = bestSide(
                    Triple(ForgeLandmarkIds.LEFT_SHOULDER, ForgeLandmarkIds.LEFT_ELBOW, ForgeLandmarkIds.LEFT_WRIST),
                    Triple(ForgeLandmarkIds.RIGHT_SHOULDER, ForgeLandmarkIds.RIGHT_ELBOW, ForgeLandmarkIds.RIGHT_WRIST)
                ) ?: return null
                val plank = bestSide(
                    Triple(ForgeLandmarkIds.LEFT_SHOULDER, ForgeLandmarkIds.LEFT_HIP, ForgeLandmarkIds.LEFT_ANKLE),
                    Triple(ForgeLandmarkIds.RIGHT_SHOULDER, ForgeLandmarkIds.RIGHT_HIP, ForgeLandmarkIds.RIGHT_ANKLE)
                )
                val plankAngle = plank?.let { ForgePoseMath.angleDegrees(it.first, it.second, it.third) }
                ResolvedJoints(arm.first, arm.second, arm.third, plankAngle)
            }
            SupportedPoseExercise.DUMBBELL_BICEPS_CURL,
            SupportedPoseExercise.SHOULDER_PRESS -> {
                val arm = bestSide(
                    Triple(ForgeLandmarkIds.LEFT_SHOULDER, ForgeLandmarkIds.LEFT_ELBOW, ForgeLandmarkIds.LEFT_WRIST),
                    Triple(ForgeLandmarkIds.RIGHT_SHOULDER, ForgeLandmarkIds.RIGHT_ELBOW, ForgeLandmarkIds.RIGHT_WRIST)
                ) ?: return null
                ResolvedJoints(arm.first, arm.second, arm.third, null)
            }
        }
    }

    fun buildSessionSummary(manualExtraReps: Int = 0): PoseSessionSummary {
        val totalReps = validReps + manualExtraReps.coerceAtLeast(0)
        val avgConf = if (confidenceSamples.isEmpty()) 0f else confidenceSamples.average().toFloat()
        val avgEcc = if (eccentricHistoryMs.isEmpty()) 0L else eccentricHistoryMs.average().toLong()
        val avgConc = if (concentricHistoryMs.isEmpty()) 0L else concentricHistoryMs.average().toLong()

        // Honest scoring: 0 if no reps were tracked; penalize shallow reps and recorded faults proportionally
        val formScore = if (totalReps == 0) {
            0
        } else {
            val totalAttempts = (totalReps + shallowAttempts).coerceAtLeast(1)
            val romRatio = validReps.toFloat() / totalAttempts.toFloat()
            val faultPenalty = (recordedFaults.size * 6).coerceAtMost(24)
            ((romRatio * 100f) - faultPenalty).roundToInt().coerceIn(35, 100)
        }

        val source = when {
            validReps > 0 -> "CAMERA_MLKIT"
            manualExtraReps > 0 -> "MANUAL"
            else -> "CAMERA_MLKIT"
        }

        return PoseSessionSummary(
            exerciseName = exercise.displayName,
            source = source,
            totalReps = totalReps,
            shallowAttempts = shallowAttempts,
            avgFormScore = formScore,
            avgConfidence = avgConf,
            avgEccentricMs = avgEcc,
            avgConcentricMs = avgConc,
            faults = recordedFaults.toList()
        )
    }
}
