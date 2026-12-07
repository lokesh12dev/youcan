package com.opennutritracker.app.forge.data

import com.opennutritracker.app.forge.model.AuthPortal
import com.opennutritracker.app.forge.model.AuthPortalContext
import com.opennutritracker.app.forge.model.ClerkBackendStatus
import com.opennutritracker.app.forge.model.CloudinaryBackendStatus
import com.opennutritracker.app.forge.model.CloudinarySignedUploadParams
import com.opennutritracker.app.forge.model.ForgeWorkspaceParser
import com.opennutritracker.app.forge.model.MemberCoachItem
import com.opennutritracker.app.forge.model.MemberDigitalCard
import com.opennutritracker.app.forge.model.MemberPortalOverview
import com.opennutritracker.app.forge.model.OwnerOverviewSummary
import com.opennutritracker.app.forge.model.OwnerWorkspaceContextItem
import com.opennutritracker.app.forge.model.RegisteredMediaAsset
import com.opennutritracker.app.forge.model.SpaceMessageItem
import com.opennutritracker.app.forge.model.TrainerRosterClient
import com.opennutritracker.app.forge.model.WebHandoffCodeResponse
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder
import java.security.MessageDigest

class ForgeWorkspaceApi(private val api: ForgeApiClient) {

    // --- Authoritative Portal Resolution & Single-Use Owner Web Handoff ---
    suspend fun fetchPortalContext(): AuthPortalContext {
        val raw = api.execute("GET", "/auth/portal-context")
        return parsePortalContext(raw)
    }

    suspend fun issueOwnerWebHandoffCode(redirectOrigin: String): WebHandoffCodeResponse {
        val (codeVerifier, codeChallenge) = createPkcePair()
        val payload = JSONObject()
            .put("redirectOrigin", redirectOrigin)
            .put("codeChallenge", codeChallenge)
        val raw = api.execute("POST", "/auth/web-handoff/code", payload)
        val parsed = parseWebHandoffCode(raw)
        return bindHandoffPkceFragment(parsed, codeVerifier)
    }

    // --- Identity & Media Diagnostics (Dev Mode & Prod Safe) ---
    suspend fun fetchClerkStatus(): ClerkBackendStatus {
        val raw = api.execute("GET", "/auth/clerk/status", authenticated = false, notifyOn401 = false)
        return ForgeWorkspaceParser.parseClerkStatus(raw)
    }

    suspend fun unlinkClerkAccount() {
        api.execute("DELETE", "/auth/clerk/link")
    }

    suspend fun fetchMediaStatus(): CloudinaryBackendStatus {
        val raw = api.execute("GET", "/media/status", authenticated = false, notifyOn401 = false)
        return ForgeWorkspaceParser.parseCloudinaryStatus(raw)
    }

    suspend fun fetchMyMediaAssets(): List<RegisteredMediaAsset> {
        val raw = api.execute("GET", "/media/mine")
        val arr = JSONArray(raw)
        return buildList {
            for (i in 0 until arr.length()) {
                add(ForgeWorkspaceParser.parseRegisteredMediaAsset(arr.getJSONObject(i).toString()))
            }
        }
    }

    suspend fun requestMediaUploadSignature(
        category: String,
        resourceType: String,
        mimeType: String,
        sizeBytes: Int,
        visibility: String = "PRIVATE",
        fileNameHint: String? = null
    ): CloudinarySignedUploadParams {
        val payload = JSONObject()
            .put("category", category)
            .put("resourceType", resourceType)
            .put("mimeType", mimeType)
            .put("sizeBytes", sizeBytes)
            .put("visibility", visibility)
        if (!fileNameHint.isNullOrBlank()) {
            payload.put("fileNameHint", fileNameHint.take(120))
        }
        val raw = api.execute("POST", "/media/upload-signature", payload)
        return ForgeWorkspaceParser.parseSignedUploadParams(raw)
    }

