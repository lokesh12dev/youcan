package com.opennutritracker.app.forge.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ConfirmationNumber
import androidx.compose.material.icons.outlined.Dns
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opennutritracker.app.R
import com.opennutritracker.app.forge.data.ForgeClerkBridge
import com.opennutritracker.app.forge.ui.theme.ForgeDisplayFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import kotlinx.coroutines.launch

@Composable
fun ForgeAuthScreen(
    serverUrl: String,
    submitting: Boolean,
    error: String?,
    onClearError: () -> Unit,
    onSubmit: (
        signUp: Boolean,
        name: String,
        identifier: String,
        password: String,
        inviteCode: String,
        keepSignedIn: Boolean
    ) -> Unit,
    onClerkExchange: (String?) -> Unit = {},
    onRequestEmailOtp: suspend (String) -> Result<String> = {
        Result.failure(IllegalStateException("Email OTP recovery requires the FORGE backend."))
    },
    onVerifyEmailOtp: suspend (String, String) -> Result<String> = { _, _ ->
        Result.failure(IllegalStateException("Email OTP verification requires the FORGE backend."))
    },
    onEnterOfflineMode: () -> Unit,
    onUpdateServerUrl: (String) -> Unit,
    onTestHealth: suspend () -> String
) {
    var signUp by rememberSaveable { mutableStateOf(false) }
    var name by rememberSaveable { mutableStateOf("") }
    var identifier by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var inviteCode by rememberSaveable { mutableStateOf("") }
    var keepSignedIn by rememberSaveable { mutableStateOf(false) }
    var obscurePassword by rememberSaveable { mutableStateOf(true) }

    var showRecoveryDialog by remember { mutableStateOf(false) }
    var providerNotice by remember { mutableStateOf<String?>(null) }
    var showClerkDevDialog by remember { mutableStateOf(false) }
    var showServerDialog by remember { mutableStateOf(false) }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = ForgePalette.AuthCanvas
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .imePadding(),
            contentAlignment = Alignment.TopCenter
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = 480.dp)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp, vertical = 12.dp),
                horizontalAlignment = Alignment.Start
            ) {
                AuthHeroHeader(signUp = signUp)
                Spacer(modifier = Modifier.height(10.dp))

                // Login / Sign Up Pill Selector
                Surface(
                    shape = RoundedCornerShape(32.dp),
                    color = ForgePalette.AuthSegmentBg
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(4.dp)
                    ) {
                        AuthModeTab(
                            label = "Login",
                            selected = !signUp,
                            enabled = !submitting,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("auth_login_tab"),
                            onClick = {
                                signUp = false
                                onClearError()
                            }
                        )
                        AuthModeTab(
                            label = "Sign Up",
                            selected = signUp,
                            enabled = !submitting,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("auth_signup_tab"),
                            onClick = {
                                signUp = true
                                onClearError()
                            }
                        )
                    }
                }

                Spacer(modifier = Modifier.height(18.dp))

                if (!error.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = ForgePalette.ErrorBg,
                        modifier = Modifier.testTag("auth_error_banner")
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.ErrorOutline,
                                contentDescription = "Authentication error",
                                tint = ForgePalette.ErrorFg,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = error,
                                color = ForgePalette.ErrorFg,
                                fontSize = 13.sp,
                                lineHeight = 18.sp
                            )
                        }
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                }

                if (signUp) {
                    AuthInputField(
                        value = name,
                        onValueChange = { name = it },
                        label = "Full name",
                        leadingIcon = Icons.Outlined.Person,
                        enabled = !submitting,
                        imeAction = ImeAction.Next,
                        modifier = Modifier.testTag("auth_name_field")
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                }

                AuthInputField(
                    value = identifier,
                    onValueChange = { identifier = it },
                    label = "Email or phone",
                    leadingIcon = Icons.Outlined.Email,
                    enabled = !submitting,
                    keyboardType = KeyboardType.Email,
                    imeAction = ImeAction.Next,
                    modifier = Modifier.testTag("auth_email_field")
                )
                Spacer(modifier = Modifier.height(10.dp))

                AuthInputField(
                    value = password,
                    onValueChange = { password = it },
                    label = "Password",
                    leadingIcon = Icons.Outlined.Lock,
                    enabled = !submitting,
                    isPassword = true,
                    obscurePassword = obscurePassword,
                    onTogglePassword = { obscurePassword = !obscurePassword },
                    imeAction = if (signUp) ImeAction.Next else ImeAction.Done,
                    onDone = {
                        if (!signUp) {
                            onSubmit(false, name, identifier, password, inviteCode, keepSignedIn)
                        }
                    },
                    modifier = Modifier.testTag("auth_password_field")
                )

                if (signUp) {
                    Spacer(modifier = Modifier.height(10.dp))
                    AuthInputField(
                        value = inviteCode,
                        onValueChange = { inviteCode = it },
                        label = "Gym invite code (optional)",
                        leadingIcon = Icons.Outlined.ConfirmationNumber,
                        enabled = !submitting,
                        imeAction = ImeAction.Done,
                        onDone = {
                            onSubmit(true, name, identifier, password, inviteCode, keepSignedIn)
                        },
                        modifier = Modifier.testTag("auth_invite_field")
                    )
                }

                if (!signUp) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .clickable(enabled = !submitting) { keepSignedIn = !keepSignedIn }
                                .padding(end = 8.dp)
                        ) {
                            Checkbox(
                                checked = keepSignedIn,
                                onCheckedChange = { keepSignedIn = it },
                                enabled = !submitting,
                                colors = CheckboxDefaults.colors(
                                    checkedColor = ForgePalette.AuthLime,
                                    checkmarkColor = ForgePalette.AuthInk,
                                    uncheckedColor = ForgePalette.AuthMuted
                                ),
                                modifier = Modifier.testTag("auth_keep_signed_in_checkbox")
                            )
                            Text(
                                text = "Keep me signed in",
                                color = ForgePalette.AuthInk,
                                fontSize = 13.sp
                            )
                        }

                        TextButton(
                            onClick = { showRecoveryDialog = true },
                            enabled = !submitting,
                            modifier = Modifier.testTag("auth_forgot_password_button")
                        ) {
                            Text(
                                text = "Forgot password?",
                                color = ForgePalette.AuthInk,
                                fontSize = 13.sp,
                                textDecoration = TextDecoration.Underline
                            )
                        }
                    }
                } else {
                    Spacer(modifier = Modifier.height(14.dp))
                }

                Spacer(modifier = Modifier.height(8.dp))

                Button(
                    onClick = { onSubmit(signUp, name, identifier, password, inviteCode, keepSignedIn) },
                    enabled = !submitting,
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = ForgePalette.AuthLime,
                        contentColor = ForgePalette.AuthInk,
                        disabledContainerColor = ForgePalette.AuthLime.copy(alpha = 0.55f),
                        disabledContentColor = ForgePalette.AuthInk
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(52.dp)
                        .testTag("auth_submit_button")
                ) {
                    if (submitting) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(22.dp),
                            strokeWidth = 2.dp,
                            color = ForgePalette.AuthInk
                        )
                    } else {
                        Text(
                            text = if (signUp) "Create account" else "Log In",
                            fontSize = 17.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                    }
                }

                Spacer(modifier = Modifier.height(18.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    HorizontalDivider(modifier = Modifier.weight(1f), color = ForgePalette.AuthBorder)
                    Text(
                        text = "or continue with",
                        color = ForgePalette.AuthMuted,
                        fontSize = 13.sp,
                        modifier = Modifier.padding(horizontal = 12.dp)
                    )
                    HorizontalDivider(modifier = Modifier.weight(1f), color = ForgePalette.AuthBorder)
                }

                Spacer(modifier = Modifier.height(14.dp))

                SocialProviderButton(
                    label = "Continue with Apple",
                    drawableRes = R.drawable.auth_apple_mark,
                    enabled = !submitting,
                    modifier = Modifier.testTag("auth_apple_button"),
                    onClick = {
                        if (ForgeClerkBridge.isConfiguredAndEnabled()) {
                            showClerkDevDialog = true
                        } else {
                            providerNotice = "Apple Sign-In via Clerk requires ENABLE_CLERK_AUTH=true and a configured Clerk publishable key. ${ForgeClerkBridge.statusSummary()}"
                        }
                    }
                )
                Spacer(modifier = Modifier.height(10.dp))
                SocialProviderButton(
                    label = "Continue with Google",
                    drawableRes = R.drawable.auth_google_mark,
                    enabled = !submitting,
                    modifier = Modifier.testTag("auth_google_button"),
                    onClick = {
                        if (ForgeClerkBridge.isConfiguredAndEnabled()) {
                            showClerkDevDialog = true
                        } else {
                            providerNotice = "Google OAuth via Clerk requires ENABLE_CLERK_AUTH=true and backend Clerk verification. ${ForgeClerkBridge.statusSummary()} Use FORGE email/phone login or Offline Local Vault below."
                        }
                    }
                )

                Spacer(modifier = Modifier.height(12.dp))

                TextButton(
                    onClick = {
                        signUp = !signUp
                        onClearError()
                    },
                    enabled = !submitting,
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .testTag("auth_toggle_mode_button")
                ) {
                    Text(
                        text = buildAnnotatedString {
                            append(if (signUp) "Already have an account? " else "New to FORGE? ")
                            withStyle(
                                SpanStyle(
                                    color = ForgePalette.AccentInk,
                                    fontWeight = FontWeight.ExtraBold
                                )
                            ) {
                                append(if (signUp) "Log in" else "Create account")
                            }
                        },
                        color = ForgePalette.AuthInk,
                        textAlign = TextAlign.Center,
                        fontSize = 14.sp
                    )
                }

                HorizontalDivider(
                    color = ForgePalette.AuthBorder.copy(alpha = 0.6f),
                    modifier = Modifier.padding(vertical = 8.dp)
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    TextButton(
                        onClick = { showServerDialog = true },
                        modifier = Modifier.testTag("auth_server_config_button")
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Dns,
                            contentDescription = "Server settings",
                            tint = ForgePalette.AuthMuted,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "FORGE Server",
                            color = ForgePalette.AuthMuted,
                            fontSize = 12.sp
                        )
                    }

                    TextButton(
                        onClick = onEnterOfflineMode,
                        modifier = Modifier.testTag("auth_offline_vault_button")
                    ) {
                        Text(
                            text = "Offline Local Vault (No Server)",
                            color = ForgePalette.AccentInk,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }
    }

    if (showRecoveryDialog) {
        var recoveryEmail by remember { mutableStateOf(if (identifier.contains("@")) identifier else "") }
        var recoveryCode by remember { mutableStateOf("") }
        var codeSent by remember { mutableStateOf(false) }
        var recoveryBusy by remember { mutableStateOf(false) }
        var recoveryStatus by remember { mutableStateOf<String?>(null) }
        val recoveryScope = rememberCoroutineScope()

        AlertDialog(
            onDismissRequest = { if (!recoveryBusy) showRecoveryDialog = false },
            title = { Text("Account & Password Recovery") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = "Sign back in securely using a one-time Email OTP verified by the FORGE NestJS backend (or Clerk when configured).",
                        fontSize = 13.sp
                    )
                    OutlinedTextField(
                        value = recoveryEmail,
                        onValueChange = { recoveryEmail = it },
                        singleLine = true,
                        enabled = !recoveryBusy,
                        label = { Text("Account email") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("recovery_email_input")
                    )
                    if (codeSent) {
                        OutlinedTextField(
                            value = recoveryCode,
                            onValueChange = { recoveryCode = it.filter { ch -> ch.isDigit() }.take(8) },
                            singleLine = true,
                            enabled = !recoveryBusy,
                            label = { Text("6-digit verification code") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("recovery_otp_input")
                        )
                    }
                    if (!recoveryStatus.isNullOrBlank()) {
                        Text(
                            text = recoveryStatus!!,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = ForgePalette.AuthInk
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !recoveryBusy,
                    onClick = {
                        recoveryScope.launch {
                            recoveryBusy = true
                            recoveryStatus = null
                            if (!codeSent) {
                                onRequestEmailOtp(recoveryEmail).onSuccess { msg ->
                                    codeSent = true
                                    recoveryStatus = msg
                                }.onFailure { err ->
                                    recoveryStatus = err.message ?: "Unable to request recovery code."
                                }
                            } else {
                                onVerifyEmailOtp(recoveryEmail, recoveryCode).onSuccess {
                                    showRecoveryDialog = false
                                }.onFailure { err ->
                                    recoveryStatus = err.message ?: "Verification failed."
                                }
                            }
                            recoveryBusy = false
                        }
                    }
                ) {
                    Text(
                        when {
                            recoveryBusy -> "Working..."
                            codeSent -> "Verify & Sign In"
                            else -> "Send Email Code"
                        }
                    )
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !recoveryBusy,
                    onClick = { showRecoveryDialog = false }
                ) { Text("Close") }
            }
        )
    }

    if (providerNotice != null) {
        AlertDialog(
            onDismissRequest = { providerNotice = null },
            title = { Text("Identity Provider Boundary") },
            text = { Text(providerNotice!!) },
            confirmButton = {
                TextButton(onClick = { providerNotice = null }) { Text("Understood") }
            }
        )
    }

    if (showClerkDevDialog) {
        var clerkJwt by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showClerkDevDialog = false },
            title = { Text("Clerk Verified Token Exchange") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(ForgeClerkBridge.statusSummary())
                    OutlinedTextField(
                        value = clerkJwt,
                        onValueChange = { clerkJwt = it },
                        singleLine = true,
                        label = { Text("Clerk Session JWT (optional if SDK active)") },
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showClerkDevDialog = false
                        onClerkExchange(clerkJwt.trim().ifBlank { null })
                    }
                ) { Text("Verify with FORGE") }
            },
            dismissButton = {
                TextButton(onClick = { showClerkDevDialog = false }) { Text("Cancel") }
            }
        )
    }

    if (showServerDialog) {
        ServerConfigDialog(
            currentUrl = serverUrl,
            onDismiss = { showServerDialog = false },
            onSave = {
                onUpdateServerUrl(it)
                showServerDialog = false
            },
            onTestHealth = onTestHealth
        )
    }
}

