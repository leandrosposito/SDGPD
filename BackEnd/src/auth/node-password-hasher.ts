import type { PasswordHasher } from './password-hasher.ts'
import { burnPasswordCheck, hashPassword, verifyPassword } from './passwords.ts'

export class NodePasswordHasher implements PasswordHasher {
  hash(password: string): Promise<string> {
    return hashPassword(password)
  }

  verify(phc: string, password: string): Promise<boolean> {
    return verifyPassword(phc, password)
  }

  async burnCheck(password: string): Promise<void> {
    await burnPasswordCheck(password)
  }
}
