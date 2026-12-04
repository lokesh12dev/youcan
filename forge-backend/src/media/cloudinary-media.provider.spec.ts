import { MediaAsset } from '@prisma/client';
import { UploadApiResponse, v2 as cloudinary } from 'cloudinary';
import { createHash } from 'node:crypto';
import { Transform } from 'node:stream';
import { CloudinaryMediaProvider } from './cloudinary-media.provider';

const original = Buffer.from('Synthetic catalog bytes for provider response verification.');
const asset = {
  purpose: 'CATALOG', status: 'READY', category: 'brand', format: 'png', resourceType: 'image',
  sha256: createHash('sha256').update(original).digest('hex'), bytes: original.length,
} as MediaAsset;
const publicId = `forge/brand/${asset.sha256}`;
const secret = 'fixture-cloudinary-signing-key';
const version = 1720000000;

describe('Cloudinary catalog publisher', () => {
  const previousEnv = { ...process.env };
  const provider = new CloudinaryMediaProvider();

  beforeEach(() => {
    Object.assign(process.env, {
      FORGE_MEDIA_ENABLE_CLOUDINARY: 'true',
      FORGE_MEDIA_ENABLE_CDN_VARIANTS: 'false',
      CLOUDINARY_CLOUD_NAME: 'forge-fixture',
      CLOUDINARY_API_KEY: 'fixture-key',
      CLOUDINARY_API_SECRET: secret,
      FORGE_MEDIA_CATALOG_APPROVALS: JSON.stringify([{
        sha256: asset.sha256, category: asset.category, source: 'QA fixture',
        usageAuthorization: 'QA fixture only', intendedScreen: 'Fixture',
      }]),
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...previousEnv };
  });

  function signedUpload(overrides: Partial<UploadApiResponse> = {}) {
    return jest.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation((
      _options: unknown,
      callback?: (error?: undefined, result?: UploadApiResponse) => void,
    ) => {
      const metadata = {
        public_id: publicId, version, resource_type: 'image', type: 'upload', format: 'png',
        asset_id: 'fixture-asset', bytes: original.length,
        signature: cloudinary.utils.api_sign_request({ public_id: publicId, version }, secret),
        ...overrides,
      } as UploadApiResponse;
      return new Transform({
        transform(chunk, _encoding, done) {
          expect(chunk).toEqual(original);
          done();
        },
        final(done) {
          callback?.(undefined, metadata);
          done();
        },
      });
    });
  }

  it('accepts a signed response for an explicitly approved original without overwriting or requesting transformations', async () => {
    const upload = signedUpload();
    const published = await provider.publish(asset, original);
    expect(published).toMatchObject({
      provider: 'CLOUDINARY', publicId, providerAssetId: 'fixture-asset',
      providerVersion: String(version), deliveryType: 'PUBLIC_CDN',
    });
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({
      public_id: publicId, overwrite: false, allowed_formats: ['png'], type: 'upload',
    }), expect.any(Function));
    expect(upload.mock.calls[0][0]).not.toHaveProperty('transformation');
    expect(provider.urls({ ...asset, ...published })).toEqual({
      original: `https://res.cloudinary.com/forge-fixture/image/upload/v${version}/${publicId}.png`,
    });
  });

  it('rejects unsigned or mismatched provider responses and leaves the local delivery record available', async () => {
    const upload = signedUpload({ bytes: original.length + 1 });
    await expect(provider.publish(asset, original)).rejects.toMatchObject({ status: 502 });
    upload.mockRestore();
    signedUpload({ signature: 'wrong-signature' });
    await expect(provider.publish(asset, original)).rejects.toMatchObject({ status: 502 });
    expect(provider.urls({ ...asset, provider: 'LOCAL' })).toBeNull();
  });

  it('refuses private media, assets outside the manifest and disabled publishing before calling the provider', async () => {
    const upload = signedUpload();
    await expect(provider.publish({ ...asset, purpose: 'AVATAR' }, original)).rejects.toMatchObject({ status: 503 });
    await expect(provider.publish({ ...asset, category: 'exercises' }, original)).rejects.toMatchObject({ status: 503 });
    process.env.FORGE_MEDIA_ENABLE_CLOUDINARY = 'false';
    await expect(provider.publish(asset, original)).rejects.toMatchObject({ status: 503 });
    expect(upload).not.toHaveBeenCalled();
  });
});
