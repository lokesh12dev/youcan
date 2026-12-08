import { PrismaClient } from '@prisma/client';
import type { FoodSeed } from './nutrition-catalog';

/** Upsert reviewed catalogue records while preserving serving IDs used by logs and the outbox. */
export async function importCatalogueFoods(prisma: PrismaClient, foods: readonly FoodSeed[]) {
  const foodIds = new Map<string, string>();

  for (const food of foods) {
    const {
      slug, servings, aliases = [], basis = 'PER_100G', allergens = [], dietTags = [], ...details
    } = food;
    const searchText = [food.name, food.tamilName, food.brand, food.category, ...aliases]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    const data = {
      ...details,
      tamilName: food.tamilName ?? null,
      cuisine: food.cuisine ?? null,
      preparation: food.preparation ?? null,
      description: food.description ?? null,
      imageAsset: food.imageAsset ?? null,
      sourceRecordId: food.sourceRecordId ?? null,
      sourceUrl: food.sourceUrl ?? null,
      license: food.license ?? null,
      fiberPer100: food.fiberPer100 ?? null,
      sugarPer100: food.sugarPer100 ?? null,
      sodiumMgPer100: food.sodiumMgPer100 ?? null,
      brand: food.brand ?? null,
      reviewNote: food.reviewNote ?? null,
      aliases,
      basis,
      allergens,
      dietTags,
      searchText,
      isPublished: true,
      isBranded: false,
    };
    const id = await prisma.$transaction(async (tx) => {
      const existing = await tx.foodItem.findUnique({
        where: { slug },
        select: { ownerId: true },
      });
      if (existing?.ownerId != null) {
        throw new Error(`Cannot import a public food over a member's food: ${slug}`);
      }
      const saved = await tx.foodItem.upsert({
        where: { slug },
        update: data,
        create: { ...data, slug },
        select: { id: true },
      });
      const existingServings = await tx.foodServing.findMany({
        where: { foodId: saved.id },
        select: { id: true, label: true, unit: true, isDefault: true },
      });
      const firstDefault = servings.findIndex((serving) => serving.isDefault);
      const retained = new Set<string>();
      for (const [index, serving] of servings.entries()) {
        const servingData = {
          ...serving,
          isDefault: index === Math.max(firstDefault, 0),
          sortOrder: serving.sortOrder ?? index,
        };
        const prior = existingServings.find(
          (row) => row.label === serving.label && row.unit === serving.unit,
        );
        if (prior) {
          retained.add(prior.id);
          await tx.foodServing.update({ where: { id: prior.id }, data: servingData });
        } else {
          await tx.foodServing.create({
            data: { ...servingData, foodId: saved.id, source: 'CATALOG' },
          });
        }
      }
      const formerDefaults = existingServings
        .filter((row) => row.isDefault && !retained.has(row.id))
        .map((row) => row.id);
      if (formerDefaults.length > 0 && servings.length > 0) {
        await tx.foodServing.updateMany({
          where: { id: { in: formerDefaults } },
          data: { isDefault: false },
        });
      }
      return saved.id;
    });
    foodIds.set(slug, id);
  }

  return foodIds;
}
