package com.opennutritracker.app.data.remote

import com.opennutritracker.app.domain.model.MealItem
import com.opennutritracker.app.domain.model.MealSource
import com.opennutritracker.app.domain.model.Nutriments
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class OpenFoodFactsClient {
    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private val json = Json { ignoreUnknownKeys = true }

    suspend fun searchProducts(query: String): Result<List<MealItem>> = withContext(Dispatchers.IO) {
        runCatching {
            val encoded = URLEncoder.encode(query.trim(), "UTF-8")
            val url = "https://world.openfoodfacts.org/cgi/search.pl?search_terms=$encoded&search_simple=1&action=process&json=1&page_size=24&fields=code,product_name,brands,image_small_url,image_front_small_url,serving_size,serving_quantity,nutriments"
            val request = Request.Builder()
                .url(url)
                .header("User-Agent", "NutriTracker-Android/1.0 (https://github.com/simonoppowa/OpenNutriTracker)")
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) error("HTTP ${response.code}")
                val body = response.body?.string() ?: error("Empty response")
                val root = json.parseToJsonElement(body).jsonObject
                val products = root["products"]?.jsonArray ?: return@use emptyList()
                products.mapNotNull { el ->
                    parseProduct(el.jsonObject)
                }
            }
        }
    }

    suspend fun fetchByBarcode(barcode: String): Result<MealItem?> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = barcode.trim().filter { it.isDigit() }
            if (clean.isEmpty()) return@runCatching null
            val url = "https://world.openfoodfacts.org/api/v2/product/$clean.json?fields=code,product_name,brands,image_small_url,image_front_small_url,serving_size,serving_quantity,nutriments"
            val request = Request.Builder()
                .url(url)
                .header("User-Agent", "NutriTracker-Android/1.0 (https://github.com/simonoppowa/OpenNutriTracker)")
                .build()
            client.newCall(request).execute().use { response ->
                if (response.code == 404) return@use null
                if (!response.isSuccessful) error("HTTP ${response.code}")
                val body = response.body?.string() ?: return@use null
                val root = json.parseToJsonElement(body).jsonObject
                val status = root["status"]?.jsonPrimitive?.intOrNull ?: 0
                if (status == 0) return@use null
                val product = root["product"]?.jsonObject ?: return@use null
                parseProduct(product)
            }
        }
    }

    private fun parseProduct(obj: JsonObject): MealItem? {
        val name = obj["product_name"]?.jsonPrimitive?.content?.trim().orEmpty()
        if (name.isBlank()) return null
        val code = obj["code"]?.jsonPrimitive?.content?.trim().takeUnless { it.isNullOrBlank() }
            ?: "off_${name.hashCode()}"
        val brands = obj["brands"]?.jsonPrimitive?.content?.trim()?.takeIf { it.isNotBlank() }
        val imageUrl = obj["image_front_small_url"]?.jsonPrimitive?.content?.takeIf { it.startsWith("http") }
            ?: obj["image_small_url"]?.jsonPrimitive?.content?.takeIf { it.startsWith("http") }
        val servingSize = obj["serving_size"]?.jsonPrimitive?.content?.trim()?.takeIf { it.isNotBlank() }
        val servingQty = obj["serving_quantity"]?.jsonPrimitive?.doubleOrNull ?: 100.0
        val nutObj = obj["nutriments"]?.jsonObject

        val kcal = nutObj?.doubleVal("energy-kcal_100g")
            ?: nutObj?.doubleVal("energy_100g")?.let { it / 4.184 }
            ?: 0.0
        val carbs = nutObj?.doubleVal("carbohydrates_100g") ?: 0.0
        val fat = nutObj?.doubleVal("fat_100g") ?: 0.0
        val protein = nutObj?.doubleVal("proteins_100g") ?: 0.0

        val nutriments = Nutriments(
            energyKcal100 = kcal,
            carbohydrates100 = carbs,
            fat100 = fat,
            proteins100 = protein,
            sugars100 = nutObj?.doubleVal("sugars_100g"),
            saturatedFat100 = nutObj?.doubleVal("saturated-fat_100g"),
            fiber100 = nutObj?.doubleVal("fiber_100g"),
            // OFF reports minerals in grams per 100g; convert to mg
            sodium100 = nutObj?.doubleVal("sodium_100g")?.let { it * 1000.0 },
            potassium100 = nutObj?.doubleVal("potassium_100g")?.let { it * 1000.0 },
            magnesium100 = nutObj?.doubleVal("magnesium_100g")?.let { it * 1000.0 },
            calcium100 = nutObj?.doubleVal("calcium_100g")?.let { it * 1000.0 },
            iron100 = nutObj?.doubleVal("iron_100g")?.let { it * 1000.0 },
            vitaminD100 = nutObj?.doubleVal("vitamin-d_100g")?.let { it * 1_000_000.0 },
            vitaminB12100 = nutObj?.doubleVal("vitamin-b12_100g")?.let { it * 1_000_000.0 }
        )

        return MealItem(
            code = code,
            name = name,
            brands = brands,
            imageUrl = imageUrl,
            servingQuantity = servingQty,
            servingUnit = "g",
            servingSize = servingSize ?: "100 g",
            source = MealSource.OPEN_FOOD_FACTS,
            nutriments = nutriments
        )
    }

    private fun JsonObject.doubleVal(key: String): Double? =
        this[key]?.jsonPrimitive?.doubleOrNull
}
