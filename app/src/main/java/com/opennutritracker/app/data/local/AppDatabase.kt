package com.opennutritracker.app.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.TypeConverter
import androidx.room.TypeConverters
import com.opennutritracker.app.domain.model.ActivityCategory
import com.opennutritracker.app.domain.model.AppThemeMode
import com.opennutritracker.app.domain.model.BodyWeightUnit
import com.opennutritracker.app.domain.model.CaloriesProfile
import com.opennutritracker.app.domain.model.Gender
import com.opennutritracker.app.domain.model.MealSource
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.domain.model.PalCategory
import com.opennutritracker.app.domain.model.WeightGoal

class RoomTypeConverters {
    @TypeConverter fun fromGender(v: Gender): String = v.name
    @TypeConverter fun toGender(v: String): Gender = Gender.valueOf(v)

    @TypeConverter fun fromCaloriesProfile(v: CaloriesProfile?): String? = v?.name
    @TypeConverter fun toCaloriesProfile(v: String?): CaloriesProfile? = v?.let { CaloriesProfile.valueOf(it) }

    @TypeConverter fun fromPal(v: PalCategory): String = v.name
    @TypeConverter fun toPal(v: String): PalCategory = PalCategory.valueOf(v)

    @TypeConverter fun fromGoal(v: WeightGoal): String = v.name
    @TypeConverter fun toGoal(v: String): WeightGoal = WeightGoal.valueOf(v)

    @TypeConverter fun fromMealType(v: MealType): String = v.name
    @TypeConverter fun toMealType(v: String): MealType = MealType.valueOf(v)

    @TypeConverter fun fromActivityCat(v: ActivityCategory): String = v.name
    @TypeConverter fun toActivityCat(v: String): ActivityCategory = ActivityCategory.valueOf(v)

    @TypeConverter fun fromMealSource(v: MealSource): String = v.name
    @TypeConverter fun toMealSource(v: String): MealSource = MealSource.valueOf(v)

    @TypeConverter fun fromWeightUnit(v: BodyWeightUnit): String = v.name
    @TypeConverter fun toWeightUnit(v: String): BodyWeightUnit = BodyWeightUnit.valueOf(v)

    @TypeConverter fun fromThemeMode(v: AppThemeMode): String = v.name
    @TypeConverter fun toThemeMode(v: String): AppThemeMode = AppThemeMode.valueOf(v)
}

@Database(
    entities = [
        UserProfileEntity::class,
        IntakeRecordEntity::class,
        UserActivityRecordEntity::class,
        WaterRecordEntity::class,
        WeightRecordEntity::class,
        CustomMealEntity::class,
        RecipeEntity::class,
        FastingSessionEntity::class,
        CustomActivityTemplateEntity::class,
        AppConfigEntity::class
    ],
    version = 1,
    exportSchema = false
)
@TypeConverters(RoomTypeConverters::class)
abstract class AppDatabase : RoomDatabase() {
    abstract fun profileDao(): ProfileDao
    abstract fun intakeDao(): IntakeDao
    abstract fun activityDao(): ActivityDao
    abstract fun waterDao(): WaterDao
    abstract fun weightDao(): WeightDao
    abstract fun customMealDao(): CustomMealDao
    abstract fun recipeDao(): RecipeDao
    abstract fun fastingDao(): FastingDao
    abstract fun configDao(): ConfigDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getInstance(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "nutritracker.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}
