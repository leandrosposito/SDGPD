export interface PasswordHasher {
  hash(password: string): Promise<string>
  verify(phc: string, password: string): Promise<boolean>
  burnCheck(password: string): Promise<void>
}

export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER')
