import { Router } from 'express';
import { PublicUserController } from '../controllers/publicUser.controller';

const router = Router();

router.post('/register', PublicUserController.register);
router.get('/profile/:id', PublicUserController.getProfile);
router.patch('/profile/:id', PublicUserController.updateProfile);

export default router;
