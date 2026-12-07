package com.opennutritracker.app.forge.model

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

enum class ForgeWorkspaceMode(val label: String) {
    CLIENT("Client"),
    TRAINER("Trainer"),
    OWNER("Owner")
}

enum class AuthPortal(val apiValue: String, val displayTitle: String, val subtitle: String) {
    CLIENT("CLIENT", "FORGE Client", "Personal training, workouts, nutrition, and private coach chat"),
    TRAINER("TRAINER", "FORGE Trainer", "Client roster, programs, nutrition assignments, and PT schedule"),
    OWNER("OWNER", "FORGE Owner CRM", "Gym CRM, accounting, memberships, operations, and Business Inbox");

    companion object {
        fun fromApi(raw: String?): AuthPortal? = when (raw?.trim()?.uppercase()) {
            "CLIENT" -> CLIENT
            "TRAINER" -> TRAINER
            "OWNER" -> OWNER
            else -> null
        }
    }
}

data class AuthPortalContext(
    val userId: String,
    val name: String,
    val email: String?,
    val accountRole: String,
    val primaryPortal: AuthPortal?,
    val authorizedPortals: List<AuthPortal>,
    val isClientAuthorized: Boolean,
    val isTrainerAuthorized: Boolean,
    val isOwnerAuthorized: Boolean,
    val phase2WorkspacesEnabled: Boolean,
    val ownerConsoleEnabled: Boolean,
    val ownerWebOrigin: String,
    val blockedReason: String?,
    val organizations: List<String> = emptyList()
)

sealed interface AuthRoutingState {
    data object Unauthenticated : AuthRoutingState
    data object Authenticating : AuthRoutingState
    data object ResolvingIdentity : AuthRoutingState
    data object ClientReady : AuthRoutingState
    data object TrainerReady : AuthRoutingState
    data class OwnerHandoff(
        val targetOrigin: String,
        val handoffUrl: String? = null,
        val issuing: Boolean = false,
        val autoLaunchAttempted: Boolean = false,
        val error: String? = null
    ) : AuthRoutingState
    data class MultiWorkspaceSelection(val portals: List<AuthPortal>) : AuthRoutingState
    data class VerificationPending(val reason: String) : AuthRoutingState
    data class AccessDenied(val reason: String) : AuthRoutingState
    data class SessionExpired(val reason: String) : AuthRoutingState
}

data class WebHandoffCodeResponse(
    val code: String,
    val expiresInSeconds: Int,
    val targetOrigin: String,
    val handoffUrl: String
)

sealed interface WorkspaceAccessStatus {
    data object Idle : WorkspaceAccessStatus
    data object Loading : WorkspaceAccessStatus
    data object Verified : WorkspaceAccessStatus
    data class ServerDenied(val statusCode: Int, val message: String) : WorkspaceAccessStatus
    data class Offline(val message: String) : WorkspaceAccessStatus
}

data class MemberCustomerLink(
    val id: String,
    val organizationId: String,
    val organizationName: String,
    val customerCode: String,
    val fullName: String,
    val homeBranchName: String?,
    val assignedTrainerName: String?
)

data class MemberContractSummary(
    val id: String,
    val organizationId: String,
    val organizationName: String,
    val contractNumber: String,
    val planName: String,
    val status: String,
    val paymentStatus: String,
    val startDate: String,
    val endDate: String,
    val freezeAllowed: Boolean,
    val priceFormatted: String,
    val branchName: String?
)

data class MemberInvoiceSummary(
    val id: String,
    val number: String,
    val status: String,
    val paymentStatus: String,
    val issueDate: String,
    val dueDate: String,
    val grandTotalFormatted: String,
    val outstandingFormatted: String
)

data class MemberPtPackageSummary(
    val id: String,
    val contractNumber: String,
    val packageName: String,
    val status: String,
    val totalSessions: Int,
    val remainingSessions: Int,
    val availableSessions: Int,
    val expiryDate: String,
    val trainerName: String?
)