@Composable
private fun AuthHeroHeader(signUp: Boolean) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 8.dp, bottom = 10.dp)
    ) {
        // Soft right-side lime highlight + original athlete portrait
        Box(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .size(width = 188.dp, height = 210.dp)
        ) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .size(width = 158.dp, height = 178.dp)
                    .clip(RoundedCornerShape(topStart = 96.dp, bottomStart = 72.dp, topEnd = 48.dp))
                    .background(
                        Brush.linearGradient(
                            colors = listOf(Color(0xFFE1F58A), ForgePalette.AuthCanvas)
                        )
                    )
            )
            Image(
                painter = painterResource(id = R.drawable.auth_athlete),
                contentDescription = "FORGE athlete training portrait",
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .size(width = 175.dp, height = 196.dp)
            )
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Transparent, Color.Transparent, ForgePalette.AuthCanvas)
                        )
                    )
            )
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 12.dp, bottom = 8.dp),
            horizontalAlignment = Alignment.Start
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Image(
                    painter = painterResource(id = R.drawable.auth_forge_mark),
                    contentDescription = "FORGE emblem",
                    modifier = Modifier.size(width = 33.dp, height = 27.dp)
                )
                Spacer(modifier = Modifier.width(10.dp))
                VerticalDivider(
                    color = Color(0xFFA49A91),
                    modifier = Modifier.height(20.dp)
                )
                Spacer(modifier = Modifier.width(12.dp))
                Text(
                    text = "FORGE FITNESS",
                    fontSize = 13.sp,
                    letterSpacing = 2.1.sp,
                    fontWeight = FontWeight.Black,
                    color = ForgePalette.AuthInk
                )
            }

            Spacer(modifier = Modifier.height(44.dp))

            Column(modifier = Modifier.widthIn(max = 224.dp)) {
                Text(
                    text = if (signUp) "Create account" else "Welcome back",
                    fontFamily = ForgeDisplayFont,
                    fontSize = 34.sp,
                    lineHeight = 36.sp,
                    fontWeight = FontWeight.Black,
                    color = ForgePalette.AuthInk,
                    modifier = Modifier.semantics { heading() }
                )
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = if (signUp) {
                        "Start training and track your progress with Forge."
                    } else {
                        "Log in to continue your training, track progress, and stay consistent."
                    },
                    color = Color(0xFF514946),
                    fontSize = 14.sp,
                    lineHeight = 19.sp
                )
            }
        }
    }
}

