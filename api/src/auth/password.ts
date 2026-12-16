import argon2 from 'argon2'

export const MIN_PASSWORD = 8

export const hashPassword = (plain: string) => argon2.hash(plain, { type: argon2.argon2id })

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain)
  } catch {
    return false
  }
}

/** A dummy hash so unknown emails cost the same time as wrong passwords. */
let dummy: Promise<string> | undefined
export const dummyHash = () => (dummy ??= hashPassword('dummy-password-for-timing'))
