package com.opennutritracker.app.domain.calc

import com.opennutritracker.app.data.local.UserProfileEntity
import com.opennutritracker.app.domain.model.BmiStatus
import com.opennutritracker.app.domain.model.BodyWeightUnit
import com.opennutritracker.app.domain.model.CaloriesProfile
import com.opennutritracker.app.domain.model.DayRating
import com.opennutritracker.app.domain.model.DriReference
import com.opennutritracker.app.domain.model.Gender
import com.opennutritracker.app.domain.model.KcalGoalBreakdown
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.domain.model.NutrientKeys
import com.opennutritracker.app.domain.model.PalCategory
import com.opennutritracker.app.domain.model.WeightGoal
import java.time.LocalDate
import java.time.LocalTime
import java.time.Period
import kotlin.math.abs
import kotlin.math.pow
import kotlin.math.roundToInt

object UnitCalc {
    private const val KCAL_TO_KJ = 4.184
    private const val KG_TO_LB = 2.20462
    private const val ML_TO_FL_OZ = 29.5735
    private const val CM_PER_INCH = 2.54

    fun kcalToKj(kcal: Double): Double = kcal * KCAL_TO_KJ
    fun kjToKcal(kj: Double): Double = kj / KCAL_TO_KJ

    fun kgToLb(kg: Double): Double = kg * KG_TO_LB
    fun lbToKg(lb: Double): Double = lb / KG_TO_LB

    fun kgToStLb(kg: Double): Pair<Int, Double> {
        val totalLb = kgToLb(kg)
        val stones = (totalLb / 14.0).toInt()
        val remLb = totalLb - (stones * 14.0)
        return stones to remLb
    }

    fun stLbToKg(stones: Int, lb: Double): Double = lbToKg(stones * 14.0 + lb)

    fun cmToFtIn(cm: Double): Pair<Int, Int> {
        val totalIn = (cm / CM_PER_INCH).roundToInt()
        return (totalIn / 12) to (totalIn % 12)
    }

    fun ftInToCm(feet: Int, inches: Int): Double = (feet * 12 + inches) * CM_PER_INCH

    fun mlToFlOz(ml: Double): Double = ml / ML_TO_FL_OZ
    fun flOzToMl(flOz: Double): Double = flOz * ML_TO_FL_OZ

    fun formatEnergy(kcal: Double, usesKilojoules: Boolean): String {
        val v = if (usesKilojoules) kcalToKj(kcal) else kcal
        return "${v.roundToInt()}"
    }

    fun energyUnitLabel(usesKilojoules: Boolean): String = if (usesKilojoules) "kJ" else "kcal"

    fun formatBodyWeight(kg: Double, unit: BodyWeightUnit): String = when (unit) {
        BodyWeightUnit.KG -> String.format("%.1f kg", kg)
        BodyWeightUnit.LB -> String.format("%.1f lb", kgToLb(kg))
        BodyWeightUnit.ST -> {
            val (st, lb) = kgToStLb(kg)
            String.format("%d st %.1f lb", st, lb)
        }
    }

    fun formatHeight(cm: Double, usesImperial: Boolean): String = if (usesImperial) {
        val (ft, inches) = cmToFtIn(cm)
        "$ft ft $inches in"
    } else {
        "${cm.roundToInt()} cm"
    }

    fun formatWater(ml: Int, usesImperial: Boolean): String = if (usesImperial) {
        "${mlToFlOz(ml.toDouble()).roundToInt()} fl oz"
    } else {
        "$ml ml"
    }
}

object BMICalc {
    const val HEALTHY_BMI_MIN = 18.5
    const val HEALTHY_BMI_MAX = 24.9
    const val PRE_OBESITY_FLOOR = 25.0

    fun getBmi(weightKg: Double, heightCm: Double): Double {
        if (heightCm <= 0.0) return 0.0
        return weightKg / (heightCm / 100.0).pow(2)
    }

