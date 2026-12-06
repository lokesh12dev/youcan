package com.opennutritracker.app.forge.model

data class RankedExerciseMatch(
    val entry: ExerciseCatalogEntry,
    val equipment: String,
    val difficulty: String,
    val isHomeFriendly: Boolean,
    val relevanceScore: Int,
    val matchedReason: String?
)

/**
 * Pure deterministic biomechanical & natural-language exercise matcher.
 * Runs locally with zero network dependency and mirrors backend Smart Search semantics.
 */
object ForgeSmartExerciseMatcher {

    private val synonymMap: Map<String, List<String>> = mapOf(
        "glute" to listOf("glutes", "hip thrust", "bridge", "lunge", "rdl", "squat", "kickback"),
        "glutes" to listOf("glute", "hip thrust", "bridge", "lunge", "rdl", "squat", "legs"),
        "butt" to listOf("glutes", "hip thrust", "bridge", "lunge", "squat"),
        "abs" to listOf("core", "plank", "crunch", "dead bug", "leg raise", "pallof"),
        "core" to listOf("abs", "plank", "hollow", "dead bug", "oblique", "carry"),
        "back" to listOf("row", "pulldown", "pull-up", "lat", "rhomboid", "face pull"),
        "posture" to listOf("face pull", "row", "rear delt", "band pull", "back", "wall angel"),
        "chest" to listOf("press", "push-up", "fly", "dip", "pec"),
        "shoulders" to listOf("overhead", "lateral raise", "rear delt", "face pull", "press"),
        "arms" to listOf("bicep", "tricep", "curl", "pushdown", "extension", "dip"),
        "legs" to listOf("squat", "lunge", "rdl", "deadlift", "leg press", "calf", "hamstring"),
        "knee" to listOf("bridge", "hip thrust", "rdl", "hamstring", "clamshell", "step-up", "wall sit"),
        "home" to listOf("bodyweight", "dumbbell", "push-up", "plank", "bridge", "lunge", "band"),
        "no equipment" to listOf("bodyweight", "push-up", "plank", "bridge", "crunch", "lunge"),
        "beginner" to listOf("bodyweight", "goblet", "machine", "cable", "assisted", "bridge", "plank")
    )

    fun inferEquipment(ex: ExerciseCatalogEntry): String {
        val t = "${ex.equipment} ${ex.name} ${ex.analysis}".lowercase()
        return when {
            t.contains("barbell") || t.contains("smith") -> "Barbell"
            t.contains("dumbbell") || t.contains("db ") || t.contains("goblet") -> "Dumbbell"
            t.contains("cable") || t.contains("pulldown") || t.contains("pushdown") -> "Cable"
            t.contains("machine") || t.contains("plate-loaded") || t.contains("leg press") || t.contains("hack") -> "Machine"
            t.contains("kettlebell") -> "Kettlebell"
            else -> "Bodyweight"
        }
    }

    fun inferDifficulty(ex: ExerciseCatalogEntry): String {
        if (ex.difficulty.isNotBlank() && !ex.difficulty.equals("Intermediate", ignoreCase = true)) {
            return ex.difficulty
        }
        val t = "${ex.name} ${ex.analysis}".lowercase()
        return when {
            t.contains("snatch") || t.contains("clean") || t.contains("muscle-up") ||
                t.contains("pistol") || t.contains("dragon flag") || t.contains("plyo") ||
                t.contains("barbell back squat") || t.contains("barbell deadlift") -> "Advanced"
            t.contains("machine") || t.contains("seated") || t.contains("assisted") ||
                t.contains("goblet") || t.contains("bridge") || t.contains("plank") ||
                t.contains("wall") || t.contains("curl") || t.contains("lateral raise") -> "Beginner"
            else -> "Intermediate"
        }
    }

    fun isHomeFriendly(ex: ExerciseCatalogEntry): Boolean {
        val eq = inferEquipment(ex)
        return eq == "Bodyweight" || eq == "Dumbbell" || eq == "Kettlebell"
    }