@Composable
private fun AuthModeTab(
    label: String,
    selected: Boolean,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        enabled = enabled,
        shape = CircleShape,
        color = if (selected) Color(0xFFFFFDFC) else Color.Transparent,
        modifier = modifier.height(44.dp)
    ) {
        Box(contentAlignment = Alignment.Center) {
            Text(
                text = label,
                color = if (selected) ForgePalette.AuthInk else ForgePalette.AuthMuted,
                fontSize = 15.sp,
                fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.SemiBold
            )
        }
    }
}

@Composable
private fun AuthInputField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    leadingIcon: ImageVector,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    isPassword: Boolean = false,
    obscurePassword: Boolean = false,
    onTogglePassword: (() -> Unit)? = null,
    keyboardType: KeyboardType = KeyboardType.Text,
    imeAction: ImeAction = ImeAction.Next,
    onDone: () -> Unit = {}
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        enabled = enabled,
        singleLine = true,
        label = { Text(label, color = ForgePalette.AuthMuted) },
        textStyle = TextStyle(color = ForgePalette.AuthInk, fontSize = 15.sp),
        visualTransformation = if (isPassword && obscurePassword) {
            PasswordVisualTransformation()
        } else {
            VisualTransformation.None
        },
        keyboardOptions = KeyboardOptions(
            keyboardType = if (isPassword) KeyboardType.Password else keyboardType,
            imeAction = imeAction
        ),
        keyboardActions = KeyboardActions(onDone = { onDone() }),
        leadingIcon = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.padding(start = 12.dp, end = 6.dp)
            ) {
                Icon(
                    imageVector = leadingIcon,
                    contentDescription = label,
                    tint = ForgePalette.AuthMuted,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(10.dp))
                Box(
                    modifier = Modifier
                        .width(1.dp)
                        .height(20.dp)
                        .background(ForgePalette.AuthBorder)
                )
            }
        },
        trailingIcon = if (isPassword && onTogglePassword != null) {
            {
                IconButton(onClick = onTogglePassword) {
                    Icon(
                        imageVector = if (obscurePassword) Icons.Outlined.Visibility else Icons.Outlined.VisibilityOff,
                        contentDescription = if (obscurePassword) "Show password" else "Hide password",
                        tint = ForgePalette.AuthMuted
                    )
                }
            }
        } else null,
        shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = ForgePalette.AuthInputFill,
            unfocusedContainerColor = ForgePalette.AuthInputFill,
            disabledContainerColor = ForgePalette.AuthInputFill,
            focusedBorderColor = ForgePalette.AccentInk,
            unfocusedBorderColor = ForgePalette.AuthBorder,
            focusedTextColor = ForgePalette.AuthInk,
            unfocusedTextColor = ForgePalette.AuthInk
        ),
        modifier = modifier.fillMaxWidth()
    )
}

