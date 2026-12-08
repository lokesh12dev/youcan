import 'dart:convert';

import 'package:flutter/material.dart';

import '../../core/config/app_config.dart';
import '../../models/user_role.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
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
  bool _keepSignedIn = true;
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
      final saveSession = _keepSignedIn;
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
                ? 'Couldn’t reach YOUCAN. Check your connection and try again.'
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

  Future<void> _showRecovery() async {
    FocusScope.of(context).unfocus();
    final initialEmail = _emailPattern.hasMatch(_identifier.text.trim())
        ? _identifier.text.trim()
        : '';

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeColors.darkSurface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _OtpRecoverySheet(
        api: widget.api,
        initialEmail: initialEmail,
        emailPattern: _emailPattern,
        onVerified: (session, token, isNewUser) async {
          if (isNewUser && widget.onSignedUp != null) {
            await widget.onSignedUp!(session);
          }
          if (!mounted) return;
          await widget.onAuthenticated(session, token, _keepSignedIn);
        },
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
      showAppleProvider: AppConfig.enableAppleAuth,
      showGoogleProvider: AppConfig.enableGoogleAuth,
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

class _OtpRecoverySheet extends StatefulWidget {
  const _OtpRecoverySheet({
    required this.api,
    required this.initialEmail,
    required this.emailPattern,
    required this.onVerified,
  });

  final ForgeApiClient api;
  final String initialEmail;
  final RegExp emailPattern;
  final Future<void> Function(
    ForgeSession session,
    String token,
    bool isNewUser,
  ) onVerified;

  @override
  State<_OtpRecoverySheet> createState() => _OtpRecoverySheetState();
}

class _OtpRecoverySheetState extends State<_OtpRecoverySheet> {
  late final TextEditingController _emailCtrl =
      TextEditingController(text: widget.initialEmail);
  final _codeCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  bool _resetMode = true;
  bool _codeSent = false;
  bool _busy = false;
  String? _sheetError;
  String? _statusMsg;

  @override
  void dispose() {
    _emailCtrl.dispose();
    _codeCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _requestCode() async {
    final target = _emailCtrl.text.trim();
    if (!widget.emailPattern.hasMatch(target)) {
      setState(() => _sheetError = 'Enter a valid email address.');
      return;
    }
    setState(() {
      _busy = true;
      _sheetError = null;
      _statusMsg = null;
    });
    try {
      final preview = await widget.api.requestOtp(
        target: target,
        purpose: _resetMode ? 'PASSWORD_RESET' : 'SIGNIN',
      );
      if (!mounted) return;
      setState(() {
        _busy = false;
        _codeSent = true;
        _statusMsg = preview != null
            ? 'Verification code sent (Dev preview: $preview).'
            : 'A 6-digit verification code has been issued for your email.';
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _sheetError = e.statusCode == 429
            ? 'Too many code requests. Wait a moment and retry.'
            : e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _sheetError = 'Unable to reach YOUCAN server right now.';
      });
    }
  }

  Future<void> _submitRecovery() async {
    final target = _emailCtrl.text.trim();
    final code = _codeCtrl.text.trim();
    final nextPass = _passCtrl.text;
    if (!widget.emailPattern.hasMatch(target)) {
      setState(() => _sheetError = 'Enter a valid email address.');
      return;
    }
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() => _sheetError = 'Enter the 6-digit code.');
      return;
    }
    if (_resetMode) {
      if (nextPass.runes.length < 8) {
        setState(() => _sheetError = 'Use at least 8 characters for your new password.');
        return;
      }
      if (utf8.encode(nextPass).length > 72) {
        setState(() => _sheetError = 'Use a password under 72 UTF-8 bytes.');
        return;
      }
    }
    setState(() {
      _busy = true;
      _sheetError = null;
    });
    try {
      final response = _resetMode
          ? await widget.api.resetPasswordWithOtp(
              target: target,
              code: code,
              newPassword: nextPass,
            )
          : await widget.api.verifyOtp(target: target, code: code);
      final user = response['user'];
      final token = response['accessToken'];
      if (token is! String ||
          token.trim().isEmpty ||
          user is! Map<String, dynamic>) {
        throw const FormatException('Invalid recovery response');
      }
      if (!mounted) return;
      Navigator.of(context).pop();
      final isNewUser = !_resetMode && response['isNewUser'] == true;
      await widget.onVerified(ForgeSession.fromJson(user), token, isNewUser);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _sheetError = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _sheetError = 'Could not verify OTP. Try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 18, 20, 20 + bottomInset),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text(
                    'Account Recovery & Email Code',
                    style: TextStyle(
                      color: ForgeColors.darkTextPrimary,
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                IconButton(
                  onPressed: _busy ? null : () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close, color: ForgeColors.darkTextSecondary),
                ),
              ],
            ),
            const Text(
              'Request a 6-digit Email OTP bound to your chosen recovery action.',
              style: TextStyle(color: ForgeColors.darkTextSecondary, fontSize: 13),
            ),
            const SizedBox(height: 12),
            SegmentedButton<bool>(
              segments: const [
                ButtonSegment<bool>(
                  value: true,
                  label: Text('Reset Password'),
                ),
                ButtonSegment<bool>(
                  value: false,
                  label: Text('Sign In with Code'),
                ),
              ],
              selected: {_resetMode},
              onSelectionChanged: _busy
                  ? null
                  : (selection) {
                      setState(() {
                        _resetMode = selection.first;
                        _codeSent = false;
                        _sheetError = null;
                        _statusMsg = null;
                      });
                    },
            ),
            const SizedBox(height: 12),
            if (_sheetError != null) ...[
              Text(_sheetError!, style: const TextStyle(color: Color(0xFFFFB4AB), fontSize: 13)),
              const SizedBox(height: 8),
            ],
            if (_statusMsg != null) ...[
              Text(_statusMsg!, style: const TextStyle(color: ForgeColors.success, fontSize: 13)),
              const SizedBox(height: 8),
            ],
            TextField(
              key: const Key('otp-email-field'),
              controller: _emailCtrl,
              enabled: !_busy,
              keyboardType: TextInputType.emailAddress,
              style: const TextStyle(color: ForgeColors.darkTextPrimary),
              decoration: const InputDecoration(labelText: 'Email address'),
            ),
            const SizedBox(height: 10),
            FilledButton(
              key: const Key('otp-request-btn'),
              onPressed: _busy ? null : _requestCode,
              child: Text(_codeSent ? 'Resend Verification Code' : 'Send Verification Code'),
            ),
            if (_codeSent) ...[
              const SizedBox(height: 14),
              TextField(
                key: const Key('otp-code-field'),
                controller: _codeCtrl,
                enabled: !_busy,
                keyboardType: TextInputType.number,
                maxLength: 6,
                style: const TextStyle(color: ForgeColors.darkTextPrimary),
                decoration: const InputDecoration(
                  labelText: '6-digit verification code',
                  counterText: '',
                ),
              ),
              if (_resetMode) ...[
                const SizedBox(height: 10),
                TextField(
                  key: const Key('otp-new-password-field'),
                  controller: _passCtrl,
                  enabled: !_busy,
                  obscureText: true,
                  style: const TextStyle(color: ForgeColors.darkTextPrimary),
                  decoration: const InputDecoration(
                    labelText: 'New password (8+ characters)',
                  ),
                ),
              ],
              const SizedBox(height: 12),
              FilledButton(
                key: const Key('otp-reset-submit-btn'),
                onPressed: _busy ? null : _submitRecovery,
                child: Text(
                  _resetMode ? 'Reset Password & Sign In' : 'Verify & Sign In',
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
