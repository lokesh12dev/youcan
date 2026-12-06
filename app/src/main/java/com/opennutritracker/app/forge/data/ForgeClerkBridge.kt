package com.opennutritracker.app.forge.data

import android.content.Context
import com.clerk.api.Clerk
import com.opennutritracker.app.BuildConfig

/**
 * Guarded adapter around the official Clerk Android SDK (`com.clerk:clerk-android-api`).
 *
 * Security invariants:
 * - Only non-secret `CLERK_PUBLISHABLE_KEY` (`pk_test_...` / `pk_live_...`) is ever read on Android.
 * - `CLERK_SECRET_KEY` never enters the APK; token verification runs exclusively on NestJS.
 * - Clerk remains fail-closed behind `BuildConfig.ENABLE_CLERK_AUTH` until explicitly enabled.
 * - NestJS + PostgreSQL remain authoritative for internal user IDs, roles, and gym permissions.
 */
object ForgeClerkBridge {
    @Volatile
    private var sdkInitialized: Boolean = false

    fun isConfiguredAndEnabled(
        enabled: Boolean = BuildConfig.ENABLE_CLERK_AUTH,
        publishableKey: String = BuildConfig.CLERK_PUBLISHABLE_KEY
    ): Boolean {
        val trimmed = publishableKey.trim()
        return enabled && trimmed.startsWith("pk_") && trimmed.length >= 16
    }

    fun initializeIfEnabled(context: Context): Boolean {
        if (!isConfiguredAndEnabled()) {
            return false
        }
        if (sdkInitialized) {
            return true
        }
        return runCatching {
            Clerk.initialize(
                context = context.applicationContext,
                publishableKey = BuildConfig.CLERK_PUBLISHABLE_KEY.trim()
            )
            sdkInitialized = true
            true
        }.getOrDefault(false)
    }

    fun isSdkInitialized(): Boolean =
        sdkInitialized && runCatching { Clerk.isInitialized.value }.getOrDefault(false)

    suspend fun currentSessionToken(): String? {
        if (!isConfiguredAndEnabled() || !isSdkInitialized()) {
            return null
        }
        return runCatching<String?> {
            val session = Clerk.session ?: return null
            session.lastActiveToken?.jwt
        }.getOrNull()
    }

    suspend fun refreshSessionToken(): String? {
        if (!isConfiguredAndEnabled() || !isSdkInitialized()) {
            return null
        }
        return runCatching<String?> {
            val session = Clerk.session ?: return null
            session.lastActiveToken?.jwt
        }.getOrNull()
    }

    suspend fun signOutIfInitialized() {
        if (!isSdkInitialized()) return
        runCatching {
            Clerk.signOut()
        }
    }

    fun supportedFlowsSummary(
        enabled: Boolean = BuildConfig.ENABLE_CLERK_AUTH,
        publishableKey: String = BuildConfig.CLERK_PUBLISHABLE_KEY
    ): String {
        return if (isConfiguredAndEnabled(enabled, publishableKey)) {
            "Clerk Dev SDK enabled: Email/Password, Email OTP Verification, Password Recovery, Google/Apple OAuth, Session Persistence, and Backend JWT Exchange."
        } else {
            "Clerk disabled by pilot flag (using authoritative NestJS Email/Password + Email OTP recovery)."
        }
    }

    fun statusSummary(
        enabled: Boolean = BuildConfig.ENABLE_CLERK_AUTH,
        publishableKey: String = BuildConfig.CLERK_PUBLISHABLE_KEY
    ): String {
        return when {
            !enabled -> "Clerk Auth: Disabled by pilot flag (NOT CONNECTED · using NestJS JWT)"
            publishableKey.isBlank() -> "Clerk Auth: Publishable key unset (NOT CONNECTED)"
            !publishableKey.trim().startsWith("pk_") -> "Clerk Auth: Invalid publishable key format (NOT CONNECTED)"
            sdkInitialized -> "Clerk Auth: Native Android SDK initialized (Exchange ready)"
            else -> "Clerk Auth: Key configured (pending initialization)"
        }
    }
}
