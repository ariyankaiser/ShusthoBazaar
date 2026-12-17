
import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { Public } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';

const nearbyQuerySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(0.5).max(50).optional().default(5),
});

type PharmacyRow = {
  id: number;
  pharmacy_name: string;
  address_line: string;
  city: string;
  latitude: number;
  longitude: number;
};

function calculateDistanceKm(
  latitude1: number,
  longitude1: number,
  latitude2: number,
  longitude2: number,
): number {
  const earthRadiusKm = 6371;
  const toRadians = (degrees: number) => degrees * Math.PI / 180;

  const latDifference = toRadians(latitude2 - latitude1);
  const lonDifference = toRadians(longitude2 - longitude1);

  const a =
    Math.sin(latDifference / 2) ** 2 +
    Math.cos(toRadians(latitude1)) *
      Math.cos(toRadians(latitude2)) *
      Math.sin(lonDifference / 2) ** 2;

  const centralAngle = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return earthRadiusKm * centralAngle;
}

@Public()
@Controller('pharmacies')
export class PharmacyDiscoveryController {
  @Get('nearby')
  findNearby(@Query() query: unknown) {
    const { latitude, longitude, radiusKm } =
      parseInput(nearbyQuerySchema, query);

    const pharmacies = db.prepare(`
      SELECT
        id,
        pharmacy_name,
        address_line,
        city,
        latitude,
        longitude
      FROM sellers
      WHERE status = 'approved'
      ORDER BY pharmacy_name ASC
    `).all() as PharmacyRow[];

    const nearbyPharmacies = pharmacies
      .map((pharmacy) => {
        const distanceKm = calculateDistanceKm(
          latitude,
          longitude,
          Number(pharmacy.latitude),
          Number(pharmacy.longitude),
        );

        return {
          id: `s${String(pharmacy.id).padStart(3, '0')}`,
          name: pharmacy.pharmacy_name,
          address: pharmacy.address_line,
          city: pharmacy.city,
          latitude: Number(pharmacy.latitude),
          longitude: Number(pharmacy.longitude),
          distanceKm: Number(distanceKm.toFixed(2)),
          distanceMeters: Math.round(distanceKm * 1000),
        };
      })
      .filter((pharmacy) => pharmacy.distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    return {
      pharmacies: nearbyPharmacies,
      count: nearbyPharmacies.length,
      searchLocation: { latitude, longitude },
      radiusKm,
      distanceType: 'straight-line',
    };
  }
}