    /**
     * Direct-to-Cloudinary signed multipart upload using server-issued signature parameters.
     * No CLOUDINARY_API_SECRET ever exists on the client.
     */
    suspend fun uploadImageWithSignedParams(
        params: CloudinarySignedUploadParams,
        fileName: String,
        mimeType: String,
        bytes: ByteArray
    ): Pair<String, String?> = withContext(Dispatchers.IO) {
        if (!ForgeWorkspaceParser.isTrustedCloudinaryUploadUrl(params.uploadUrl)) {
            throw ForgeApiException(0, "Refused untrusted upload target URL.")
        }
        val multipart = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("api_key", params.apiKey)
            .addFormDataPart("timestamp", params.timestamp.toString())
            .addFormDataPart("signature", params.signature)
            .addFormDataPart("folder", params.folder)
            .addFormDataPart("type", params.deliveryType)
            .addFormDataPart("context", params.context)
            .apply {
                if (!params.uploadPreset.isNullOrBlank()) {
                    addFormDataPart("upload_preset", params.uploadPreset)
                }
            }
            .addFormDataPart(
                "file",
                fileName,
                bytes.toRequestBody(mimeType.toMediaType())
            )
            .build()

        val req = Request.Builder()
            .url(params.uploadUrl)
            .post(multipart)
            .build()

        val response = try {
            api.client.newCall(req).execute()
        } catch (e: IOException) {
            throw ForgeApiException(0, "Cloudinary upload failed (${e.message ?: "network error"}).", isNetworkError = true)
        }
        val rawBody = response.body?.string().orEmpty()
        if (response.code !in 200..299) {
            throw ForgeApiException(response.code, "Cloudinary rejected upload (${response.code}).")
        }
        val json = JSONObject(rawBody)
        val publicId = json.optString("public_id")
        if (publicId.isBlank()) {
            throw ForgeApiException(502, "Cloudinary did not return a public_id.")
        }
        val secureUrl = json.optString("secure_url").takeIf { it.isNotBlank() }
        publicId to secureUrl
    }

    suspend fun registerUploadedMedia(
        cloudinaryPublicId: String,
        category: String,
        resourceType: String,
        deliveryType: String,
        visibility: String,
        mimeType: String,
        bytes: ByteArray,
        secureUrl: String? = null
    ): RegisteredMediaAsset {
        val sha256 = MessageDigest.getInstance("SHA-256")
            .digest(bytes)
            .joinToString("") { "%02x".format(it) }
        val payload = JSONObject()
            .put("cloudinaryPublicId", cloudinaryPublicId)
            .put("category", category)
            .put("resourceType", resourceType)
            .put("deliveryType", deliveryType)
            .put("visibility", visibility)
            .put("mimeType", mimeType)
            .put("bytes", bytes.size)
            .put("sha256Hex", sha256)
        if (!secureUrl.isNullOrBlank()) {
            payload.put("secureUrl", secureUrl)
        }
        val raw = api.execute("POST", "/media/register", payload)
        return ForgeWorkspaceParser.parseRegisteredMediaAsset(raw)
    }

    // --- Client Membership Portal (Self-Scoped JWT, Active in Phase 1 & 2) ---
    suspend fun fetchMemberPortalOverview(): MemberPortalOverview {
        val raw = api.execute("GET", "/member/subscriptions/overview")
        return ForgeWorkspaceParser.parseMemberPortalOverview(raw)
    }

    suspend fun fetchMemberDigitalCard(organizationId: String? = null): MemberDigitalCard {
        val qs = if (!organizationId.isNullOrBlank()) {
            "?organizationId=${URLEncoder.encode(organizationId, "UTF-8")}"
        } else ""
        val raw = api.execute("GET", "/member/subscriptions/card$qs")
        return ForgeWorkspaceParser.parseMemberDigitalCard(raw)
    }

    suspend fun acceptMemberInvitation(token: String): String {
        val raw = api.execute(
            "POST",
            "/member/subscriptions/accept-invite",
            JSONObject().put("token", token.trim())
        )
        val obj = JSONObject(raw)
        val orgName = obj.optString("organizationName", "your gym")
        val code = obj.optString("customerCode")
        return "Linked to $orgName ($code)"
    }

    // --- Trainer Space & Client FORGE Connect (Server-Verified RBAC + Phase 2 Guard) ---
    suspend fun fetchMemberCoaches(): List<MemberCoachItem> {
        val raw = api.execute("GET", "/space/member/coaches", notifyOn401 = false)
        return ForgeWorkspaceParser.parseMemberCoaches(raw)
    }

    suspend fun fetchTrainerRoster(): List<TrainerRosterClient> {
        val raw = api.execute("GET", "/space/trainer/roster")
        return ForgeWorkspaceParser.parseTrainerRoster(raw)
    }

