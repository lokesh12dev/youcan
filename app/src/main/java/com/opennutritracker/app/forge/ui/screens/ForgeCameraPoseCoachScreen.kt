package com.opennutritracker.app.forge.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.opennutritracker.app.forge.ui.components.ForgeAtmosphericBackdrop
import com.opennutritracker.app.forge.ui.components.ForgeCrimsonCtaButton
import com.opennutritracker.app.forge.ui.theme.ForgeDisplayFont
import com.opennutritracker.app.forge.ui.theme.ForgeNumericFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.pose.PoseDetection
import com.google.mlkit.vision.pose.defaults.PoseDetectorOptions
import com.opennutritracker.app.forge.pose.ForgeLandmarkIds
import com.opennutritracker.app.forge.pose.ForgePoseTracker
import com.opennutritracker.app.forge.pose.PoseFrameAnalysis
import com.opennutritracker.app.forge.pose.PoseLandmarkPoint
import com.opennutritracker.app.forge.pose.PoseSessionSummary
import com.opennutritracker.app.forge.pose.SupportedPoseExercise
import kotlinx.coroutines.delay
import java.util.concurrent.Executors
import kotlin.math.roundToInt

/**
 * Real on-device CameraX + ML Kit Pose Detection coach for 5 validated exercises,
 * plus an optional separate deterministic 3-1-2 Tempo Timer tool.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ForgeCameraPoseCoachScreen(
    onBack: () -> Unit,
    onSavePoseSession: (PoseSessionSummary) -> Unit
) {
    androidx.activity.compose.BackHandler(onBack = onBack)
    var activeTab by remember { mutableIntStateOf(0) } // 0 = Camera Pose Coach, 1 = Tempo Timer Tool
    var selectedExercise by remember { mutableStateOf(SupportedPoseExercise.BODYWEIGHT_SQUAT) }
    var useFrontCamera by remember { mutableStateOf(true) }
    var manualFallbackReps by remember { mutableIntStateOf(0) }
    var showPainStopAlert by remember { mutableStateOf(false) }
    var lastSavedBanner by remember { mutableStateOf<String?>(null) }

    val context = LocalContext.current
    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
        )
    }
    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasCameraPermission = granted
    }

    val tracker = remember(selectedExercise) { ForgePoseTracker(selectedExercise) }
    var frameAnalysis by remember(selectedExercise) {
        mutableStateOf<PoseFrameAnalysis?>(null)
    }
    var overlayPoints by remember { mutableStateOf<Map<Int, PoseLandmarkPoint>>(emptyMap()) }
    var imageDims by remember { mutableStateOf(Pair(480f, 640f)) }

    if (showPainStopAlert) {
        AlertDialog(
            onDismissRequest = { showPainStopAlert = false },
            icon = { Icon(Icons.Default.Warning, contentDescription = null, tint = MaterialTheme.colorScheme.error) },
            title = { Text("Stop Immediately — Safety Advisory") },
            text = {
                Text(
                    "If you experience sharp, pinching, or joint pain during ${selectedExercise.displayName}, stop this exercise right away. Do not push through pain. Rest, reduce load or range of motion, and consult a qualified physiotherapist or clinician if pain persists."
                )
            },
            confirmButton = {
                Button(onClick = {
                    tracker.reset()
                    manualFallbackReps = 0
                    showPainStopAlert = false
                }) { Text("End Set Safely") }
            }
        )
    }

    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    ForgeAtmosphericBackdrop(
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onBack, modifier = Modifier.testTag("pose_coach_back_button")) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = Color.White)
                    }
                    Column {
                        Text(
                            "AI Form Coach",
                            style = MaterialTheme.typography.titleLarge.copy(fontFamily = ForgeDisplayFont),
                            color = Color.White
                        )
                        Text(
                            "On-device ML Kit skeleton & rep telemetry",
                            style = MaterialTheme.typography.labelSmall,
                            color = ForgePalette.CrimsonTextBright
                        )
                    }
                }
                if (activeTab == 0 && hasCameraPermission) {
                    IconButton(
                        onClick = { useFrontCamera = !useFrontCamera },
                        modifier = Modifier.testTag("pose_switch_camera_button")
                    ) {
                        Icon(Icons.Default.Cameraswitch, contentDescription = "Switch camera", tint = Color.White)
                    }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .clip(CircleShape)
                    .background(ForgePalette.ObsidianSurface)
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                listOf("Live Camera Coach" to "pose_tab_camera", "Tempo Timer Tool" to "pose_tab_tempo").forEachIndexed { idx, (label, tag) ->
                    val selected = activeTab == idx
                    Surface(
                        onClick = { activeTab = idx },
                        shape = CircleShape,
                        color = if (selected) ForgePalette.CrimsonPrimary else Color.Transparent,
                        modifier = Modifier
                            .weight(1f)
                            .height(38.dp)
                            .testTag(tag)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelLarge,
                                color = if (selected) Color.White else cs.onSurfaceVariant,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium
                            )
                        }
                    }
                }
            }

            if (activeTab == 0) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    // Validated 5-exercise selector
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        SupportedPoseExercise.entries.forEach { ex ->
                            FilterChip(
                                selected = selectedExercise == ex,
                                onClick = {
                                    selectedExercise = ex
                                    manualFallbackReps = 0
                                    overlayPoints = emptyMap()
                                    lastSavedBanner = null
                                },
                                label = { Text(ex.displayName) },
                                modifier = Modifier.testTag("pose_ex_${ex.name.lowercase()}")
                            )
                        }
                    }

                    // Camera setup cue
                    Surface(
                        color = MaterialTheme.colorScheme.secondaryContainer,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(Modifier.padding(12.dp)) {
                            Text(
                                "Camera Setup · ${selectedExercise.displayName}",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                selectedExercise.cameraSetupCue,
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                    }

                    // Live CameraX + ML Kit Pose Detection viewport
                    if (!hasCameraPermission) {
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(16.dp)
                        ) {
                            Column(
                                Modifier.padding(18.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Icon(
                                    Icons.Default.Videocam,
                                    contentDescription = "Camera permission",
                                    modifier = Modifier.size(40.dp),
                                    tint = MaterialTheme.colorScheme.primary
                                )
                                Text(
                                    "On-Device Camera Pose Tracking",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    "FORGE runs Google ML Kit Pose Detection locally on your phone to calculate real joint angles, ROM, and tempo. Video stays on-device and is never uploaded.",
                                    style = MaterialTheme.typography.bodySmall
                                )
                                Button(
                                    onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) },
                                    modifier = Modifier.testTag("pose_grant_camera_button")
                                ) {
                                    Text("Enable Camera Pose Tracking")
                                }
                            }
                        }
                    } else {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(320.dp)
                                .clip(RoundedCornerShape(18.dp))
                                .background(Color.Black)
                        ) {
                            CameraXPosePreview(
                                useFrontCamera = useFrontCamera,
                                onLandmarksDetected = { points, width, height ->
                                    imageDims = Pair(width.toFloat().coerceAtLeast(1f), height.toFloat().coerceAtLeast(1f))
                                    overlayPoints = points
                                    frameAnalysis = tracker.processFrame(points, System.currentTimeMillis())
                                }
                            )

                            // Live Skeleton Overlay
                            Canvas(modifier = Modifier.fillMaxSize()) {
                                val srcW = imageDims.first
                                val srcH = imageDims.second
                                fun mapPoint(pt: PoseLandmarkPoint): Offset {
                                    val nx = (pt.x / srcW).coerceIn(0f, 1f)
                                    val ny = (pt.y / srcH).coerceIn(0f, 1f)
                                    val drawX = if (useFrontCamera) size.width * (1f - nx) else size.width * nx
                                    return Offset(drawX, size.height * ny)
                                }

                                ForgeLandmarkIds.SKELETON_BONES.forEach { (startId, endId) ->
                                    val a = overlayPoints[startId]
                                    val b = overlayPoints[endId]
                                    if (a != null && b != null && a.inFrameLikelihood >= 0.5f && b.inFrameLikelihood >= 0.5f) {
                                        drawLine(
                                            color = Color(0xFF078348),
                                            start = mapPoint(a),
                                            end = mapPoint(b),
                                            strokeWidth = 6f,
                                            cap = StrokeCap.Round
                                        )
                                    }
                                }
                                overlayPoints.values.forEach { pt ->
                                    if (pt.inFrameLikelihood >= 0.5f) {
                                        drawCircle(
                                            color = Color(0xFFCF3A32),
                                            radius = 9f,
                                            center = mapPoint(pt)
                                        )
                                    }
                                }
                            }

                            // Top live telemetry HUD
                            val analysis = frameAnalysis
                            Surface(
                                color = Color(0xB8000000),
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier
                                    .align(Alignment.TopStart)
                                    .padding(10.dp)
                            ) {
                                Column(Modifier.padding(horizontal = 10.dp, vertical = 6.dp)) {
                                    Text(
                                        text = analysis?.phase?.label ?: "Initializing Camera…",
                                        color = Color.White,
                                        style = MaterialTheme.typography.labelMedium,
                                        fontWeight = FontWeight.Bold
                                    )
                                    Text(
                                        text = analysis?.primaryAngleDeg?.let {
                                            "${selectedExercise.primaryJointLabel}: ${it.roundToInt()}° · Conf ${(analysis.averageConfidence * 100).roundToInt()}%"
                                        } ?: "Position full body in frame",
                                        color = Color(0xFFD1FAE5),
                                        style = MaterialTheme.typography.labelSmall
                                    )
                                }
                            }

                            // Rep counter badge
                            val totalDisplayedReps = (analysis?.validRepCount ?: 0) + manualFallbackReps
                            Surface(
                                color = ForgePalette.CrimsonPrimary,
                                shape = RoundedCornerShape(14.dp),
                                border = BorderStroke(1.dp, ForgePalette.CrimsonBorder),
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .padding(10.dp)
                            ) {
                                Column(
                                    Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    Text(
                                        "$totalDisplayedReps",
                                        color = Color.White,
                                        style = MaterialTheme.typography.titleLarge.copy(fontFamily = ForgeNumericFont),
                                        fontWeight = FontWeight.Bold
                                    )
                                    Text(
                                        "REPS",
                                        color = Color(0xFFFFD8D5),
                                        style = MaterialTheme.typography.labelSmall
                                    )
                                }
                            }
                        }
                    }

                    // Live coaching cue + low-confidence fallback banner
                    val analysis = frameAnalysis
                    Card(
                        colors = CardDefaults.cardColors(
                            containerColor = if (analysis?.lowConfidenceFallback == true) {
                                MaterialTheme.colorScheme.errorContainer
                            } else {
                                MaterialTheme.colorScheme.surfaceVariant
                            }
                        ),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                if (analysis?.lowConfidenceFallback == true) "Low-Confidence Fallback Active"
                                else "Live Biomechanical Cue",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                analysis?.liveCue ?: selectedExercise.safetyNote,
                                style = MaterialTheme.typography.bodyMedium
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text(
                                    "Valid Reps: ${analysis?.validRepCount ?: 0}",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.SemiBold
                                )
                                Text(
                                    "Manual: $manualFallbackReps",
                                    style = MaterialTheme.typography.labelMedium
                                )
                                Text(
                                    "Shallow: ${analysis?.shallowAttemptCount ?: 0}",
                                    style = MaterialTheme.typography.labelMedium
                                )
                            }
                            if (analysis?.lastEccentricMs != null && analysis.lastConcentricMs != null) {
                                Text(
                                    "Last Rep Tempo: Down ${"%.1f".format(analysis.lastEccentricMs / 1000f)}s · Up ${"%.1f".format(analysis.lastConcentricMs / 1000f)}s",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                        }
                    }

                    // Action controls: Manual rep fallback, Reset, Save session
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedButton(
                            onClick = { manualFallbackReps++ },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("pose_manual_rep_button")
                        ) {
                            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Manual +1")
                        }
                        OutlinedButton(
                            onClick = {
                                tracker.reset()
                                manualFallbackReps = 0
                                frameAnalysis = null
                            },
                            modifier = Modifier.testTag("pose_reset_button")
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = "Reset", modifier = Modifier.size(16.dp))
                        }
                        Button(
                            onClick = {
                                val summary = tracker.buildSessionSummary(manualFallbackReps)
                                onSavePoseSession(summary)
                                lastSavedBanner =
                                    "Saved ${summary.exerciseName}: ${summary.totalReps} reps (Score ${summary.avgFormScore}/100 · ${summary.source})"
                            },
                            enabled = ((analysis?.validRepCount ?: 0) + manualFallbackReps) > 0,
                            modifier = Modifier
                                .weight(1.3f)
                                .testTag("pose_save_session_button")
                        ) {
                            Icon(Icons.Default.CheckCircle, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Save Set")
                        }
                    }

                    lastSavedBanner?.let { banner ->
                        Surface(
                            color = MaterialTheme.colorScheme.primaryContainer,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                banner,
                                modifier = Modifier.padding(12.dp),
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.Medium
                            )
                        }
                    }

                    // Explicit pain-stop safety control
                    TextButton(
                        onClick = { showPainStopAlert = true },
                        colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                        modifier = Modifier.testTag("pose_pain_stop_button")
                    ) {
                        Icon(Icons.Default.Warning, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Feeling sharp or joint pain? Tap for safety guidance")
                    }
                }
            } else {
                ForgeDeterministicTempoTool(
                    exerciseName = selectedExercise.displayName,
                    onSaveTempoSet = { reps ->
                        onSavePoseSession(
                            PoseSessionSummary(
                                exerciseName = selectedExercise.displayName,
                                source = "TEMPO_TIMER",
                                totalReps = reps,
                                shallowAttempts = 0,
                                avgFormScore = 0,
                                avgConfidence = 0f,
                                avgEccentricMs = 3000L,
                                avgConcentricMs = 2000L,
                                faults = emptyList()
                            )
                        )
                        lastSavedBanner = "Saved Tempo Timer set: ${selectedExercise.displayName} ($reps reps · 3-1-2 cadence)"
                    }
                )
            }
        }
    }
}

@androidx.annotation.OptIn(ExperimentalGetImage::class)
@Composable
private fun CameraXPosePreview(
    useFrontCamera: Boolean,
    onLandmarksDetected: (Map<Int, PoseLandmarkPoint>, Int, Int) -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val previewView = remember {
        PreviewView(context).apply {
            scaleType = PreviewView.ScaleType.FILL_CENTER
        }
    }
    val analyzerExecutor = remember { Executors.newSingleThreadExecutor() }
    val poseDetector = remember {
        PoseDetection.getClient(
            PoseDetectorOptions.Builder()
                .setDetectorMode(PoseDetectorOptions.STREAM_MODE)
                .build()
        )
    }

    DisposableEffect(Unit) {
        onDispose {
            poseDetector.close()
            analyzerExecutor.shutdown()
        }
    }

    LaunchedEffect(useFrontCamera) {
        val providerFuture = ProcessCameraProvider.getInstance(context)
        providerFuture.addListener({
            runCatching {
                val cameraProvider = providerFuture.get()
                val preview = Preview.Builder().build().also {
                    it.surfaceProvider = previewView.surfaceProvider
                }
                val analysis = ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()

                analysis.setAnalyzer(analyzerExecutor) { imageProxy ->
                    val mediaImage = imageProxy.image
                    if (mediaImage != null) {
                        val rotation = imageProxy.imageInfo.rotationDegrees
                        val inputImage = InputImage.fromMediaImage(mediaImage, rotation)
                        val rotated = rotation == 90 || rotation == 270
                        val w = if (rotated) imageProxy.height else imageProxy.width
                        val h = if (rotated) imageProxy.width else imageProxy.height
                        poseDetector.process(inputImage)
                            .addOnSuccessListener { pose ->
                                val map = pose.allPoseLandmarks.associate { lm ->
                                    lm.landmarkType to PoseLandmarkPoint(
                                        type = lm.landmarkType,
                                        x = lm.position.x,
                                        y = lm.position.y,
                                        inFrameLikelihood = lm.inFrameLikelihood
                                    )
                                }
                                ContextCompat.getMainExecutor(context).execute {
                                    onLandmarksDetected(map, w, h)
                                }
                            }
                            .addOnCompleteListener {
                                imageProxy.close()
                            }
                    } else {
                        imageProxy.close()
                    }
                }

                val selector = if (useFrontCamera) {
                    CameraSelector.DEFAULT_FRONT_CAMERA
                } else {
                    CameraSelector.DEFAULT_BACK_CAMERA
                }
                cameraProvider.unbindAll()
                cameraProvider.bindToLifecycle(lifecycleOwner, selector, preview, analysis)
            }
        }, ContextCompat.getMainExecutor(context))
    }

    AndroidView(
        factory = { previewView },
        modifier = Modifier.fillMaxSize()
    )
}

@Composable
private fun ForgeDeterministicTempoTool(
    exerciseName: String,
    onSaveTempoSet: (Int) -> Unit
) {
    var running by remember { mutableStateOf(false) }
    var elapsedSec by remember { mutableIntStateOf(0) }
    var repsCompleted by remember { mutableIntStateOf(0) }

    LaunchedEffect(running) {
        while (running) {
            delay(1000L)
            elapsedSec++
            if (elapsedSec % 6 == 0) repsCompleted++
        }
    }

    val phaseIndex = elapsedSec % 6
    val phaseName = when (phaseIndex) {
        0, 1, 2 -> "ECCENTRIC (3s Lower)"
        3 -> "PAUSE (1s Control)"
        else -> "CONCENTRIC (2s Drive)"
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            "Optional 3-1-2 Tempo Pacer",
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold
        )
        Text(
            "Separate deterministic cadence timer (does not use camera vision) for paced hypertrophy reps on $exerciseName.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
            border = BorderStroke(1.dp, ForgePalette.CrimsonBorder.copy(alpha = 0.5f))
        ) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(phaseName, style = MaterialTheme.typography.titleMedium, color = ForgePalette.CrimsonTextBright, fontWeight = FontWeight.Bold)
                Text(
                    "$repsCompleted reps",
                    style = MaterialTheme.typography.displaySmall.copy(fontFamily = ForgeNumericFont),
                    color = Color.White,
                    fontWeight = FontWeight.Bold
                )
                Text("Elapsed: ${elapsedSec}s", style = MaterialTheme.typography.labelMedium.copy(fontFamily = ForgeNumericFont), color = Color(0xFFA0A0A8))
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Button(
                onClick = { running = !running },
                colors = ButtonDefaults.buttonColors(containerColor = ForgePalette.CrimsonPrimary, contentColor = Color.White),
                modifier = Modifier.testTag("tempo_toggle_button")
            ) {
                Icon(if (running) Icons.Default.Pause else Icons.Default.PlayArrow, contentDescription = null)
                Spacer(Modifier.width(6.dp))
                Text(if (running) "Pause" else "Start Cadence", fontWeight = FontWeight.Bold)
            }
            OutlinedButton(onClick = {
                running = false
                elapsedSec = 0
                repsCompleted = 0
            }) {
                Text("Reset")
            }
        }
        if (repsCompleted > 0) {
            ForgeCrimsonCtaButton(
                text = "Save Tempo Set ($repsCompleted reps)",
                onClick = {
                    running = false
                    onSaveTempoSet(repsCompleted)
                },
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}
