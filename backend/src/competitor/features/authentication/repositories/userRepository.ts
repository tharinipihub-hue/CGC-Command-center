import { UserModel, UserRole } from '../models/User';

export class UserRepository {
  findForAuthentication(email: string) {
    return UserModel.findOne({ email: email.toLowerCase(), active: true }).select('+passwordHash +passwordSalt').exec();
  }

  findForPasswordChange(id: string) {
    return UserModel.findOne({ _id: id, active: true }).select('+passwordHash +passwordSalt').exec();
  }

  findByEmail(email: string) {
    return UserModel.findOne({ email: email.toLowerCase() }).exec();
  }

  findById(id: string) {
    return UserModel.findById(id).exec();
  }

  create(input: Record<string, unknown>) {
    return UserModel.create(input);
  }

  listSafe() {
    return UserModel.find().select({ email: 1, displayName: 1, role: 1, active: 1, createdAt: 1 }).sort({ createdAt: 1 }).exec();
  }

  countActiveSuperAdmins() {
    return UserModel.countDocuments({ role: 'super_admin', active: true }).exec();
  }

  findActiveSession(id: string, sessionVersion: number) {
    return UserModel.findOne({ _id: id, active: true, sessionVersion }).exec();
  }

  revokeSessions(id: string) {
    return UserModel.updateOne({ _id: id }, { $inc: { sessionVersion: 1 } }).exec();
  }

  ensureSessionVersions() {
    return UserModel.updateMany({ sessionVersion: { $exists: false } }, { $set: { sessionVersion: 0 } }).exec();
  }

  migrateLegacyRoles() {
    return Promise.all([
      UserModel.updateMany({ role: 'analyst' }, { $set: { role: 'user' } }),
      UserModel.updateMany({ role: 'viewer' }, { $set: { role: 'developer' } }),
    ]);
  }

  setRole(user: { role: UserRole; save: () => Promise<unknown> }, role: UserRole) {
    user.role = role;
    return user.save();
  }
}

export const userRepository = new UserRepository();
