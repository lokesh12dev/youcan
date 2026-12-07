import { STRENGTH_ANATOMY_ARTICLES } from './articles-strength-anatomy';
import { PROGRAMMING_RECOVERY_ARTICLES } from './articles-programming-recovery';
import { INDIAN_NUTRITION_ARTICLES } from './articles-indian-nutrition';
import { EQUIPMENT_SAFETY_ARTICLES } from './articles-equipment-safety';
import { LearnArticleSeedItem } from './types';

export const LEARN_CATALOG_ARTICLES: LearnArticleSeedItem[] = [
  ...STRENGTH_ANATOMY_ARTICLES,
  ...PROGRAMMING_RECOVERY_ARTICLES,
  ...INDIAN_NUTRITION_ARTICLES,
  ...EQUIPMENT_SAFETY_ARTICLES,
];
