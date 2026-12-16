import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { parseInput } from '../common/validation.js';
import { Public } from '../security/auth.guards.js';
import { getPharmacyDetail, listNearbyPharmacies } from '../services/pharmacies.js';
import { parseSellerId } from '../utils/ids.js';

const nearbyQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce.number().min(0.5).max(50).optional().default(3),
    q: z.string().trim().max(120).optional().default(''),
  })
  .refine((data) => (data.lat === undefined) === (data.lng === undefined), {
    message: 'Provide both lat and lng coordinates together.',
  });

const detailQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  })
  .refine((data) => (data.lat === undefined) === (data.lng === undefined), {
    message: 'Provide both lat and lng coordinates together.',
  });

@Public()
@Controller('pharmacies')
export class PharmaciesController {
  @Get('nearby')
  nearby(@Query() query: unknown) {
    const input = parseInput(nearbyQuerySchema, query);
    return listNearbyPharmacies(input);
  }

  @Get(':id')
  detail(@Param('id') rawId: string, @Query() query: unknown) {
    const coords = parseInput(detailQuerySchema, query);
    return getPharmacyDetail(parseSellerId(rawId), coords);
  }
}
