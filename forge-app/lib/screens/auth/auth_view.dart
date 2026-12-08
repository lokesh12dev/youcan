import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'auth_header.dart';

const _canvas = Color(0xFF0B0B0D);
const _surface = Color(0xFF141416);
const _ink = Color(0xFFF5F5F7);
const _muted = Color(0xFFA4A4AE);
const _border = Color(0xFF2A2A30);
const _lime = Color(0xFF9C2019);
const _accentInk = Color(0xFFE53945);
const _onAccent = Color(0xFFFFFFFF);

class AuthView extends StatelessWidget {
  const AuthView({
    super.key,
    required this.signUp,
    required this.keepSignedIn,
    required this.submitting,
    required this.obscurePassword,
    required this.error,
    required this.name,
    required this.identifier,
    required this.password,
    required this.invite,
    required this.onModeChanged,
    required this.onKeepSignedInChanged,
    required this.onTogglePassword,
    required this.onRecovery,
    required this.onProvider,
    required this.onSubmit,
    this.showAppleProvider = false,
    this.showGoogleProvider = false,
  });

  final bool signUp, keepSignedIn, submitting, obscurePassword;
  final bool showAppleProvider, showGoogleProvider;
  final String? error;
  final TextEditingController name, identifier, password, invite;
  final ValueChanged<bool> onModeChanged, onKeepSignedInChanged;
  final VoidCallback onTogglePassword, onRecovery, onSubmit;
  final ValueChanged<String> onProvider;

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: _canvas,
        body: SafeArea(
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: SingleChildScrollView(
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    AuthHeader(signUp: signUp, background: _canvas),
                    const SizedBox(height: 10),
                    _modeSelector(),
                    const SizedBox(height: 22),
                    if (error != null) ...[
                      _AuthError(message: error!),
                      const SizedBox(height: 12),
                    ],
                    _fields(),
                    if (!signUp)
                      Align(
                        alignment: Alignment.centerRight,
                        child: TextButton(
                          onPressed: submitting ? null : onRecovery,
                          style: TextButton.styleFrom(foregroundColor: _ink),
                          child: const Text(
                            'Forgot password or Email OTP?',
                            style: TextStyle(
                              decoration: TextDecoration.underline,
                            ),
                          ),
                        ),
                      ),
                    CheckboxListTile(
                      value: keepSignedIn,
                      onChanged: submitting
                          ? null
                          : (value) => onKeepSignedInChanged(value ?? false),
                      controlAffinity: ListTileControlAffinity.leading,
                      contentPadding: EdgeInsets.zero,
                      visualDensity: VisualDensity.compact,
                      activeColor: _lime,
                      checkColor: _onAccent,
                      checkboxShape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(5),
                      ),
                      title: const Text(
                        'Keep me signed in',
                        style: TextStyle(color: _ink, fontSize: 14),
                      ),
                    ),
                    const SizedBox(height: 12),
                    FilledButton(
                      key: const Key('auth-submit-btn'),
                      onPressed: submitting ? null : onSubmit,
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(50),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 12,
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                        backgroundColor: _lime,
                        foregroundColor: _onAccent,
                        disabledBackgroundColor: _lime.withValues(alpha: .55),
                        disabledForegroundColor: _onAccent,
                        textStyle: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      child: submitting
                          ? const SizedBox.square(
                              dimension: 21,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: _onAccent,
                                semanticsLabel: 'Submitting account details',
                              ),
                            )
                          : Text(signUp ? 'Create Account' : 'Sign In to YOUCAN'),
                    ),
                    if (showAppleProvider || showGoogleProvider) ...[
                      const SizedBox(height: 20),
                      const _ProviderDivider(),
                      if (showAppleProvider) ...[
                        const SizedBox(height: 13),
                        _providerButton('Apple', 'apple'),
                      ],
                      if (showGoogleProvider) ...[
                        const SizedBox(height: 9),
                        _providerButton('Google', 'google'),
                      ],
                    ],
                    const SizedBox(height: 12),
                    TextButton(
                      onPressed: submitting
                          ? null
                          : () => onModeChanged(!signUp),
                      style: TextButton.styleFrom(foregroundColor: _ink),
                      child: Text.rich(
                        TextSpan(
                          children: [
                            TextSpan(
                              text: signUp
                                  ? 'Already have an account? '
                                  : 'New to YOUCAN? ',
                            ),
                            TextSpan(
                              text: signUp ? 'Log in' : 'Create account',
                              style: const TextStyle(
                                color: _accentInk,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ],
                        ),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _modeSelector() {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: _surface,
        borderRadius: BorderRadius.circular(32),
        border: Border.all(color: _border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(3),
        child: Row(
          children: [_modeButton(false, 'Login'), _modeButton(true, 'Sign Up')],
        ),
      ),
    );
  }

  Widget _modeButton(bool value, String label) {
    final selected = signUp == value;
    return Expanded(
      child: Semantics(
        selected: selected,
        child: TextButton(
          onPressed: submitting ? null : () => onModeChanged(value),
          style: TextButton.styleFrom(
            backgroundColor: selected ? _lime : Colors.transparent,
            foregroundColor: selected ? _onAccent : _muted,
            minimumSize: const Size(0, 44),
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
            shape: const StadiumBorder(),
            textStyle: TextStyle(
              fontSize: 16,
              fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
            ),
          ),
          child: Text(label, textAlign: TextAlign.center),
        ),
      ),
    );
  }

  Widget _fields() {
    return AutofillGroup(
      key: ValueKey(signUp),
      onDisposeAction: AutofillContextAction.cancel,
      child: Column(
        children: [
          if (signUp) ...[
            _field(
              'name',
              name,
              'Full name',
              Icons.person_outline,
              autofill: AutofillHints.name,
            ),
            const SizedBox(height: 10),
          ],
          _field(
            'email',
            identifier,
            'Email or phone',
            Icons.mail_outline,
            keyboardType: TextInputType.emailAddress,
            autofill: signUp ? null : AutofillHints.username,
          ),
          const SizedBox(height: 10),
          _field(
            'password',
            password,
            'Password',
            Icons.lock_outline,
            isPassword: true,
            autofill: signUp
                ? AutofillHints.newPassword
                : AutofillHints.password,
          ),
          if (signUp) ...[
            const SizedBox(height: 10),
            _field(
              'invite',
              invite,
              'Gym invite code (optional)',
              Icons.confirmation_number_outlined,
            ),
          ],
        ],
      ),
    );
  }

  Widget _field(
    String name,
    TextEditingController controller,
    String label,
    IconData icon, {
    bool isPassword = false,
    String? autofill,
    TextInputType? keyboardType,
  }) {
    final isLast = signUp ? name == 'invite' : isPassword;
    final radius = BorderRadius.circular(14);
    return TextField(
      key: Key('auth-$name-field'),
      controller: controller,
      enabled: !submitting,
      keyboardType: isPassword ? TextInputType.visiblePassword : keyboardType,
      autofillHints: autofill == null ? null : [autofill],
      textInputAction: isLast ? TextInputAction.done : TextInputAction.next,
      onSubmitted: isLast ? (_) => onSubmit() : null,
      obscureText: isPassword && obscurePassword,
      autocorrect: name == 'name',
      enableSuggestions: name == 'name',
      style: const TextStyle(color: _ink, fontSize: 16),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: const TextStyle(color: _muted),
        filled: true,
        fillColor: _surface,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 15,
        ),
        prefixIcon: SizedBox(
          width: 53,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              Icon(icon, color: _muted, size: 22),
              const DecoratedBox(
                decoration: BoxDecoration(color: _border),
                child: SizedBox(width: 1, height: 21),
              ),
            ],
          ),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: radius,
          borderSide: const BorderSide(color: _border),
        ),
        disabledBorder: OutlineInputBorder(
          borderRadius: radius,
          borderSide: const BorderSide(color: _border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: radius,
          borderSide: const BorderSide(color: _accentInk, width: 2),
        ),
        suffixIcon: isPassword
            ? IconButton(
                tooltip: obscurePassword ? 'Show password' : 'Hide password',
                onPressed: submitting ? null : onTogglePassword,
                icon: Icon(
                  obscurePassword
                      ? Icons.visibility_outlined
                      : Icons.visibility_off_outlined,
                  color: _muted,
                  size: 22,
                ),
              )
            : null,
      ),
    );
  }

