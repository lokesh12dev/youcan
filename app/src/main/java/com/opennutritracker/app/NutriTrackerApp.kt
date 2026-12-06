package com.opennutritracker.app

import android.app.Application
import com.opennutritracker.app.data.local.AppDatabase
import com.opennutritracker.app.data.remote.OpenFoodFactsClient
import com.opennutritracker.app.data.repository.NutriRepository

class NutriTrackerApp : Application() {
    val database: AppDatabase by lazy { AppDatabase.getInstance(this) }
    val repository: NutriRepository by lazy {
        NutriRepository(database, OpenFoodFactsClient())
    }
}
