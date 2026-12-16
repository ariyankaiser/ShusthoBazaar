import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { AuthenticatedRequest, Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';
import { parseAppointmentId, parseDigitalRxId, parseProductId } from '../utils/ids.js';
import {
  addDigitalPrescriptionToCart,
  getDigitalPrescriptionView,
  issueDigitalPrescription,
  listDigitalPrescriptions,
} from '../services/digitalPrescriptions.js';

const issueSchema = z.object({
  diagnosis: z.string().trim().min(2).max(500),
  advice: z.string().trim().max(2000).optional(),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().regex(/^p\d+$/i).optional().nullable(),
        medicineName: z.string().trim().min(2).max(200),
        dosage: z.string().trim().min(1).max(100),
        frequency: z.string().trim().min(1).max(60),
        durationDays: z.coerce.number().int().min(1).max(365),
        instructions: z.string().trim().max(300).optional(),
        quantity: z.coerce.number().int().min(1).max(200).default(1),
        scheduleTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).optional(),
      }),
    )
    .min(1)
    .max(20),
});

@Roles('customer', 'doctor', 'seller', 'admin')
@Controller()
export class DigitalPrescriptionsController {
  @Post('appointments/:id/prescription')
  @Roles('doctor', 'admin')
  issue(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(issueSchema, body);
    return {
      prescription: issueDigitalPrescription(parseAppointmentId(id), req.auth!, {
        diagnosis: input.diagnosis,
        advice: input.advice,
        validUntil: input.validUntil,
        items: input.items.map((item) => ({
          ...item,
          productId: item.productId ? parseProductId(item.productId) : null,
        })),
      }),
    };
  }

  @Get('digital-prescriptions')
  @Roles('customer', 'doctor', 'admin')
  list(@Req() req: AuthenticatedRequest) {
    return { prescriptions: listDigitalPrescriptions(req.auth!) };
  }

  @Get('digital-prescriptions/:id')
  detail(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return { prescription: getDigitalPrescriptionView(parseDigitalRxId(id), req.auth!) };
  }

  @Post('digital-prescriptions/:id/order')
  @HttpCode(200)
  @Roles('customer')
  orderMedicines(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return addDigitalPrescriptionToCart(parseDigitalRxId(id), req.auth!.id);
  }
}