data class MemberPortalOverview(
    val linked: Boolean,
    val customers: List<MemberCustomerLink>,
    val activeMemberships: List<MemberContractSummary>,
    val historicalMemberships: List<MemberContractSummary>,
    val invoices: List<MemberInvoiceSummary>,
    val ptPackages: List<MemberPtPackageSummary>
)

data class MemberDigitalCard(
    val organizationName: String,
    val customerCode: String,
    val memberName: String,
    val homeBranchName: String?,
    val shortCode: String,
    val qrPayload: String,
    val expiresAt: String
)

data class TrainerRosterClient(
    val membershipId: String,
    val clientId: String,
    val clientName: String,
    val gymId: String,
    val gymName: String,
    val status: String,
    val planName: String?
)

data class MemberCoachItem(
    val membershipId: String,
    val gymId: String,
    val gymName: String,
    val trainerId: String,
    val trainerName: String
)

data class SpaceMessageItem(
    val id: String,
    val senderId: String,
    val receiverId: String,
    val type: String,
    val body: String,
    val createdAt: String,
    val readAt: String? = null,
    val metadataJson: String? = null,
    val replyToMessageId: String? = null,
    val reactionsJson: String? = null
)

data class OwnerBranchSummary(
    val id: String,
    val code: String,
    val name: String,
    val city: String?,
    val locality: String?,
    val status: String,
    val maxCapacity: Int?
)

data class OwnerWorkspaceContextItem(
    val orgId: String,
    val orgName: String,
    val baseCurrency: String,
    val roles: List<String>,
    val permissions: List<String>,
    val hasAllBranchAccess: Boolean,
    val branches: List<OwnerBranchSummary>
)

data class OwnerKpiSlot(
    val key: String,
    val label: String,
    val category: String,
    val status: String,
    val scheduledPhase: Int,
    val value: String?,
    val currency: String?,
    val note: String
)

data class OwnerActionItem(
    val id: String,
    val title: String,
    val detail: String,
    val severity: String,
    val targetRoute: String
)

data class OwnerOverviewSummary(
    val phase: Int,
    val orgId: String,
    val orgName: String,
    val baseCurrency: String,
    val actorRoles: List<String>,
    val activeBranchesCount: Int,
    val staffRolesAssignedCount: Int,
    val auditEventsCount: Int,
    val branches: List<OwnerBranchSummary>,
    val kpiSlots: List<OwnerKpiSlot>,
    val todaysActions: List<OwnerActionItem>
)

data class ClerkBackendStatus(
    val enabled: Boolean,
    val configured: Boolean,
    val mode: String,
    val detail: String
)

data class CloudinaryBackendStatus(
    val uploadsEnabled: Boolean,
    val credentialsConfigured: Boolean,
    val connected: Boolean,
    val cloudName: String?,
    val fallbackMode: String
)

data class CloudinarySignedUploadParams(
    val cloudName: String,
    val apiKey: String,
    val timestamp: Long,
    val signature: String,
    val folder: String,
    val resourceType: String,
    val deliveryType: String,
    val visibility: String,
    val context: String,
    val uploadPreset: String?,
    val uploadUrl: String
)

data class RegisteredMediaAsset(
    val id: String,
    val category: String,
    val visibility: String,
    val cloudinaryPublicId: String,
    val secureUrl: String?,
    val mimeType: String?
)

object ForgeWorkspaceParser {
    private val json = Json { ignoreUnknownKeys = true }

    fun isTrustedCloudinaryUploadUrl(url: String): Boolean {
        val trimmed = url.trim()
        return trimmed.startsWith("https://api.cloudinary.com/v1_1/") &&
            !trimmed.contains("..") &&
            trimmed.endsWith("/upload")
    }

    private fun JsonObject.str(key: String, default: String = ""): String {
        val el = this[key] ?: return default
        if (el is JsonNull) return default
        return el.jsonPrimitive.content.takeIf { it != "null" } ?: default
    }

    private fun JsonObject.optStr(key: String): String? {
        val el = this[key] ?: return null
        if (el is JsonNull) return null
        return el.jsonPrimitive.content.takeIf { it.isNotBlank() && it != "null" }
    }

