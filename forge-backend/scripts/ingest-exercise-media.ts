import { PrismaClient } from '@prisma/client';
import * as fs from 'node:fs';
import * as path from 'node:path';

interface CatalogExerciseJson {
  assetId: string;
  canonicalSlug: string;
  name: string;
  aliases: string[];
  section: string;
  muscleSection: string;
  primaryMuscles: string;
  secondaryMuscles: string[];
  stabilizingMuscles: string[];
  analysis: string;
  equipment: string;
  difficulty: string;
  category: string;
  movementPattern: string;
  instructions: string[];
  commonMistakes: string[];
  correctiveCues: string[];
  isWarmup: boolean;
  isCooldown: boolean;
  durationSeconds?: number;
  mediaIds: string[];
}

interface MediaAssetJson {
  mediaId: string;
  assetId: string;
  exerciseSlug: string;
  originalFilename: string;
  sourceArchive: string;
  sha256: string;
  mediaType: string;
  variation: string;
  cameraAngle: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
  fps?: string;
  codec?: string;
  mimeType: string;
  bytes: number;
  thumbnailKey?: string | null;
  playbackKey: string;
  storageProvider: string;
  source: string;
  license: string;
  classificationConfidence: number;
  reviewStatus: string;
  playbackStatus: string;
  isPrimary?: boolean;
  sortOrder?: number;
}

const MANIFEST_DIR =
  process.env.FORGE_MANIFEST_DIR?.trim() ||
  path.resolve(process.env.HOME || '', 'Desktop', 'FORGE_MEDIA_WORKSPACE', 'manifests');
const LIB_BASE =
  process.env.FORGE_EXERCISE_LIBRARY_BASE?.trim() ||
  path.resolve(process.cwd(), '..', 'Gym exercise  copy');
const TX_BASE =
  process.env.FORGE_TRANSCODED_DIR?.trim() ||
  path.resolve(process.env.HOME || '', 'Desktop', 'FORGE_MEDIA_WORKSPACE', 'transcoded');