    fun getStatus(bmi: Double): BmiStatus = when {
        bmi < HEALTHY_BMI_MIN -> BmiStatus.UNDERWEIGHT
        bmi < PRE_OBESITY_FLOOR -> BmiStatus.NORMAL_WEIGHT
        bmi < 30.0 -> BmiStatus.PRE_OBESITY
        bmi < 35.0 -> BmiStatus.OBESITY_CLASS_I
        bmi < 40.0 -> BmiStatus.OBESITY_CLASS_II
        else -> BmiStatus.OBESITY_CLASS_III
    }

    fun healthyWeightRangeKg(heightCm: Double): Pair<Double, Double> {
        val hm2 = (heightCm / 100.0).pow(2)
        return (HEALTHY_BMI_MIN * hm2) to (HEALTHY_BMI_MAX * hm2)
    }
}

object TDEECalc {
    fun ageYears(birthdayEpochDay: Long, today: LocalDate = LocalDate.now()): Int {
        val bday = LocalDate.ofEpochDay(birthdayEpochDay)
        return Period.between(bday, today).years.coerceIn(10, 120)
    }

    fun getPaForFormula(palValue: Double, isMaleFormula: Boolean): Double = when {
        palValue < 1.4 -> 1.0
        palValue < 1.6 -> if (isMaleFormula) 1.12 else 1.14
        palValue < 1.9 -> 1.27
        else -> if (isMaleFormula) 1.54 else 1.45
    }

    fun iom2005MaleReferenceKcal(
        ageYears: Int,
        weightKg: Double,
        heightCm: Double,
        palCategory: PalCategory
    ): Double {
        val pa = getPaForFormula(palCategory.palValue, isMaleFormula = true)
        return 864.0 - 9.72 * ageYears + pa * (14.2 * weightKg + 503.0 * (heightCm / 100.0))
    }

    fun iom2005FemaleReferenceKcal(
        ageYears: Int,
        weightKg: Double,
        heightCm: Double,
        palCategory: PalCategory
    ): Double {
        val pa = getPaForFormula(palCategory.palValue, isMaleFormula = false)
        return 387.0 - 7.31 * ageYears + pa * (10.9 * weightKg + 660.7 * (heightCm / 100.0))
    }

    fun getTdeeKcal(user: UserProfileEntity): Double {
        val age = ageYears(user.birthdayEpochDay)
        val male = iom2005MaleReferenceKcal(age, user.weightKg, user.heightCm, user.pal)
        val female = iom2005FemaleReferenceKcal(age, user.weightKg, user.heightCm, user.pal)
        return when (user.gender) {
            Gender.MALE -> male
            Gender.FEMALE -> female
            Gender.NON_BINARY -> when (user.caloriesProfile ?: CaloriesProfile.AVERAGED) {
                CaloriesProfile.AVERAGED -> (male + female) / 2.0
                CaloriesProfile.ESTROGEN_TYPICAL -> female
                CaloriesProfile.TESTOSTERONE_TYPICAL -> male
            }
        }
    }
}

object CalorieGoalCalc {
    const val LOSE_WEIGHT_ADJUSTMENT = -500.0
    const val MAINTAIN_WEIGHT_ADJUSTMENT = 0.0
    const val GAIN_WEIGHT_ADJUSTMENT = 500.0
    private const val KCAL_PER_KG_PER_WEEK_DAILY = 1100.0
    const val TAPER_START_DISTANCE_KG = 5.0
    const val TAPER_END_DISTANCE_KG = 1.0
    const val MIN_RECOMMENDED_KCAL_MALE = 1500.0
    const val MIN_RECOMMENDED_KCAL_FEMALE = 1200.0

    fun getBaseAdjustment(goal: WeightGoal, weeklyWeightGoalKg: Double?): Double {
        if (weeklyWeightGoalKg != null) {
            return weeklyWeightGoalKg * KCAL_PER_KG_PER_WEEK_DAILY
        }
        return when (goal) {
            WeightGoal.LOSE_WEIGHT -> LOSE_WEIGHT_ADJUSTMENT
            WeightGoal.MAINTAIN_WEIGHT -> MAINTAIN_WEIGHT_ADJUSTMENT
            WeightGoal.GAIN_WEIGHT -> GAIN_WEIGHT_ADJUSTMENT
        }
    }

