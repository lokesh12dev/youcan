package com.opennutritracker.app.data.catalog

import com.opennutritracker.app.domain.model.MealItem
import com.opennutritracker.app.domain.model.MealSource
import com.opennutritracker.app.domain.model.Nutriments

object CuratedFoodCatalog {
    val demoFoods: List<MealItem> = listOf(
        MealItem(
            code = "curated_oatmeal",
            name = "Oatmeal (cooked)",
            brands = "Whole Foods",
            drawableResName = "img_demo_oatmeal",
            servingQuantity = 200.0,
            servingUnit = "g",
            servingSize = "1 bowl (200 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 150.0, carbohydrates100 = 27.0, fat100 = 3.0, proteins100 = 5.0,
                sugars100 = 1.0, saturatedFat100 = 0.5, fiber100 = 4.0, sodium100 = 6.0,
                potassium100 = 143.0, magnesium100 = 63.0, calcium100 = 21.0, iron100 = 1.7
            )
        ),
        MealItem(
            code = "curated_brown_rice",
            name = "Brown rice (cooked)",
            brands = "Whole Grain",
            drawableResName = "img_demo_brown_rice",
            servingQuantity = 180.0,
            servingUnit = "g",
            servingSize = "1 cup (180 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 123.0, carbohydrates100 = 26.0, fat100 = 1.0, proteins100 = 3.0,
                sugars100 = 0.4, saturatedFat100 = 0.2, fiber100 = 1.8, sodium100 = 5.0,
                potassium100 = 86.0, magnesium100 = 43.0, calcium100 = 10.0, iron100 = 0.5
            )
        ),
        MealItem(
            code = "curated_wholegrain_bread",
            name = "Wholegrain bread",
            brands = "Bakery",
            drawableResName = "img_demo_bread",
            servingQuantity = 70.0,
            servingUnit = "g",
            servingSize = "2 slices (70 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 265.0, carbohydrates100 = 49.0, fat100 = 3.5, proteins100 = 9.0,
                sugars100 = 5.0, saturatedFat100 = 0.7, fiber100 = 7.0, sodium100 = 400.0,
                potassium100 = 230.0, magnesium100 = 65.0, calcium100 = 100.0, iron100 = 2.5
            )
        ),
        MealItem(
            code = "curated_chicken_breast",
            name = "Chicken breast (grilled)",
            brands = "Fresh Poultry",
            drawableResName = "img_demo_chicken",
            servingQuantity = 150.0,
            servingUnit = "g",
            servingSize = "1 fillet (150 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 165.0, carbohydrates100 = 0.0, fat100 = 3.6, proteins100 = 31.0,
                sugars100 = 0.0, saturatedFat100 = 1.0, fiber100 = 0.0, sodium100 = 74.0,
                potassium100 = 256.0, magnesium100 = 29.0, calcium100 = 15.0, iron100 = 1.0,
                vitaminB12100 = 0.3
            )
        ),
        MealItem(
            code = "curated_greek_yogurt",
            name = "Greek yogurt (nonfat)",
            brands = "Dairy",
            drawableResName = "img_demo_yogurt",
            servingQuantity = 170.0,
            servingUnit = "g",
            servingSize = "1 pot (170 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 59.0, carbohydrates100 = 3.6, fat100 = 0.4, proteins100 = 10.0,
                sugars100 = 3.6, saturatedFat100 = 0.1, fiber100 = 0.0, sodium100 = 36.0,
                potassium100 = 141.0, magnesium100 = 11.0, calcium100 = 110.0, iron100 = 0.05,
                vitaminB12100 = 0.5
            )
        ),
        MealItem(
            code = "curated_salmon",
            name = "Salmon fillet",
            brands = "Wild Caught",
            drawableResName = "img_demo_salmon",
            servingQuantity = 150.0,
            servingUnit = "g",
            servingSize = "1 fillet (150 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 208.0, carbohydrates100 = 0.0, fat100 = 13.0, proteins100 = 20.0,
                sugars100 = 0.0, saturatedFat100 = 3.1, fiber100 = 0.0, sodium100 = 59.0,
                potassium100 = 363.0, magnesium100 = 27.0, calcium100 = 9.0, iron100 = 0.3,
                vitaminD100 = 11.0, vitaminB12100 = 3.2
            )
        ),
        MealItem(
            code = "curated_olive_oil",
            name = "Extra virgin olive oil",
            brands = "Mediterranean",
            drawableResName = "img_demo_olive_oil",
            servingQuantity = 15.0,
            servingUnit = "ml",
            servingSize = "1 tbsp (15 ml)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 884.0, carbohydrates100 = 0.0, fat100 = 100.0, proteins100 = 0.0,
                sugars100 = 0.0, saturatedFat100 = 14.0, fiber100 = 0.0
            )
        ),
        MealItem(
            code = "curated_almonds",
            name = "Almonds (raw)",
            brands = "Nuts & Seeds",
            drawableResName = "img_demo_almonds",
            servingQuantity = 30.0,
            servingUnit = "g",
            servingSize = "1 handful (30 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 579.0, carbohydrates100 = 22.0, fat100 = 50.0, proteins100 = 21.0,
                sugars100 = 4.4, saturatedFat100 = 3.8, fiber100 = 12.5, sodium100 = 1.0,
                potassium100 = 733.0, magnesium100 = 270.0, calcium100 = 269.0, iron100 = 3.7
            )
        ),
        MealItem(
            code = "curated_banana",
            name = "Banana",
            brands = "Fresh Fruit",
            drawableResName = "img_demo_banana",
            servingQuantity = 120.0,
            servingUnit = "g",
            servingSize = "1 medium (120 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 89.0, carbohydrates100 = 23.0, fat100 = 0.3, proteins100 = 1.1,
                sugars100 = 12.0, saturatedFat100 = 0.1, fiber100 = 2.6, sodium100 = 1.0,
                potassium100 = 358.0, magnesium100 = 27.0, calcium100 = 5.0, iron100 = 0.26
            )
        ),
        MealItem(
            code = "curated_apple",
            name = "Apple",
            brands = "Fresh Fruit",
            drawableResName = "img_demo_apple",
            servingQuantity = 180.0,
            servingUnit = "g",
            servingSize = "1 medium (180 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 52.0, carbohydrates100 = 14.0, fat100 = 0.2, proteins100 = 0.3,
                sugars100 = 10.0, saturatedFat100 = 0.0, fiber100 = 2.4, sodium100 = 1.0,
                potassium100 = 107.0, magnesium100 = 5.0, calcium100 = 6.0, iron100 = 0.12
            )
        ),
        MealItem(
            code = "curated_broccoli",
            name = "Broccoli (steamed)",
            brands = "Fresh Produce",
            drawableResName = "img_demo_broccoli",
            servingQuantity = 150.0,
            servingUnit = "g",
            servingSize = "1 cup florets (150 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 35.0, carbohydrates100 = 7.0, fat100 = 0.4, proteins100 = 2.4,
                sugars100 = 1.7, saturatedFat100 = 0.1, fiber100 = 3.3, sodium100 = 33.0,
                potassium100 = 316.0, magnesium100 = 21.0, calcium100 = 47.0, iron100 = 0.7
            )
        )
    )

    val extraWholeFoods: List<MealItem> = listOf(
        MealItem(
            code = "curated_eggs",
            name = "Eggs (boiled)",
            brands = "Whole Foods",
            servingQuantity = 100.0,
            servingUnit = "g",
            servingSize = "2 large eggs (100 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 155.0, carbohydrates100 = 1.1, fat100 = 11.0, proteins100 = 13.0,
                sugars100 = 1.1, saturatedFat100 = 3.3, fiber100 = 0.0, sodium100 = 124.0,
                potassium100 = 126.0, magnesium100 = 10.0, calcium100 = 50.0, iron100 = 1.2,
                vitaminD100 = 2.2, vitaminB12100 = 1.1
            )
        ),
        MealItem(
            code = "curated_avocado",
            name = "Avocado",
            brands = "Fresh Produce",
            servingQuantity = 150.0,
            servingUnit = "g",
            servingSize = "1 medium (150 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 160.0, carbohydrates100 = 8.5, fat100 = 14.7, proteins100 = 2.0,
                sugars100 = 0.7, saturatedFat100 = 2.1, fiber100 = 6.7, sodium100 = 7.0,
                potassium100 = 485.0, magnesium100 = 29.0, calcium100 = 12.0, iron100 = 0.55
            )
        ),
        MealItem(
            code = "curated_lentils",
            name = "Lentils (cooked)",
            brands = "Legumes",
            servingQuantity = 198.0,
            servingUnit = "g",
            servingSize = "1 cup (198 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 116.0, carbohydrates100 = 20.0, fat100 = 0.4, proteins100 = 9.0,
                sugars100 = 1.8, saturatedFat100 = 0.1, fiber100 = 7.9, sodium100 = 2.0,
                potassium100 = 369.0, magnesium100 = 36.0, calcium100 = 19.0, iron100 = 3.3
            )
        ),
        MealItem(
            code = "curated_tofu",
            name = "Firm tofu",
            brands = "Plant Protein",
            servingQuantity = 150.0,
            servingUnit = "g",
            servingSize = "150 g block",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 144.0, carbohydrates100 = 2.8, fat100 = 8.7, proteins100 = 15.8,
                sugars100 = 0.7, saturatedFat100 = 1.3, fiber100 = 2.3, sodium100 = 14.0,
                potassium100 = 237.0, magnesium100 = 58.0, calcium100 = 350.0, iron100 = 2.7
            )
        ),
        MealItem(
            code = "curated_sweet_potato",
            name = "Sweet potato (baked)",
            brands = "Fresh Produce",
            servingQuantity = 180.0,
            servingUnit = "g",
            servingSize = "1 medium (180 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 90.0, carbohydrates100 = 21.0, fat100 = 0.15, proteins100 = 2.0,
                sugars100 = 6.5, saturatedFat100 = 0.05, fiber100 = 3.3, sodium100 = 36.0,
                potassium100 = 475.0, magnesium100 = 27.0, calcium100 = 38.0, iron100 = 0.69
            )
        ),
        MealItem(
            code = "curated_spinach",
            name = "Spinach (raw)",
            brands = "Fresh Produce",
            servingQuantity = 60.0,
            servingUnit = "g",
            servingSize = "2 cups (60 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 23.0, carbohydrates100 = 3.6, fat100 = 0.4, proteins100 = 2.9,
                sugars100 = 0.4, saturatedFat100 = 0.1, fiber100 = 2.2, sodium100 = 79.0,
                potassium100 = 558.0, magnesium100 = 79.0, calcium100 = 99.0, iron100 = 2.7
            )
        ),
        MealItem(
            code = "curated_milk",
            name = "Whole milk",
            brands = "Dairy",
            servingQuantity = 240.0,
            servingUnit = "ml",
            servingSize = "1 cup (240 ml)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 61.0, carbohydrates100 = 4.8, fat100 = 3.3, proteins100 = 3.2,
                sugars100 = 5.0, saturatedFat100 = 1.9, fiber100 = 0.0, sodium100 = 43.0,
                potassium100 = 132.0, magnesium100 = 10.0, calcium100 = 113.0, iron100 = 0.03,
                vitaminD100 = 1.3, vitaminB12100 = 0.45
            )
        ),
        MealItem(
            code = "curated_peanut_butter",
            name = "Peanut butter (natural)",
            brands = "Nuts & Seeds",
            servingQuantity = 32.0,
            servingUnit = "g",
            servingSize = "2 tbsp (32 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 588.0, carbohydrates100 = 20.0, fat100 = 50.0, proteins100 = 25.0,
                sugars100 = 9.0, saturatedFat100 = 10.0, fiber100 = 6.0, sodium100 = 17.0,
                potassium100 = 649.0, magnesium100 = 154.0, calcium100 = 49.0, iron100 = 1.9
            )
        )
    )

    val indianStapleFoods: List<MealItem> = listOf(
        MealItem(
            code = "ind_ifct_idli_cooked",
            name = "Idli — Steamed Rice & Urad (cooked)",
            brands = "South Indian · IFCT 2017",
            servingQuantity = 160.0,
            servingUnit = "g",
            servingSize = "3 medium idlis (160 g cooked)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 146.0, carbohydrates100 = 30.2, fat100 = 0.5, proteins100 = 4.4,
                fiber100 = 1.6, sodium100 = 190.0
            )
        ),
        MealItem(
            code = "ind_ifct_dosa_cooked",
            name = "Plain Dosa — Fermented Batter (cooked)",
            brands = "South Indian · IFCT 2017",
            servingQuantity = 100.0,
            servingUnit = "g",
            servingSize = "1 medium dosa (100 g cooked)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 168.0, carbohydrates100 = 29.0, fat100 = 3.7, proteins100 = 3.9,
                fiber100 = 1.2, sodium100 = 210.0
            )
        ),
        MealItem(
            code = "ind_ifct_sambar_cooked",
            name = "Toor Dal Sambar (cooked)",
            brands = "South Indian · IFCT 2017",
            servingQuantity = 200.0,
            servingUnit = "g",
            servingSize = "1 katori / bowl (200 g cooked)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 62.0, carbohydrates100 = 9.8, fat100 = 1.1, proteins100 = 3.3,
                fiber100 = 2.4, sodium100 = 240.0
            )
        ),
        MealItem(
            code = "ind_ifct_ponni_rice_cooked",
            name = "Ponni Boiled Rice (cooked)",
            brands = "South Indian · IFCT 2017",
            servingQuantity = 200.0,
            servingUnit = "g",
            servingSize = "1 cup (200 g cooked ≈ 70 g raw)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 130.0, carbohydrates100 = 28.2, fat100 = 0.3, proteins100 = 2.7,
                fiber100 = 0.4, sodium100 = 2.0
            )
        ),
        MealItem(
            code = "ind_ifct_roti_cooked",
            name = "Whole Wheat Phulka / Roti (cooked)",
            brands = "Indian Staple · IFCT 2017",
            servingQuantity = 70.0,
            servingUnit = "g",
            servingSize = "2 phulkas (70 g cooked)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 264.0, carbohydrates100 = 51.0, fat100 = 1.6, proteins100 = 9.1,
                fiber100 = 7.2, sodium100 = 12.0
            )
        ),
        MealItem(
            code = "ind_ifct_paneer_raw",
            name = "Fresh Paneer / Cottage Cheese (raw)",
            brands = "Indian Dairy · IFCT 2017",
            servingQuantity = 100.0,
            servingUnit = "g",
            servingSize = "100 g raw before cooking",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 257.0, carbohydrates100 = 3.4, fat100 = 18.5, proteins100 = 18.8,
                calcium100 = 476.0
            )
        ),
        MealItem(
            code = "ind_ifct_soya_chunks_raw",
            name = "Soya Chunks / Meal Maker (raw dry)",
            brands = "High-Protein Veg · IFCT 2017",
            servingQuantity = 50.0,
            servingUnit = "g",
            servingSize = "50 g dry before boiling",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 345.0, carbohydrates100 = 33.0, fat100 = 0.5, proteins100 = 52.0,
                fiber100 = 13.0, iron100 = 10.4
            )
        ),
        MealItem(
            code = "ind_ifct_moong_dal_raw",
            name = "Split Yellow Moong Dal (raw dry)",
            brands = "Indian Pulses · IFCT 2017",
            servingQuantity = 50.0,
            servingUnit = "g",
            servingSize = "50 g raw dry",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 326.0, carbohydrates100 = 52.6, fat100 = 1.3, proteins100 = 23.9,
                fiber100 = 8.2, iron100 = 3.9
            )
        ),
        MealItem(
            code = "ind_ifct_curd_ready",
            name = "Homemade Curd / Dahi (ready)",
            brands = "Indian Dairy · IFCT 2017",
            servingQuantity = 150.0,
            servingUnit = "g",
            servingSize = "1 small bowl (150 g)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 60.0, carbohydrates100 = 4.7, fat100 = 3.1, proteins100 = 3.5,
                calcium100 = 149.0
            )
        ),
        MealItem(
            code = "ind_ifct_kala_chana_cooked",
            name = "Kala Chana / Black Bengal Gram (cooked)",
            brands = "South Indian Sundal · IFCT 2017",
            servingQuantity = 120.0,
            servingUnit = "g",
            servingSize = "1 cup boiled (120 g cooked)",
            source = MealSource.CURATED,
            nutriments = Nutriments(
                energyKcal100 = 164.0, carbohydrates100 = 27.4, fat100 = 2.6, proteins100 = 8.9,
                fiber100 = 7.6, iron100 = 2.9
            )
        )
    )

    val allFoods: List<MealItem> = indianStapleFoods + demoFoods + extraWholeFoods
}
