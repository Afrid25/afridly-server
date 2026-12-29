import { SignJWT, jwtVerify } from 'jose'

const ISSUER = 'afridly'

// purpose: 'confirm' or 'unsubscribe'. Without expiresIn the token never expires.
export async function createToken(purpose, id, secret, expiresIn) {
  const jwt = new SignJWT()
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setAudience(purpose)
    .setSubject(id)
    .setIssuedAt()

  if (expiresIn) jwt.setExpirationTime(expiresIn)

  return jwt.sign(new TextEncoder().encode(secret))
}

// Returns the id inside the token, or null when the token is not good for this purpose.
export async function readToken(token, purpose, secret) {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: purpose,
    })
    return payload.sub ?? null
  } catch {
    return null
  }
}
