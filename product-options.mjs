export const MAX_PRODUCT_PHOTOS = 6;
export const MAX_PHOTO_LENGTH = 280000;

export function variants(value) {
  return [...new Set(String(value ?? '').trim().slice(0,180).split(/[,،]/).map(option=>option.trim()).filter(Boolean))].slice(0,12);
}
