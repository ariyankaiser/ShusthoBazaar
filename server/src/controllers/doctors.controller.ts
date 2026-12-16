import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { AuthenticatedRequest, Public, Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';
import { parseDoctorId } from '../utils/ids.js';
import { AppError } from '../middleware/errors.js';
import {
  addDoctorAvailability,
  getDoctorByUserId,
  getPublicDoctorDetail,
  listDoctorSpecialties,
  listPublicDoctors,
  removeDoctorAvailability,
  updateDoctorProfile,
} from '../services/doctors.js';

const searchSchema = z.object({
  q: z.string().trim().max(120).optional(),
  specialty: z.string().trim().max(120).optional(),
  period: z.enum(['morning', 'afternoon', 'after_hours']).optional(),
  weekday: z.coerce.number().int().min(0).max(6).optional(),
  afterHours: z.enum(['true', 'false']).optional(),
});

const updateProfileSchema = z.object({
  specialty: z.string().trim().min(2).max(120).optional(),
  degree: z.string().trim().min(2).max(200).optional(),
  phone: z.string().trim().max(20).optional(),
  bio: z.string().trim().max(1000).optional(),
  consultationFee: z.coerce.number().min(0).max(50000).optional(),
  bmdcRegNo: z.string().trim().min(4).max(40).optional(),
});

const availabilitySchema = z.object({
  weekday: z.coerce.number().int().min(0).max(6),
  period: z.enum(['morning', 'afternoon', 'after_hours']),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
});

function parseSlotId(raw: string) {
  const match = /^slot-(\d+)$/i.exec(raw) || /^(\d+)$/.exec(raw);
  if (!match) throw new AppError(400, 'Invalid availability slot ID.');
  return Number(match[1]);
}

@Controller('doctors')
export class DoctorsController {
  @Public()
  @Get()
  list(@Query() query: unknown) {
    const input = parseInput(searchSchema, query);
    return {
      doctors: listPublicDoctors({
        q: input.q,
        specialty: input.specialty,
        period: input.period,
        weekday: input.weekday,
        afterHours: input.afterHours === 'true',
      }),
      specialties: listDoctorSpecialties(),
    };
  }

  @Roles('doctor')
  @Get('me')
  me(@Req() req: AuthenticatedRequest) {
    return { doctor: getDoctorByUserId(req.auth!.id) };
  }

  @Roles('doctor')
  @Patch('me')
  updateMe(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseInput(updateProfileSchema, body);
    return { doctor: updateDoctorProfile(req.auth!.id, input) };
  }

  @Roles('doctor')
  @Post('me/availability')
  addSlot(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseInput(availabilitySchema, body);
    return { doctor: addDoctorAvailability(req.auth!.id, input) };
  }

  @Roles('doctor')
  @Delete('me/availability/:slotId')
  deleteSlot(@Req() req: AuthenticatedRequest, @Param('slotId') slotId: string) {
    return { doctor: removeDoctorAvailability(req.auth!.id, parseSlotId(slotId)) };
  }

  @Public()
  @Get(':id')
  detail(@Param('id') id: string) {
    return getPublicDoctorDetail(parseDoctorId(id));
  }
}
