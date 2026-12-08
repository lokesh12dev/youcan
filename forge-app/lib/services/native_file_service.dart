import 'dart:io';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

class PickedNativeFile {
  const PickedNativeFile({
    required this.bytes,
    required this.filename,
    required this.mimeType,
  });

  final Uint8List bytes;
  final String filename;
  final String mimeType;
}

class NativeFileService {
  static const MethodChannel _channel = MethodChannel('forge/native_files');

  static String _sanitizeFilename(String raw) {
    final base = raw.split(Platform.pathSeparator).last.trim();
    final safe = base.replaceAll(RegExp(r'[^A-Za-z0-9._-]'), '_');
    return safe.isEmpty ? 'youcan_document.pdf' : safe;
  }

  /// Writes [bytes] into the application documents directory and opens the
  /// native share/save sheet when available. Returns the saved file path and
  /// whether a native share sheet was presented.
  static Future<({String path, bool shared})> saveAndShareBytes({
    required List<int> bytes,
    required String filename,
  }) async {
    final dir = await getApplicationDocumentsDirectory();
    final safeName = _sanitizeFilename(filename);
    final file = File('${dir.path}/$safeName');
    await file.writeAsBytes(bytes, flush: true);
    var shared = false;
    try {
      final ok = await _channel.invokeMethod<bool>('shareFile', {
        'path': file.path,
      });
      shared = ok == true;
    } on MissingPluginException {
      shared = false;
    } on PlatformException {
      shared = false;
    }
    return (path: file.path, shared: shared);
  }

  /// Picks a photo via PHPicker on iOS or a PDF document via UIDocumentPicker.
  /// Returns null when cancelled or unavailable on the current platform/test harness.
  static Future<PickedNativeFile?> pickAttachment({
    required String kind,
  }) async {
    try {
      final method = kind == 'PHOTO' ? 'pickImage' : 'pickDocument';
      final raw = await _channel.invokeMapMethod<String, dynamic>(method);
      if (raw == null) return null;
      final path = raw['path']?.toString();
      final bytesArg = raw['bytes'];
      Uint8List? bytes;
      if (bytesArg is Uint8List) {
        bytes = bytesArg;
      } else if (path != null && path.isNotEmpty) {
        final file = File(path);
        if (await file.exists()) {
          bytes = await file.readAsBytes();
        }
      }
      if (bytes == null || bytes.isEmpty) return null;
      final filename = _sanitizeFilename(
        (raw['filename'] ?? (kind == 'PHOTO' ? 'photo.jpg' : 'document.pdf'))
            .toString(),
      );
      final mimeType = (raw['mimeType'] ??
              (kind == 'PHOTO' ? 'image/jpeg' : 'application/pdf'))
          .toString();
      return PickedNativeFile(
        bytes: bytes,
        filename: filename,
        mimeType: mimeType,
      );
    } on MissingPluginException {
      return null;
    } on PlatformException {
      return null;
    }
  }
}