    suspend fun fetchSpaceMessages(peerId: String, search: String? = null): List<SpaceMessageItem> {
        val encoded = URLEncoder.encode(peerId.trim(), "UTF-8")
        val qPart = search?.trim()?.takeIf { it.isNotBlank() }?.let {
            "&search=${URLEncoder.encode(it, "UTF-8")}"
        } ?: ""
        val raw = api.execute("GET", "/space/messages?peerId=$encoded$qPart")
        return ForgeWorkspaceParser.parseSpaceMessages(raw)
    }

    suspend fun sendSpaceMessage(
        receiverId: String,
        body: String,
        type: String = "TEXT",
        metadataJson: String? = null,
        replyToMessageId: String? = null
    ): SpaceMessageItem {
        val payload = JSONObject()
            .put("receiverId", receiverId)
            .put("type", type)
            .put("body", body.trim())
        if (!metadataJson.isNullOrBlank()) {
            payload.put("metadataJson", metadataJson.take(4000))
        }
        if (!replyToMessageId.isNullOrBlank()) {
            payload.put("replyToMessageId", replyToMessageId.trim())
        }
        val raw = api.execute("POST", "/space/messages", payload)
        return ForgeWorkspaceParser.parseSingleSpaceMessage(raw)
    }

    suspend fun toggleSpaceReaction(messageId: String, emoji: String): SpaceMessageItem {
        val payload = JSONObject().put("emoji", emoji)
        val raw = api.execute("POST", "/space/messages/${messageId.trim()}/react", payload)
        return ForgeWorkspaceParser.parseSingleSpaceMessage(raw)
    }

    suspend fun uploadSpaceAttachment(
        receiverId: String,
        kind: String,
        filename: String,
        mimeType: String,
        bytes: ByteArray,
        caption: String? = null,
        durationSec: Int? = null,
        replyToMessageId: String? = null
    ): SpaceMessageItem {
        val b64 = java.util.Base64.getEncoder().encodeToString(bytes)
        val payload = JSONObject()
            .put("receiverId", receiverId)
            .put("kind", kind)
            .put("filename", filename)
            .put("mimeType", mimeType)
            .put("contentBase64", b64)
        if (!caption.isNullOrBlank()) payload.put("caption", caption.take(400))
        if (durationSec != null && durationSec > 0) payload.put("durationSec", durationSec)
        if (!replyToMessageId.isNullOrBlank()) payload.put("replyToMessageId", replyToMessageId)
        val raw = api.execute("POST", "/space/attachments", payload)
        val msgObj = JSONObject(raw).getJSONObject("message")
        return ForgeWorkspaceParser.parseSingleSpaceMessage(msgObj.toString())
    }

    suspend fun markSpaceMessageRead(messageId: String): SpaceMessageItem {
        val raw = api.execute("POST", "/space/messages/${messageId.trim()}/read", JSONObject(), notifyOn401 = false)
        return ForgeWorkspaceParser.parseSingleSpaceMessage(raw)
    }

    /**
     * Real-time Engine.IO v4 WebSocket bridge onto NestJS /space namespace.
     * Fails cleanly to REST refresh if WS transport or Phase 2 is unavailable.
     */
    fun openSpaceWebSocket(
        onConnectedChange: (Boolean) -> Unit,
        onSpaceEvent: () -> Unit
    ): WebSocket? {
        val (wsUrl, token) = api.spaceSocketConnectionInfo() ?: return null
        val req = Request.Builder().url(wsUrl).build()
        return api.client.newWebSocket(
            req,
            object : WebSocketListener() {
                override fun onMessage(webSocket: WebSocket, text: String) {
                    when {
                        text.startsWith("0") -> {
                            val authJson = JSONObject().put("token", token).toString()
                            webSocket.send("40/space,$authJson")
                        }
                        text == "2" -> webSocket.send("3")
                        text.startsWith("40/space") -> onConnectedChange(true)
                        text.startsWith("42/space,") -> onSpaceEvent()
                    }
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    onConnectedChange(false)
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    onConnectedChange(false)
                }
            }
        )
    }

