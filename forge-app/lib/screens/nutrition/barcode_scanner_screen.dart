import 'dart:async';

import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

/// Live camera barcode scanning for packaged food labels.
///
/// Returns the numeric EAN/UPC string through [Navigator.pop]. There is no
/// simulated scan: when the camera is unavailable (simulator, denied
/// permission) the screen says so and the caller keeps the manual barcode
/// field available.
class BarcodeScannerScreen extends StatefulWidget {
  const BarcodeScannerScreen({super.key});

  @override
  State<BarcodeScannerScreen> createState() => _BarcodeScannerScreenState();
}

class _BarcodeScannerScreenState extends State<BarcodeScannerScreen>
    with WidgetsBindingObserver {
  late final MobileScannerController _controller;
  bool _handled = false;
  String? _hint;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _controller = MobileScannerController(
      detectionSpeed: DetectionSpeed.noDuplicates,
      formats: const [
        BarcodeFormat.ean13,
        BarcodeFormat.ean8,
        BarcodeFormat.upcA,
        BarcodeFormat.upcE,
      ],
    );
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_controller.dispose());
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_controller.value.hasCameraPermission || _handled) return;
    if (state == AppLifecycleState.resumed) {
      unawaited(_controller.start());
    } else if (state == AppLifecycleState.inactive) {
      unawaited(_controller.stop());
    }
  }

  void _onDetect(BarcodeCapture capture) {
    if (_handled) return;
    for (final barcode in capture.barcodes) {
      final raw = barcode.rawValue?.trim();
      if (raw == null || raw.isEmpty) continue;
      if (!RegExp(r'^\d{8,14}$').hasMatch(raw)) {
        if (mounted) {
          setState(() {
            _hint =
                'That code is not a food barcode (expected 8–14 digits). '
                'Try the EAN/UPC barcode on the label.';
          });
        }
        continue;
      }
      _handled = true;
      if (!mounted || ModalRoute.of(context)?.isCurrent != true) return;
      Navigator.of(context).pop(raw);
      return;
    }
  }

  Widget _errorBuilder(BuildContext context, MobileScannerException error) {
    final denied = error.errorCode == MobileScannerErrorCode.permissionDenied;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              denied ? Icons.no_photography_outlined : Icons.videocam_off,
              color: Colors.white70,
              size: 42,
            ),
            const SizedBox(height: 14),
            Text(
              denied
                  ? 'Camera access is off'
                  : 'Camera scanning is unavailable on this device',
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 17,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              denied
                  ? 'Allow camera access for YOUCAN in device settings, then '
                        'reopen this screen. You can also type the barcode number '
                        'from the label instead.'
                  : 'Use the manual barcode field and type the number printed '
                        'under the barcode.',
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.white70, height: 1.4),
            ),
            const SizedBox(height: 18),
            OutlinedButton(
              onPressed: () => Navigator.of(context).maybePop(),
              style: OutlinedButton.styleFrom(foregroundColor: Colors.white),
              child: const Text('Enter it manually'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: const Text('Scan a barcode'),
      ),
      body: MobileScanner(
        controller: _controller,
        useAppLifecycleState: false,
        onDetect: _onDetect,
        errorBuilder: _errorBuilder,
        placeholderBuilder: (_) => const Center(
          child: CircularProgressIndicator(semanticsLabel: 'Starting camera'),
        ),
        overlayBuilder: (context, constraints) => Stack(
          fit: StackFit.expand,
          children: [
            IgnorePointer(
              child: CustomPaint(
                painter: _ScanWindowPainter(
                  window: _scanWindowFor(constraints.biggest),
                ),
                size: constraints.biggest,
              ),
            ),
            Positioned(
              left: 24,
              right: 24,
              bottom: 12,
              child: SafeArea(
                top: false,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (_hint != null) ...[
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 10,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.72),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          _hint!,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12.5,
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                    ],
                    Text(
                      'Point the camera at the barcode on the pack. '
                      'Values are read from Open Food Facts and stay editable '
                      'before you save.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.82),
                        fontSize: 12.5,
                        height: 1.4,
                      ),
                    ),
                    const SizedBox(height: 14),
                    ValueListenableBuilder<MobileScannerState>(
                      valueListenable: _controller,
                      builder: (context, state, _) {
                        final torchOn = state.torchState == TorchState.on;
                        return IconButton.filledTonal(
                          tooltip: torchOn ? 'Turn torch off' : 'Turn torch on',
                          onPressed: state.torchState == TorchState.unavailable
                              ? null
                              : () => _controller.toggleTorch(),
                          icon: Icon(
                            torchOn ? Icons.flash_on : Icons.flash_off,
                            color: Colors.white,
                          ),
                        );
                      },
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Rect _scanWindowFor(Size size) {
    final width = size.width * 0.82;
    final height = width * 0.55;
    return Rect.fromCenter(
      center: Offset(size.width / 2, size.height * 0.42),
      width: width,
      height: height,
    );
  }
}

class _ScanWindowPainter extends CustomPainter {
  const _ScanWindowPainter({required this.window});

  final Rect window;

  @override
  void paint(Canvas canvas, Size size) {
    final scrim = Paint()..color = Colors.black.withValues(alpha: 0.58);
    final outer = Path()..addRect(Offset.zero & size);
    final inner = Path()
      ..addRRect(RRect.fromRectAndRadius(window, const Radius.circular(18)));
    canvas.drawPath(
      Path.combine(PathOperation.difference, outer, inner),
      scrim,
    );
    final border = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2;
    canvas.drawRRect(
      RRect.fromRectAndRadius(window, const Radius.circular(18)),
      border,
    );
  }

  @override
  bool shouldRepaint(_ScanWindowPainter oldDelegate) =>
      oldDelegate.window != window;
}
