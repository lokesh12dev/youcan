import * as fs from 'fs';
import * as path from 'path';
import * as bcrypt from 'bcryptjs';
import { parse } from 'csv-parse/sync';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function seedExercises() {
  const csvPath = path.resolve(
    __dirname,
    '../../Gym exercise  copy/Exercise Library/Exercise Catalog.csv',
  );
  if (!fs.existsSync(csvPath)) {
    console.warn('Exercise Catalog.csv not found at', csvPath);
    return 0;
  }

  const raw = fs.readFileSync(csvPath, 'utf-8').replace(/^\uFEFF/, '');
  const records = parse(raw, { columns: true, skip_empty_lines: true }) as Record<
    string,
    string
  >[];

  let count = 0;
  for (const row of records) {
    const assetId = row['Asset ID']?.trim();
    const name = row['Exercise or asset name']?.trim();
    if (!assetId || !name) continue;

    await prisma.exercise.upsert({
      where: { assetId },
      update: {},
      create: {
        assetId,
        name,
        section: row['Section']?.trim() || 'General',
        muscleSection: row['Muscle section']?.trim() || 'Full Body',
        primaryMuscles: row['Primary or key muscles']?.trim() || 'Full Body',
        analysis: row['Analysis and evidence']?.trim() || null,
        mediaType: row['Media type']?.trim() || 'Video',
        durationSeconds: row['Duration seconds']
          ? parseFloat(row['Duration seconds'])
          : null,
        videoPath: row['Organized relative path']?.trim() || null,
        targetZones: JSON.stringify([row['Muscle section']?.trim() || 'Core']),
        warningZones: JSON.stringify(['Lower Back', 'Joints']),
      },
    });
    count++;
  }
  return count;
}

async function seedGyms() {
  const csvPath = path.resolve(
    __dirname,
    '../../allgymlocation copy/Chennai Gym Locations.csv',
  );
  if (!fs.existsSync(csvPath)) {
    console.warn('Chennai Gym Locations.csv not found at', csvPath);
    return 0;
  }

  const raw = fs.readFileSync(csvPath, 'utf-8').replace(/^\uFEFF/, '');
  const records = parse(raw, { columns: true, skip_empty_lines: true }) as Record<
    string,
    string
  >[];

  let count = 0;
  for (const row of records) {
    const extId = parseInt(row['ID'] || '', 10);
    const name = row['Gym / facility']?.trim();
    if (!extId || !name) continue;

    await prisma.gym.upsert({
      where: { externalId: extId },
      update: {},
      create: {
        externalId: extId,
        name,
        locality: row['Locality']?.trim() || null,
        address: row['Street address / landmark']?.trim() || null,
        pinCode: row['PIN code']?.trim() || null,
        zone: row['GCC zone']?.trim() || null,
        ward: row['GCC ward']?.trim() || null,
        facilityType: row['Facility type']?.trim() || null,
        latitude: row['Latitude'] ? parseFloat(row['Latitude']) : null,
        longitude: row['Longitude'] ? parseFloat(row['Longitude']) : null,
        mapLink: row['Map link']?.trim() || null,
        phone: row['Public phone']?.trim() || null,
        website: row['Website']?.trim() || null,
        monthlyFeeInr: null,
        activeOccupancy: 0,
        inviteCode: `FORGE${extId.toString().padStart(4, '0')}`,
      },
    });
    count++;
  }
  return count;
}

