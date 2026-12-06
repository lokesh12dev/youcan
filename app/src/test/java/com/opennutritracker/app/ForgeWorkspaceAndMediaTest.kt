package com.opennutritracker.app

import com.opennutritracker.app.forge.data.ForgeMediaHelper
import com.opennutritracker.app.forge.model.ForgeWorkspaceParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ForgeWorkspaceAndMediaTest {

    @Test
    fun cloudinaryUploadUrlValidation_blocksUntrustedAndPathTraversalUrls() {
        assertTrue(
            ForgeWorkspaceParser.isTrustedCloudinaryUploadUrl(
                "https://api.cloudinary.com/v1_1/forge-dev/image/upload"
            )
        )
        assertFalse(
            ForgeWorkspaceParser.isTrustedCloudinaryUploadUrl(
                "http://api.cloudinary.com/v1_1/forge-dev/image/upload"
            )
        )
        assertFalse(
            ForgeWorkspaceParser.isTrustedCloudinaryUploadUrl(
                "https://evil.example.com/v1_1/forge-dev/image/upload"
            )
        )
        assertFalse(
            ForgeWorkspaceParser.isTrustedCloudinaryUploadUrl(
                "https://api.cloudinary.com/v1_1/forge-dev/../other/upload"
            )
        )
    }

    @Test
    fun parseOwnerContextAndOverview_preservesServerPermissionsAndKpiSlots() {
        val contextJson = """
            {
              "userId": "u_owner_1",
              "userName": "Lokesh",
              "userRole": "OWNER",
              "hasOwnerAccess": true,
              "workspaces": [
                {
                  "organization": { "id": "org_1", "name": "FORGE Chennai", "baseCurrency": "INR" },
                  "roles": ["OWNER"],
                  "permissions": ["DASHBOARD_READ", "ACCOUNTING_READ", "INVENTORY_READ", "PURCHASING_WRITE"],
                  "hasAllBranchAccess": true,
                  "branches": [
                    { "id": "br_1", "code": "OMR", "name": "Chennai OMR", "city": "Chennai", "status": "ACTIVE", "maxCapacity": 120 }
                  ]
                }
              ]
            }
        """.trimIndent()

        val contexts = ForgeWorkspaceParser.parseOwnerContext(contextJson)
        assertEquals(1, contexts.size)
        assertEquals("org_1", contexts[0].orgId)
        assertEquals(listOf("OWNER"), contexts[0].roles)
        assertTrue(contexts[0].permissions.contains("INVENTORY_READ"))
        assertEquals(1, contexts[0].branches.size)
        assertEquals(120, contexts[0].branches[0].maxCapacity)

        val overviewJson = """
            {
              "phase": 8,
              "organization": { "id": "org_1", "name": "FORGE Chennai", "baseCurrency": "INR" },
              "actorRoles": ["OWNER"],
              "liveFoundationMetrics": {
                "activeBranchesCount": 2,
                "staffRolesAssignedCount": 5,
                "auditEventsCount": 42
              },
              "branches": [],
              "kpiSlots": [
                {
                  "key": "low_inventory",
                  "label": "Low Inventory SKUs",
                  "category": "OPERATIONS",
                  "status": "LIVE",
                  "scheduledPhase": 8,
                  "value": "3",
                  "note": "3 SKUs at or below reorder threshold."
                }
              ],
              "todaysActions": [
                {
                  "id": "low-stock",
                  "title": "3 Low Stock SKUs",
                  "detail": "Create replenishment PO",
                  "severity": "ACTION",
                  "targetRoute": "/owner/inventory"
                }
              ]
            }
        """.trimIndent()

        val overview = ForgeWorkspaceParser.parseOwnerOverview(overviewJson)
        assertEquals(8, overview.phase)
        assertEquals(2, overview.activeBranchesCount)
        assertEquals(1, overview.kpiSlots.size)
        assertEquals("LIVE", overview.kpiSlots[0].status)
        assertEquals("3", overview.kpiSlots[0].value)
        assertEquals(1, overview.todaysActions.size)
    }

    @Test
    fun parseMemberPortalOverview_parsesContractsPtCreditsAndInvoices() {
        val json = """
            {
              "linked": true,
              "customers": [
                {
                  "id": "cust_1",
                  "organizationId": "org_1",
                  "organizationName": "FORGE Flagship",
                  "customerCode": "MEM-101",
                  "fullName": "Arjun",
                  "homeBranch": { "name": "Anna Nagar" },
                  "assignedTrainer": { "name": "Coach Vikram" }
                }
              ],
              "activeMemberships": [
                {
                  "id": "mc_1",
                  "organizationId": "org_1",
                  "organizationName": "FORGE Flagship",
                  "contractNumber": "CON-2026-01",
                  "planName": "Annual Pro",
                  "status": "ACTIVE",
                  "paymentStatus": "PAID",
                  "startDate": "2026-01-01",
                  "endDate": "2026-12-31",
                  "freezeAllowed": true,
                  "price": { "currency": "INR", "amountDecimal": "18000.00" },
                  "branch": { "name": "Anna Nagar" }
                }
              ],
              "historicalMemberships": [],
              "invoices": [
                {
                  "id": "inv_1",
                  "number": "INV-2026-001",
                  "status": "POSTED",
                  "paymentStatus": "PAID",
                  "issueDate": "2026-01-01",
                  "dueDate": "2026-01-05",
                  "grandTotal": { "currency": "INR", "amountDecimal": "18000.00" },
                  "outstanding": { "currency": "INR", "amountDecimal": "0.00" }
                }
              ],
              "ptPackages": [
                {
                  "id": "pt_1",
                  "contractNumber": "PT-001",
                  "packageName": "Strength 12-Pack",
                  "status": "ACTIVE",
                  "totalSessions": 12,
                  "remainingSessions": 8,
                  "availableSessions": 7,
                  "expiryDate": "2026-06-30",
                  "assignedTrainer": { "name": "Coach Vikram" }
                }
              ]
            }
        """.trimIndent()

        val overview = ForgeWorkspaceParser.parseMemberPortalOverview(json)
        assertTrue(overview.linked)
        assertEquals(1, overview.activeMemberships.size)
        assertEquals("INR 18000.00", overview.activeMemberships[0].priceFormatted)
        assertEquals(7, overview.ptPackages[0].availableSessions)
        assertEquals("Coach Vikram", overview.ptPackages[0].trainerName)
    }

    @Test
    fun mediaHelper_rejectsInsecureHttpAndMapsRecoveredAnatomyAssets() {
        assertNull(ForgeMediaHelper.buildImageUrl("http://insecure.example.com/a.jpg", 400, "demo"))
        assertNull(ForgeMediaHelper.buildImageUrl("../escape.jpg", 400, "demo"))
        assertNotNull(ForgeMediaHelper.buildImageUrl("forge-fitness/athletes/hero", 800, "forge-dev"))
        assertEquals(R.drawable.forge_anatomy_legs, ForgeMediaHelper.anatomyDrawableForSection("Legs and Glutes"))
        assertEquals(R.drawable.forge_anatomy_pull, ForgeMediaHelper.anatomyDrawableForSection("Back"))
        assertEquals(R.drawable.forge_anatomy_core, ForgeMediaHelper.anatomyDrawableForSection("Core"))
        assertEquals(R.drawable.forge_anatomy_push, ForgeMediaHelper.anatomyDrawableForSection("Chest"))
    }

    @Test
    fun mediaHelper_mapsRecoveredMealExerciseProgramAndAssistantAssets() {
        assertEquals(R.drawable.forge_food_breakfast, ForgeMediaHelper.mealPhotoDrawable("Breakfast"))
        assertEquals(R.drawable.forge_food_lunch, ForgeMediaHelper.mealPhotoDrawable("Lunch"))
        assertEquals(R.drawable.forge_food_snack, ForgeMediaHelper.mealPhotoDrawable("Snack"))
        assertEquals(R.drawable.forge_exercise_squat, ForgeMediaHelper.exerciseHeroForSection("Legs"))
        assertEquals(R.drawable.forge_exercise_lunge, ForgeMediaHelper.exerciseHeroForSection("Lower Body"))
        assertEquals(R.drawable.forge_ath_strength, ForgeMediaHelper.programHeroDrawable("Strength"))
        assertEquals(R.drawable.forge_ath_cardio, ForgeMediaHelper.programHeroDrawable("Cardio"))
        assertEquals(R.drawable.forge_assistant_avatar, ForgeMediaHelper.assistantAvatarDrawable())
    }

    @Test
    fun clerkBridge_supportedFlowsSummaryIsNonEmptyAndHonest() {
        val summary = com.opennutritracker.app.forge.data.ForgeClerkBridge.supportedFlowsSummary()
        assertTrue(summary.contains("Email/Password"))
        assertTrue(summary.contains("NestJS"))
    }
}
