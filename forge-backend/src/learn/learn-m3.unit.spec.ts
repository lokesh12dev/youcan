import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { CloudinaryMediaProvider } from '../media/cloudinary-media.provider';
import { NutritionAiService } from './nutrition-ai.service';

describe('M3 Contracts — Nutrition AI Fail-Closed, Barcode Validation & Media Provider Safety', () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalCloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const originalUploadsFlag = process.env.FORGE_MEDIA_ENABLE_CLOUDINARY;

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGeminiKey;
    if (originalCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
    else process.env.CLOUDINARY_CLOUD_NAME = originalCloudName;
    if (originalUploadsFlag === undefined) delete process.env.FORGE_MEDIA_ENABLE_CLOUDINARY;
    else process.env.FORGE_MEDIA_ENABLE_CLOUDINARY = originalUploadsFlag;
  });

  it('rejects malformed barcodes before calling external services', async () => {
    const svc = new NutritionAiService({} as never);
    await expect(svc.lookupBarcode('not-a-barcode')).rejects.toThrow(BadRequestException);
    await expect(svc.lookupBarcode('123')).rejects.toThrow(BadRequestException);
  });

  it('keeps barcode nutrients on one serving basis and preserves explicit zeroes', async () => {
    const service = new NutritionAiService({} as never);
    const product = {
      product_name: 'Test label',
      serving_size: '30 g',
      nutriments: { 'energy-kcal_serving': 80, fat_serving: 0, 'energy-kcal_100g': 266, fat_100g: 1 },
    };
    const reply = () => Response.json({ status: 1, product });
    const provider = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply());
    expect(await service.lookupBarcode('12345678')).toMatchObject({
      servingDescription: '100 g', calories: 266, fatsGrams: 1, proteinGrams: undefined,
    });

    Object.assign(product.nutriments, { proteins_serving: 1, carbohydrates_serving: 18 });
    provider.mockResolvedValueOnce(reply());
    expect(await service.lookupBarcode('12345678')).toMatchObject({
      servingDescription: '30 g', calories: 80, fatsGrams: 0, proteinGrams: 1,
    });
  });

  it('keeps unreadable values null in scans and rejects unidentifiable estimates', async () => {
    process.env.GEMINI_API_KEY = 'test-provider-key';
    const service = new NutritionAiService({} as never);
    const reply = (text: string) => Response.json({
      candidates: [{ content: { parts: [{ text }] } }],
    });
    const provider = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(reply(JSON.stringify({
        itemName: 'Test label', servingDescription: '50 g', calories: 190,
        proteinGrams: null, carbsGrams: 'unreadable', fatsGrams: 0,
      })))
      .mockResolvedValueOnce(reply('null'));

    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l6sAAAAASUVORK5CYII=';
    await expect(service.scanNutritionImage({
      userId: 'test-user', mode: 'LABEL', mimeType: 'image/jpeg', imageBase64: png,
    })).rejects.toThrow(BadRequestException);
    expect(provider).not.toHaveBeenCalled();
    expect(await service.scanNutritionImage({
      userId: 'test-user', mode: 'LABEL', mimeType: 'image/png', imageBase64: png,
    })).toMatchObject({
      calories: 190, proteinGrams: null, carbsGrams: null, fatsGrams: 0,
      confidence: null, requiresUserConfirmation: true,
    });
    expect(provider.mock.calls[0][1]?.body).toContain('"inlineData"');
    await expect(service.estimateTextMeal({
      userId: 'test-user', description: 'Unidentifiable input',
    })).rejects.toThrow(BadRequestException);
  });

  it('fails closed on Vision scan and Nutrition Assistant when GEMINI_API_KEY is unset', async () => {
    delete process.env.GEMINI_API_KEY;
    const svc = new NutritionAiService({} as never);
    expect(svc.getAiStatus().configured).toBe(false);
    expect(svc.getAiStatus().mode).toBe('UNCONFIGURED_FAIL_CLOSED');

    await expect(
      svc.scanNutritionImage({
        mode: 'LABEL',
        mimeType: 'image/jpeg',
        imageBase64: 'A'.repeat(64),
      }),
    ).rejects.toThrow(ServiceUnavailableException);

    await expect(
      svc.askNutritionAssistant('user-1', 'How much protein should I eat after training?'),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('fails closed on Cloudinary publish when FORGE_MEDIA_ENABLE_CLOUDINARY is unset or false and builds signed asset URLs', async () => {
    process.env.CLOUDINARY_CLOUD_NAME = 'forge-dev-cloud';
    process.env.FORGE_MEDIA_ENABLE_CLOUDINARY = 'false';

    const provider = new CloudinaryMediaProvider();
    await expect(
      provider.publish(
        {
          id: 'asset-1',
          purpose: 'CATALOG',
          category: 'exercises',
          status: 'READY',
          sha256: 'a'.repeat(64),
          bytes: 1024,
          resourceType: 'video',
          format: 'mp4',
        } as never,
        Buffer.from('test'),
      ),
    ).rejects.toThrow(ServiceUnavailableException);

    const urls = provider.urls({
      provider: 'CLOUDINARY',
      providerCloud: 'forge-dev-cloud',
      publicId: 'forge/exercises/' + 'a'.repeat(64),
      providerVersion: '1700000000',
      format: 'mp4',
      resourceType: 'video',
    } as never);
    expect(urls?.original).toContain('https://res.cloudinary.com/forge-dev-cloud/video/upload/');
  });

  it('ships at least 100 unique editorial articles with structured sections in LEARN_CATALOG_ARTICLES', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { LEARN_CATALOG_ARTICLES } = require('../../prisma/learn-catalog');
    expect(Array.isArray(LEARN_CATALOG_ARTICLES)).toBe(true);
    expect(LEARN_CATALOG_ARTICLES.length).toBeGreaterThanOrEqual(100);
    const uniqueTitles = new Set(LEARN_CATALOG_ARTICLES.map((a: { title: string }) => a.title.trim()));
    expect(uniqueTitles.size).toBe(LEARN_CATALOG_ARTICLES.length);
    for (const article of LEARN_CATALOG_ARTICLES) {
      expect(article.summary.length).toBeGreaterThan(20);
      expect(article.body).toContain('## Overview');
      expect(article.body).toContain('## Key Takeaways');
    }
  });
});
