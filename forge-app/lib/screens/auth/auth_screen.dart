import 'dart:convert';

import 'package:flutter/material.dart';

import '../../models/user_role.dart';
import '../../services/api_client.dart';
import 'auth_view.dart';

class AuthScreen extends StatefulWidget {
  const AuthScreen({
    super.key,
    required this.api,
    required this.onAuthenticated,
    this.onSignedUp,
    this.initialNotice,
  });

  final ForgeApiClient api;
  final Future<void> Function(
    ForgeSession session,
    String accessToken,
    bool keepSignedIn,
  )
  onAuthenticated;

  /// Called only after a successful *account creation*, before the session is
  /// handed to the app. Lets the app record a device-local onboarding flag.
  final Future<void> Function(ForgeSession session)? onSignedUp;
  final String? initialNotice;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _name = TextEditingController();
  final _identifier = TextEditingController();
  final _password = TextEditingController();
  final _invite = TextEditingController();
  final _emailPattern = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');
  final _phonePattern = RegExp(r'^\+?[0-9 ()-]{7,24}$');

  bool _signUp = false;
  bool _keepSignedIn = false;
  bool _submitting = false;
  bool _obscurePassword = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _error = widget.initialNotice;
  }

  @override
  void dispose() {
    _name.dispose();
    _identifier.dispose();
    _password.dispose();
    _invite.dispose();
    super.dispose();
  }

  void _selectMode(bool signUp) {
    if (_submitting || _signUp == signUp) return;
    FocusScope.of(context).unfocus();
    _password.clear();
    setState(() {
      _signUp = signUp;
      _obscurePassword = true;
      _error = null;
    });
  }

  Future<void> _submit() async {
    if (_submitting) return;
    final name = _name.text.trim();
    final identifier = _identifier.text.trim();
    final password = _password.text;
    final invite = _invite.text.trim();
    final isEmail = _emailPattern.hasMatch(identifier);
    final isPhone =
        identifier.length <= 24 &&
        _phonePattern.hasMatch(identifier) &&
        RegExp(r'[0-9]').allMatches(identifier).length >= 7;

    final String? invalid;
    if (_signUp && (name.isEmpty || name.runes.length > 80)) {
      invalid = 'Enter a full name of up to 80 characters.';
    } else if (identifier.isEmpty ||
        identifier.runes.length > 128 ||
        (_signUp && !isEmail && !isPhone)) {
      invalid = 'Enter a valid email or phone number.';
    } else if (password.isEmpty) {
      invalid = 'Enter your password.';
    } else if (_signUp && password.runes.length < 8) {
      invalid = 'Use at least 8 characters for your password.';
    } else if (_signUp && utf8.encode(password).length > 72) {
      invalid = 'Use a shorter password. The limit is 72 UTF-8 bytes.';
    } else if (password.runes.length > 128 ||
        (_signUp && invite.runes.length > 32)) {
      invalid = _signUp
          ? 'Enter an invite code of up to 32 characters.'
          : 'Enter a password of up to 128 characters.';
    } else {
      invalid = null;
    }

    if (invalid != null) {
      setState(() => _error = invalid);
      return;
    }

    FocusScope.of(context).unfocus();
    setState(() {
      _submitting = true;
      _obscurePassword = true;
      _error = null;
    });
    try {
      final response = _signUp
          ? await widget.api.register(
              name: name,
              email: isEmail ? identifier : null,
              phone: isEmail ? null : identifier,
              password: password,
              inviteCode: invite,
            )
          : await widget.api.login(identifier: identifier, password: password);
      final user = response['user'];
      final token = response['accessToken'];
      if (token is! String ||
          token.trim().isEmpty ||
          user is! Map<String, dynamic> ||
          user['id'] is! String ||
          (user['id'] as String).trim().isEmpty) {
        throw const FormatException('Invalid sign-in response');
      }

      if (!mounted) return;
      final saveSession = !_signUp && _keepSignedIn;
      final session = ForgeSession.fromJson(user);
      if (_signUp && widget.onSignedUp != null) {
        await widget.onSignedUp!(session);
      }
      if (!mounted) return;
      await widget.onAuthenticated(
        session,
        token,
        saveSession,
      );
      if (mounted) _password.clear();
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(
        () => _error = switch (error.statusCode) {
          0 =>
            error.isNetworkError
                ? 'Couldn’t reach Forge. Check your connection and try again.'
                : 'A secure connection is required to continue.',
          401 || 403 =>
            _signUp
                ? 'Couldn’t create your account.'
                : 'The email, phone number, or password is incorrect.',
          409 => 'An account already exists for those details. Try logging in.',
          429 => 'Too many attempts. Wait a moment and try again.',
          400 =>
            _signUp
                ? 'Check your account details and gym invite code.'
                : 'Check your email or phone number and password.',
          _ => 'Couldn’t complete your request. Please try again.',
        },
      );
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = 'Couldn’t complete your request. Please try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  void _previewProvider(String provider) {
    FocusScope.of(context).unfocus();
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(
            '$provider sign-in is a preview. Use your password to continue.',
          ),
        ),
      );
  }

  void _showRecovery() {
    FocusScope.of(context).unfocus();
    showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Forgot password?'),
        content: const Text('Password reset is currently unavailable.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Back to login'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return AuthView(
      signUp: _signUp,
      keepSignedIn: _keepSignedIn,
      submitting: _submitting,
      obscurePassword: _obscurePassword,
      error: _error,
      name: _name,
      identifier: _identifier,
      password: _password,
      invite: _invite,
      onModeChanged: _selectMode,
      onKeepSignedInChanged: (value) => setState(() => _keepSignedIn = value),
      onTogglePassword: () =>
          setState(() => _obscurePassword = !_obscurePassword),
      onRecovery: _showRecovery,
      onProvider: _previewProvider,
      onSubmit: _submit,
    );
  }
}
