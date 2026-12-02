import 'package:flutter/material.dart';

class AuthHeader extends StatelessWidget {
  const AuthHeader({super.key, required this.signUp, required this.background});

  final bool signUp;
  final Color background;

  @override
  Widget build(BuildContext context) {
    return Stack(
      clipBehavior: Clip.none,
      children: [
        Positioned(
          top: 0,
          right: -20,
          bottom: 0,
          width: 214,
          child: ExcludeSemantics(
            child: ShaderMask(
              blendMode: BlendMode.dstIn,
              shaderCallback: (bounds) => const LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Colors.black, Colors.black, Colors.transparent],
                stops: [0, .57, 1],
              ).createShader(bounds),
              child: Stack(
                children: [
                  Positioned(
                    right: -25,
                    top: 2,
                    width: 182,
                    height: 198,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        borderRadius: const BorderRadius.only(
                          topLeft: Radius.elliptical(110, 135),
                          topRight: Radius.elliptical(75, 110),
                          bottomLeft: Radius.elliptical(85, 60),
                        ),
                        gradient: LinearGradient(
                          begin: Alignment.topRight,
                          end: Alignment.bottomLeft,
                          colors: [const Color(0xFFE1F58A), background],
                        ),
                      ),
                    ),
                  ),
                  Positioned(
                    right: -17,
                    top: 18,
                    width: 233,
                    child: ShaderMask(
                      blendMode: BlendMode.dstIn,
                      shaderCallback: (bounds) => const LinearGradient(
                        colors: [Colors.transparent, Colors.black],
                        stops: [.10, .38],
                      ).createShader(bounds),
                      child: Image.asset('assets/auth/athlete.webp'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.only(top: 20, bottom: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Image.asset(
                    'assets/auth/forge-mark.png',
                    width: 33,
                    height: 27,
                    excludeFromSemantics: true,
                  ),
                  const SizedBox(width: 10),
                  const SizedBox(
                    height: 20,
                    child: VerticalDivider(color: Color(0xFFA49A91), width: 1),
                  ),
                  const SizedBox(width: 12),
                  const Flexible(
                    child: Text(
                      'FORGE FITNESS',
                      style: TextStyle(
                        fontSize: 13,
                        letterSpacing: 2.1,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF24201F),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 52),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 232),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Semantics(
                      header: true,
                      child: Text(
                        signUp ? 'Create account' : 'Welcome back',
                        style: const TextStyle(
                          color: Color(0xFF24201F),
                          fontSize: 34,
                          height: 1.05,
                          fontWeight: FontWeight.w900,
                          letterSpacing: -1.2,
                        ),
                      ),
                    ),
                    const SizedBox(height: 9),
                    Text(
                      signUp
                          ? 'Start training and track your progress with Forge.'
                          : 'Log in to continue your training, track progress, and stay consistent.',
                      style: const TextStyle(
                        color: Color(0xFF514946),
                        fontSize: 14,
                        fontWeight: FontWeight.w500,
                        height: 1.38,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
