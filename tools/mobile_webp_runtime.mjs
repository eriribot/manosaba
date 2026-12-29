import {realpath} from 'node:fs/promises';

const legacyImage = /\.(?:png|jpe?g)$/i;

export async function resolveMobileAsset(file) {
  try {
    return await realpath(file);
  } catch (error) {
    const missing = error.code === 'ENOENT' || error.code === 'ENOTDIR';
    if (!missing || !legacyImage.test(file)) throw error;
    return realpath(file + '.webp');
  }
}