    fun applyTargetWeightTaper(
        baseAdjustment: Double,
        currentWeightKg: Double,
        targetWeightKg: Double?,
        goal: WeightGoal,
        taperEnabled: Boolean
    ): Double {
        if (!taperEnabled || targetWeightKg == null || goal == WeightGoal.MAINTAIN_WEIGHT || baseAdjustment == 0.0) {
            return baseAdjustment
        }
        val signedDistance = targetWeightKg - currentWeightKg
        val reachedOrOvershot = if (goal == WeightGoal.LOSE_WEIGHT) {
            signedDistance >= 0.0
        } else {
            signedDistance <= 0.0
        }
        if (reachedOrOvershot) return 0.0
        val distance = abs(signedDistance)
        if (distance <= TAPER_END_DISTANCE_KG) return 0.0
        if (distance >= TAPER_START_DISTANCE_KG) return baseAdjustment
        val span = TAPER_START_DISTANCE_KG - TAPER_END_DISTANCE_KG
        val progress = (distance - TAPER_END_DISTANCE_KG) / span
        return baseAdjustment * progress
    }

    fun computeBreakdown(
        user: UserProfileEntity,
        activityBurnedKcal: Double,
        userOffsetKcal: Double,
        carbsPct: Double,
        fatPct: Double,
        proteinPct: Double
    ): KcalGoalBreakdown {
        val age = TDEECalc.ageYears(user.birthdayEpochDay)
        val maleRef = TDEECalc.iom2005MaleReferenceKcal(age, user.weightKg, user.heightCm, user.pal)
        val femaleRef = TDEECalc.iom2005FemaleReferenceKcal(age, user.weightKg, user.heightCm, user.pal)
        val tdee = TDEECalc.getTdeeKcal(user)
        val baseAdj = getBaseAdjustment(user.goal, user.weeklyWeightGoalKg)
        val taperedAdj = applyTargetWeightTaper(
            baseAdjustment = baseAdj,
            currentWeightKg = user.weightKg,
            targetWeightKg = user.targetWeightKg,
            goal = user.goal,
            taperEnabled = user.caloriesTaperEnabled
        )
        val total = (tdee + taperedAdj + userOffsetKcal + activityBurnedKcal).coerceAtLeast(0.0)
        return KcalGoalBreakdown(
            tdeeKcal = tdee,
            maleReferenceKcal = if (user.gender == Gender.NON_BINARY) maleRef else null,
            femaleReferenceKcal = if (user.gender == Gender.NON_BINARY) femaleRef else null,
            baseGoalAdjustmentKcal = baseAdj,
            taperedGoalAdjustmentKcal = taperedAdj,
            userOffsetKcal = userOffsetKcal,
            activityBurnedKcal = activityBurnedKcal,
            totalGoalKcal = total,
            carbsGoalG = (total * carbsPct) / 4.0,
            fatGoalG = (total * fatPct) / 9.0,
            proteinGoalG = (total * proteinPct) / 4.0
        )
    }

    fun recommendedFloorKcal(gender: Gender, profile: CaloriesProfile?): Double {
        val usesMale = gender == Gender.MALE || profile == CaloriesProfile.TESTOSTERONE_TYPICAL
        return if (usesMale) MIN_RECOMMENDED_KCAL_MALE else MIN_RECOMMENDED_KCAL_FEMALE
    }

    fun isBelowRecommendedFloor(goalKcal: Double, gender: Gender, profile: CaloriesProfile?): Boolean =
        goalKcal < recommendedFloorKcal(gender, profile)

    fun dayRating(trackedKcal: Double, goalKcal: Double): DayRating {
        if (trackedKcal <= 0.0 || goalKcal <= 0.0) return DayRating.NONE
        val delta = trackedKcal - goalKcal
        return when {
            delta <= 100.0 && delta >= -goalKcal * 0.25 -> DayRating.ON_TRACK
            delta <= 350.0 && delta >= -goalKcal * 0.45 -> DayRating.SLIGHTLY_OFF
            else -> DayRating.OFF_TRACK
        }
    }
}

