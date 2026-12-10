import { Router } from 'express';
import { BloodRequestController } from '../controllers/bloodRequest.controller';
import { optionalAuthenticate } from '../middleware/auth';

const router = Router();

// Notification History & Read Operations (Static paths before /:id)
router.get('/notifications/:userId', BloodRequestController.getNotifications);
router.patch('/notifications/:id/read', BloodRequestController.markNotificationRead);
router.patch('/notifications/user/:userId/read-all', BloodRequestController.markAllRead);

// Blood Requests CRUD & Status Updates
router.get('/', BloodRequestController.list);
router.get('/:id', BloodRequestController.getById);
router.post('/', BloodRequestController.create);
router.patch('/:id/status', optionalAuthenticate, BloodRequestController.updateStatus);

export default router;
