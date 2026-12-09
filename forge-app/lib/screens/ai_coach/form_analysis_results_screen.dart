import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';

class FormAnalysisResultsScreen extends StatefulWidget {
  const FormAnalysisResultsScreen({
    super.key,
    required this.api,
    required this.sessionId,
  });

  final ForgeApiClient api;
  final String sessionId;

  @override
  State<FormAnalysisResultsScreen> createState() => _FormAnalysisResultsScreenState();
}

class _FormAnalysisResultsScreenState extends State<FormAnalysisResultsScreen> {
  Map<String, dynamic>? _session;
  VideoPlayerController? _videoController;
  bool _videoReady = false;
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadSession();
  }

  Future<void> _loadSession() async {
    try {
      final session = await widget.api.fetchFormSession(widget.sessionId);
      if (!mounted) return;
      setState(() {
        _session = session;
        _loading = false;
        if (_session!['videoUrl'] != null) {
          _initVideoPlayer(_session!['videoUrl'] as String);
        }
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Failed to load analysis: $e';
        _loading = false;
      });
    }
  }

  void _initVideoPlayer(String videoUrl) {
    try {
      _videoController = VideoPlayerController.networkUrl(
        Uri.parse(videoUrl),
      );
      _videoController!.initialize().then((_) {
        if (!mounted) return;
        _videoController!.setLooping(true);
        setState(() => _videoReady = true);
      }).catchError((e) {
        if (!mounted) return;
        setState(() => _videoReady = false);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _videoReady = false);
    }
  }

  @override
  void dispose() {
    _videoController?.dispose();
    super.dispose();
  }

  Map<String, int> _parseFaultsJson(String? jsonStr) {
    if (jsonStr == null || jsonStr.isEmpty) return {};
    try {
      final decoded = jsonDecode(jsonStr) as Map<String, dynamic>;
      return decoded.map((k, v) => MapEntry(k, v as int));
    } catch (_) {
      return {};
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return Scaffold(
        backgroundColor: ForgeColors.charcoal,
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    if (_error != null) {
      return Scaffold(
        backgroundColor: ForgeColors.charcoal,
        appBar: AppBar(
          backgroundColor: ForgeColors.charcoal,
          foregroundColor: Colors.white,
          title: const Text('Form Analysis'),
        ),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.error_outline, size: 48, color: ForgeColors.danger),
                const SizedBox(height: 16),
                Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white)),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: _loadSession,
                  child: const Text('Retry'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final session = _session!;
    final exerciseName = session['exerciseName'] as String? ?? 'Exercise';
    final totalReps = session['totalReps'] as int? ?? 0;
    final avgFormScore = session['avgFormScore'] as int? ?? 0;
    final faults = _parseFaultsJson(session['faultsJson'] as String?);
    final createdAt = session['createdAt'] as String? ?? '';

    return Scaffold(
      backgroundColor: ForgeColors.charcoal,
      appBar: AppBar(
        backgroundColor: ForgeColors.charcoal,
        foregroundColor: Colors.white,
        title: const Text('Form Analysis', style: TextStyle(fontWeight: FontWeight.w800)),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Video player
            if (_videoReady && _videoController != null) ...[
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: AspectRatio(
                  aspectRatio: _videoController!.value.aspectRatio,
                  child: VideoPlayer(_videoController!),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  IconButton(
                    icon: Icon(_videoController!.value.isPlaying ? Icons.pause : Icons.play_arrow),
                    onPressed: () {
                      setState(() {
                        _videoController!.value.isPlaying
                            ? _videoController!.pause()
                            : _videoController!.play();
                      });
                    },
                  ),
                  TextButton(
                    onPressed: () async {
                      await _videoController!.setPlaybackSpeed(
                        _videoController!.value.playbackSpeed == 1.0 ? 0.5 : 1.0,
                      );
                    },
                    child: Text(_videoController!.value.playbackSpeed == 1.0 ? 'Slow Motion' : 'Normal Speed'),
                  ),
                ],
              ),
            ] else if (session['videoUrl'] != null) ...[
              Container(
                height: 200,
                decoration: BoxDecoration(
                  color: const Color(0xFF1F2022),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: const Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      CircularProgressIndicator(),
                      SizedBox(height: 12),
                      Text('Loading video...', style: TextStyle(color: Colors.white70)),
                    ],
                  ),
                ),
              ),
            ],

            const SizedBox(height: 20),

            // Header with exercise name and date
            Row(
              children: [
                Expanded(
                  child: Text(
                    exerciseName,
                    style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: Colors.white),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  decoration: BoxDecoration(
                    color: _scoreColor(avgFormScore).withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    '$avgFormScore/100',
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                      color: _scoreColor(avgFormScore),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              'Recorded: ${_formatDate(createdAt)}',
              style: const TextStyle(color: Colors.white60, fontSize: 13),
            ),

            const SizedBox(height: 20),

            // Stats row
            Row(
              children: [
                _StatCard(label: 'Reps', value: '$totalReps', icon: Icons.replay, color: ForgeColors.crimson),
                const SizedBox(width: 12),
                _StatCard(label: 'Score', value: '$avgFormScore/100', icon: Icons.grade, color: _scoreColor(avgFormScore)),
                const SizedBox(width: 12),
                _StatCard(label: 'Faults', value: '${faults.length}', icon: Icons.warning_amber, color: ForgeColors.danger),
              ],
            ),

            const SizedBox(height: 20),

            // Faults breakdown
            if (faults.isNotEmpty) ...[
              Text(
                'Detected Faults',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Colors.white),
              ),
              const SizedBox(height: 12),
              ...faults.entries.map((entry) => _FaultCard(
                fault: entry.key,
                count: entry.value,
              )),
              const SizedBox(height: 20),
            ],

            // Recommendations
            Text(
              'Recommendations',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Colors.white),
            ),
            const SizedBox(height: 12),
            _RecommendationCard(
              exercise: exerciseName,
              score: avgFormScore,
              faults: faults,
            ),

            const SizedBox(height: 20),

            // Action buttons
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => _shareWithCoach(exerciseName, totalReps, avgFormScore, faults),
                    icon: const Icon(Icons.send),
                    label: const Text('Share with Coach'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: ForgeColors.crimson,
                      foregroundColor: Colors.white,
                    ),
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(Icons.done),
                    label: const Text('Done'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Color _scoreColor(int score) {
    if (score >= 80) return ForgeColors.lime;
    if (score >= 60) return Colors.amber;
    return ForgeColors.danger;
  }

  String _formatDate(String iso) {
    try {
      final dt = DateTime.parse(iso);
      return '${dt.month}/${dt.day}/${dt.year} ${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
    } catch (_) {
      return iso;
    }
  }

  Future<void> _shareWithCoach(
    String exerciseName,
    int reps,
    int score,
    Map<String, int> faults,
  ) async {
    try {
      final coaches = await widget.api.fetchMemberCoaches();
      if (!mounted) return;
      if (coaches.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No assigned coach yet')),
        );
        return;
      }
      final coach = coaches.first;
      final peerId = coach['trainerId']?.toString() ?? '';
      final gymId = coach['gymId']?.toString();
      if (peerId.isEmpty) return;

      await widget.api.sendSpaceMessage(
        receiverId: peerId,
        gymId: gymId,
        type: 'FORM_CLIP',
        body: 'Form Analysis ($exerciseName): $reps reps · Score $score/100'
            '${faults.isNotEmpty ? ' · Faults: ${faults.keys.join(', ')}' : ''}',
        metadataJson: jsonEncode({
          'sessionId': widget.sessionId,
          'exercise': exerciseName,
          'reps': reps,
          'score': score,
        }),
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Shared with ${coach['trainerName'] ?? 'your coach'}')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Share failed: $e')),
      );
    }
  }
}

class _StatCard extends StatelessWidget {
  const _StatCard({
    required this.label,
    required this.value,
    required this.icon,
    required this.color,
  });

  final String label;
  final String value;
  final IconData icon;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: const Color(0xFF1F2022),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: color.withValues(alpha: 0.3)),
        ),
        child: Column(
          children: [
            Icon(icon, color: color, size: 24),
            const SizedBox(height: 8),
            Text(value, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: Colors.white)),
            Text(label, style: const TextStyle(fontSize: 12, color: Colors.white60)),
          ],
        ),
      ),
    );
  }
}

