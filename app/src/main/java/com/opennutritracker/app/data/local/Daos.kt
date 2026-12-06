package com.opennutritracker.app.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface ProfileDao {
    @Query("SELECT * FROM user_profiles ORDER BY isActive DESC, name ASC")
    fun observeAll(): Flow<List<UserProfileEntity>>

    @Query("SELECT * FROM user_profiles WHERE isActive = 1 LIMIT 1")
    fun observeActive(): Flow<UserProfileEntity?>

    @Query("SELECT * FROM user_profiles WHERE isActive = 1 LIMIT 1")
    suspend fun getActiveOnce(): UserProfileEntity?

    @Query("SELECT * FROM user_profiles")
    suspend fun getAllOnce(): List<UserProfileEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(profile: UserProfileEntity)

    @Query("UPDATE user_profiles SET isActive = CASE WHEN id = :profileId THEN 1 ELSE 0 END")
    suspend fun setActive(profileId: String)

    @Query("DELETE FROM user_profiles WHERE id = :profileId")
    suspend fun deleteById(profileId: String)

    @Query("DELETE FROM user_profiles")
    suspend fun deleteAll()
}

@Dao
interface IntakeDao {
    @Query("SELECT * FROM intake_records WHERE profileId = :profileId AND dateIso = :dateIso ORDER BY timestampMs ASC")
    fun observeForDay(profileId: String, dateIso: String): Flow<List<IntakeRecordEntity>>

    @Query("SELECT * FROM intake_records WHERE profileId = :profileId ORDER BY timestampMs DESC")
    fun observeAllForProfile(profileId: String): Flow<List<IntakeRecordEntity>>

    @Query("SELECT * FROM intake_records WHERE profileId = :profileId AND dateIso BETWEEN :startIso AND :endIso ORDER BY timestampMs ASC")
    fun observeRange(profileId: String, startIso: String, endIso: String): Flow<List<IntakeRecordEntity>>

    @Query("SELECT * FROM intake_records WHERE profileId = :profileId ORDER BY timestampMs DESC LIMIT 50")
    fun observeRecent(profileId: String): Flow<List<IntakeRecordEntity>>

    @Query("SELECT * FROM intake_records WHERE profileId = :profileId")
    suspend fun getAllOnce(profileId: String): List<IntakeRecordEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(record: IntakeRecordEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(records: List<IntakeRecordEntity>)

    @Query("UPDATE intake_records SET amount = :newAmount WHERE id = :id")
    suspend fun updateAmount(id: String, newAmount: Double)

    @Query("DELETE FROM intake_records WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM intake_records WHERE profileId = :profileId")
    suspend fun deleteForProfile(profileId: String)
}

@Dao
interface ActivityDao {
    @Query("SELECT * FROM user_activities WHERE profileId = :profileId AND dateIso = :dateIso ORDER BY timestampMs ASC")
    fun observeForDay(profileId: String, dateIso: String): Flow<List<UserActivityRecordEntity>>

    @Query("SELECT * FROM user_activities WHERE profileId = :profileId ORDER BY timestampMs DESC")
    fun observeAllForProfile(profileId: String): Flow<List<UserActivityRecordEntity>>

    @Query("SELECT * FROM user_activities WHERE profileId = :profileId")
    suspend fun getAllOnce(profileId: String): List<UserActivityRecordEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(record: UserActivityRecordEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(records: List<UserActivityRecordEntity>)

    @Query("DELETE FROM user_activities WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM user_activities WHERE profileId = :profileId")
    suspend fun deleteForProfile(profileId: String)

    @Query("SELECT * FROM custom_activity_templates WHERE profileId = :profileId ORDER BY name ASC")
    fun observeTemplates(profileId: String): Flow<List<CustomActivityTemplateEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTemplate(template: CustomActivityTemplateEntity)

    @Query("DELETE FROM custom_activity_templates WHERE id = :id")
    suspend fun deleteTemplate(id: String)

    @Query("DELETE FROM custom_activity_templates WHERE profileId = :profileId")
    suspend fun deleteTemplatesForProfile(profileId: String)
}

@Dao
interface WaterDao {
    @Query("SELECT * FROM water_records WHERE profileId = :profileId AND dateIso = :dateIso ORDER BY timestampMs DESC")
    fun observeForDay(profileId: String, dateIso: String): Flow<List<WaterRecordEntity>>

