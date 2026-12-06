package com.opennutritracker.app.data.catalog

import com.opennutritracker.app.domain.model.ActivityCategory
import com.opennutritracker.app.domain.model.PhysicalActivityItem

/**
 * Curated selection of physical activities from the
 * 2024 Adult Compendium of Physical Activities (Herrmann et al.).
 */
object ActivityCatalog {
    val allActivities: List<PhysicalActivityItem> = listOf(
        // Bicycling
        PhysicalActivityItem("01015", "Bicycling (general)", "Leisure or moderate pace cycling", 7.5, ActivityCategory.BICYCLING),
        PhysicalActivityItem("01009", "Mountain biking", "Off-road trail riding", 8.5, ActivityCategory.BICYCLING),
        PhysicalActivityItem("01020", "Bicycling (vigorous)", "14–15.9 mph racing or fast effort", 10.0, ActivityCategory.BICYCLING),
        PhysicalActivityItem("01040", "Bicycling (light)", "Under 10 mph leisure commute", 4.0, ActivityCategory.BICYCLING),

        // Conditioning & Gym
        PhysicalActivityItem("02010", "Stationary cycling", "Moderate to vigorous indoor bike", 7.5, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02020", "Calisthenics (vigorous)", "Push-ups, pull-ups, burpees, jumping jacks", 7.5, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02030", "Calisthenics (moderate)", "Light bodyweight and core exercises", 3.5, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02040", "Circuit training", "Kettlebells & aerobic intervals with minimal rest", 7.5, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02050", "Resistance training", "Weight lifting, free weights, or machines", 6.0, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02055", "Strength training (vigorous)", "Powerlifting or heavy bodybuilding session", 6.0, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02068", "Rope skipping", "Continuous jump rope conditioning", 12.3, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02080", "Rowing machine", "Moderate stationary ergometer effort", 7.0, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02090", "Elliptical trainer", "Moderate steady-state effort", 5.0, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02095", "Stair climber", "Stair-treadmill ergometer", 9.0, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02101", "Stretching & mobility", "Mild flexibility and recovery flow", 2.3, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02105", "Pilates", "General mat or reformer Pilates", 3.8, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02150", "Yoga (Hatha)", "General postures and breathing", 2.5, ActivityCategory.CONDITIONING),
        PhysicalActivityItem("02160", "Yoga (Power / Vinyasa)", "Continuous flowing strength poses", 4.0, ActivityCategory.CONDITIONING),

        // Running
        PhysicalActivityItem("12029", "Jogging (general)", "Easy conversational pace", 7.5, ActivityCategory.RUNNING),
        PhysicalActivityItem("12040", "Running (5 mph / 8 km/h)", "12 min/mile steady run", 8.3, ActivityCategory.RUNNING),
        PhysicalActivityItem("12060", "Running (6 mph / 9.7 km/h)", "10 min/mile moderate run", 9.8, ActivityCategory.RUNNING),
        PhysicalActivityItem("12080", "Running (7.5 mph / 12 km/h)", "8 min/mile tempo run", 11.5, ActivityCategory.RUNNING),
        PhysicalActivityItem("12150", "Running stairs / intervals", "High-intensity stair sprints", 15.0, ActivityCategory.RUNNING),

        // Walking
        PhysicalActivityItem("17152", "Walking (casual, 2.5 mph)", "Strolling or light errand walk", 3.0, ActivityCategory.WALKING),
        PhysicalActivityItem("17190", "Walking (brisk, 3.5 mph)", "Exercise pace on level ground", 4.3, ActivityCategory.WALKING),
        PhysicalActivityItem("17220", "Walking (fast, 4.0 mph)", "Very brisk fitness walking", 5.0, ActivityCategory.WALKING),
        PhysicalActivityItem("17080", "Hiking", "Cross-country trail with moderate elevation", 6.0, ActivityCategory.WALKING),

        // Water & Swimming
        PhysicalActivityItem("18230", "Swimming laps (freestyle, moderate)", "Continuous steady lap swimming", 5.8, ActivityCategory.SWIMMING),
        PhysicalActivityItem("18240", "Swimming laps (vigorous)", "Fast freestyle lap training", 9.8, ActivityCategory.SWIMMING),
        PhysicalActivityItem("18150", "Water aerobics", "Pool resistance & cardio", 5.5, ActivityCategory.SWIMMING),

        // Sports & Racquet
        PhysicalActivityItem("15055", "Basketball (game)", "Full-court competitive play", 8.0, ActivityCategory.SPORTS),
        PhysicalActivityItem("15610", "Soccer / Football", "Casual to competitive match", 7.0, ActivityCategory.SPORTS),
        PhysicalActivityItem("15675", "Tennis (singles)", "Singles court play", 8.0, ActivityCategory.SPORTS),
        PhysicalActivityItem("15030", "Badminton (social)", "Recreational singles or doubles", 5.5, ActivityCategory.SPORTS),
        PhysicalActivityItem("15685", "Table tennis", "Competitive ping pong", 4.0, ActivityCategory.SPORTS),
        PhysicalActivityItem("15130", "Boxing (bag / sparring)", "Heavy bag or pad work", 7.8, ActivityCategory.SPORTS),
        PhysicalActivityItem("15535", "Rock climbing", "Indoor bouldering or top-rope", 8.0, ActivityCategory.SPORTS),

        // Home & Daily
        PhysicalActivityItem("05042", "Housework & cleaning", "General vigorous sweeping, vacuuming, tidying", 3.3, ActivityCategory.HOME_DAILY),
        PhysicalActivityItem("08050", "Gardening & yard work", "Digging, weeding, and planting", 3.8, ActivityCategory.HOME_DAILY),
        PhysicalActivityItem("03015", "Dancing (aerobic / social)", "Energetic dancing", 5.5, ActivityCategory.HOME_DAILY)
    )
}
