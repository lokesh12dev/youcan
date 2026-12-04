import { BadGatewayException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { UploadApiResponse, v2 as cloudinary } from 'cloudinary';
import { MediaAsset } from '@prisma/client';

export const CATALOG_CATEGORIES = [
  'brand', 'onboarding', 'athletes', 'avatars', 'exercises', 'anatomy', 'workouts',
  'programs', 'nutrition', 'recipes', 'ingredients', 'icons', 'articles', 'trainer', 'owner',
] as const;

type CatalogApproval = {
  sha256: string;
  category: string;
  source: string;
  usageAuthorization: string;
  intendedScreen: string;
};

@Injectable()
export class CloudinaryMediaProvider {
  approval(hash: string, category: string): CatalogApproval | null {
    try {
      const manifest: unknown = JSON.parse(process.env.FORGE_MEDIA_CATALOG_APPROVALS || '[]');
      if (!Array.isArray(manifest) || manifest.length > 25) return null;
      const matches = manifest.filter((item): item is CatalogApproval =>
        item && item.sha256 === hash && item.category === category &&
        ['source', 'usageAuthorization', 'intendedScreen'].every((field) =>
          typeof item[field] === 'string' && item[field].trim().length > 0 && item[field].length <= 300));
      return matches.length === 1 ? matches[0] : null;
    } catch {
      return null;
    }
  }

  async publish(asset: MediaAsset, buffer: Buffer) {
    const cloud = process.env.CLOUDINARY_CLOUD_NAME;
    const key = process.env.CLOUDINARY_API_KEY;
    const secret = process.env.CLOUDINARY_API_SECRET;
    if (process.env.FORGE_MEDIA_ENABLE_CLOUDINARY !== 'true' ||
        !cloud || !/^[a-z0-9_-]+$/.test(cloud) || !key || !secret) {
      throw new ServiceUnavailableException('Cloud media publishing is disabled or unconfigured.');
    }
    if (asset.purpose !== 'CATALOG' || asset.status !== 'READY' ||
        !this.approval(asset.sha256, asset.category) ||
        (asset.resourceType !== 'video' && asset.resourceType !== 'image')) {
      throw new ServiceUnavailableException('This asset cannot be published by the configured pilot.');
    }
    const publicId = `forge/${asset.category}/${asset.sha256}`;
    const resourceType = asset.resourceType;
    try {
      const uploaded = await new Promise<UploadApiResponse>((accept, reject) => {
        const stream = cloudinary.uploader.upload_stream({
          cloud_name: cloud,
          api_key: key,
          api_secret: secret,
          public_id: publicId,
          resource_type: resourceType,
          type: 'upload',
          use_filename: false,
          overwrite: false,
          allowed_formats: [asset.format!],
          timeout: 8000,
        }, (error, result) => error || !result ? reject(error) : accept(result));
        stream.once('error', reject);
        stream.end(buffer);
      });
      const signature = cloudinary.utils.api_sign_request({
        public_id: uploaded.public_id,
        version: uploaded.version,
      }, secret);
      if (uploaded.public_id !== publicId || uploaded.type !== 'upload' ||
          uploaded.resource_type !== resourceType || uploaded.format !== asset.format ||
          uploaded.bytes !== asset.bytes || uploaded.signature !== signature ||
          !uploaded.asset_id || !Number.isSafeInteger(uploaded.version)) {
        throw new Error('Provider confirmation mismatch.');
      }
      return {
        provider: 'CLOUDINARY',
        providerAssetId: uploaded.asset_id,
        publicId,
        providerVersion: String(uploaded.version),
        providerCloud: cloud,
        deliveryType: 'PUBLIC_CDN',
      };
    } catch {
      throw new BadGatewayException('Cloud media publishing failed. The local original is still available.');
    }
  }

  urls(asset: MediaAsset) {
    if (asset.provider !== 'CLOUDINARY' || !asset.providerCloud || !asset.publicId ||
      !asset.providerVersion || !asset.format) return null;
    const root = `https://res.cloudinary.com/${asset.providerCloud}`;
    const versioned = `v${asset.providerVersion}/${asset.publicId}.${asset.format}`;
    if (process.env.FORGE_MEDIA_ENABLE_CDN_VARIANTS !== 'true') {
      return { original: `${root}/${asset.resourceType}/upload/${versioned}` };
    }
    if (asset.resourceType === 'video') {
      return {
        original: `${root}/video/upload/${versioned}`,
        thumbnail: `${root}/video/upload/so_0,w_320,c_limit/v${asset.providerVersion}/${asset.publicId}.jpg`,
      };
    }
    const widths = asset.category === 'avatars' ? [96, 256] : [320, 640, 960];
    return {
      original: `${root}/image/upload/${versioned}`,
      sizes: widths.map((width) => ({
        width, url: `${root}/image/upload/c_limit,w_${width},f_auto,q_auto/${versioned}`,
      })),
    };
  }
}
