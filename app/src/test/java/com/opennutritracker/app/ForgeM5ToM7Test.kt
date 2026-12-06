package com.opennutritracker.app

import com.opennutritracker.app.forge.data.ForgeApiClient
import com.opennutritracker.app.forge.data.ForgeApiException
import com.opennutritracker.app.forge.data.ForgeWorkspaceApi
import com.opennutritracker.app.forge.model.ExerciseCatalogEntry
import com.opennutritracker.app.forge.model.ForgeSmartExerciseMatcher
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class ForgeM5ToM7Test {

    private val sampleCatalog = listOf(
        ExerciseCatalogEntry(
            id = "ex_bridge",
            name = "Bodyweight Glute Bridge",
            section = "Legs and Glutes",
            muscleGroup = "Glutes",
            primaryMuscles = "Gluteus Maximus, Hamstrings",
            analysis = "Floor hip extension with low knee impact.",
            mediaType = "Text",
            source = "TEST"
        ),
        ExerciseCatalogEntry(
            id = "ex_jump",
            name = "Plyometric Box Jump",
            section = "Legs and Glutes",
            muscleGroup = "Glutes",
            primaryMuscles = "Quads, Glutes",
            analysis = "Explosive high-impact jumping movement.",
            mediaType = "Text",
            source = "TEST"
        ),
        ExerciseCatalogEntry(
            id = "ex_row",
            name = "Seated Cable Row",
            section = "Back",
            muscleGroup = "Lats",
            primaryMuscles = "Latissimus Dorsi, Rhomboids",
            analysis = "Horizontal back pull for posture.",
            mediaType = "Text",
            source = "TEST"
        ),
        ExerciseCatalogEntry(
            id = "ex_snatch",
            name = "Barbell Power Snatch",
            section = "Full Body and Functional",
            muscleGroup = "Full Body",
            primaryMuscles = "Posterior Chain, Shoulders",
            analysis = "Technical barbell Olympic lift.",
            mediaType = "Text",
            source = "TEST"
        )
    )

    @Test
    fun smartMatcher_ranksKneeFriendlyHomeGlutesAboveBoxJumps() {
        val ranked = ForgeSmartExerciseMatcher.rankExercises(
            catalog = sampleCatalog,
            rawQuery = "knee friendly home glutes"
        )
        assertTrue(ranked.isNotEmpty())
        assertEquals("ex_bridge", ranked.first().entry.id)
        assertTrue(ranked.none { it.entry.id == "ex_jump" && it.relevanceScore >= ranked.first().relevanceScore })
    }

    @Test
    fun smartMatcher_filtersByDifficultyAndFavorites() {
        val beginners = ForgeSmartExerciseMatcher.rankExercises(
            catalog = sampleCatalog,
            rawQuery = "",
            difficultyFilter = "Beginner"
        )
        assertTrue(beginners.any { it.entry.id == "ex_bridge" })
        assertTrue(beginners.none { it.entry.id == "ex_snatch" })

        val favOnly = ForgeSmartExerciseMatcher.rankExercises(
            catalog = sampleCatalog,
            rawQuery = "",
            favoriteIds = setOf("ex_row"),
            favoritesOnly = true
        )
        assertEquals(1, favOnly.size)
        assertEquals("ex_row", favOnly.first().entry.id)
    }

    @Test
    fun workspaceParsers_decodeM5TrainerAndM6OwnerBiAndHrmsPayloads() {
        val trainerJson = """
            {
              "metrics": {
                "assignedClientsCount": 12,
                "activeClientsLast7Days": 9,
                "unreadMessagesCount": 3,
                "todaysSessionsCount": 2,
                "totalAvailablePtCredits": 44
              },
              "upcomingAppointments": [
                {
                  "id": "appt_1",
                  "clientName": "Karthik S",
                  "scheduledStartAt": "2026-12-06T07:30:00Z",
                  "durationMinutes": 60,
                  "status": "SCHEDULED"
                }
              ],
              "clientsNeedingAttention": [
                { "clientName": "Meera R", "reason": "No workout logged in 7+ days" }
              ]
            }
        """.trimIndent()
        val dash = ForgeWorkspaceApi.parseTrainerDashboard(trainerJson)
        assertEquals(12, dash.assignedClientsCount)
        assertEquals(44, dash.totalAvailablePtCredits)
        assertEquals(1, dash.upcomingAppointments.size)
        assertEquals("Karthik S", dash.upcomingAppointments.first().clientName)

        val biJson = """
            {
              "windowDays": 30,
              "financial": {
                "cashCollectedFormatted": "₹145000.00",
                "postedExpensesFormatted": "₹85000.00",
                "netOperatingCashFormatted": "₹60000.00",
                "profitMarginPct": 41.4,
                "outstandingReceivablesFormatted": "₹12000.00",
                "unpaidInvoicesCount": 3
              },
              "membership": {
                "activeMemberships": 110,
                "newMembershipsInWindow": 14,
                "retentionRatePct": 91.7,
                "churnRatePct": 8.3
              },
              "sales": {
                "leadsInWindow": 50,
                "convertedLeadsInWindow": 14,
                "leadConversionPct": 28.0
              },
              "operations": {
                "memberCheckinsInWindow": 820,
                "inventoryValuationFormatted": "₹42000.00",
                "openEquipmentTickets": 2,
                "activeStaffCount": 9
              }
            }
        """.trimIndent()
        val bi = ForgeWorkspaceApi.parseOwnerBiSnapshot(biJson)
        assertEquals("₹145000.00", bi.cashCollectedFormatted)
        assertEquals(41.4, bi.profitMarginPct, 0.01)
        assertEquals(110, bi.activeMemberships)
        assertEquals(2, bi.openEquipmentTickets)

        val hrmsJson = """
            {
              "summary": {
                "totalEmployees": 10,
                "activeEmployees": 9,
                "activeTrainers": 5,
                "pendingLeaveRequests": 2,
                "monthlyScheduledPayrollFormatted": "₹285000.00"
              },
              "statutoryComplianceNotice": "Org-configured statutory compliance notice."
            }
        """.trimIndent()
        val hrms = ForgeWorkspaceApi.parseOwnerHrmsSnapshot(hrmsJson)
        assertEquals(9, hrms.activeEmployees)
        assertEquals(5, hrms.activeTrainers)
        assertEquals("₹285000.00", hrms.monthlyScheduledPayrollFormatted)

        val aiJson = """
            {
              "provider": "DETERMINISTIC_FALLBACK",
              "provenance": "VERIFIED_DATA",
              "language": "ta",
              "disclaimer": "Educational only.",
              "data": {
                "reply": "வணக்கம்! இன்று 120g புரதம் பதிவு செய்யப்பட்டுள்ளது.",
                "suggestedActions": ["Log dinner"]
              }
            }
        """.trimIndent()
        val ai = ForgeWorkspaceApi.parseClientIntelligenceReply(aiJson)
        assertEquals("ta", ai.language)
        assertEquals("VERIFIED_DATA", ai.provenance)
        assertTrue(ai.reply.contains("120g"))
    }

    @Test
    fun apiClient_rejectsNonHttpsRemoteServerUrlsBeforeNetworkCall() {
        val insecureClient = ForgeApiClient(
            baseUrlProvider = { "http://api.forgefitness.example.com" },
            tokenProvider = { "dummy-token" }
        )
        runBlocking {
            try {
                insecureClient.checkHealth()
                fail("Expected non-HTTPS remote URL to be rejected")
            } catch (ex: ForgeApiException) {
                assertTrue(ex.message.contains("HTTPS", ignoreCase = true))
            }
        }
    }

    @Test
    fun smartMatcher_filtersByEquipmentAndCustomExercises() {
        val customEntry = ExerciseCatalogEntry(
            id = "custom_kb_swing",
            name = "Kettlebell Swing",
            section = "Full Body and Functional",
            muscleGroup = "Glutes",
            primaryMuscles = "Glutes, Hamstrings",
            analysis = "Hip hinge power conditioning.",
            mediaType = "Text",
            source = "CUSTOM"
        )
        val ranked = ForgeSmartExerciseMatcher.rankExercises(
            catalog = sampleCatalog + customEntry,
            rawQuery = "kettlebell glutes"
        )
        assertTrue(ranked.isNotEmpty())
        assertEquals("custom_kb_swing", ranked.first().entry.id)
    }

    @Test
    fun workspaceParsers_handleMinimalEmptyJsonWithoutCrashing() {
        val dash = ForgeWorkspaceApi.parseTrainerDashboard("{}")
        assertEquals(0, dash.assignedClientsCount)
        assertTrue(dash.upcomingAppointments.isEmpty())

        val bi = ForgeWorkspaceApi.parseOwnerBiSnapshot("{}")
        assertEquals(0, bi.activeMemberships)
        assertEquals(0.0, bi.profitMarginPct, 0.01)

        val hrms = ForgeWorkspaceApi.parseOwnerHrmsSnapshot("{}")
        assertEquals(0, hrms.activeEmployees)
    }
}
