// Recipe video player with real playback controls.
// Reuses the existing `video_player` infrastructure used by exercises_tab.dart.
//
// Only navigated to when a recipe actually carries a video URL. Recipes without
// one show their written steps instead (see nutrition_screen.dart), so this
// screen never sits behind a dead "Watch" button.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../visual/tokens/forge_visual_tokens.dart';

class RecipeVideoPlayerScreen extends StatefulWidget {
  const RecipeVideoPlayerScreen({
    super.key,
    required this.videoUrl,
    required this.recipeTitle,
  });

  final String videoUrl;
  final String recipeTitle;

  @override
  State<RecipeVideoPlayerScreen> createState() => _RecipeVideoPlayerScreenState();
}

class _RecipeVideoPlayerScreenState extends State<RecipeVideoPlayerScreen> {
  VideoPlayerController? _controller;
  bool _initialized = false;
  bool _hasError = false;
  String? _errorMessage;
  Timer? _hideControlsTimer;
  bool _showControls = true;
  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;

  @override
  void initState() {
    super.initState();
    _initializeVideo();
  }

  Future<void> _initializeVideo() async {
    setState(() {
      _hasError = false;
      _errorMessage = null;
      _initialized = false;
    });
    final old = _controller;
    _controller = null;
    old?.removeListener(_videoListener);
    await old?.dispose();
    if (!mounted) return;

    try {
      final controller = VideoPlayerController.networkUrl(
        Uri.parse(widget.videoUrl),
      );
      _controller = controller;
      await controller.initialize();
      if (!mounted) return;
      controller.addListener(_videoListener);
      setState(() {
        _initialized = true;
        _duration = controller.value.duration;
        _position = Duration.zero;
      });
      await controller.play();
      if (mounted) _startHideControlsTimer();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _hasError = true;
        _errorMessage = 'The video could not be loaded. Check your connection and try again.';
      });
    }
  }

  void _videoListener() {
    if (!mounted || _controller == null) return;
    final value = _controller!.value;
    if (value.hasError) {
      setState(() {
        _hasError = true;
        _errorMessage = 'Playback stopped unexpectedly. Try again.';
      });
      return;
    }
    if (value.duration != _duration || value.position != _position) {
      setState(() {
        _duration = value.duration;
        _position = value.position;
      });
    }
  }

  void _startHideControlsTimer() {
    _hideControlsTimer?.cancel();
    _hideControlsTimer = Timer(const Duration(seconds: 3), () {
      if (!mounted) return;
      if (_controller?.value.isPlaying == true) {
        setState(() => _showControls = false);
      }
    });
  }

  void _toggleControls() {
    setState(() => _showControls = !_showControls);
    if (_showControls) _startHideControlsTimer();
  }

  Future<void> _togglePlayPause() async {
    final controller = _controller;
    if (controller == null || !_initialized) return;
    if (controller.value.isPlaying) {
      await controller.pause();
      _hideControlsTimer?.cancel();
      if (mounted) setState(() => _showControls = true);
      return;
    }
    if (controller.value.isCompleted) await controller.seekTo(Duration.zero);
    if (!mounted) return;
    await controller.play();
    if (!mounted) return;
    setState(() {});
    _startHideControlsTimer();
  }

  void _seekTo(Duration position) {
    final controller = _controller;
    if (controller == null) return;
    final clamped = position < Duration.zero
        ? Duration.zero
        : (position > _duration ? _duration : position);
    controller.seekTo(clamped);
    setState(() => _position = clamped);
    _startHideControlsTimer();
  }

  void _skipForward() => _seekTo(_position + const Duration(seconds: 10));

  void _skipBackward() => _seekTo(_position - const Duration(seconds: 10));

  String _formatDuration(Duration d) {
    String two(int n) => n.toString().padLeft(2, '0');
    final hours = d.inHours;
    final minutes = d.inMinutes.remainder(60);
    final seconds = d.inSeconds.remainder(60);
    if (hours > 0) {
      return '${two(hours)}:${two(minutes)}:${two(seconds)}';
    }
    return '${two(minutes)}:${two(seconds)}';
  }

  @override
  void dispose() {
    _hideControlsTimer?.cancel();
    _controller?.removeListener(_videoListener);
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Stack(
          children: [
            Positioned.fill(
              child: Center(
                 child: _hasError
                     ? _buildErrorState()
                     : _initialized && _controller != null
                    ? AspectRatio(
                        aspectRatio: _controller!.value.aspectRatio > 0
                            ? _controller!.value.aspectRatio
                            : 16 / 9,
                        child: VideoPlayer(_controller!),
                      )
                     : _buildLoadingState(),
              ),
            ),
            if (_initialized && !_hasError)
              Positioned.fill(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: _toggleControls,
                  child: AnimatedOpacity(
                    opacity: _showControls ? 1 : 0,
                    duration: const Duration(milliseconds: 200),
                     child: IgnorePointer(
                       ignoring: !_showControls,
                       child: _buildControlsOverlay(),
                     ),
                  ),
                ),
              ),
               Positioned(
                top: 8,
                left: 8,
                child: SafeArea(
                  child: IconButton(
                    icon: const Icon(Icons.arrow_back, color: Colors.white),
                    tooltip: 'Back',
                    onPressed: () => Navigator.of(context).maybePop(),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildLoadingState() {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const CircularProgressIndicator(
          color: ForgeVisual.lime,
          strokeWidth: 3,
        ),
        const SizedBox(height: 16),
        Text('Loading video…', style: ForgeVisual.bodyMuted),
      ],
    );
  }

  Widget _buildErrorState() {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.videocam_off_outlined, size: 48, color: ForgeVisual.rose),
          const SizedBox(height: 16),
          Text(
            'Unable to play this video',
            style: ForgeVisual.headline.copyWith(fontSize: 18, color: ForgeVisual.textPrimary),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 8),
          Text(
            _errorMessage ?? 'The video may be unavailable or in an unsupported format.',
            style: ForgeVisual.bodyMuted,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: _initializeVideo,
            icon: const Icon(Icons.refresh, size: 18),
            label: const Text('Retry'),
          ),
        ],
      ),
    );
  }

  Widget _buildControlsOverlay() {
    final controller = _controller!;
    final isPlaying = controller.value.isPlaying;
    final progress = _duration.inMilliseconds > 0
        ? (_position.inMilliseconds / _duration.inMilliseconds).clamp(0.0, 1.0)
        : 0.0;
    final atEnd = _duration > Duration.zero && _position >= _duration;

    return Container(
      color: Colors.black.withValues(alpha: 0.18),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            children: [
               const SizedBox(width: 46),
               Expanded(
                child: Text(
                  widget.recipeTitle,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              IconButton(
                icon: const Icon(Icons.replay_10, color: Colors.white, size: 30),
                tooltip: 'Back 10 seconds',
                onPressed: _skipBackward,
              ),
              const SizedBox(width: 8),
               Semantics(
                 label: isPlaying ? 'Pause' : (atEnd ? 'Replay' : 'Play'),
                 button: true,
                 child: GestureDetector(
                   onTap: _togglePlayPause,
                   child: Container(
                     width: 64,
                     height: 64,
                     decoration: BoxDecoration(
                       color: Colors.black.withValues(alpha: 0.55),
                       shape: BoxShape.circle,
                       border: Border.all(color: Colors.white24),
                     ),
                     child: Center(
                       child: Icon(
                         isPlaying
                             ? Icons.pause
                             : (atEnd ? Icons.replay : Icons.play_arrow),
                         color: Colors.white,
                         size: 34,
                       ),
                     ),
                   ),
                 ),
               ),
              const SizedBox(width: 8),
              IconButton(
                icon: const Icon(Icons.forward_10, color: Colors.white, size: 30),
                tooltip: 'Forward 10 seconds',
                onPressed: _skipForward,
              ),
            ],
          ),
          Column(
            children: [
              SliderTheme(
                data: SliderTheme.of(context).copyWith(
                  activeTrackColor: ForgeVisual.lime,
                  inactiveTrackColor: Colors.white24,
                  thumbColor: ForgeVisual.lime,
                  overlayColor: ForgeVisual.lime.withValues(alpha: 0.2),
                  trackHeight: 3,
                  thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 7),
                ),
                child: Slider(
                  value: progress,
                  onChanged: (value) {
                    _seekTo(Duration(
                      milliseconds: (value * _duration.inMilliseconds).round(),
                    ));
                  },
                ),
              ),
              Row(
                children: [
                  Text(
                    '${_formatDuration(_position)} / ${_formatDuration(_duration)}',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const Spacer(),
                  IconButton(
                    icon: Icon(
                      controller.value.volume > 0 ? Icons.volume_up : Icons.volume_off,
                      color: Colors.white,
                      size: 22,
                    ),
                    tooltip: controller.value.volume > 0 ? 'Mute' : 'Unmute',
                    onPressed: () {
                      controller.setVolume(controller.value.volume > 0 ? 0 : 1);
                      setState(() {});
                    },
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }
}