object METCalc {
    fun getBurnedKcal(weightKg: Double, mets: Double, durationMinutes: Double): Double =
        mets * weightKg * durationMinutes / 60.0
}

object DayBoundaryCalc {
    fun logicalToday(dayBoundaryHour: Int, nowTime: LocalTime = LocalTime.now(), nowDate: LocalDate = LocalDate.now()): LocalDate {
        return if (nowTime.hour < dayBoundaryHour) nowDate.minusDays(1) else nowDate
    }

    fun suggestMealType(
        nowTime: LocalTime = LocalTime.now(),
        breakfastSharePct: Int,
        lunchSharePct: Int,
        dinnerSharePct: Int,
        snackSharePct: Int
    ): MealType {
        val hour = nowTime.hour
        val preferred = when {
            hour in 4..10 -> MealType.BREAKFAST
            hour in 11..15 -> MealType.LUNCH
            hour in 17..22 -> MealType.DINNER
            else -> MealType.SNACK
        }
        val shares = mapOf(
            MealType.BREAKFAST to breakfastSharePct,
            MealType.LUNCH to lunchSharePct,
            MealType.DINNER to dinnerSharePct,
            MealType.SNACK to snackSharePct
        )
        if ((shares[preferred] ?: 0) > 0) return preferred
        return shares.entries.maxByOrNull { it.value }?.key ?: MealType.DINNER
    }
}

object DriReferenceCalc {
    private enum class LifeStage {
        M19_30, M31_50, M51_70, M71_PLUS,
        F19_30, F31_50, F51_70, F71_PLUS
    }

    private fun maleStage(age: Int) = when {
        age <= 30 -> LifeStage.M19_30
        age <= 50 -> LifeStage.M31_50
        age <= 70 -> LifeStage.M51_70
        else -> LifeStage.M71_PLUS
    }

    private fun femaleStage(age: Int) = when {
        age <= 30 -> LifeStage.F19_30
        age <= 50 -> LifeStage.F31_50
        age <= 70 -> LifeStage.F51_70
        else -> LifeStage.F71_PLUS
    }

    fun getReference(nutrientKey: String, user: UserProfileEntity?): DriReference? {
        if (nutrientKey == NutrientKeys.SATURATED_FAT) {
            return DriReference(20.0, "g", "UL")
        }
        if (nutrientKey == NutrientKeys.SUGARS) {
            return DriReference(50.0, "g", "UL")
        }
        val age = user?.let { TDEECalc.ageYears(it.birthdayEpochDay) } ?: 30
        val maleRef = lookup(nutrientKey, maleStage(age)) ?: return null
        val femaleRef = lookup(nutrientKey, femaleStage(age)) ?: return null
        if (user == null) {
            return DriReference((maleRef.amount + femaleRef.amount) / 2.0, femaleRef.unit, femaleRef.basis)
        }
        return when (user.gender) {
            Gender.MALE -> maleRef
            Gender.FEMALE -> femaleRef
            Gender.NON_BINARY -> when (user.caloriesProfile ?: CaloriesProfile.AVERAGED) {
                CaloriesProfile.TESTOSTERONE_TYPICAL -> maleRef
                CaloriesProfile.ESTROGEN_TYPICAL -> femaleRef
                CaloriesProfile.AVERAGED -> DriReference(
                    amount = (maleRef.amount + femaleRef.amount) / 2.0,
                    unit = femaleRef.unit,
                    basis = femaleRef.basis
                )
            }
        }
    }

