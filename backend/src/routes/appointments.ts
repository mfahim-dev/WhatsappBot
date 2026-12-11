import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { appointmentService as defaultAppointmentService } from '../services/appointment.service.js';
import { AuthenticationError } from '../utils/errors.js';
import { ApiResponse } from '../types/index.js';

type AppointmentRouterService = Pick<
  typeof defaultAppointmentService,
  | 'getSettings'
  | 'updateSettings'
  | 'getAvailableSlots'
  | 'listAppointments'
  | 'getStats'
  | 'createAppointment'
  | 'updateAppointmentStatus'
  | 'rescheduleAppointment'
  | 'listReminders'
  | 'cancelReminder'
  | 'triggerReminderNow'
>;

export function createAppointmentsRouter(service: AppointmentRouterService = defaultAppointmentService) {
  const router = Router();
  router.use(authMiddleware);

  // GET /api/appointments/business/:businessId/settings
  router.get(
    '/business/:businessId/settings',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.getSettings(req.params.businessId, req.user.userId);
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  // PATCH /api/appointments/business/:businessId/settings
  router.patch(
    '/business/:businessId/settings',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.updateSettings(req.params.businessId, req.user.userId, req.body || {});
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  // GET /api/appointments/business/:businessId/slots
  router.get(
    '/business/:businessId/slots',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const date = typeof req.query.date === 'string' ? req.query.date : undefined;
      const days = req.query.days ? Number(req.query.days) : undefined;
      const includeBooked = req.query.includeBooked === 'true';
      const data = await service.getAvailableSlots(req.params.businessId, req.user.userId, {
        date,
        days: Number.isFinite(days) ? days : undefined,
        includeBooked,
      });
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  // GET /api/appointments/business/:businessId
  router.get(
    '/business/:businessId',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const upcomingOnly = req.query.upcomingOnly === 'true';
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const [appointments, stats] = await Promise.all([
        service.listAppointments(req.params.businessId, req.user.userId, {
          status,
          upcomingOnly,
          search,
        }),
        service.getStats(req.params.businessId, req.user.userId),
      ]);
      const response: ApiResponse = {
        success: true,
        data: { appointments, stats },
        timestamp: new Date().toISOString(),
      };
      res.status(200).json(response);
    })
  );

  // POST /api/appointments/business/:businessId
  router.post(
    '/business/:businessId',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.createAppointment(
        req.params.businessId,
        req.user.userId,
        req.body || {}
      );
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(201).json(response);
    })
  );

  // PATCH /api/appointments/business/:businessId/:appointmentId/status
  router.patch(
    '/business/:businessId/:appointmentId/status',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.updateAppointmentStatus(
        req.params.businessId,
        req.user.userId,
        req.params.appointmentId,
        req.body || {}
      );
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  // PATCH /api/appointments/business/:businessId/:appointmentId/reschedule
  router.patch(
    '/business/:businessId/:appointmentId/reschedule',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.rescheduleAppointment(
        req.params.businessId,
        req.user.userId,
        req.params.appointmentId,
        req.body || {}
      );
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  // GET /api/appointments/business/:businessId/reminders
  router.get(
    '/business/:businessId/reminders',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const data = await service.listReminders(req.params.businessId, req.user.userId, {
        status,
        limit: Number.isFinite(limit) ? limit : undefined,
      });
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  // POST /api/appointments/business/:businessId/reminders/:reminderId/cancel
  router.post(
    '/business/:businessId/reminders/:reminderId/cancel',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.cancelReminder(
        req.params.businessId,
        req.user.userId,
        req.params.reminderId
      );
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  // POST /api/appointments/business/:businessId/reminders/:reminderId/send-now
  router.post(
    '/business/:businessId/reminders/:reminderId/send-now',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.triggerReminderNow(
        req.params.businessId,
        req.user.userId,
        req.params.reminderId
      );
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  return router;
}

export default createAppointmentsRouter();