    // --- Owner Workspace (Server-Verified OrgMembership + OwnerConsoleGuard) ---
    suspend fun fetchOwnerContext(): List<OwnerWorkspaceContextItem> {
        val raw = api.execute("GET", "/owner/context")
        return ForgeWorkspaceParser.parseOwnerContext(raw)
    }

    suspend fun fetchOwnerOverview(orgId: String, branchId: String? = null): OwnerOverviewSummary {
        val qs = if (!branchId.isNullOrBlank()) {
            "?branchId=${URLEncoder.encode(branchId, "UTF-8")}"
        } else ""
        val raw = api.execute("GET", "/owner/organizations/$orgId/overview$qs")
        return ForgeWorkspaceParser.parseOwnerOverview(raw)
    }

    suspend fun fetchOwnerInventorySnapshot(orgId: String, branchId: String? = null): OwnerInventorySnapshot {
        val qs = if (!branchId.isNullOrBlank()) {
            "?branchId=${URLEncoder.encode(branchId, "UTF-8")}"
        } else ""
        val raw = api.execute("GET", "/owner/organizations/$orgId/inventory/summary$qs")
        val obj = JSONObject(raw)
        val summary = obj.optJSONObject("summary") ?: JSONObject()
        val valuation = summary.optJSONObject("totalValuation")
        return OwnerInventorySnapshot(
            skuCount = summary.optInt("skuCount", 0),
            trackedBranchBalances = summary.optInt("trackedBranchBalances", 0),
            lowStockCount = summary.optInt("lowStockCount", 0),
            totalValuationFormatted = valuation?.optString("formatted") ?: "₹0.00"
        )
    }

    suspend fun allocateTrainerWorkoutPlan(
        clientId: String,
        planTitle: String,
        notes: String
    ): String {
        val payload = JSONObject()
            .put("clientId", clientId)
            .put("cardType", "WORKOUT_CARD")
            .put("title", planTitle.trim())
            .put("summary", notes.trim().ifBlank { "Assigned workout plan: ${planTitle.trim()}" })
        val raw = api.execute("POST", "/space/trainer/allocate", payload)
        val obj = JSONObject(raw)
        return obj.optString("message", "Assigned \"$planTitle\" to client.")
    }

    suspend fun fetchSpaceUnreadCount(): Int {
        val raw = api.execute("GET", "/space/unread-count", notifyOn401 = false)
        val obj = JSONObject(raw)
        return obj.optInt("unreadCount", 0)
    }

    suspend fun shareFoodDiarySummary(
        receiverId: String,
        loggedDate: String,
        note: String? = null
    ): SpaceMessageItem {
        val payload = JSONObject()
            .put("receiverId", receiverId)
            .put("loggedDate", loggedDate)
        if (!note.isNullOrBlank()) {
            payload.put("note", note.trim().take(280))
        }
        val raw = api.execute("POST", "/space/share-food-summary", payload)
        val obj = JSONObject(raw)
        return SpaceMessageItem(
            id = obj.optString("id"),
            senderId = obj.optString("senderId"),
            receiverId = obj.optString("receiverId"),
            type = obj.optString("type", "DIET_CARD"),
            body = obj.optString("body"),
            createdAt = obj.optString("createdAt")
        )
    }

    suspend fun saveFormCoachSession(
        exerciseName: String,
        totalReps: Int,
        avgFormScore: Int,
        source: String,
        avgConfidence: Float,
        tempoSummaryJson: String,
        faultsJson: String
    ): String {
        val payload = JSONObject()
            .put("exerciseName", exerciseName)
            .put("totalReps", totalReps)
            .put("avgFormScore", avgFormScore)
            .put("source", source)
            .put("avgConfidence", avgConfidence.toDouble())
            .put("tempoSummaryJson", tempoSummaryJson)
            .put("faultsJson", faultsJson)
        val raw = api.execute("POST", "/form/sessions", payload)
        val obj = JSONObject(raw)
        return obj.optString("id", "saved")
    }

    // --- M5 Professional Trainer Workspace Endpoints ---
    suspend fun fetchTrainerDashboard(): TrainerDashboardSnapshot {
        val raw = api.execute("GET", "/space/trainer/dashboard")
        return parseTrainerDashboard(raw)
    }