    private fun lookup(key: String, stage: LifeStage): DriReference? = when (key) {
        NutrientKeys.FIBER -> when (stage) {
            LifeStage.M19_30, LifeStage.M31_50 -> DriReference(38.0, "g", "AI")
            LifeStage.M51_70, LifeStage.M71_PLUS -> DriReference(30.0, "g", "AI")
            LifeStage.F19_30, LifeStage.F31_50 -> DriReference(25.0, "g", "AI")
            LifeStage.F51_70, LifeStage.F71_PLUS -> DriReference(21.0, "g", "AI")
        }
        NutrientKeys.SODIUM -> DriReference(2300.0, "mg", "UL")
        NutrientKeys.CALCIUM -> when (stage) {
            LifeStage.M19_30, LifeStage.M31_50, LifeStage.M51_70, LifeStage.F19_30, LifeStage.F31_50 ->
                DriReference(1000.0, "mg", "RDA")
            else -> DriReference(1200.0, "mg", "RDA")
        }
        NutrientKeys.IRON -> when (stage) {
            LifeStage.F19_30, LifeStage.F31_50 -> DriReference(18.0, "mg", "RDA")
            else -> DriReference(8.0, "mg", "RDA")
        }
        NutrientKeys.POTASSIUM -> when (stage) {
            LifeStage.M19_30, LifeStage.M31_50, LifeStage.M51_70, LifeStage.M71_PLUS ->
                DriReference(3400.0, "mg", "AI")
            else -> DriReference(2600.0, "mg", "AI")
        }
        NutrientKeys.VITAMIN_D -> when (stage) {
            LifeStage.M71_PLUS, LifeStage.F71_PLUS -> DriReference(20.0, "µg", "RDA")
            else -> DriReference(15.0, "µg", "RDA")
        }
        NutrientKeys.VITAMIN_B12 -> DriReference(2.4, "µg", "RDA")
        NutrientKeys.MAGNESIUM -> when (stage) {
            LifeStage.M19_30 -> DriReference(400.0, "mg", "RDA")
            LifeStage.M31_50, LifeStage.M51_70, LifeStage.M71_PLUS -> DriReference(420.0, "mg", "RDA")
            LifeStage.F19_30 -> DriReference(310.0, "mg", "RDA")
            LifeStage.F31_50, LifeStage.F51_70, LifeStage.F71_PLUS -> DriReference(320.0, "mg", "RDA")
        }
        else -> null
    }

    fun displayName(key: String): String = when (key) {
        NutrientKeys.FIBER -> "Fibre"
        NutrientKeys.SATURATED_FAT -> "Saturated fat"
        NutrientKeys.SUGARS -> "Sugar"
        NutrientKeys.SODIUM -> "Sodium"
        NutrientKeys.CALCIUM -> "Calcium"
        NutrientKeys.IRON -> "Iron"
        NutrientKeys.POTASSIUM -> "Potassium"
        NutrientKeys.VITAMIN_D -> "Vitamin D"
        NutrientKeys.VITAMIN_B12 -> "Vitamin B12"
        NutrientKeys.MAGNESIUM -> "Magnesium"
        else -> key
    }
}

data class WeightProjection(
    val ratePerWeekKg: Double,
    val weeksToTarget: Int?
)

object WeightTrendCalc {
    fun project(entries: List<Pair<LocalDate, Double>>, targetWeightKg: Double?): WeightProjection? {
        if (entries.size < 2) return null
        val sorted = entries.sortedBy { it.first }
        val recent = sorted.takeLast(14)
        val firstDay = recent.first().first.toEpochDay()
        val xs = recent.map { (it.first.toEpochDay() - firstDay).toDouble() }
        val ys = recent.map { it.second }
        val n = xs.size
        val meanX = xs.average()
        val meanY = ys.average()
        val denom = xs.sumOf { (it - meanX).pow(2) }
        if (denom <= 0.0) return null
        val slopePerDay = xs.indices.sumOf { i -> (xs[i] - meanX) * (ys[i] - meanY) } / denom
        val ratePerWeek = slopePerDay * 7.0
        val currentWeight = sorted.last().second
        val weeks = if (targetWeightKg != null && abs(ratePerWeek) > 0.05) {
            val remaining = targetWeightKg - currentWeight
            if ((remaining > 0 && ratePerWeek > 0) || (remaining < 0 && ratePerWeek < 0)) {
                (abs(remaining) / abs(ratePerWeek)).roundToInt().coerceAtLeast(1)
            } else null
        } else null
        return WeightProjection(ratePerWeekKg = ratePerWeek, weeksToTarget = weeks)
    }
}