async function seedDemoUsers() {
  const passwordHash = await bcrypt.hash('Forge@123', 10);
  const firstGym = await prisma.gym.findFirst({ orderBy: { externalId: 'asc' } });

  const owner = await prisma.user.upsert({
    where: { email: 'owner@forgefitness.app' },
    update: {},
    create: {
      email: 'owner@forgefitness.app',
      name: 'Vikram (Gym Owner)',
      passwordHash,
      role: 'OWNER',
      activeGymId: firstGym?.id ?? null,
    },
  });

  if (firstGym && !firstGym.ownerId) {
    await prisma.gym.update({
      where: { id: firstGym.id },
      data: { ownerId: owner.id },
    });
  }

  const trainer = await prisma.user.upsert({
    where: { email: 'trainer@forgefitness.app' },
    update: {},
    create: {
      email: 'trainer@forgefitness.app',
      name: 'Arun (Personal Trainer)',
      passwordHash,
      role: 'TRAINER',
      activeGymId: firstGym?.id ?? null,
    },
  });

  const client = await prisma.user.upsert({
    where: { email: 'lokesh@forgefitness.app' },
    update: {},
    create: {
      email: 'lokesh@forgefitness.app',
      name: 'Lokesh',
      passwordHash,
      role: 'CLIENT',
      activeGymId: firstGym?.id ?? null,
    },
  });

  if (firstGym) {
    await prisma.gymMembership.upsert({
      where: { userId_gymId: { userId: client.id, gymId: firstGym.id } },
      update: {},
      create: {
        userId: client.id,
        gymId: firstGym.id,
        trainerId: trainer.id,
        status: 'ACTIVE',
        planName: 'Personal Training + Gym',
        monthlyFeeInr: 2500,
      },
    });

    const msgCount = await prisma.spaceMessage.count();
    if (msgCount === 0) {
      await prisma.spaceMessage.createMany({
        data: [
          {
            gymId: firstGym.id,
            senderId: trainer.id,
            receiverId: client.id,
            type: 'WORKOUT_CARD',
            body: '3×10 Incline DB Press, 3×12 Lateral Raise. Tap Start to launch AI Form Cam.',
            metadataJson: JSON.stringify({ title: 'Assigned: Beginner Push Day A' }),
          },
          {
            gymId: firstGym.id,
            senderId: client.id,
            receiverId: trainer.id,
            type: 'MEAL_PHOTO',
            body: 'Logged via OpenNutriTracker · 760 kcal · 48g Protein',
            metadataJson: JSON.stringify({ title: 'Lunch · Chicken & Rice' }),
          },
          {
            gymId: firstGym.id,
            senderId: trainer.id,
            receiverId: client.id,
            type: 'VIDEO_CARD',
            body: 'Keep chest up and pull elbows to hips—avoid lower back swing.',
            metadataJson: JSON.stringify({ title: 'Form Fix: Lat Pulldown' }),
          },
        ],
      });
    }

    if ((await prisma.crmLead.count()) === 0) {
      await prisma.crmLead.createMany({
        data: [
          { gymId: firstGym.id, name: 'Sanjay K.', phone: '+919840011223', stage: 'TRIAL', notes: 'Interested in 3-month PT' },
          { gymId: firstGym.id, name: 'Divya M.', phone: '+919840044556', stage: 'RENEWAL_DUE', notes: 'Annual plan expires in 3 days' },
          { gymId: firstGym.id, name: 'Rahul V.', phone: '+919840077889', stage: 'INQUIRY', notes: 'Walk-in inquiry from Find Gym' },
        ],
      });
    }

    if ((await prisma.equipmentItem.count()) === 0) {
      await prisma.equipmentItem.createMany({
        data: [
          { gymId: firstGym.id, name: 'Treadmill #3 (Commercial)', status: 'MAINTENANCE_DUE', lastServicedAt: '2026-09-12' },
          { gymId: firstGym.id, name: 'Olympic Squat Rack #1', status: 'OPERATIONAL', lastServicedAt: '2026-11-20' },
          { gymId: firstGym.id, name: 'Cable Crossover Tower', status: 'OPERATIONAL', lastServicedAt: '2026-11-28' },
        ],
      });
    }

    if ((await prisma.erpTransaction.count()) === 0) {
      await prisma.erpTransaction.createMany({
        data: [
          { gymId: firstGym.id, type: 'MEMBERSHIP_REVENUE', amountInr: 185000, description: '123 Monthly Memberships' },
          { gymId: firstGym.id, type: 'PT_REVENUE', amountInr: 60000, description: 'Personal Training Packages (14 clients)' },
          { gymId: firstGym.id, type: 'TRAINER_PAYOUT', amountInr: 36000, description: '60% PT Commission Payouts' },
          { gymId: firstGym.id, type: 'EXPENSE', amountInr: 22000, description: 'Electricity & Facility Maintenance' },
        ],
      });
    }
  }
}