    suspend fun createTrainerStructuredProgram(
        clientId: String,
        title: String,
        category: String,
        notes: String,
        exercises: List<Triple<String, Int, Int>>
    ): String {
        val exArray = JSONArray()
        exercises.forEach { (name, sets, reps) ->
            exArray.put(
                JSONObject()
                    .put("exerciseName", name)
                    .put("targetSets", sets)
                    .put("targetReps", reps)
                    .put("restSeconds", 90)
            )
        }
        val payload = JSONObject()
            .put("clientId", clientId)
            .put("name", title.trim())
            .put("splitType", category)
            .put("notes", notes.trim())
            .put("exercises", exArray)
        val raw = api.execute("POST", "/space/trainer/programs", payload)
        val obj = JSONObject(raw)
        return obj.optString("message", "Assigned structured program \"$title\".")
    }

    suspend fun assignTrainerNutritionTargets(
        clientId: String,
        dailyCalories: Int,
        proteinGrams: Int,
        carbsGrams: Int,
        fatsGrams: Int,
        waterMl: Int,
        note: String?
    ): String {
        val payload = JSONObject()
            .put("clientId", clientId)
            .put("dailyCalories", dailyCalories)
            .put("proteinGrams", proteinGrams)
            .put("carbsGrams", carbsGrams)
            .put("fatsGrams", fatsGrams)
            .put("waterMl", waterMl)
        if (!note.isNullOrBlank()) payload.put("coachingNote", note.trim())
        val raw = api.execute("POST", "/space/trainer/nutrition-targets", payload)
        val obj = JSONObject(raw)
        return obj.optString("message", "Nutrition targets assigned.")
    }

    suspend fun updateTrainerAppointmentStatus(appointmentId: String, status: String, notes: String? = null): String {
        val payload = JSONObject().put("status", status)
        if (!notes.isNullOrBlank()) payload.put("notes", notes.trim())
        val raw = api.execute("PATCH", "/space/trainer/appointments/$appointmentId/status", payload)
        val obj = JSONObject(raw)
        return obj.optString("message", "Appointment marked $status.")
    }

    suspend fun draftTrainerProgramWithAi(
        clientId: String,
        goal: String,
        daysPerWeek: Int,
        equipmentAvailable: String,
        limitations: String?
    ): TrainerAiProgramDraft {
        val payload = JSONObject()
            .put("clientId", clientId)
            .put("goal", goal)
            .put("daysPerWeek", daysPerWeek)
            .put("equipmentAvailable", equipmentAvailable)
        if (!limitations.isNullOrBlank()) payload.put("injuryOrLimitationNotes", limitations.trim())
        val raw = api.execute("POST", "/intelligence/trainer/program-draft", payload)
        return parseTrainerAiProgramDraft(raw)
    }

    // --- M6 Pocket Owner Phase 9 HRMS, Phase 10 BI & Owner Executive AI ---
    suspend fun fetchOwnerBiSnapshot(orgId: String, branchId: String? = null, days: Int = 30): OwnerBiSnapshot {
        val qs = buildString {
            append("?days=$days")
            if (!branchId.isNullOrBlank()) append("&branchId=${URLEncoder.encode(branchId, "UTF-8")}")
        }
        val raw = api.execute("GET", "/owner/organizations/$orgId/analytics/executive$qs")
        return parseOwnerBiSnapshot(raw)
    }

    suspend fun fetchOwnerHrmsSnapshot(orgId: String, branchId: String? = null): OwnerHrmsSnapshot {
        val qs = if (!branchId.isNullOrBlank()) "?branchId=${URLEncoder.encode(branchId, "UTF-8")}" else ""
        val raw = api.execute("GET", "/owner/organizations/$orgId/hrms/summary$qs")
        return parseOwnerHrmsSnapshot(raw)
    }

    suspend fun askOwnerExecutiveAssistant(orgId: String, branchId: String?, question: String): OwnerExecutiveAiReply {
        val payload = JSONObject().put("question", question.trim())
        if (!branchId.isNullOrBlank()) payload.put("branchId", branchId)
        val raw = api.execute("POST", "/intelligence/owner/$orgId/assistant", payload)
        return parseOwnerExecutiveAiReply(raw)
    }