    fun rankExercises(
        catalog: List<ExerciseCatalogEntry>,
        rawQuery: String,
        equipmentFilter: String = "All",
        difficultyFilter: String = "All",
        locationFilter: String = "All",
        favoriteIds: Set<String> = emptySet(),
        favoritesOnly: Boolean = false
    ): List<RankedExerciseMatch> {
        val q = rawQuery.trim().lowercase()
        val tokens = q.split(Regex("[^a-z0-9-]+")).filter { it.length >= 2 }
        val expanded = linkedSetOf<String>()
        expanded.addAll(tokens)
        synonymMap.forEach { (key, syns) ->
            if (q.contains(key) || tokens.contains(key)) {
                expanded.addAll(syns)
            }
        }
        val wantsKneeFriendly = q.contains("knee")
        val wantsHome = q.contains("home") || q.contains("no equipment") || locationFilter == "Home"

        return catalog.mapNotNull { ex ->
            val eq = inferEquipment(ex)
            val diff = inferDifficulty(ex)
            val homeOk = isHomeFriendly(ex)

            if (equipmentFilter != "All" && !eq.equals(equipmentFilter, ignoreCase = true)) return@mapNotNull null
            if (difficultyFilter != "All" && !diff.equals(difficultyFilter, ignoreCase = true)) return@mapNotNull null
            if (locationFilter == "Home" && !homeOk) return@mapNotNull null
            if (favoritesOnly && !favoriteIds.contains(ex.id)) return@mapNotNull null

            if (q.isBlank()) {
                return@mapNotNull RankedExerciseMatch(
                    entry = ex,
                    equipment = eq,
                    difficulty = diff,
                    isHomeFriendly = homeOk,
                    relevanceScore = if (favoriteIds.contains(ex.id)) 10 else 1,
                    matchedReason = null
                )
            }

            val haystack = "${ex.name} ${ex.section} ${ex.muscleGroup} ${ex.primaryMuscles} ${ex.analysis} $eq $diff".lowercase()
            var score = 0
            var reason: String? = null

            if (ex.name.lowercase().contains(q)) {
                score += 55
                reason = "Direct name match"
            }

            var matchedTokenCount = 0
            tokens.forEach { tok ->
                when {
                    ex.name.lowercase().contains(tok) -> {
                        score += 20
                        matchedTokenCount += 1
                        if (reason == null) reason = "Matches \"$tok\""
                    }
                    ex.muscleGroup.lowercase().contains(tok) || ex.primaryMuscles.lowercase().contains(tok) -> {
                        score += 15
                        matchedTokenCount += 1
                        if (reason == null) reason = "Targets $tok"
                    }
                    haystack.contains(tok) -> {
                        score += 8
                        matchedTokenCount += 1
                    }
                }
            }
            if (tokens.size >= 2 && matchedTokenCount == tokens.size) {
                score += 25
            }

            expanded.forEach { syn ->
                if (!tokens.contains(syn) && haystack.contains(syn)) {
                    score += 10
                    if (reason == null) reason = "Smart match: $syn"
                }
            }

            if (wantsHome && homeOk) {
                score += 12
                if (reason == null) reason = "Home-friendly ($eq)"
            }
            if (wantsKneeFriendly) {
                val highImpact = Regex("(jump|plyo|box jump|burpee|sissy|sprint)", RegexOption.IGNORE_CASE)
                if (highImpact.containsMatchIn(ex.name)) {
                    score -= 35
                } else if (score > 0) {
                    score += 8
                    reason = "Lower-impact match"
                }
            }

            if (score <= 0) return@mapNotNull null

            RankedExerciseMatch(
                entry = ex,
                equipment = eq,
                difficulty = diff,
                isHomeFriendly = homeOk,
                relevanceScore = score,
                matchedReason = reason
            )
        }.sortedByDescending { it.relevanceScore }
    }
}
