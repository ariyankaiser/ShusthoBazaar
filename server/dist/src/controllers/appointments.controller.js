var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';
import { parseAppointmentId, parseDoctorId } from '../utils/ids.js';
import { AppError } from '../middleware/errors.js';
import { bookAppointment, getAppointmentDetail, listAppointments, listConsultationMessages, postConsultationMessage, updateAppointmentStatus, updateConsultationDetails, } from '../services/appointments.js';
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
function parseSlotId(raw) {
    const match = /^slot-(\d+)$/i.exec(raw) || /^(\d+)$/.exec(raw);
    if (!match)
        throw new AppError(400, 'Invalid availability slot ID.');
    return Number(match[1]);
}
let AppointmentsController = class AppointmentsController {
    book(req, body) {
        const input = parseInput(bookSchema, body);
        return {
            appointment: bookAppointment(req.auth.id, {
                doctorId: parseDoctorId(input.doctorId),
                availabilityId: parseSlotId(input.availabilityId),
                slotDate: input.slotDate,
                chiefComplaint: input.chiefComplaint,
            }),
        };
    }
    list(req) {
        return { appointments: listAppointments(req.auth) };
    }
    detail(req, id) {
        return { appointment: getAppointmentDetail(parseAppointmentId(id), req.auth) };
    }
    updateStatus(req, id, body) {
        const input = parseInput(statusSchema, body);
        return { appointment: updateAppointmentStatus(parseAppointmentId(id), input.status, req.auth) };
    }
    updateConsult(req, id, body) {
        const input = parseInput(consultUpdateSchema, body);
        return { appointment: updateConsultationDetails(parseAppointmentId(id), input, req.auth) };
    }
    messages(req, id) {
        return { messages: listConsultationMessages(parseAppointmentId(id), req.auth) };
    }
    sendMessage(req, id, body) {
        const input = parseInput(messageSchema, body);
        return { messages: postConsultationMessage(parseAppointmentId(id), input.body, req.auth) };
    }
};
__decorate([
    Post(),
    Roles('customer'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], AppointmentsController.prototype, "book", null);
__decorate([
    Get(),
    __param(0, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AppointmentsController.prototype, "list", null);
__decorate([
    Get(':id'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], AppointmentsController.prototype, "detail", null);
__decorate([
    Patch(':id/status'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], AppointmentsController.prototype, "updateStatus", null);
__decorate([
    Patch(':id/consultation'),
    Roles('doctor', 'admin'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], AppointmentsController.prototype, "updateConsult", null);
__decorate([
    Get(':id/messages'),
    Roles('customer', 'doctor'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], AppointmentsController.prototype, "messages", null);
__decorate([
    Post(':id/messages'),
    Roles('customer', 'doctor'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], AppointmentsController.prototype, "sendMessage", null);
AppointmentsController = __decorate([
    Roles('customer', 'doctor', 'admin'),
    Controller('appointments')
], AppointmentsController);
export { AppointmentsController };
