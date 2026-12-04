/// Typed registry for the extracted FORGE visual assets.
///
/// Every path below resolves to a file produced by
/// `FORGE_VISUAL_WORKSPACE/analysis/extract.py` and listed in
/// `ASSET_MANIFEST.json`. No placeholder or generated imagery is referenced.
class ForgeAssets {
  ForgeAssets._();

  static const String _base = 'assets/forge_visual';

  // ------------------------------------------------------------- avatars
  static const String avatarManGrey = '$_base/avatars/avt_08_01.png';
  static const String avatarWomanPink = '$_base/avatars/avt_08_02.png';
  static const String avatarManHat = '$_base/avatars/avt_08_03.png';
  static const String avatarWomanTeal = '$_base/avatars/avt_08_04.png';
  static const String avatarManBeanie = '$_base/avatars/avt_08_05.png';
  static const String avatarManRed = '$_base/avatars/avt_08_06.png';
  static const String avatarNoemi = '$_base/avatars/avt_05_01.png';

  /// Onboarding chooser order, measured from ref_08.
  static const List<String> onboardingAvatars = [
    avatarManGrey,
    avatarWomanPink,
    avatarManHat,
    avatarWomanTeal,
    avatarManBeanie,
    avatarManRed,
  ];

  // ------------------------------------------------------------ athletes
  static const String heroBarbell = '$_base/athletes/ath_02_01.png';
  static const String heroBlueVest = '$_base/athletes/ath_02_02.png';
  static const String heroSquat = '$_base/athletes/ath_06_01.png';
  static const String heroDeadlift = '$_base/athletes/ath_06_02.png';
  static const String categoryWorkouts = '$_base/athletes/ath_09_01.png';
  static const String categoryClasses = '$_base/athletes/ath_09_02.png';
  static const String categoryChallenge = '$_base/athletes/ath_09_03.png';
  static const String categoryDeals = '$_base/athletes/ath_09_04.png';
  static const String thumbYoga = '$_base/athletes/ath_09_05.png';
  static const String thumbLunge = '$_base/athletes/ath_09_06.png';
  static const String thumbBurn = '$_base/athletes/ath_09_07.png';
  static const String thumbRun = '$_base/athletes/ath_09_08.png';
  static const String thumbLungeStart = '$_base/athletes/ath_09_09.png';
  static const String heroBasket = '$_base/athletes/ath_11_01.png';

  // ----------------------------------------------------- exercise photos
  static const String exPushUps = '$_base/exercise_photos/exe_07_01.png';

  /// Reference card overline says "Bench Press", but the photographed movement
  /// is a standing dumbbell curl. Named for what the pixels show.
  static const String exStandingCurl =
      '$_base/exercise_photos/exe_07_02.png';
  static const String exLunges = '$_base/exercise_photos/exe_07_03.png';

  /// Dark standing gym frame; movement is not distinctive enough to map to a
  /// named exercise. Kept for editorial surfaces only.
  static const String exStandingGym = '$_base/exercise_photos/exe_07_04.png';
  static const String exSquats = '$_base/exercise_photos/exe_07_05.png';
  static const String exAbWheel = '$_base/exercise_photos/ath_02_03.png';

  /// Reviewed `Exercise.assetId` → reference photograph.
  ///
  /// Matching is by immutable, zero-padded asset id from the seeded catalog,
  /// never by substring. Only rows whose photograph visibly depicts the same
  /// movement are listed; every other exercise falls back to an icon tile.
  /// (Substring matching previously mapped "Leg Curl" to the curl photo and
  /// "Bench Press" to a standing-curl frame.)
  static const Map<String, String> _photoByStableId = {
    '034': exSquats, // Barbell Back Squat
    '069': exStandingCurl, // Standing Biceps Curl Variations
    '119': exPushUps, // Push-Up Technique
    '195': exPushUps, // Push-Up Technique
    '315': exPushUps, // Push-Up Technique
  };

  /// Photo for a stable exercise `assetId`, or `null` when the reviewed set
  /// has no matching photograph. Never returns a photo of another movement.
  static String? exercisePhotoById(String assetId) =>
      _photoByStableId[assetId];

  // ------------------------------------------------------------- anatomy
  static const String anatomyFront = '$_base/anatomy/ana_03_01.png';
  static const String anatomySeated = '$_base/anatomy/ana_03_02.png';
  static const String anatomyThreeQuarter = '$_base/anatomy/ana_03_03.png';
  static const String anatomyPushUp = '$_base/anatomy/ana_03_04.png';

  // ---------------------------------------------------------------- food
  static const String foodChickenBowl = '$_base/food_photos/fod_14_01.png';
  static const String foodSalmonCard = '$_base/food_photos/fod_14_02.png';
  static const String foodSpaghettiCard = '$_base/food_photos/fod_14_03.png';
  static const String foodSpaghettiHero = '$_base/food_photos/fod_14_04.png';
  static const String foodScannerPlate = '$_base/food_photos/fod_11_01.png';
  static const String foodNoodles = '$_base/food_photos/fod_11_02.png';
  static const String foodBurger = '$_base/food_photos/fod_11_03.png';
  static const String foodSaladBowl = '$_base/food_photos/fod_12_01.png';
  static const String foodSaladCircle = '$_base/food_photos/fod_12_02.png';
  static const String foodMacroWheel = '$_base/food_photos/fod_12_03.png';
  static const String foodTomatoes = '$_base/food_photos/fod_12_04.png';
  static const String foodBreakfastSalad = '$_base/food_photos/fod_15_01.png';