    private fun JsonObject.bool(key: String, default: Boolean = false): Boolean {
        val el = this[key] ?: return default
        if (el is JsonNull) return default
        return el.jsonPrimitive.booleanOrNull ?: default
    }

    private fun JsonObject.int(key: String, default: Int = 0): Int {
        val el = this[key] ?: return default
        if (el is JsonNull) return default
        return el.jsonPrimitive.intOrNull ?: default
    }

    private fun JsonObject.optInt(key: String): Int? {
        val el = this[key] ?: return null
        if (el is JsonNull) return null
        return el.jsonPrimitive.intOrNull
    }

    private fun JsonObject.long(key: String, default: Long = 0L): Long {
        val el = this[key] ?: return default
        if (el is JsonNull) return default
        return el.jsonPrimitive.longOrNull ?: default
    }

    private fun JsonObject.obj(key: String): JsonObject? {
        val el = this[key] ?: return null
        return el as? JsonObject
    }

    private fun JsonObject.arr(key: String): JsonArray {
        val el = this[key] ?: return JsonArray(emptyList())
        return el as? JsonArray ?: JsonArray(emptyList())
    }

    private fun formatMoneyObject(obj: JsonObject?): String {
        if (obj == null) return "0.00"
        val cur = obj.str("currency", "INR")
        val dec = obj.str("amountDecimal", "0.00")
        return "$cur $dec"
    }

    fun parseMemberPortalOverview(raw: String): MemberPortalOverview {
        val root = json.parseToJsonElement(raw).jsonObject
        val customers = root.arr("customers").map { el ->
            val c = el.jsonObject
            MemberCustomerLink(
                id = c.str("id"),
                organizationId = c.str("organizationId"),
                organizationName = c.str("organizationName", "Gym"),
                customerCode = c.str("customerCode"),
                fullName = c.str("fullName"),
                homeBranchName = c.obj("homeBranch")?.optStr("name"),
                assignedTrainerName = c.obj("assignedTrainer")?.optStr("name")
            )
        }

        fun parseContracts(arr: JsonArray): List<MemberContractSummary> = arr.map { el ->
            val m = el.jsonObject
            MemberContractSummary(
                id = m.str("id"),
                organizationId = m.str("organizationId"),
                organizationName = m.str("organizationName", "Gym"),
                contractNumber = m.str("contractNumber"),
                planName = m.str("planName", "Membership"),
                status = m.str("status", "ACTIVE"),
                paymentStatus = m.str("paymentStatus", "PAID"),
                startDate = m.str("startDate"),
                endDate = m.str("endDate"),
                freezeAllowed = m.bool("freezeAllowed", false),
                priceFormatted = formatMoneyObject(m.obj("price")),
                branchName = m.obj("branch")?.optStr("name")
            )
        }

        val invoices = root.arr("invoices").map { el ->
            val inv = el.jsonObject
            MemberInvoiceSummary(
                id = inv.str("id"),
                number = inv.str("number"),
                status = inv.str("status"),
                paymentStatus = inv.str("paymentStatus"),
                issueDate = inv.str("issueDate"),
                dueDate = inv.str("dueDate"),
                grandTotalFormatted = formatMoneyObject(inv.obj("grandTotal")),
                outstandingFormatted = formatMoneyObject(inv.obj("outstanding"))
            )
        }

        val ptPackages = root.arr("ptPackages").map { el ->
            val p = el.jsonObject
            MemberPtPackageSummary(
                id = p.str("id"),
                contractNumber = p.str("contractNumber"),
                packageName = p.str("packageName", "PT Package"),
                status = p.str("status"),
                totalSessions = p.int("totalSessions", 0),
                remainingSessions = p.int("remainingSessions", 0),
                availableSessions = p.int("availableSessions", 0),
                expiryDate = p.str("expiryDate"),
                trainerName = p.obj("assignedTrainer")?.optStr("name")
            )
        }

        return MemberPortalOverview(
            linked = root.bool("linked", false),
            customers = customers,
            activeMemberships = parseContracts(root.arr("activeMemberships")),
            historicalMemberships = parseContracts(root.arr("historicalMemberships")),
            invoices = invoices,
            ptPackages = ptPackages
        )
    }