    // --- M4/M7 Shared Client Intelligence Assistant (EN / TA) ---
    suspend fun askClientIntelligenceAssistant(
        message: String,
        language: String = "en",
        history: List<Pair<String, String>> = emptyList()
    ): ClientIntelligenceReply {
        val histArr = JSONArray()
        history.takeLast(6).forEach { (role, text) ->
            histArr.put(JSONObject().put("role", role).put("text", text))
        }
        val payload = JSONObject()
            .put("message", message.trim())
            .put("language", language)
            .put("history", histArr)
        val raw = api.execute("POST", "/intelligence/client/assistant", payload)
        return parseClientIntelligenceReply(raw)
    }

    companion object {
        private val jsonCodec = Json { ignoreUnknownKeys = true; isLenient = true }

        private fun parseObj(raw: String): JsonObject =
            runCatching { jsonCodec.parseToJsonElement(raw).jsonObject }.getOrDefault(JsonObject(emptyMap()))

        private fun JsonObject.obj(key: String): JsonObject =
            (this[key] as? JsonObject) ?: JsonObject(emptyMap())

        private fun JsonObject.arr(key: String): JsonArray =
            (this[key] as? JsonArray) ?: JsonArray(emptyList())

        private fun JsonObject.str(key: String, fallback: String = ""): String =
            (this[key] as? JsonPrimitive)?.contentOrNull?.takeIf { it != "null" } ?: fallback

        private fun JsonObject.intVal(key: String, fallback: Int = 0): Int =
            (this[key] as? JsonPrimitive)?.intOrNull ?: fallback

        private fun JsonObject.doubleVal(key: String, fallback: Double = 0.0): Double =
            (this[key] as? JsonPrimitive)?.doubleOrNull ?: fallback

        fun parsePortalContext(raw: String): AuthPortalContext {
            val obj = parseObj(raw)
            val portals = obj.arr("authorizedPortals").mapNotNull { elem ->
                AuthPortal.fromApi((elem as? JsonPrimitive)?.contentOrNull)
            }
            val orgNames = obj.arr("organizations").mapNotNull { elem ->
                (elem as? JsonObject)?.str("orgName")?.takeIf { it.isNotBlank() }
            }
            val isClient = (obj["isClientAuthorized"] as? JsonPrimitive)?.contentOrNull == "true"
            val isTrainer = (obj["isTrainerAuthorized"] as? JsonPrimitive)?.contentOrNull == "true"
            val isOwner = (obj["isOwnerAuthorized"] as? JsonPrimitive)?.contentOrNull == "true"
            val phase2Enabled = (obj["phase2WorkspacesEnabled"] as? JsonPrimitive)?.contentOrNull == "true"
            val ownerEnabled = (obj["ownerConsoleEnabled"] as? JsonPrimitive)?.contentOrNull == "true"
            return AuthPortalContext(
                userId = obj.str("userId"),
                name = obj.str("name", "Member"),
                email = obj.str("email").takeIf { it.isNotBlank() },
                accountRole = obj.str("accountRole", "CLIENT"),
                primaryPortal = AuthPortal.fromApi(obj.str("primaryPortal")),
                authorizedPortals = portals,
                isClientAuthorized = isClient,
                isTrainerAuthorized = isTrainer,
                isOwnerAuthorized = isOwner,
                phase2WorkspacesEnabled = phase2Enabled,
                ownerConsoleEnabled = ownerEnabled,
                ownerWebOrigin = obj.str("ownerWebOrigin", "http://127.0.0.1:3100"),
                blockedReason = obj.str("blockedReason").takeIf { it.isNotBlank() },
                organizations = orgNames
            )
        }

        fun createPkcePair(): Pair<String, String> {
            val randomBytes = ByteArray(32).also { java.security.SecureRandom().nextBytes(it) }
            val encoder = java.util.Base64.getUrlEncoder().withoutPadding()
            val codeVerifier = encoder.encodeToString(randomBytes)
            val digest = MessageDigest.getInstance("SHA-256")
                .digest(codeVerifier.toByteArray(Charsets.US_ASCII))
            val codeChallenge = encoder.encodeToString(digest)
            return codeVerifier to codeChallenge
        }

        fun bindHandoffPkceFragment(
            response: WebHandoffCodeResponse,
            codeVerifier: String
        ): WebHandoffCodeResponse {
            val baseUrl = response.handoffUrl.substringBefore('#')
            return response.copy(handoffUrl = "$baseUrl#v=$codeVerifier")
        }

        fun parseWebHandoffCode(raw: String): WebHandoffCodeResponse {
            val obj = parseObj(raw)
            return WebHandoffCodeResponse(
                code = obj.str("code"),
                expiresInSeconds = obj.intVal("expiresInSeconds", 90),
                targetOrigin = obj.str("targetOrigin", "http://127.0.0.1:3100"),
                handoffUrl = obj.str("handoffUrl")
            )
        }

        fun parseTrainerDashboard(raw: String): TrainerDashboardSnapshot {
            val obj = parseObj(raw)
            val metrics = if (obj["metrics"] is JsonObject) obj.obj("metrics") else obj
            val upcoming = obj.arr("upcomingAppointments").mapNotNull { elem ->
                val a = elem as? JsonObject ?: return@mapNotNull null
                TrainerAppointmentItem(
                    id = a.str("id"),
                    clientName = a.str("clientName", "Member"),
                    scheduledStartAt = a.str("scheduledStartAt"),
                    durationMinutes = a.intVal("durationMinutes", 60),
                    status = a.str("status", "SCHEDULED"),
                    notes = a.str("notes").takeIf { it.isNotBlank() }
                )
            }
            val attention = obj.arr("clientsNeedingAttention").mapNotNull { elem ->
                val c = elem as? JsonObject ?: return@mapNotNull null
                "${c.str("clientName")}: ${c.str("reason")}"
            }
            return TrainerDashboardSnapshot(
                assignedClientsCount = metrics.intVal("assignedClientsCount", 0),
                activeClientsLast7Days = metrics.intVal("activeClientsThisWeek", metrics.intVal("activeClientsLast7Days", 0)),
                unreadMessagesCount = metrics.intVal("unreadCoachingMessages", metrics.intVal("unreadMessagesCount", 0)),
                todaysSessionsCount = metrics.intVal("todaysAppointmentsCount", metrics.intVal("todaysSessionsCount", 0)),
                totalAvailablePtCredits = metrics.intVal("totalActivePtCreditsRemaining", metrics.intVal("totalAvailablePtCredits", 0)),
                upcomingAppointments = upcoming,
                clientsNeedingAttention = attention
            )
        }

        fun parseTrainerAiProgramDraft(raw: String): TrainerAiProgramDraft {
            val env = parseObj(raw)
            val data = env.obj("data")
            return TrainerAiProgramDraft(
                suggestedTitle = data.str("suggestedTitle", "Custom Progression Plan"),
                narrativeDraft = data.str("narrativeDraft"),
                provider = env.str("provider", "DETERMINISTIC_FALLBACK"),
                disclaimer = env.str("disclaimer", "Trainer approval required before assigning.")
            )
        }

        fun parseOwnerBiSnapshot(raw: String): OwnerBiSnapshot {
            val obj = parseObj(raw)
            val fin = obj.obj("financial")
            val mem = obj.obj("membership")
            val sales = obj.obj("sales")
            val ops = obj.obj("operations")
            return OwnerBiSnapshot(
                windowDays = obj.intVal("windowDays", 30),
                cashCollectedFormatted = fin.str("cashCollectedFormatted", "₹0.00"),
                postedExpensesFormatted = fin.str("postedExpensesFormatted", "₹0.00"),
                netOperatingCashFormatted = fin.str("netOperatingCashFormatted", "₹0.00"),
                profitMarginPct = fin.doubleVal("profitMarginPct", 0.0),
                outstandingReceivablesFormatted = fin.str("outstandingReceivablesFormatted", "₹0.00"),
                unpaidInvoicesCount = fin.intVal("unpaidInvoicesCount", 0),
                activeMemberships = mem.intVal("activeMemberships", 0),
                newMembershipsInWindow = mem.intVal("newMembershipsInWindow", 0),
                retentionRatePct = mem.doubleVal("retentionRatePct", 0.0),
                churnRatePct = mem.doubleVal("churnRatePct", 0.0),
                leadsInWindow = sales.intVal("leadsInWindow", 0),
                convertedLeadsInWindow = sales.intVal("convertedLeadsInWindow", 0),
                leadConversionPct = sales.doubleVal("leadConversionPct", 0.0),
                memberCheckinsInWindow = ops.intVal("memberCheckinsInWindow", 0),
                inventoryValuationFormatted = ops.str("inventoryValuationFormatted", "₹0.00"),
                openEquipmentTickets = ops.intVal("openEquipmentTickets", 0),
                activeStaffCount = ops.intVal("activeStaffCount", 0)
            )
        }

        fun parseOwnerHrmsSnapshot(raw: String): OwnerHrmsSnapshot {
            val obj = parseObj(raw)
            val s = obj.obj("summary")
            return OwnerHrmsSnapshot(
                totalEmployees = s.intVal("totalEmployees", 0),
                activeEmployees = s.intVal("activeEmployees", 0),
                activeTrainers = s.intVal("activeTrainers", 0),
                pendingLeaveRequests = s.intVal("pendingLeaveRequests", 0),
                monthlyScheduledPayrollFormatted = s.str("monthlyScheduledPayrollFormatted", "₹0.00"),
                statutoryComplianceNotice = obj.str("statutoryComplianceNotice")
            )
        }

        fun parseOwnerExecutiveAiReply(raw: String): OwnerExecutiveAiReply {
            val env = parseObj(raw)
            val data = env.obj("data")
            return OwnerExecutiveAiReply(
                answer = data.str("answer"),
                provider = env.str("provider", "DETERMINISTIC_FALLBACK"),
                provenance = env.str("provenance", "VERIFIED_DATA"),
                disclaimer = env.str("disclaimer")
            )
        }

        fun parseClientIntelligenceReply(raw: String): ClientIntelligenceReply {
            val env = parseObj(raw)
            val data = env.obj("data")
            val actions = data.arr("suggestedActions").mapNotNull { elem ->
                (elem as? JsonPrimitive)?.contentOrNull
            }
            return ClientIntelligenceReply(
                reply = data.str("reply"),
                provider = env.str("provider", "DETERMINISTIC_FALLBACK"),
                provenance = env.str("provenance", "VERIFIED_DATA"),
                language = env.str("language", "en"),
                disclaimer = env.str("disclaimer", "Educational fitness & nutrition guidance only — not medical advice."),
                suggestedActions = actions
            )
        }
    }
}

