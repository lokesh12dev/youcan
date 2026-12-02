import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../core/config/app_config.dart';

class SpaceChatMessage {
  SpaceChatMessage({
    required this.id,
    required this.senderId,
    required this.receiverId,
    required this.type,
    required this.body,
    this.title = '',
    this.isPending = false,
    this.isRead = false,
  });

  final String id;
  final String senderId;
  final String receiverId;
  final String type;
  final String body;
  final String title;
  bool isPending;
  bool isRead;

  factory SpaceChatMessage.fromJson(Map<String, dynamic> json) {
    String parsedTitle = '';
    final meta = json['metadataJson'];
    if (meta is String && meta.isNotEmpty) {
      try {
        final decoded = jsonDecode(meta) as Map<String, dynamic>;
        parsedTitle = (decoded['title'] ?? '').toString();
      } catch (_) {}
    }
    return SpaceChatMessage(
      id: (json['id'] ?? '').toString(),
      senderId: (json['senderId'] ?? '').toString(),
      receiverId: (json['receiverId'] ?? '').toString(),
      type: (json['type'] ?? 'TEXT').toString(),
      body: (json['body'] ?? '').toString(),
      title: parsedTitle,
      isRead: json['readAt'] != null,
    );
  }
}

/// Shared conversation store so messages between Client and Trainer
/// stay 100% synced in-app across role switches and with the backend.
class SpaceMessageStore {
  SpaceMessageStore._();
  static final SpaceMessageStore instance = SpaceMessageStore._();

  final Map<String, List<SpaceChatMessage>> _threads = {
    'Lokesh': [
      SpaceChatMessage(
        id: 'm1',
        senderId: 'trainer',
        receiverId: 'client',
        type: 'WORKOUT_CARD',
        title: 'Assigned: Beginner Push Day A',
        body: '3×10 Incline DB Press, 3×12 Lateral Raise. Tap Start to launch AI Form Cam.',
        isRead: true,
      ),
      SpaceChatMessage(
        id: 'm2',
        senderId: 'client',
        receiverId: 'trainer',
        type: 'TEXT',
        body: 'Hey Coach Arun! I tried the Incline DB Press today, but I felt a little tightness in my front shoulder on the last 2 reps instead of my upper chest. Should I drop the weight?',
        isRead: true,
      ),
      SpaceChatMessage(
        id: 'm3',
        senderId: 'trainer',
        receiverId: 'client',
        type: 'TEXT',
        body: 'Good catch telling me early! Lower the bench angle to 30° and tuck your elbows to 45° instead of flaring them out. Drop from 12.5kg to 10kg for 2 sessions so your upper pecs take the load.',
        isRead: true,
      ),
      SpaceChatMessage(
        id: 'm4',
        senderId: 'client',
        receiverId: 'trainer',
        type: 'MEAL_PHOTO',
        title: 'Lunch · Chicken & Rice',
        body: 'Logged via OpenNutriTracker · 760 kcal · 48g Protein. Also had a banana pre-workout.',
        isRead: true,
      ),
      SpaceChatMessage(
        id: 'm5',
        senderId: 'trainer',
        receiverId: 'client',
        type: 'VIDEO_CARD',
        title: 'Form Fix: Lat Pulldown',
        body: 'Solid protein intake! Here is a quick cue for tomorrow\'s Pull Day: keep chest up and pull elbows to hips—avoid lower back swing.',
        isRead: true,
      ),
    ],
  };

  List<SpaceChatMessage> messagesFor(String clientKey) {
    return _threads.putIfAbsent(clientKey, () => [
      SpaceChatMessage(
        id: 'init-$clientKey',
        senderId: 'trainer',
        receiverId: 'client',
        type: 'TEXT',
        body: 'Welcome to your private coaching space, $clientKey! Drop your meal photos, check-ins, or form questions here anytime.',
        isRead: true,
      ),
    ]);
  }