    @Query("SELECT * FROM water_records WHERE profileId = :profileId ORDER BY timestampMs ASC")
    fun observeAllForProfile(profileId: String): Flow<List<WaterRecordEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(record: WaterRecordEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(records: List<WaterRecordEntity>)

    @Query("DELETE FROM water_records WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM water_records WHERE profileId = :profileId")
    suspend fun deleteForProfile(profileId: String)
}

@Dao
interface WeightDao {
    @Query("SELECT * FROM weight_records WHERE profileId = :profileId ORDER BY dateIso ASC")
    fun observeAllForProfile(profileId: String): Flow<List<WeightRecordEntity>>

    @Query("SELECT * FROM weight_records WHERE profileId = :profileId ORDER BY dateIso ASC")
    suspend fun getAllOnce(profileId: String): List<WeightRecordEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(record: WeightRecordEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(records: List<WeightRecordEntity>)

    @Query("DELETE FROM weight_records WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM weight_records WHERE profileId = :profileId")
    suspend fun deleteForProfile(profileId: String)
}

@Dao
interface CustomMealDao {
    @Query("SELECT * FROM custom_meals WHERE profileId = :profileId ORDER BY updatedAtMs DESC")
    fun observeAllForProfile(profileId: String): Flow<List<CustomMealEntity>>

    @Query("SELECT * FROM custom_meals WHERE profileId = :profileId AND isFavourite = 1 ORDER BY updatedAtMs DESC")
    fun observeFavourites(profileId: String): Flow<List<CustomMealEntity>>

    @Query("SELECT * FROM custom_meals WHERE code = :code LIMIT 1")
    suspend fun getByCode(code: String): CustomMealEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(meal: CustomMealEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(meals: List<CustomMealEntity>)

    @Query("UPDATE custom_meals SET isFavourite = :fav WHERE code = :code")
    suspend fun setFavourite(code: String, fav: Boolean)

    @Query("DELETE FROM custom_meals WHERE code = :code")
    suspend fun deleteByCode(code: String)

    @Query("DELETE FROM custom_meals WHERE profileId = :profileId")
    suspend fun deleteForProfile(profileId: String)
}

@Dao
interface RecipeDao {
    @Query("SELECT * FROM recipes WHERE profileId = :profileId ORDER BY createdAtMs DESC")
    fun observeAllForProfile(profileId: String): Flow<List<RecipeEntity>>

    @Query("SELECT * FROM recipes WHERE profileId = :profileId")
    suspend fun getAllOnce(profileId: String): List<RecipeEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(recipe: RecipeEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(recipes: List<RecipeEntity>)

    @Query("DELETE FROM recipes WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM recipes WHERE profileId = :profileId")
    suspend fun deleteForProfile(profileId: String)
}

@Dao
interface FastingDao {
    @Query("SELECT * FROM fasting_sessions WHERE profileId = :profileId AND endedAtMs IS NULL ORDER BY startedAtMs DESC LIMIT 1")
    fun observeActive(profileId: String): Flow<FastingSessionEntity?>

    @Query("SELECT * FROM fasting_sessions WHERE profileId = :profileId ORDER BY startedAtMs DESC")
    fun observeHistory(profileId: String): Flow<List<FastingSessionEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(session: FastingSessionEntity)

    @Query("DELETE FROM fasting_sessions WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM fasting_sessions WHERE profileId = :profileId")
    suspend fun deleteForProfile(profileId: String)
}

@Dao
interface ConfigDao {
    @Query("SELECT * FROM app_config WHERE id = 1")
    fun observe(): Flow<AppConfigEntity?>

    @Query("SELECT * FROM app_config WHERE id = 1")
    suspend fun getOnce(): AppConfigEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(config: AppConfigEntity)
}