async function seedLearnContent() {
  const workouts = [
    {
      title: 'Beginner Full-Body Foundation',
      goal: 'Muscle Building',
      level: 'Beginner',
      location: 'Gym',
      daysPerWeek: 3,
      summary: '3-day compound foundation with form cues and low joint stress.',
      exercisesJson: JSON.stringify(['Incline Dumbbell Press', 'Lat Pulldown', 'Goblet Squat', 'Plank']),
    },
    {
      title: 'Home Bodyweight Fat Loss',
      goal: 'Fat Loss',
      level: 'Beginner',
      location: 'Home',
      daysPerWeek: 4,
      summary: 'Zero-equipment circuit designed for small spaces and AI Form Cam.',
      exercisesJson: JSON.stringify(['Push-Up', 'Bodyweight Squat', 'Mountain Climber', 'Glute Bridge']),
    },
    {
      title: 'Push / Pull / Legs Hypertrophy',
      goal: 'Strength',
      level: 'Intermediate',
      location: 'Both',
      daysPerWeek: 6,
      summary: 'High-volume split with Gym/Home dumbbell swap support.',
      exercisesJson: JSON.stringify(['Barbell Bench Press', 'Pull-Up', 'Romanian Deadlift', 'Overhead Press']),
    },
  ];
  for (const w of workouts) {
    await prisma.workoutProgram.upsert({ where: { title: w.title }, update: {}, create: w });
  }

  const articles = [
    {
      title: 'Good Soreness vs. Joint Pain: A Beginner Guide',
      category: 'Common Mistakes',
      readMinutes: 5,
      summary: 'Distinguish normal Delayed Onset Muscle Soreness (DOMS) from tendon, cartilage, or lower-back impingement before risking injury.',
      body: `## Overview
New and returning lifters often treat every ache identically—either pushing through sharp joint pain or skipping sessions because their quads feel stiff two days after squats. Learning the difference keeps training consistent year-round.

## Physiological Mechanism
Delayed Onset Muscle Soreness (DOMS) peaks 24 to 48 hours after unfamiliar eccentric tension. It feels dull, diffuse across the muscle belly, symmetrical on both sides, and eases once blood flow increases during warm-up sets. In contrast, joint pain or impingement is sharp, localized right inside a capsule or tendon insertion (front shoulder, kneecap, lower lumbar disc), worsens under load, and sometimes clicks or pinches cleanly on one specific angle.

## Practical Protocol
- Rate discomfort before working sets: dull tightness (1–3/10) across the belly of the muscle usually warms up cleanly by set 2.
- If a lift pinches sharply inside the joint above 3/10, swap immediately to a friendlier angle (neutral-grip dumbbell press instead of wide-barbell bench, or goblet squat instead of low-bar back squat).
- Cut volume by 30% during week 1 of any new block so connective tissues adapt alongside muscle fibers.

## Common Mistakes & Caveats
Painkillers before lifting mask warning signals and worsen tendon overload. Note persistent localized pain beyond 7 days and consult a qualified physiotherapist before loading that pattern heavily.

## Key Takeaways
Muscle soreness is diffuse and warms up; joint pain is sharp, focal, and worsens under load. Modify grip, range, or load immediately on sharp signals.`,
    },
    {
      title: 'Progressive Overload Without Ego Lifting',
      category: 'Training Science',
      readMinutes: 6,
      summary: 'A practical double-progression system using reps, tempo control, and RPE instead of reckless barbell jumps.',
      body: `## Overview
Muscle hypertrophy and strength require gradually increasing mechanical tension over months. Simply throwing extra plates on the bar while shortening range of motion reduces stimulus on the target muscle while spiking joint strain.

## How Progression Works
Hypertrophy responds best to high-effort sets taken within 1 to 3 reps of technical failure (RPE 7–9). When form stays identical week to week—same squat depth, same pause on bench, same controlled 2-second lowering—adding even a single clean rep forces measurable adaptation.

## Practical Double-Progression Protocol
1. Pick a rep range per exercise, such as 3 sets of 8–12 reps.
2. Start at a weight you control smoothly for 3 × 8 with 2 reps in reserve.
3. Week to week, add reps until you hit 3 × 12 with clean tempo and no bounced reps.
4. Only then increase weight by 2.5 kg (upper body) or 2.5–5 kg (lower body) and drop back to 8 reps.

## Common Mistakes
Comparing yesterday's clean 10-rep set to today's half-depth bounced 12-rep set creates fake progression and stalls hypertrophy.

## Key Takeaways
Lock in standardized tempo and full range of motion first; beat your logbook by +1 clean rep before touching bigger plates.`,
    },
    {
      title: 'Protein Timing & Creatine Myths Debunked',
      category: 'Supplements',
      readMinutes: 5,
      summary: 'What evidence actually supports: total daily protein (1.6–2.0 g/kg), realistic distribution, and 5 g creatine monohydrate.',
      body: `## Overview
Supplement marketing pushes narrow "30-minute anabolic windows", proprietary pre-workouts, and creatine loading phases. Human physiology is far simpler and far less expensive.

## Total Protein vs. Timing
Your total 24-hour protein intake drives roughly 90% of lean tissue recovery. Aim for 1.6 to 2.0 g per kilogram of target body weight spread cleanly across 3 to 4 feedings of 25–45 g protein each (every 3–5 hours). If you trained fasted, eating a protein-rich meal within 1–2 hours afterward helps curb muscle protein breakdown, not because a mystical timer expires at minute 31.

## Creatine Monohydrate Facts
- Dose: 3–5 g daily (0.03–0.05 g/kg), taken any time of day with water or a meal.
- No loading phase is strictly needed; daily steady intake saturates muscle phosphocreatine stores within 3–4 weeks without GI cramping.
- Initial 0.5–1.5 kg scale bump is intramuscular water retention (a desirable performance buffer), not body fat.

## Caveats & Safety
Creatine monohydrate is among the best-studied sports supplements in healthy adults. Individuals with pre-existing kidney disease should check with a physician before supplementing.

## Key Takeaways
Hit daily protein grams across 3–4 regular meals, take 5 g plain creatine monohydrate daily, and ignore expensive gimmicks.`,
    },
    {
      title: 'First 30 Days: Building Your Sustainable Training Split',
      category: 'Beginner Foundations',
      readMinutes: 6,
      summary: 'How to pick 3-day Full Body vs. 4-day Upper/Lower splits without burning out in week two.',
      body: `## Overview
The best program is the one you complete consistently for 12+ weeks. Beginners frequently copy 6-day bodybuilder bro splits, accumulate extreme soreness, miss workouts by day 10, and quit.

## Frequency & Neural Adaptation
Early strength gains come primarily from motor learning—your nervous system coordinating barbell paths and bracing. Training each movement pattern twice per week produces faster skill mastery and better recovery than hammering chest with 20 sets once every seven days.

## Practical Weekly Split Options
- 3 Days / Week (Mon · Wed · Fri): Full Body (1 knee squat/lunge, 1 hinge, 1 horizontal push, 1 horizontal pull, 1 core/carry).
- 4 Days / Week (Mon · Tue · Thu · Fri): Upper / Lower alternating focus.
- Leave 1–2 days of brisk walking (7,000–9,000 steps) between heavy lifting days to aid circulation.

## Key Takeaways
Start with 3–4 structured days per week, focus on 5 core movement patterns, and reserve intensity until technique becomes automatic.`,
    },
    {
      title: 'Chest & Push Biomechanics: Bench Press & Shoulder Safety',
      category: 'Muscle Anatomy',
      readMinutes: 6,
      summary: 'Scapular depression, 45° elbow tuck, and pressing angles that recruit pecs cleanly while sparing the front shoulder.',
      body: `## Overview
Pectoralis major fibers converge toward the upper humerus. Pressing with flared 90-degree elbows and hunched shoulders shifts load directly onto the anterior deltoid tendon and subacromial space.

## Setup & Execution Checklist
1. Pull shoulder blades back and slightly down ("tuck lats into back pockets") against the bench before unracking.
2. Grip width: forearms vertical at the bottom of the rep—avoid excessively wide hands unless flexibility supports it.
3. Tuck elbows roughly 35–45° from the torso on the descent so the bar touches lower sternum, not collarbones.
4. Keep glutes touching the bench and heels planted firmly into the floor.

## Complementary Variations
Combine a flat compound press (Dumbbell or Barbell) with an incline press (15–30° angle for clavicular upper pecs) and a controlled fly/cable crossover for full lengthened tension.

## Key Takeaways
Depress and retract the shoulder blades, tuck elbows ~45°, keep forearms vertical at the bottom, and pair flat + incline pressing.`,
    },
    {
      title: 'Back Width vs. Thickness: Mastering Pulls, Hinges & Posture',
      category: 'Muscle Anatomy',
      readMinutes: 6,
      summary: 'How lat pulldowns, chest-supported rows, and Romanian deadlifts balance upper-back posture and lats.',
      body: `## Overview
A complete back demands both vertical pulling (latissimus dorsi and teres major width) and horizontal rowing (rhomboids, mid/lower traps, rear deltoids for postural thickness).

## Cueing Clean Pulls
Think "drive elbows toward hips" rather than yanking with biceps and wrists. Use lifting straps on heavy rowing sets if forearm grip limits mid-back fatigue.

## Practical Weekly Pairing
- Vertical Pull (2–3 sets × 8–12): Wide or neutral-grip Lat Pulldown / Assisted Pull-Up.
- Horizontal Row (3 sets × 8–12): Chest-Supported Row or Seated Cable Row pausing 1 second at full scapular retraction.
- Posterior Hinge (3 sets × 6–10): Dumbbell or Barbell Romanian Deadlift with neutral spine and hips pushing back until hamstrings reach full tension.

## Key Takeaways
Pair vertical pulls with horizontal rows each week, initiate with scapular movement, and pause briefly at peak contraction.`,
    },
    {
      title: 'Indian High-Protein Nutrition Blueprint (Veg & Non-Veg)',
      category: 'Indian Nutrition',
      readMinutes: 7,
      summary: 'Hitting 120–160g daily protein on everyday Indian home staples without blowing calorie or grocery budgets.',
      body: `## Overview
Standard Indian home meals emphasize roti, rice, and dal—comforting and energy-dense, yet typically under 12–15 g protein per plate. Adjusting ratios of existing staples solves the gap without expensive imported ingredients.

## Everyday High-Protein Anchors
- Vegetarian: Low-fat paneer / tofu (18–20 g per 100 g), soya chunks (52 g per 100 g dry), hung curd / Greek dahi, roasted chana + sprouted moong, whey/plant isolate scoop (24 g).
- Eggetarian / Non-Veg: Whole eggs + egg whites (3–4 whites add 14 g protein with just ~70 kcal), chicken breast/thigh, fish curry, lean keema.

## Practical Meal Upgrade Swaps
- Breakfast: Swap plain poha for Masala Oats + 3 boiled eggs (or 100 g grated paneer bhurji + besan chilla).
- Lunch & Dinner: Cut white rice portion by 30%, double dal + add 120 g grilled chicken/paneer/soya bhurji + cucumber kachumber salad.
- Pre/Post Training: Banana + whey or sattu buttermilk (~25 g protein).

## Key Takeaways
Keep traditional Indian flavors; upgrade protein density cleanly by pairing dal/roti with paneer, soya, eggs, lean meats, or curd at every meal.`,
    },
    {
      title: 'Sleep, Hydration & Active Recovery Protocols',
      category: 'Recovery & Mobility',
      readMinutes: 5,
      summary: 'Why muscles repair outside the gym: sleep architecture, sodium/electrolytes, and deload timing.',
      body: `## Overview
Training provides the stimulus; sleep and nutrition convert that stimulus into stronger muscle and resilient joints. Chronic <6-hour sleep blunts muscle protein synthesis, elevates perceived exertion, and spikes cravings.

## Evidence-Backed Daily Habits
- Sleep Target: 7–8.5 hours in a cool, dark room with consistent wake times within ±45 minutes.
- Hydration Baseline: ~35–40 ml water per kg body weight daily (2.5–3.5 L for most adults), plus extra electrolytes during heavy sweaty sessions.
- Stress & Deloads: Every 6–8 weeks of hard progression, run 1 recovery week dropping sets by 40% while keeping load moderate so systemic fatigue clears completely.

## Key Takeaways
Protect 7+ hours sleep before chasing advanced workout tweaks; stay hydrated consistently and schedule planned deloads every 6–8 weeks.`,
    },
    {
      title: 'Warm-Up & Mobility: Preparing Shoulders, Hips & Spine',
      category: 'Recovery & Mobility',
      readMinutes: 5,
      summary: 'A 6-minute science-backed warm-up ramp that boosts barbell speed without wasting energy on endless static stretching.',
      body: `## Overview
Cold joints plus sudden heavy working sets invite strains, yet 25 minutes of static stretching pre-workout can temporarily lower peak force output. Dynamic mobility plus pyramid warm-up sets delivers better readiness in 6–8 minutes.

## 6-Minute Pre-Lift Ramp
1. 2 minutes general pulse raise (incline walk, cycling, or jumping jacks).
2. 3 dynamic drills (Watch FORGE Video Academy warm-ups): Scapular Wall Slides (10 reps), World's Greatest Stretch / Hip Openers (5/side), Thoracic Rotations (8/side).
3. Movement-specific pyramid: Empty bar × 10 reps -> 50% working weight × 5 reps -> 75% × 3 reps -> Working sets.

## Cool-Down Note
Save deeper 30–45 second static holds (hamstrings, hip flexors, pec doorway stretch) for right after lifting when muscles are warm.

## Key Takeaways
Use 6 minutes of dynamic drills + progressive pyramid warm-up sets before heavy lifts, and reserve deep static stretches for cool-downs.`,
    },
  ];
  for (const a of articles) {
    await prisma.article.upsert({
      where: { title: a.title },
      update: { category: a.category, readMinutes: a.readMinutes, summary: a.summary, body: a.body },
      create: a,
    });
  }

  const dietPlans = [
    {
      title: 'Budget Indian High-Protein Cut',
      goal: 'Cutting',
      dietType: 'Budget',
      dailyCalories: 1850,
      proteinGrams: 135,
      carbsGrams: 190,
      fatsGrams: 55,
      isBudget: true,
      summary: 'Built on eggs, soya chunks, paneer, curd, dal, and oats under ₹180/day.',
    },
    {
      title: 'Vegetarian Lean Bulk',
      goal: 'Bulking',
      dietType: 'Vegetarian',
      dailyCalories: 2650,
      proteinGrams: 150,
      carbsGrams: 340,
      fatsGrams: 75,
      isBudget: false,
      summary: 'Paneer, tofu, whey, peanut butter, rice, and whole-wheat rotis.',
    },
    {
      title: 'Balanced Maintenance (Non-Veg)',
      goal: 'Maintenance',
      dietType: 'Non-Vegetarian',
      dailyCalories: 2200,
      proteinGrams: 155,
      carbsGrams: 240,
      fatsGrams: 65,
      isBudget: false,
      summary: 'Chicken breast, whole eggs, fish, rice, and seasonal sabzi.',
    },
  ];
  for (const d of dietPlans) {
    await prisma.dietPlan.upsert({ where: { title: d.title }, update: {}, create: d });
  }

  const recipes = [
    {
      title: 'Masala Oats & 3 Boiled Eggs',
      mealType: 'Breakfast',
      calories: 520,
      proteinGrams: 28,
      carbsGrams: 54,
      fatsGrams: 18,
      prepMinutes: 10,
      ingredients: '60g rolled oats, 3 whole eggs, onion, tomato, turmeric, pepper',
      instructions: 'Simmer oats with veggies and spices for 5 mins; serve with boiled eggs.',
    },
    {
      title: 'Grilled Chicken & Jeera Rice Bowl',
      mealType: 'Lunch',
      calories: 760,
      proteinGrams: 48,
      carbsGrams: 82,
      fatsGrams: 20,
      prepMinutes: 20,
      ingredients: '180g chicken breast, 200g cooked rice, 1 tsp ghee, curd, cucumber',
      instructions: 'Pan-sear spiced chicken breast and pair with jeera rice and raita.',
    },
    {
      title: 'Paneer Bhurji Whole-Wheat Wrap',
      mealType: 'Dinner',
      calories: 660,
      proteinGrams: 36,
      carbsGrams: 64,
      fatsGrams: 24,
      prepMinutes: 15,
      ingredients: '150g low-fat paneer, 2 whole-wheat rotis, capsicum, onion, mint chutney',
      instructions: 'Sauté crumbled paneer with spices; roll tightly in rotis with chutney.',
    },
    {
      title: 'Banana Peanut Butter Pre-Workout Toast',
      mealType: 'Pre-Workout',
      calories: 340,
      proteinGrams: 11,
      carbsGrams: 46,
      fatsGrams: 12,
      prepMinutes: 5,
      ingredients: '2 multigrain slices, 1 banana, 1 tbsp peanut butter, black coffee',
      instructions: 'Toast bread, spread peanut butter, top with sliced banana 45 mins pre-gym.',
    },
    {
      title: 'Soya Chunks & Sprouts Post-Workout Salad',
      mealType: 'Post-Workout',
      calories: 410,
      proteinGrams: 42,
      carbsGrams: 44,
      fatsGrams: 5,
      prepMinutes: 12,
      ingredients: '60g boiled soya chunks, 100g moong sprouts, lemon, chaat masala',
      instructions: 'Squeeze boiled soya chunks dry, toss with sprouts, veggies, and lemon.',
    },
  ];
  for (const r of recipes) {
    await prisma.recipe.upsert({ where: { title: r.title }, update: {}, create: r });
  }
}

