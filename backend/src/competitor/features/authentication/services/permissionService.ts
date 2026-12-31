import { UserRole } from '../models/User';
import { Permission, ROLE_PERMISSIONS } from '../../../shared/types/generatedPermissions';

export { Permission, ROLE_PERMISSIONS };

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function isPlatformAdministrator(role: UserRole): boolean {
  return role === 'super_admin';
}

export function analysisDataScope(role: UserRole): 'all' | 'own' {
  return isPlatformAdministrator(role) ? 'all' : 'own';
}

export const LEGACY_SHARED_ANALYSIS_OWNER = '000000000000000000000001';

export function analysisOwnerScope(
  role: UserRole,
  userId: string,
  authSource?: 'competitor' | 'command_centre',
): string | string[] | undefined {
  if (analysisDataScope(role) === 'all') return undefined;
  return authSource === 'command_centre' ? [userId, LEGACY_SHARED_ANALYSIS_OWNER] : userId;
}

export function canCreateAnalysis(role: UserRole): boolean {
  return hasPermission(role, 'analysis:create');
}

export function canCreateAccount(actorRole: UserRole, targetRole: UserRole): boolean {
  if (!hasPermission(actorRole, 'account:create')) return false;
  return hasPermission(actorRole, 'account:list') || targetRole === 'user';
}

export function canRemoveAccounts(role: UserRole): boolean {
  return hasPermission(role, 'account:deactivate');
}

export function migrateLegacyRole(role: string): UserRole | null {
  if (role === 'analyst') return 'user';
  if (role === 'viewer') return 'developer';
  if (role === 'admin' || role === 'super_admin' || role === 'user' || role === 'developer') return role;
  return null;
}