    fun parseMemberDigitalCard(raw: String): MemberDigitalCard {
        val obj = json.parseToJsonElement(raw).jsonObject
        return MemberDigitalCard(
            organizationName = obj.str("organizationName", "FORGE Gym"),
            customerCode = obj.str("customerCode"),
            memberName = obj.str("memberName"),
            homeBranchName = obj.optStr("homeBranchName"),
            shortCode = obj.optStr("shortCode") ?: obj.str("tokenShortCode"),
            qrPayload = obj.optStr("qrPayload") ?: obj.str("token"),
            expiresAt = obj.str("expiresAt")
        )
    }

    fun parseTrainerRoster(raw: String): List<TrainerRosterClient> {
        val arr = json.parseToJsonElement(raw).jsonArray
        return arr.map { el ->
            val obj = el.jsonObject
            TrainerRosterClient(
                membershipId = obj.str("membershipId"),
                clientId = obj.str("clientId"),
                clientName = obj.str("clientName", "Member"),
                gymId = obj.str("gymId"),
                gymName = obj.str("gymName", "Gym"),
                status = obj.str("status", "ACTIVE"),
                planName = obj.optStr("planName")
            )
        }
    }

    fun parseMemberCoaches(raw: String): List<MemberCoachItem> {
        val arr = json.parseToJsonElement(raw).jsonArray
        return arr.mapNotNull { el ->
            val obj = el.jsonObject
            val trainerId = obj.str("trainerId")
            if (trainerId.isBlank()) return@mapNotNull null
            MemberCoachItem(
                membershipId = obj.str("membershipId"),
                gymId = obj.str("gymId"),
                gymName = obj.str("gymName", "Gym"),
                trainerId = trainerId,
                trainerName = obj.str("trainerName", "Coach")
            )
        }
    }

    fun parseSingleSpaceMessage(raw: String): SpaceMessageItem =
        parseSpaceMessageObj(json.parseToJsonElement(raw).jsonObject)

    fun parseSpaceMessages(raw: String): List<SpaceMessageItem> {
        val arr = json.parseToJsonElement(raw).jsonArray
        return arr.map { el -> parseSpaceMessageObj(el.jsonObject) }
    }

    private fun parseSpaceMessageObj(obj: JsonObject): SpaceMessageItem =
        SpaceMessageItem(
            id = obj.str("id"),
            senderId = obj.str("senderId"),
            receiverId = obj.str("receiverId"),
            type = obj.str("type", "TEXT"),
            body = obj.str("body"),
            createdAt = obj.str("createdAt"),
            readAt = obj.optStr("readAt"),
            metadataJson = obj.optStr("metadataJson"),
            replyToMessageId = obj.optStr("replyToMessageId"),
            reactionsJson = obj.optStr("reactionsJson")
        )

    fun parseOwnerContext(raw: String): List<OwnerWorkspaceContextItem> {
        val root = json.parseToJsonElement(raw).jsonObject
        return root.arr("workspaces").map { el ->
            val w = el.jsonObject
            val org = w.obj("organization") ?: JsonObject(emptyMap())
            OwnerWorkspaceContextItem(
                orgId = org.str("id"),
                orgName = org.str("name", "Organization"),
                baseCurrency = org.str("baseCurrency", "INR"),
                roles = w.arr("roles").map { it.jsonPrimitive.content },
                permissions = w.arr("permissions").map { it.jsonPrimitive.content },
                hasAllBranchAccess = w.bool("hasAllBranchAccess", false),
                branches = parseBranches(w.arr("branches"))
            )
        }
    }

    private fun parseBranches(arr: JsonArray): List<OwnerBranchSummary> = arr.map { el ->
        val b = el.jsonObject
        OwnerBranchSummary(
            id = b.str("id"),
            code = b.str("code"),
            name = b.str("name"),
            city = b.optStr("city"),
            locality = b.optStr("locality"),
            status = b.str("status", "ACTIVE"),
            maxCapacity = b.optInt("maxCapacity")
        )
    }

