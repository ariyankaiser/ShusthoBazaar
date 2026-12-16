import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { AuthenticatedRequest, Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';
import { parseAppointmentId, parseDoctorId } from '../utils/ids.js';
import { AppError } from '../middleware/errors.js';
import {
  bookAppointment,
  getAppointmentDetail,
  listAppointments,
  listConsultationMessages,
  postConsultationMessage,
  updateAppointmentStatus,
  updateConsultationDetails,
} from '../services/appointments.js';

const bookSchema = z.object({
  doctorId: z.string().regex(/^d\d+$/i),
  availabilityId: z.string().regex(/^(slot-)?\d+$/i),
  slotDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  chiefComplaint: z.string().trim().max(500).optional(),
});

const statusSchema = z.object({
  status: z.enum(['in_progress', 'completed', 'cancelled']),
});

const consultUpdateSchema = z.object({
  medicalNotes: z.string().trim().max(4000).optional(),
  meetingLink: z
    .union([z.literal(''), z.string().trim().url().max(500)])
    .optional(),
});

const messageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

function parseSlotId(raw: string) {
  const match = /^slot-(\d+)$/i.exec(raw) || /^(\d+)$/.exec(raw);
  if (!match) throw new AppError(400, 'Invalid availability slot ID.');
  return Number(match[1]);
}

@Roles('customer', 'doctor', 'admin')
@Controller('appointments')
export class AppointmentsController {
  @Post()
  @Roles('customer')
  book(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseInput(bookSchema, body);
    return {
      appointment: bookAppointment(req.auth!.id, {
        doctorId: parseDoctorId(input.doctorId),
        availabilityId: parseSlotId(input.availabilityId),
        slotDate: input.slotDate,
        chiefComplaint: input.chiefComplaint,
      }),
    };
  }

  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return { appointments: listAppointments(req.auth!) };
  }

  @Get(':id')
  detail(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return { appointment: getAppointmentDetail(parseAppointmentId(id), req.auth!) };
  }

  @Patch(':id/status')
  updateStatus(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(statusSchema, body);
    return { appointment: updateAppointmentStatus(parseAppointmentId(id), input.status, req.auth!) };
  }

  @Patch(':id/consultation')
  @Roles('doctor', 'admin')
  updateConsult(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(consultUpdateSchema, body);
    return { appointment: updateConsultationDetails(parseAppointmentId(id), input, req.auth!) };
  }

  @Get(':id/messages')
  @Roles('customer', 'doctor')
  messages(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return { messages: listConsultationMessages(parseAppointmentId(id), req.auth!) };
  }

  @Post(':id/messages')
  @Roles('customer', 'doctor')
  sendMessage(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(messageSchema, body);
    return { messages: postConsultationMessage(parseAppointmentId(id), input.body, req.auth!) };
  }
}
