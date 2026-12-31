// Generated from contracts/rolePermissions.json. Do not edit by hand.
import type { components } from './generatedApi';

export type UserRole = components['schemas']['UserRole'];
export type Permission = 'analysis:create' | 'analysis:read' | 'dashboard:view' | 'reports:read' | 'system:health:read' | 'session:read' | 'session:logout' | 'session:password:change' | 'account:create' | 'account:list' | 'account:update' | 'account:password:reset' | 'account:deactivate' | 'queue:monitor' | 'queue:retry';

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  super_admin: ["analysis:create","analysis:read","dashboard:view","reports:read","system:health:read","session:read","session:logout","session:password:change","account:create","account:list","account:update","account:password:reset","account:deactivate","queue:monitor","queue:retry"],
  admin: ["analysis:create","analysis:read","dashboard:view","reports:read","system:health:read","session:read","session:logout","session:password:change","account:create"],
  user: ["analysis:create","analysis:read","dashboard:view","reports:read","system:health:read","session:read","session:logout","session:password:change"],
  developer: ["analysis:read","dashboard:view","reports:read","system:health:read","session:read","session:logout","session:password:change"],
};
