import { z } from 'zod';

const shortText = (max: number) => z.string().min(1).max(max);

export const INVENTORY_PHOTO_READ_SCHEMA = z.object({
  description: shortText(1000).optional(),
  category: shortText(128).optional(),
  detectedText: shortText(1000).optional(),
  attributes: z.record(z.string(), z.string().max(256)).optional(),
});

export type InventoryPhotoReadFields = z.infer<typeof INVENTORY_PHOTO_READ_SCHEMA>;
