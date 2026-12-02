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
      readMinutes: 4,
      summary: 'How to tell muscle fatigue (DOMS) apart from shoulder/lower-back impingement.',
      body: 'Muscle soreness feels dull and symmetrical 24–48 hours after training. Sharp, pinching pain in a joint during a rep is a warning signal—stop, reduce load, and check form.',
    },
    {
      title: 'Progressive Overload Without Ego Lifting',
      category: 'Training Science',
      readMinutes: 5,
      summary: 'Why adding 1 rep or 2.5 kg with clean form beats heavy half-reps.',
      body: 'Track sets, reps, and RPE weekly. Aim to beat last week by 1 rep before increasing barbell load.',
    },
    {
      title: 'Protein Timing & Creatine Myths Debunked',
      category: 'Supplements',
      readMinutes: 3,
      summary: 'What actually matters: total daily protein (1.6–2.0 g/kg) and 5g creatine.',
      body: 'Total daily protein intake drives 90% of recovery; creatine monohydrate is safe, affordable, and evidence-backed.',
    },
  ];
  for (const a of articles) {
    await prisma.article.upsert({ where: { title: a.title }, update: {}, create: a });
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