  // --------------------------------------------------------- ingredients
  static const String ingNuts = '$_base/ingredients/ing_10_01.png';
  static const String ingCoconutMilk = '$_base/ingredients/ing_10_02.png';

  // ----------------------------------------------------------- assistant
  static const String assistantBot = '$_base/assistant/ast_13_01.png';

  // --------------------------------------------------------------- icons
  static const String _icons = '$_base/icons';

  // navigation
  static const String iHome = '$_icons/navigation/nav_home.png';
  static const String iExercises = '$_icons/navigation/nav_exercises.png';
  static const String iLearn = '$_icons/navigation/nav_learn.png';
  static const String iInbox = '$_icons/navigation/nav_inbox.png';
  static const String iSettings = '$_icons/navigation/nav_settings.png';
  static const String iProfile = '$_icons/navigation/nav_profile.png';
  static const String iPlan = '$_icons/navigation/nav_plan.png';
  static const String iStats = '$_icons/navigation/nav_stats.png';
  static const String iActivity = '$_icons/navigation/nav_activity.png';
  static const String iRecipes = '$_icons/navigation/nav_recipes.png';
  static const String iAnalysis = '$_icons/navigation/nav_analysis.png';

  // nutrition
  static const String iCalories = '$_icons/nutrition/nut_calories.png';
  static const String iProtein = '$_icons/nutrition/nut_protein.png';
  static const String iCarbs = '$_icons/nutrition/nut_carbs.png';
  static const String iFat = '$_icons/nutrition/nut_fat.png';
  static const String iFiber = '$_icons/nutrition/nut_fiber.png';
  static const String iWater = '$_icons/nutrition/nut_water.png';

  // scanner
  static const String iScanFood = '$_icons/scanner/scan_food.png';
  static const String iScanBarcode = '$_icons/scanner/scan_barcode.png';
  static const String iScanLabel = '$_icons/scanner/scan_label.png';
  static const String iScanNutrition = '$_icons/scanner/scan_nutrition.png';
  static const String iScanQr = '$_icons/scanner/scan_qr.png';
  static const String iScanCamera = '$_icons/scanner/scan_camera.png';
  static const String iScanGallery = '$_icons/scanner/scan_gallery.png';
  static const String iScanFlash = '$_icons/scanner/scan_flash.png';
  static const String iScanFlip = '$_icons/scanner/scan_flip.png';

  // settings
  static const String iBack = '$_icons/settings/set_back.png';
  static const String iChevronRight = '$_icons/settings/set_chevron_right.png';
  static const String iChevronDown = '$_icons/settings/set_chevron_down.png';
  static const String iClose = '$_icons/settings/set_close.png';
  static const String iEdit = '$_icons/settings/set_edit.png';
  static const String iSearch = '$_icons/settings/set_search.png';
  static const String iFilter = '$_icons/settings/set_filter.png';
  static const String iPlus = '$_icons/settings/set_plus.png';
  static const String iCheck = '$_icons/settings/set_check.png';
  static const String iShare = '$_icons/settings/set_share.png';
  static const String iLock = '$_icons/settings/set_lock.png';
  static const String iLogout = '$_icons/settings/set_logout.png';
  static const String iTrash = '$_icons/settings/set_trash.png';
  static const String iNotifications =
      '$_icons/settings/set_notifications.png';
  static const String iPrivacy = '$_icons/settings/set_privacy.png';

  // achievements
  static const String iTrophy = '$_icons/achievements/ach_trophy.png';
  static const String iTarget = '$_icons/achievements/ach_target.png';
  static const String iPr = '$_icons/achievements/ach_pr.png';
  static const String iStreak = '$_icons/achievements/ach_streak.png';
  static const String iLifts = '$_icons/achievements/ach_lifts.png';
  static const String iYoga = '$_icons/achievements/ach_yoga.png';

  // fitness
  static const String iPlay = '$_icons/fitness/fit_play.png';
  static const String iPause = '$_icons/fitness/fit_pause.png';
  static const String iSkip = '$_icons/fitness/fit_skip.png';
  static const String iHeart = '$_icons/fitness/fit_heart.png';
  static const String iTimer = '$_icons/fitness/fit_timer.png';
  static const String iRestTimer = '$_icons/fitness/fit_rest_timer.png';
  static const String iWeight = '$_icons/fitness/fit_weight.png';
  static const String iReps = '$_icons/fitness/fit_reps.png';
  static const String iCalendar = '$_icons/fitness/fit_calendar.png';
  static const String iProgress = '$_icons/fitness/fit_progress.png';
  static const String iDumbbell = '$_icons/fitness/fit_dumbbell.png';
  static const String iBarbell = '$_icons/fitness/fit_barbell.png';
  static const String iBolt = '$_icons/fitness/fit_bolt.png';

  // assistant
  static const String iChat = '$_icons/assistant/ast_chat.png';
  static const String iSend = '$_icons/assistant/ast_send.png';
  static const String iMic = '$_icons/assistant/ast_mic.png';
  static const String iRobot = '$_icons/assistant/ast_robot.png';
  static const String iSparkle = '$_icons/assistant/ast_sparkle.png';
  static const String iHistory = '$_icons/assistant/ast_history.png';
}
