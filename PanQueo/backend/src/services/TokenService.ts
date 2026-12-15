import crypto from 'crypto';

/**
 * Tokens opacos de un solo uso. Solo se guarda su hash SHA-256 en la base de datos,
 * de modo que una fuga de la tabla no permite reutilizarlos.
 */
export const hashToken = (token: unknown): string => crypto
  .createHash('sha256')
  .update(String(token || ''))
  .digest('hex');

export const generarToken = (bytes = 32): { token: string; hash: string } => {
  const token = crypto.randomBytes(bytes).toString('base64url');
  return { token, hash: hashToken(token) };
};

export const coincideHash = (token: string, hashEsperado: string): boolean => {
  if (!token || !hashEsperado) return false;
  const calculado = Buffer.from(hashToken(token), 'hex');
  const esperado = Buffer.from(String(hashEsperado), 'hex');
  if (calculado.length !== esperado.length) return false;
  return crypto.timingSafeEqual(calculado, esperado);
};

export default { generarToken, hashToken, coincideHash };
