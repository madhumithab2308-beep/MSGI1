import { PortalIdentity } from '../types/auth';

export interface IUserRepository {
  getIdentity(uid: string): Promise<PortalIdentity | null>;
}