  Widget _providerButton(String provider, String asset) {
    return OutlinedButton(
      onPressed: submitting ? null : () => onProvider(provider),
      style: OutlinedButton.styleFrom(
        backgroundColor: _surface,
        foregroundColor: _ink,
        side: const BorderSide(color: _border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        minimumSize: const Size.fromHeight(48),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Image.asset(
            'assets/auth/$asset-mark.png',
            width: 22,
            height: 22,
            excludeFromSemantics: true,
          ),
          const SizedBox(width: 14),
          const SizedBox(
            height: 19,
            child: VerticalDivider(color: _border, width: 1),
          ),
          const SizedBox(width: 14),
          Flexible(
            child: Text('Continue with $provider', textAlign: TextAlign.center),
          ),
        ],
      ),
    );
  }
}

class _ProviderDivider extends StatelessWidget {
  const _ProviderDivider();

  @override
  Widget build(BuildContext context) {
    return const Row(
      children: [
        Expanded(child: Divider(color: _border, endIndent: 12)),
        Text('or continue with', style: TextStyle(color: _muted, fontSize: 14)),
        Expanded(child: Divider(color: _border, indent: 12)),
      ],
    );
  }
}

class _AuthError extends StatelessWidget {
  const _AuthError({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    const foreground = Color(0xFFFFB4AB);
    return Semantics(
      key: const Key('auth-error-banner'),
      liveRegion: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: const Color(0xFF3A1212),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFAD2720)),
        ),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              const Icon(Icons.error_outline, color: foreground, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(message, style: const TextStyle(color: foreground)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
