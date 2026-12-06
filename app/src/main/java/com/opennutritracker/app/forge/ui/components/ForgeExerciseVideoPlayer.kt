package com.opennutritracker.app.forge.ui.components

import android.net.Uri
import android.view.ViewGroup
import androidx.annotation.OptIn
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.Loop
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material.icons.rounded.VideocamOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil.ImageLoader
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.opennutritracker.app.forge.model.ExerciseMediaAssetItem
import com.opennutritracker.app.forge.ui.theme.ForgeNumericFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import kotlinx.coroutines.delay
import okhttp3.OkHttpClient

/**
 * Production-grade Media3 Video Player built for FORGE Exercise demonstrations.
 * - Authenticated OkHttpDataSource streaming with HTTP 206 byte-range support
 * - Lifecycle-aware pause/release (zero orphaned player threads)
 * - Angle/variation switcher pills, playback speed (0.5x–1.25x), mute, loop, seekbar, fullscreen dialog
 * - Honest fallback when media is unavailable or offline (never displays false play buttons)
 */
@OptIn(UnstableApi::class)
@Composable
fun ForgeExerciseVideoPlayer(
    mediaAssets: List<ExerciseMediaAssetItem>,
    okHttpClient: OkHttpClient,
    exerciseTitle: String,
    modifier: Modifier = Modifier,
    autoPlay: Boolean = true,
    defaultMuted: Boolean = true,
    compactMode: Boolean = false,
    onPreviousInPlaylist: (() -> Unit)? = null,
    onNextInPlaylist: (() -> Unit)? = null
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    val videoAssets = remember(mediaAssets) {
        mediaAssets.filter { !it.streamUrl.isNullOrBlank() && it.mediaType.equals("VIDEO", ignoreCase = true) }
    }

    if (videoAssets.isEmpty()) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = cs.surfaceVariant,
            border = BorderStroke(1.dp, forge.border),
            modifier = modifier
                .fillMaxWidth()
                .height(if (compactMode) 140.dp else 188.dp)
                .testTag("exercise_video_unavailable")
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(16.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    imageVector = Icons.Rounded.VideocamOff,
                    contentDescription = "No verified demo video available",
                    tint = cs.onSurfaceVariant,
                    modifier = Modifier.size(30.dp)
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    text = "Reference Guide Only — No Video Attached",
                    style = MaterialTheme.typography.titleSmall,
                    color = cs.onSurface
                )
                Text(
                    text = "Connect to the verified FORGE media server or review anatomical cues below.",
                    style = MaterialTheme.typography.bodySmall,
                    color = cs.onSurfaceVariant
                )
            }
        }
        return
    }

    var selectedIndex by remember(videoAssets) {
        mutableIntStateOf(videoAssets.indexOfFirst { it.isPrimary }.coerceAtLeast(0))
    }
    val activeAsset = videoAssets.getOrElse(selectedIndex) { videoAssets.first() }
    val streamUrl = activeAsset.streamUrl!!

    var isPlaying by remember { mutableStateOf(autoPlay) }
    var isMuted by remember { mutableStateOf(defaultMuted) }
    var isLooping by remember { mutableStateOf(true) }
    var speed by remember { mutableFloatStateOf(1.0f) }
    var isBuffering by remember { mutableStateOf(true) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var retryNonce by remember { mutableIntStateOf(0) }
    var positionMs by remember { mutableLongStateOf(0L) }
    var durationMs by remember { mutableLongStateOf(((activeAsset.durationSeconds ?: 0.0) * 1000).toLong()) }
    var fullscreenOpen by remember { mutableStateOf(false) }

    val imageLoader = remember(okHttpClient) {
        ImageLoader.Builder(context)
            .okHttpClient(okHttpClient)
            .build()
    }

    val exoPlayer = remember(context, okHttpClient) {
        val dataSourceFactory = OkHttpDataSource.Factory(okHttpClient)
        ExoPlayer.Builder(context)
            .setMediaSourceFactory(DefaultMediaSourceFactory(dataSourceFactory))
            .build()
            .apply {
                repeatMode = Player.REPEAT_MODE_ONE
                volume = if (defaultMuted) 0f else 1f
            }
    }

    DisposableEffect(exoPlayer, lifecycleOwner) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                isBuffering = playbackState == Player.STATE_BUFFERING
                if (playbackState == Player.STATE_READY) {
                    errorMsg = null
                    val d = exoPlayer.duration
                    if (d > 0) durationMs = d
                }
            }

            override fun onIsPlayingChanged(playing: Boolean) {
                isPlaying = playing
            }

            override fun onPlayerError(error: PlaybackException) {
                isBuffering = false
                errorMsg = "Video stream unreachable (${error.errorCodeName}). Tap Retry."
            }
        }
        val lifecycleObserver = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) {
                exoPlayer.pause()
            }
        }
        exoPlayer.addListener(listener)
        lifecycleOwner.lifecycle.addObserver(lifecycleObserver)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(lifecycleObserver)
            exoPlayer.removeListener(listener)
            exoPlayer.release()
        }
    }

    LaunchedEffect(streamUrl, retryNonce) {
        errorMsg = null
        isBuffering = true
        exoPlayer.setMediaItem(MediaItem.fromUri(Uri.parse(streamUrl)))
        exoPlayer.prepare()
        exoPlayer.playWhenReady = autoPlay
    }

    LaunchedEffect(isMuted) { exoPlayer.volume = if (isMuted) 0f else 1f }
    LaunchedEffect(isLooping) { exoPlayer.repeatMode = if (isLooping) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF }
    LaunchedEffect(speed) { exoPlayer.playbackParameters = PlaybackParameters(speed) }

    LaunchedEffect(exoPlayer, isPlaying) {
        while (true) {
            positionMs = exoPlayer.currentPosition.coerceAtLeast(0L)
            if (exoPlayer.duration > 0) durationMs = exoPlayer.duration
            delay(250L)
        }
    }

    @Composable
    fun PlayerViewport(viewportModifier: Modifier, inFullscreen: Boolean) {
        Box(
            modifier = viewportModifier
                .clip(RoundedCornerShape(if (inFullscreen) 0.dp else 18.dp))
                .background(Color(0xFF0B0B0D))
                .testTag("exercise_video_surface")
        ) {
            // Poster thumbnail layer under video surface while preparing
            if (!activeAsset.thumbnailUrl.isNullOrBlank()) {
                AsyncImage(
                    model = ImageRequest.Builder(context)
                        .data(activeAsset.thumbnailUrl)
                        .crossfade(true)
                        .build(),
                    imageLoader = imageLoader,
                    contentDescription = "$exerciseTitle thumbnail",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize()
                )
            }

            AndroidView(
                factory = { ctx ->
                    PlayerView(ctx).apply {
                        useController = false
                        resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                        setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER)
                        layoutParams = ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                        player = exoPlayer
                    }
                },
                update = { view ->
                    if (view.player !== exoPlayer) {
                        view.player = exoPlayer
                    }
                },
                modifier = Modifier
                    .fillMaxSize()
                    .clickable {
                        if (exoPlayer.isPlaying) exoPlayer.pause() else exoPlayer.play()
                    }
            )

            // Bottom subtle dark gradient scrim for readability of controls
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .height(64.dp)
                    .background(
                        Brush.verticalGradient(
                            listOf(Color.Transparent, Color(0xCC0A0A0C))
                        )
                    )
            )

            // Top-right fullscreen toggle only (keeps video frame unobstructed)
            Surface(
                shape = CircleShape,
                color = Color(0xB8141414),
                border = BorderStroke(1.dp, ForgePalette.ObsidianBorder),
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(10.dp)
                    .clickable { fullscreenOpen = !inFullscreen }
            ) {
                Icon(
                    imageVector = if (inFullscreen) Icons.Rounded.Close else Icons.Rounded.Fullscreen,
                    contentDescription = if (inFullscreen) "Exit fullscreen" else "Fullscreen",
                    tint = Color.White,
                    modifier = Modifier
                        .padding(8.dp)
                        .size(20.dp)
                )
            }

            if (isBuffering && errorMsg == null) {
                CircularProgressIndicator(
                    color = ForgePalette.CrimsonTextBright,
                    strokeWidth = 2.5.dp,
                    modifier = Modifier
                        .align(Alignment.Center)
                        .size(34.dp)
                )
            }

            if (errorMsg != null) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = Color(0xE6141414),
                    border = BorderStroke(1.dp, ForgePalette.CrimsonBorder),
                    modifier = Modifier
                        .align(Alignment.Center)
                        .padding(horizontal = 20.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = errorMsg!!,
                            style = MaterialTheme.typography.bodySmall,
                            color = Color.White
                        )
                        OutlinedButton(
                            onClick = { retryNonce++ },
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                        ) {
                            Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Retry Video")
                        }
                    }
                }
            }
        }
    }

    @Composable
    fun PlayerControlsBar() {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    shape = CircleShape,
                    color = ForgePalette.ObsidianElevated,
                    border = BorderStroke(1.dp, ForgePalette.CrimsonBorder.copy(alpha = 0.45f))
                ) {
                    Text(
                        text = buildString {
                            append(activeAsset.cameraAngle ?: "Demo")
                            activeAsset.variation?.let { v -> append(" · $v") }
                        },
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = Color.White,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                    )
                }
                if (durationMs > 0) {
                    Text(
                        text = "${formatVideoMs(positionMs)} / ${formatVideoMs(durationMs)}",
                        style = MaterialTheme.typography.labelSmall.copy(fontFamily = ForgeNumericFont),
                        color = cs.onSurfaceVariant
                    )
                }
            }

            if (durationMs > 0) {
                val frac = (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)
                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(22.dp)
                        .pointerInput(durationMs) {
                            detectTapGestures { offset ->
                                val ratio = (offset.x / size.width.toFloat()).coerceIn(0f, 1f)
                                val target = (ratio * durationMs).toLong()
                                positionMs = target
                                exoPlayer.seekTo(target)
                            }
                        }
                        .pointerInput(durationMs) {
                            detectHorizontalDragGestures { change, _ ->
                                change.consume()
                                val ratio = (change.position.x / size.width.toFloat()).coerceIn(0f, 1f)
                                val target = (ratio * durationMs).toLong()
                                positionMs = target
                                exoPlayer.seekTo(target)
                            }
                        }
                ) {
                    val trackH = 4.dp.toPx()
                    val yCenter = size.height / 2f
                    val top = yCenter - trackH / 2f
                    drawRoundRect(
                        color = Color(0xFF2D2D33),
                        topLeft = Offset(0f, top),
                        size = Size(size.width, trackH),
                        cornerRadius = CornerRadius(trackH / 2f)
                    )
                    val activeW = (size.width * frac).coerceAtLeast(trackH)
                    drawRoundRect(
                        color = Color(0xFF9C2019),
                        topLeft = Offset(0f, top),
                        size = Size(activeW, trackH),
                        cornerRadius = CornerRadius(trackH / 2f)
                    )
                    val knobX = (size.width * frac).coerceIn(6.dp.toPx(), size.width - 6.dp.toPx())
                    drawCircle(color = Color.White, radius = 6.5.dp.toPx(), center = Offset(knobX, yCenter))
                    drawCircle(color = Color(0xFFCF3A32), radius = 4.5.dp.toPx(), center = Offset(knobX, yCenter))
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (onPreviousInPlaylist != null) {
                        IconButton(onClick = onPreviousInPlaylist, modifier = Modifier.size(40.dp)) {
                            Icon(Icons.Rounded.SkipPrevious, contentDescription = "Previous exercise", tint = cs.onSurface)
                        }
                    }
                    Surface(
                        shape = CircleShape,
                        color = ForgePalette.CrimsonPrimary,
                        modifier = Modifier
                            .size(42.dp)
                            .clickable {
                                if (exoPlayer.isPlaying) exoPlayer.pause() else {
                                    if (exoPlayer.playbackState == Player.STATE_ENDED) exoPlayer.seekTo(0)
                                    exoPlayer.play()
                                }
                            }
                            .testTag("video_play_pause_button")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = if (isPlaying) "Pause" else "Play",
                                tint = Color.White
                            )
                        }
                    }
                    if (onNextInPlaylist != null) {
                        IconButton(onClick = onNextInPlaylist, modifier = Modifier.size(40.dp)) {
                            Icon(Icons.Rounded.SkipNext, contentDescription = "Next exercise", tint = cs.onSurface)
                        }
                    }
                    IconButton(onClick = { exoPlayer.seekTo(0); exoPlayer.play() }, modifier = Modifier.size(40.dp)) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Replay", tint = cs.onSurfaceVariant)
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    // Speed toggle
                    val nextSpeed = when {
                        speed < 0.7f -> 0.75f
                        speed < 0.9f -> 1.0f
                        speed < 1.15f -> 1.25f
                        else -> 0.5f
                    }
                    Surface(
                        shape = CircleShape,
                        color = forge.pillSurface,
                        modifier = Modifier.clickable { speed = nextSpeed }
                    ) {
                        Text(
                            text = if (speed == 1.0f) "1×" else "${speed}×",
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontFamily = ForgeNumericFont,
                                fontWeight = FontWeight.Bold
                            ),
                            color = cs.onSurface,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                        )
                    }
                    IconButton(onClick = { isLooping = !isLooping }, modifier = Modifier.size(38.dp)) {
                        Icon(
                            Icons.Rounded.Loop,
                            contentDescription = "Loop",
                            tint = if (isLooping) ForgePalette.CrimsonTextBright else cs.onSurfaceVariant
                        )
                    }
                    IconButton(onClick = { isMuted = !isMuted }, modifier = Modifier.size(38.dp)) {
                        Icon(
                            imageVector = if (isMuted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                            contentDescription = if (isMuted) "Unmute" else "Mute",
                            tint = cs.onSurfaceVariant
                        )
                    }
                }
            }
        }
    }

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        PlayerViewport(
            viewportModifier = Modifier
                .fillMaxWidth()
                .then(
                    if (compactMode) Modifier.height(180.dp)
                    else Modifier.aspectRatio(16f / 10f)
                ),
            inFullscreen = false
        )

        PlayerControlsBar()

        if (videoAssets.size > 1) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                val seenLabels = mutableMapOf<String, Int>()
                videoAssets.forEachIndexed { idx, asset ->
                    val raw = asset.cameraAngle?.takeIf { it.isNotBlank() }
                        ?: asset.variation?.takeIf { it.isNotBlank() }
                        ?: "Angle ${idx + 1}"
                    val count = (seenLabels[raw] ?: 0) + 1
                    seenLabels[raw] = count
                    val label = if (videoAssets.count {
                            (it.cameraAngle?.takeIf { s -> s.isNotBlank() } ?: it.variation?.takeIf { s -> s.isNotBlank() } ?: "") == raw
                        } > 1) "$raw · #$count" else raw
                    FilterChip(
                        selected = idx == selectedIndex,
                        onClick = { selectedIndex = idx },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = ForgePalette.CrimsonGlow.copy(alpha = 0.36f),
                            selectedLabelColor = Color.White
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = idx == selectedIndex,
                            selectedBorderColor = ForgePalette.CrimsonBorder,
                            borderColor = forge.border
                        ),
                        label = { Text(label, fontSize = 11.sp) }
                    )
                }
            }
        }
    }

    if (fullscreenOpen) {
        Dialog(
            onDismissRequest = { fullscreenOpen = false },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Surface(
                color = Color.Black,
                modifier = Modifier.fillMaxSize()
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(12.dp),
                    verticalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = exerciseTitle,
                        style = MaterialTheme.typography.titleMedium,
                        color = Color.White,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 6.dp)
                    )
                    PlayerViewport(
                        viewportModifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        inFullscreen = true
                    )
                    Spacer(Modifier.height(8.dp))
                    PlayerControlsBar()
                }
            }
        }
    }
}

private fun formatVideoMs(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val mins = totalSec / 60L
    val secs = totalSec % 60L
    return "$mins:${secs.toString().padStart(2, '0')}"
}