data class OwnerInventorySnapshot(
    val skuCount: Int,
    val trackedBranchBalances: Int,
    val lowStockCount: Int,
    val totalValuationFormatted: String
)

data class TrainerAppointmentItem(
    val id: String,
    val clientName: String,
    val scheduledStartAt: String,
    val durationMinutes: Int,
    val status: String,
    val notes: String? = null
)

data class TrainerDashboardSnapshot(
    val assignedClientsCount: Int,
    val activeClientsLast7Days: Int,
    val unreadMessagesCount: Int,
    val todaysSessionsCount: Int,
    val totalAvailablePtCredits: Int,
    val upcomingAppointments: List<TrainerAppointmentItem>,
    val clientsNeedingAttention: List<String>
)

data class TrainerAiProgramDraft(
    val suggestedTitle: String,
    val narrativeDraft: String,
    val provider: String,
    val disclaimer: String
)

data class OwnerBiSnapshot(
    val windowDays: Int,
    val cashCollectedFormatted: String,
    val postedExpensesFormatted: String,
    val netOperatingCashFormatted: String,
    val profitMarginPct: Double,
    val outstandingReceivablesFormatted: String,
    val unpaidInvoicesCount: Int,
    val activeMemberships: Int,
    val newMembershipsInWindow: Int,
    val retentionRatePct: Double,
    val churnRatePct: Double,
    val leadsInWindow: Int,
    val convertedLeadsInWindow: Int,
    val leadConversionPct: Double,
    val memberCheckinsInWindow: Int,
    val inventoryValuationFormatted: String,
    val openEquipmentTickets: Int,
    val activeStaffCount: Int
)

data class OwnerHrmsSnapshot(
    val totalEmployees: Int,
    val activeEmployees: Int,
    val activeTrainers: Int,
    val pendingLeaveRequests: Int,
    val monthlyScheduledPayrollFormatted: String,
    val statutoryComplianceNotice: String
)

data class OwnerExecutiveAiReply(
    val answer: String,
    val provider: String,
    val provenance: String,
    val disclaimer: String
)

data class ClientIntelligenceReply(
    val reply: String,
    val provider: String,
    val provenance: String,
    val language: String,
    val disclaimer: String,
    val suggestedActions: List<String> = emptyList()
)