class _FaultCard extends StatelessWidget {
  const _FaultCard({required this.fault, required this.count});

  final String fault;
  final int count;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xCC991B1B),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: ForgeColors.danger.withValues(alpha: 0.4)),
      ),
      child: Row(
        children: [
          const Icon(Icons.warning_amber, color: Colors.white, size: 20),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(fault, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
                Text('Detected $count time${count > 1 ? 's' : ''}', style: const TextStyle(color: Colors.white70, fontSize: 12)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _RecommendationCard extends StatelessWidget {
  const _RecommendationCard({
    required this.exercise,
    required this.score,
    required this.faults,
  });

  final String exercise;
  final int score;
  final Map<String, int> faults;

  @override
  Widget build(BuildContext context) {
    final recommendations = <String>[];

    if (score >= 80) {
      recommendations.add('Excellent form! Consider adding weight or reps for progressive overload.');
    } else if (score >= 60) {
      recommendations.add('Good foundation. Focus on the faults below to reach the next level.');
    } else {
      recommendations.add('Form needs work. Prioritize fixing the most frequent faults before adding intensity.');
    }

    for (final entry in faults.entries) {
      final fault = entry.key.toLowerCase();
      if (fault.contains('chest collapsing') || fault.contains('forward lean')) {
        recommendations.add('Squat: Strengthen upper back with face pulls and band pull-aparts. Practice goblet squats to reinforce upright torso.');
      }
      if (fault.contains('hips sag') || fault.contains('pike')) {
        recommendations.add('Push-up: Build core stability with planks and dead bugs. Elevate hands to regress while maintaining straight body line.');
      }
      if (fault.contains('squatting the deadlift') || fault.contains('raise hips')) {
        recommendations.add('Deadlift: Practice hip hinge with RDLs. Focus on pushing hips back, not down. Hamstring flexibility may be limiting.');
      }
      if (fault.contains('lower-back arch') || fault.contains('squeeze glutes')) {
        recommendations.add('Overhead Press: Squeeze glutes and brace core before pressing. Reduce weight if arching persists. Try seated or half-kneeling variations.');
      }
    }

    if (recommendations.length == 1) {
      recommendations.add('Review the exercise cues in the library and practice with lighter weight.');
      recommendations.add('Record another set next session to track improvement.');
    }

    return Column(
      children: recommendations.map((rec) => Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: ForgeColors.crimsonDeep.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: ForgeColors.crimson.withValues(alpha: 0.3)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.lightbulb_outline, color: ForgeColors.crimsonGlow, size: 20),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                rec,
                style: const TextStyle(color: Colors.white, fontSize: 13, height: 1.4),
              ),
            ),
          ],
        ),
      )).toList(),
    );
  }
}