const THUMB_BASE =
  process.env.FORGE_THUMBNAILS_DIR?.trim() ||
  path.resolve(process.env.HOME || '', 'Desktop', 'FORGE_MEDIA_WORKSPACE', 'thumbnails');

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const catalogPath = path.join(MANIFEST_DIR, 'exercise_catalog.json');
  const mediaPath = path.join(MANIFEST_DIR, 'exercise_media_manifest.json');

  const catalog: CatalogExerciseJson[] = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const mediaList: MediaAssetJson[] = JSON.parse(fs.readFileSync(mediaPath, 'utf8'));
  const mediaById = new Map(mediaList.map((m) => [m.mediaId, m]));

  // Verify every playbackKey & thumbnailKey exists on local storage before touching Postgres
  let missingPlayback = 0;
  let missingThumbs = 0;
  for (const m of mediaList) {
    const filePath = m.playbackKey.startsWith('transcoded/')
      ? path.resolve(TX_BASE, m.playbackKey.slice('transcoded/'.length))
      : path.resolve(LIB_BASE, m.playbackKey);
    if (!fs.existsSync(filePath)) missingPlayback++;
    if (m.thumbnailKey && !fs.existsSync(path.resolve(THUMB_BASE, m.thumbnailKey))) {
      missingThumbs++;
    }
  }
  console.log(
    `[INGEST CHECK] catalog=${catalog.length}, media=${mediaList.length}, missingPlayback=${missingPlayback}, missingThumbs=${missingThumbs}`,
  );
  if (missingPlayback > 0) {
    throw new Error(`Aborting ingestion: ${missingPlayback} playback files missing on disk.`);
  }
  if (dryRun) {
    console.log('[DRY RUN] Checks clean. Skipping database writes.');
    return;
  }

  const prisma = new PrismaClient();
  try {
    let exUpserted = 0;
    let mediaUpserted = 0;
    const exerciseIdBySlug = new Map<string, string>();

    for (const ex of catalog) {
      const primaryMid = ex.mediaIds[0];
      const primaryMedia = primaryMid ? mediaById.get(primaryMid) : undefined;
      const saved = await prisma.exercise.upsert({
        where: { assetId: ex.assetId },
        create: {
          assetId: ex.assetId,
          canonicalSlug: ex.canonicalSlug,
          name: ex.name,
          aliasesJson: JSON.stringify(ex.aliases ?? []),
          section: ex.section,
          muscleSection: ex.muscleSection,
          primaryMuscles: ex.primaryMuscles,
          secondaryMusclesJson: JSON.stringify(ex.secondaryMuscles ?? []),
          stabilizingMusclesJson: JSON.stringify(ex.stabilizingMuscles ?? []),
          analysis: ex.analysis,
          mediaType: 'Video',
          durationSeconds: ex.durationSeconds ?? primaryMedia?.durationSeconds ?? null,
          videoPath: primaryMedia ? `/api/v1/exercises/media/${primaryMedia.mediaId}/stream` : null,
          thumbnailUrl: primaryMedia ? `/api/v1/exercises/media/${primaryMedia.mediaId}/thumbnail` : null,
          equipment: ex.equipment,
          difficulty: ex.difficulty,
          category: ex.category,
          movementPattern: ex.movementPattern,
          instructionsJson: JSON.stringify(ex.instructions ?? []),
          commonMistakesJson: JSON.stringify(ex.commonMistakes ?? []),
          correctiveCuesJson: JSON.stringify(ex.correctiveCues ?? []),
          isWarmup: ex.isWarmup,
          isCooldown: ex.isCooldown,
        },
        update: {
          canonicalSlug: ex.canonicalSlug,
          name: ex.name,
          aliasesJson: JSON.stringify(ex.aliases ?? []),
          section: ex.section,
          muscleSection: ex.muscleSection,
          primaryMuscles: ex.primaryMuscles,
          secondaryMusclesJson: JSON.stringify(ex.secondaryMuscles ?? []),
          stabilizingMusclesJson: JSON.stringify(ex.stabilizingMuscles ?? []),
          analysis: ex.analysis,
          mediaType: 'Video',
          durationSeconds: ex.durationSeconds ?? primaryMedia?.durationSeconds ?? null,
          videoPath: primaryMedia ? `/api/v1/exercises/media/${primaryMedia.mediaId}/stream` : null,
          thumbnailUrl: primaryMedia ? `/api/v1/exercises/media/${primaryMedia.mediaId}/thumbnail` : null,
          equipment: ex.equipment,
          difficulty: ex.difficulty,
          category: ex.category,
          movementPattern: ex.movementPattern,
          instructionsJson: JSON.stringify(ex.instructions ?? []),
          commonMistakesJson: JSON.stringify(ex.commonMistakes ?? []),
          correctiveCuesJson: JSON.stringify(ex.correctiveCues ?? []),
          isWarmup: ex.isWarmup,
          isCooldown: ex.isCooldown,
        },
      });
      exerciseIdBySlug.set(ex.canonicalSlug, saved.id);
      exUpserted++;
    }

    for (const m of mediaList) {
      const exerciseId = exerciseIdBySlug.get(m.exerciseSlug);
      if (!exerciseId) continue;
      await prisma.exerciseMediaAsset.upsert({
        where: { mediaId: m.mediaId },
        create: {
          mediaId: m.mediaId,
          exerciseId,
          originalFilename: m.originalFilename,
          sourceArchive: m.sourceArchive || null,
          sha256: m.sha256,
          mediaType: m.mediaType,
          variation: m.variation,
          cameraAngle: m.cameraAngle,
          durationSeconds: m.durationSeconds ?? null,
          width: m.width ?? null,
          height: m.height ?? null,
          fps: m.fps || null,
          codec: m.codec || null,
          mimeType: m.mimeType || 'video/mp4',
          bytes: Math.min(Math.max(m.bytes || 0, 0), 2_000_000_000),
          thumbnailKey: m.thumbnailKey || null,
          playbackKey: m.playbackKey,
          storageProvider: m.storageProvider || 'LOCAL_LIBRARY',
          source: m.source || null,
          license: m.license || 'LOCAL_ARCHIVE_RESTRICTED',
          classificationConfidence: m.classificationConfidence ?? 0.85,
          reviewStatus: m.reviewStatus || 'APPROVED',
          playbackStatus: m.playbackStatus || 'VERIFIED',
          isPrimary: Boolean(m.isPrimary),
          sortOrder: m.sortOrder ?? 0,
        },
        update: {
          exerciseId,
          originalFilename: m.originalFilename,
          sha256: m.sha256,
          variation: m.variation,
          cameraAngle: m.cameraAngle,
          durationSeconds: m.durationSeconds ?? null,
          width: m.width ?? null,
          height: m.height ?? null,
          codec: m.codec || null,
          bytes: Math.min(Math.max(m.bytes || 0, 0), 2_000_000_000),
          thumbnailKey: m.thumbnailKey || null,
          playbackKey: m.playbackKey,
          classificationConfidence: m.classificationConfidence ?? 0.85,
          reviewStatus: m.reviewStatus || 'APPROVED',
          playbackStatus: m.playbackStatus || 'VERIFIED',
          isPrimary: Boolean(m.isPrimary),
          sortOrder: m.sortOrder ?? 0,
        },
      });
      mediaUpserted++;
    }
    console.log(`[INGEST DONE] Upserted ${exUpserted} exercises and ${mediaUpserted} media assets.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