async function seedOwnerPhase1() {
  const owner = await prisma.user.findUnique({
    where: { email: 'owner@forgefitness.app' },
  });
  const trainer = await prisma.user.findUnique({
    where: { email: 'trainer@forgefitness.app' },
  });
  if (!owner) return;

  const firstGym = await prisma.gym.findFirst({ orderBy: { externalId: 'asc' } });

  const org = await prisma.organization.upsert({
    where: { slug: 'iron-house-chennai' },
    update: {},
    create: {
      name: 'Iron House Fitness Chennai',
      slug: 'iron-house-chennai',
      legalBusinessName: 'Iron House Fitness Private Limited',
      businessAddress: 'No. 42, Sardar Patel Road, Adyar, Chennai 600020',
      brandTagline: 'Strength, Conditioning & Personal Training',
      primaryAccentHex: '#D4F95A',
      baseCurrency: 'INR',
      currencyExponent: 2,
      timezone: 'Asia/Kolkata',
      fiscalYearStartMonth: 4,
      ownerUserId: owner.id,
    },
  });

  let legalEntity = await prisma.legalEntity.findFirst({
    where: { organizationId: org.id, isDefault: true },
  });
  if (!legalEntity) {
    legalEntity = await prisma.legalEntity.create({
      data: {
        organizationId: org.id,
        legalName: 'Iron House Fitness Private Limited',
        billingAddress: 'No. 42, Sardar Patel Road, Adyar, Chennai 600020',
        stateCode: 'TN',
        taxRegistered: false,
        defaultTaxMode: 'NONE',
        defaultTaxRateBps: 0,
        isDefault: true,
      },
    });
  }

  const branchAdyar = await prisma.branch.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'ADY-01' } },
    update: {},
    create: {
      organizationId: org.id,
      legalEntityId: legalEntity.id,
      directoryGymId: firstGym?.id ?? null,
      code: 'ADY-01',
      name: 'Adyar Flagship',
      address: 'No. 42, Sardar Patel Road, Adyar',
      locality: 'Adyar',
      city: 'Chennai',
      stateCode: 'TN',
      pinCode: '600020',
      phone: '+914424400100',
      timezone: 'Asia/Kolkata',
      status: 'ACTIVE',
      maxCapacity: 120,
    },
  });

  const branchOmr = await prisma.branch.upsert({
    where: { organizationId_code: { organizationId: org.id, code: 'OMR-02' } },
    update: {},
    create: {
      organizationId: org.id,
      legalEntityId: legalEntity.id,
      code: 'OMR-02',
      name: 'OMR Perungudi Studio',
      address: '200 Feet Radial Road, Perungudi',
      locality: 'Perungudi',
      city: 'Chennai',
      stateCode: 'TN',
      pinCode: '600096',
      phone: '+914424400200',
      timezone: 'Asia/Kolkata',
      status: 'SETUP',
      maxCapacity: 80,
    },
  });

  await prisma.orgMembership.upsert({
    where: {
      organizationId_userId_role: {
        organizationId: org.id,
        userId: owner.id,
        role: 'OWNER',
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      userId: owner.id,
      role: 'OWNER',
      scopeMode: 'ALL_BRANCHES',
      assignedByUserId: owner.id,
    },
  });

  if (trainer) {
    const trainerMembership = await prisma.orgMembership.upsert({
      where: {
        organizationId_userId_role: {
          organizationId: org.id,
          userId: trainer.id,
          role: 'TRAINER',
        },
      },
      update: {},
      create: {
        organizationId: org.id,
        userId: trainer.id,
        role: 'TRAINER',
        scopeMode: 'SELECTED_BRANCHES',
        assignedByUserId: owner.id,
      },
    });
    await prisma.orgMembershipBranchScope.upsert({
      where: {
        membershipId_branchId: {
          membershipId: trainerMembership.id,
          branchId: branchAdyar.id,
        },
      },
      update: {},
      create: { membershipId: trainerMembership.id, branchId: branchAdyar.id },
    });
  }

  for (const br of [branchAdyar, branchOmr]) {
    await prisma.messagingChannelConfig.upsert({
      where: {
        branchId_channelType: {
          branchId: br.id,
          channelType: 'WHATSAPP_OPENWA',
        },
      },
      update: {},
      create: {
        organizationId: org.id,
        branchId: br.id,
        channelType: 'WHATSAPP_OPENWA',
        providerMode: 'MOCK',
        engine: 'WWJS',
        liveEnabled: false,
        messagingPaused: true,
        status: 'DISABLED_PHASE1',
        sessionAlias: `ihc-${br.code.toLowerCase()}`,
        notes: 'Phase 1 boundary configured safely disabled until Phase 6.',
      },
    });

    await prisma.messagingChannelConfig.upsert({
      where: {
        branchId_channelType: {
          branchId: br.id,
          channelType: 'INSTAGRAM_META',
        },
      },
      update: {},
      create: {
        organizationId: org.id,
        branchId: br.id,
        channelType: 'INSTAGRAM_META',
        providerMode: 'MOCK',
        engine: 'MOCK',
        liveEnabled: false,
        messagingPaused: true,
        status: 'DISABLED_PHASE1',
        notes: 'Instagram Graph API sandbox deferred to Phase 6.',
      },
    });
  }

  if ((await prisma.ownerAuditLog.count({ where: { organizationId: org.id } })) === 0) {
    await prisma.ownerAuditLog.create({
      data: {
        organizationId: org.id,
        branchId: branchAdyar.id,
        actorUserId: owner.id,
        action: 'PHASE1_FOUNDATION_SEED',
        resourceType: 'Organization',
        resourceId: org.id,
        outcome: 'ALLOWED',
        metadataJson: JSON.stringify({ branches: [branchAdyar.code, branchOmr.code] }),
      },
    });
  }
}

async function main() {
  if (process.env.SEED_LEARN_ONLY === 'true') {
    await seedLearnContent();
    console.log('Seeded Learn content only.');
    return;
  }
  const exCount = await seedExercises();
  const gymCount = await seedGyms();
  await seedDemoUsers();
  await seedLearnContent();
  await seedOwnerPhase1();
  console.log(`Seeded ${exCount} exercises, ${gymCount} gyms, 3 demo users, Learn content, and Owner Phase 1 orgs.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