    fun parseOwnerOverview(raw: String): OwnerOverviewSummary {
        val root = json.parseToJsonElement(raw).jsonObject
        val org = root.obj("organization") ?: JsonObject(emptyMap())
        val metrics = root.obj("liveFoundationMetrics") ?: JsonObject(emptyMap())

        return OwnerOverviewSummary(
            phase = root.int("phase", 1),
            orgId = org.str("id"),
            orgName = org.str("name", "Organization"),
            baseCurrency = org.str("baseCurrency", "INR"),
            actorRoles = root.arr("actorRoles").map { it.jsonPrimitive.content },
            activeBranchesCount = metrics.int("activeBranchesCount", 0),
            staffRolesAssignedCount = metrics.int("staffRolesAssignedCount", 0),
            auditEventsCount = metrics.int("auditEventsCount", 0),
            branches = parseBranches(root.arr("branches")),
            kpiSlots = root.arr("kpiSlots").map { el ->
                val k = el.jsonObject
                OwnerKpiSlot(
                    key = k.str("key"),
                    label = k.str("label"),
                    category = k.str("category"),
                    status = k.str("status", "UNCONFIGURED"),
                    scheduledPhase = k.int("scheduledPhase", 1),
                    value = k.optStr("value"),
                    currency = k.optStr("currency"),
                    note = k.str("note")
                )
            },
            todaysActions = root.arr("todaysActions").map { el ->
                val a = el.jsonObject
                OwnerActionItem(
                    id = a.str("id"),
                    title = a.str("title"),
                    detail = a.str("detail"),
                    severity = a.str("severity", "INFO"),
                    targetRoute = a.str("targetRoute", "/owner/overview")
                )
            }
        )
    }

    fun parseClerkStatus(raw: String): ClerkBackendStatus {
        val obj = json.parseToJsonElement(raw).jsonObject
        val enabled = obj.bool("enabled", false)
        val configured = obj.bool("configured", obj.bool("secretKeyConfigured", false))
        val mode = obj.str("mode", if (enabled && configured) "ACTIVE" else "DISABLED")
        val detail = obj.str(
            "message",
            if (enabled && configured) "Clerk exchange active on backend"
            else "Clerk auth disabled on backend (ENABLE_CLERK_AUTH=false)"
        )
        return ClerkBackendStatus(enabled, configured, mode, detail)
    }

    fun parseCloudinaryStatus(raw: String): CloudinaryBackendStatus {
        val obj = json.parseToJsonElement(raw).jsonObject
        return CloudinaryBackendStatus(
            uploadsEnabled = obj.bool("uploadsEnabled", false),
            credentialsConfigured = obj.bool("credentialsConfigured", false),
            connected = obj.bool("connected", false),
            cloudName = obj.optStr("cloudName"),
            fallbackMode = obj.str("fallbackMode", "LOCAL_STATIC_FALLBACK")
        )
    }

    fun parseSignedUploadParams(raw: String): CloudinarySignedUploadParams {
        val obj = json.parseToJsonElement(raw).jsonObject
        return CloudinarySignedUploadParams(
            cloudName = obj.str("cloudName"),
            apiKey = obj.str("apiKey"),
            timestamp = obj.long("timestamp"),
            signature = obj.str("signature"),
            folder = obj.str("folder"),
            resourceType = obj.str("resourceType", "image"),
            deliveryType = obj.str("deliveryType", "authenticated"),
            visibility = obj.str("visibility", "PRIVATE"),
            context = obj.str("context"),
            uploadPreset = obj.optStr("uploadPreset"),
            uploadUrl = obj.str("uploadUrl")
        )
    }

    fun parseRegisteredMediaAsset(raw: String): RegisteredMediaAsset {
        val obj = json.parseToJsonElement(raw).jsonObject
        return RegisteredMediaAsset(
            id = obj.str("id"),
            category = obj.str("category"),
            visibility = obj.str("visibility"),
            cloudinaryPublicId = obj.str("cloudinaryPublicId"),
            secureUrl = obj.optStr("secureUrl"),
            mimeType = obj.optStr("mimeType")
        )
    }
}
