# Security

## Risks and answers

| Risk | Answer |
|---|---|
| Someone calls the Railway address directly | Secret key on every `/api` route except health |
| Spam bots | Hidden trap field, rate limits. Add Cloudflare Turnstile only if spam really arrives |
| Using our form to email strangers | No auto-reply; confirm email at most once per 10 minutes per address |
| Finding out who is subscribed | Same answer for every subscribe request |
| Forged confirm or unsubscribe links | Signed tokens |
| Email scanners opening links | Opening a link changes nothing; the visitor must press a button |
| Harmful text in a message | Contact email is plain text; remove line breaks from subject and names |
| Database injection | Zod first, strict Mongoose |
| Secrets leaking | `.env` ignored by git, secrets only in Vercel and Railway |
| Personal data in logs | Log IDs, codes and times. Never names, emails, messages, tokens or keys |

## Secret key check

Hash both values with SHA-256 and compare with `timingSafeEqual`. Hashing makes the lengths equal, which that function needs.

## Rate limits, per IP per hour

| Route | Limit |
|---|---|
| `contact` | 10 |
| `newsletter/subscribe` | 10 |
| `newsletter/confirm`, `newsletter/unsubscribe` | 30 |

Not lower, because many mobile users in Bangladesh can share one IP address. Use `x-client-ip` only after the key check, and pass it through `ipKeyGenerator` from `express-rate-limit`, so one IPv6 user cannot change address to avoid the limit. If the header is missing or not an IP, use one shared `unknown` key.

## Tokens

Links carry a signed JWT made with `jose`. No token is stored. The purpose is saved as the audience, so a confirm token cannot be used to unsubscribe. File: `src/utils/tokens.js`.

```js
import { SignJWT, jwtVerify } from 'jose'

const ISSUER = 'afridly'

// purpose: 'confirm' or 'unsubscribe'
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
```

Use: `createToken("confirm", id, env.TOKEN_SECRET, "48h")` and `createToken("unsubscribe", id, env.TOKEN_SECRET)`.

Tested: valid token accepted; wrong purpose, changed signature, wrong secret, expired token and random text rejected.

- `confirm` lasts 48 hours. `unsubscribe` never expires.
- Changing `TOKEN_SECRET` breaks every unsubscribe link already sent. Change it only if it leaked.
- The visible ID in the token is not secret. The signature is what protects it.

## Before launch

- [ ] `npm audit` read, serious problems fixed
- [ ] No secret in git history
- [ ] Atlas user can reach only this database, and has a long password
- [ ] Atlas network access is as narrow as Railway allows
- [ ] Errors in production show no technical details
- [ ] `/api/contact` without the key answers 401 on the real address
- [ ] A backup of the database has been made and restored once