  void addIfAbsent(String clientKey, SpaceChatMessage msg) {
    final list = messagesFor(clientKey);
    if (!list.any((m) => m.id == msg.id)) {
      list.add(msg);
    }
  }
}

class SpaceService {
  SpaceService({String? baseUrl}) : baseUrl = baseUrl ?? AppConfig.socketBaseUrl;

  final String baseUrl;
  io.Socket? _socket;

  void connect({
    required String userId,
    required void Function(SpaceChatMessage msg) onMessage,
    void Function(bool isTyping)? onPeerTyping,
  }) {
    _socket?.dispose();
    _socket = io.io(
      '$baseUrl/space',
      io.OptionBuilder()
          .setTransports(['websocket'])
          .disableAutoConnect()
          .build(),
    );

    _socket!.onConnect((_) {
      _socket!.emit('join', {'userId': userId});
    });

    _socket!.on('message:new', (data) {
      if (data is Map<String, dynamic>) {
        onMessage(SpaceChatMessage.fromJson(data));
      }
    });

    _socket!.on('typing', (data) {
      if (data is Map && onPeerTyping != null) {
        onPeerTyping(data['isTyping'] == true);
      }
    });

    _socket!.connect();
  }

  void sendTyping(String senderId, String receiverId, bool isTyping) {
    _socket?.emit('typing', {
      'senderId': senderId,
      'receiverId': receiverId,
      'isTyping': isTyping,
    });
  }

  Future<List<SpaceChatMessage>> fetchMessages({
    required String userId,
    required String peerId,
  }) async {
    try {
      final uri = Uri.parse('$baseUrl/api/v1/space/messages').replace(
        queryParameters: {'userId': userId, 'peerId': peerId},
      );
      final res = await http.get(uri).timeout(const Duration(seconds: 3));
      if (res.statusCode == 200) {
        final list = jsonDecode(res.body) as List;
        return list
            .map((e) => SpaceChatMessage.fromJson(e as Map<String, dynamic>))
            .toList();
      }
    } catch (_) {}
    return [];
  }

  Future<bool> sendMessage({
    required String senderId,
    required String receiverId,
    required String type,
    required String body,
    String? title,
  }) async {
    final payload = {
      'senderId': senderId,
      'receiverId': receiverId,
      'type': type,
      'body': body,
      if (title != null && title.isNotEmpty)
        'metadataJson': jsonEncode({'title': title}),
    };

    try {
      final res = await http
          .post(
            Uri.parse('$baseUrl/api/v1/space/messages'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(payload),
          )
          .timeout(const Duration(seconds: 3));
      if (res.statusCode == 200 || res.statusCode == 201) {
        return true;
      }
    } catch (_) {}

    if (_socket?.connected == true) {
      _socket!.emit('message:send', payload);
      return true;
    }
    return false;
  }

  Future<List<Map<String, dynamic>>> fetchTrainerRoster({String? trainerId}) async {
    try {
      final uri = Uri.parse('$baseUrl/api/v1/space/trainer/roster').replace(
        queryParameters: {if (trainerId != null && trainerId.isNotEmpty) 'trainerId': trainerId},
      );
      final res = await http.get(uri).timeout(const Duration(seconds: 3));
      if (res.statusCode == 200) {
        return List<Map<String, dynamic>>.from(jsonDecode(res.body) as List);
      }
    } catch (_) {}
    return [];
  }

  Future<bool> allocatePlan({
    required String trainerId,
    required String clientId,
    required String cardType,
    required String title,
    required String summary,
  }) async {
    try {
      final res = await http
          .post(
            Uri.parse('$baseUrl/api/v1/space/trainer/allocate'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({
              'trainerId': trainerId,
              'clientId': clientId,
              'cardType': cardType,
              'title': title,
              'summary': summary,
            }),
          )
          .timeout(const Duration(seconds: 3));
      return res.statusCode == 200 || res.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  void dispose() {
    _socket?.dispose();
  }
}