@Composable
private fun SocialProviderButton(
    label: String,
    drawableRes: Int,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, ForgePalette.AuthBorder),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = ForgePalette.AuthInputFill,
            contentColor = ForgePalette.AuthInk
        ),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp),
        modifier = modifier
            .fillMaxWidth()
            .height(48.dp)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center
        ) {
            Image(
                painter = painterResource(id = drawableRes),
                contentDescription = label,
                modifier = Modifier.size(22.dp)
            )
            Spacer(modifier = Modifier.width(14.dp))
            VerticalDivider(color = ForgePalette.AuthBorder, modifier = Modifier.height(18.dp))
            Spacer(modifier = Modifier.width(14.dp))
            Text(
                text = label,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
fun ServerConfigDialog(
    currentUrl: String,
    onDismiss: () -> Unit,
    onSave: (String) -> Unit,
    onTestHealth: suspend () -> String
) {
    var draftUrl by remember(currentUrl) { mutableStateOf(currentUrl) }
    var healthResult by remember { mutableStateOf<String?>(null) }
    var testing by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("FORGE Backend URL") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Connect to the authoritative NestJS + Prisma backend. Emulator loopback defaults to http://10.0.2.2:3030/api/v1.",
                    fontSize = 13.sp
                )
                OutlinedTextField(
                    value = draftUrl,
                    onValueChange = { draftUrl = it },
                    singleLine = true,
                    label = { Text("API Base URL") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("server_url_input")
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        enabled = !testing,
                        onClick = {
                            testing = true
                            scope.launch {
                                onSave(draftUrl)
                                healthResult = onTestHealth()
                                testing = false
                            }
                        }
                    ) {
                        Text(if (testing) "Checking..." else "Save & Test /health")
                    }
                }
                if (healthResult != null) {
                    Text(
                        text = healthResult!!,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(draftUrl) }) { Text("Save") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
