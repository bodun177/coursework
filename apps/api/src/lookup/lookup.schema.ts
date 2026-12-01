import { z } from 'zod';

const MIN_YEAR = 1950;
const MAX_POWER_KW = 1500;

const text = (max: number) => z.string().trim().min(1).max(max);

/** Request body of POST /api/lookup. Limits keep prompts small and cheap. */
export const lookupRequestSchema = z.object({
  vehicle: z.object({
    make: text(50),
    model: text(80),
    year: z
      .number()
      .int()
      .min(MIN_YEAR)
      .max(new Date().getFullYear() + 1)
      .optional(),
    engine: text(60).optional(),
    fuel: text(30).optional(),
    powerKw: z.number().positive().max(MAX_POWER_KW).optional(),
  }),
  part: z.string().trim().min(2).max(120),
  vehicleId: z.number().int().positive().optional(),
});

/** Request body of POST /api/lookup/catalog: the database step alone, so a vehicle is required. */
export const catalogLookupRequestSchema = z.object({
  vehicleId: z.number().int().positive(),
  part: z.string().trim().min(2).max(120),
});
