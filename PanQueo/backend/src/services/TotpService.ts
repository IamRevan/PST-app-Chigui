import crypto from 'crypto';
import config from '../config/config';

/**
 * Implementación TOTP (RFC 6238) sin dependencias externas.
 * Secreto en base32, códigos de 6 dígitos, paso de 30 s y ventana ±1.
 */

const ALFABETO_BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PASO_SEGUNDOS = 30;
const DIGITOS = 6;
const PREFIJO_CIFRADO = 'enc:v1:';

const obtenerClaveCifrado = (): Buffer => {
  const material =
    process.env.AUTH_MFA_ENCRYPTION_KEY ||
    process.env.MFA_ENCRYPTION_KEY ||
    config.jwt.secret;
  return crypto.createHash('sha256').update(String(material)).digest();
};

export const cifrarSecreto = <T extends string | null | undefined>(plano: T): T => {
  if (!plano) return plano;
  const textoPlano = String(plano);
  if (textoPlano.startsWith(PREFIJO_CIFRADO)) return textoPlano as T;

  const clave = obtenerClaveCifrado();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', clave, iv);
  const cifrado = Buffer.concat([cipher.update(textoPlano, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIJO_CIFRADO}${iv.toString('hex')}:${tag.toString('hex')}:${cifrado.toString('hex')}` as T;
};

export const descifrarSecreto = <T extends string | null | undefined>(valor: T): T => {
  if (!valor) return valor;
  const textoValor = String(valor);
  if (!textoValor.startsWith(PREFIJO_CIFRADO)) return textoValor as T;

  const partes = textoValor.split(':');
  if (partes.length !== 5) {
    throw new Error('Formato de secreto MFA cifrado inválido');
  }
  const [, , ivHex, tagHex, cipherHex] = partes;
  const clave = obtenerClaveCifrado();
  const decipher = crypto.createDecipheriv('aes-256-gcm', clave, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const plano = Buffer.concat([decipher.update(Buffer.from(cipherHex, 'hex')), decipher.final()]);
  return plano.toString('utf8') as T;
};

export const base32Encode = (buffer: Buffer | Uint8Array): string => {
  let bits = 0;
  let valor = 0;
  let salida = '';

  for (const byte of buffer) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      salida += ALFABETO_BASE32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    salida += ALFABETO_BASE32[(valor << (5 - bits)) & 31];
  }
  return salida;
};

export const base32Decode = (texto: unknown): Buffer => {
  const limpio = String(texto || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let valor = 0;
  const bytes: number[] = [];

  for (const caracter of limpio) {
    const indice = ALFABETO_BASE32.indexOf(caracter);
    if (indice === -1) continue;
    valor = (valor << 5) | indice;
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
};

export const generarSecreto = (bytes = 20): string => base32Encode(crypto.randomBytes(bytes));

export const generarCodigo = (secreto: string, contador: number): string => {
  const clave = base32Decode(secreto);
  const buffer = Buffer.alloc(8);
  buffer.writeUInt32BE(Math.floor(contador / 0x100000000), 0);
  buffer.writeUInt32BE(contador >>> 0, 4);

  const hmac = crypto.createHmac('sha1', clave).update(buffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binario = ((hmac[offset] & 0x7f) << 24)
    | ((hmac[offset + 1] & 0xff) << 16)
    | ((hmac[offset + 2] & 0xff) << 8)
    | (hmac[offset + 3] & 0xff);

  return String(binario % (10 ** DIGITOS)).padStart(DIGITOS, '0');
};

const pasoActual = (fecha = Date.now()): number => Math.floor(fecha / 1000 / PASO_SEGUNDOS);

export const codigoActual = (secreto: string, fecha = Date.now()): string =>
  generarCodigo(secreto, pasoActual(fecha));

const compararSeguro = (a: string, b: string): boolean => {
  const bufferA = Buffer.from(String(a));
  const bufferB = Buffer.from(String(b));
  if (bufferA.length !== bufferB.length) return false;
  return crypto.timingSafeEqual(bufferA, bufferB);
};

export interface VerificarCodigoOpciones {
  ventana?: number;
  ultimoStep?: number | null;
  fecha?: number;
}

export interface VerificarCodigoResultado {
  ok: boolean;
  step?: number;
}

/**
 * Verifica un código TOTP. `ultimoStep` evita reutilizar un código ya usado.
 */
export const verificarCodigo = (
  secreto: string | null | undefined,
  codigo: unknown,
  {
    ventana = config.auth.mfaWindow,
    ultimoStep = null,
    fecha = Date.now(),
  }: VerificarCodigoOpciones = {}
): VerificarCodigoResultado => {
  if (!secreto || typeof codigo !== 'string') return { ok: false };
  const limpio = codigo.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(limpio)) return { ok: false };

  const paso = pasoActual(fecha);
  for (let delta = -ventana; delta <= ventana; delta += 1) {
    const candidato = paso + delta;
    if (ultimoStep != null && candidato <= ultimoStep) continue;
    if (compararSeguro(generarCodigo(secreto, candidato), limpio)) {
      return { ok: true, step: candidato };
    }
  }
  return { ok: false };
};

export const otpauthUri = ({
  secreto,
  email,
  issuer = config.auth.mfaIssuer,
}: {
  secreto: string;
  email?: string | null;
  issuer?: string;
}): string => {
  const etiqueta = `${encodeURIComponent(issuer)}:${encodeURIComponent(email || '')}`;
  const params = new URLSearchParams({
    secret: secreto,
    issuer,
    algorithm: 'SHA1',
    digits: String(DIGITOS),
    period: String(PASO_SEGUNDOS),
  });
  return `otpauth://totp/${etiqueta}?${params.toString()}`;
};

export const normalizarCodigoRecuperacion = (codigo: unknown): string => String(codigo || '')
  .toUpperCase()
  .replace(/[^A-Z0-9]/g, '');

export const hashCodigoRecuperacion = (codigo: unknown): string => crypto
  .createHash('sha256')
  .update(normalizarCodigoRecuperacion(codigo))
  .digest('hex');

/** Genera códigos de recuperación de un solo uso. Devuelve texto plano y hashes. */
export const generarCodigosRecuperacion = (cantidad = 10): { codigos: string[]; hashes: string[] } => {
  const codigos: string[] = [];
  const hashes: string[] = [];

  for (let i = 0; i < cantidad; i += 1) {
    const bruto = crypto.randomBytes(5).toString('hex').toUpperCase();
    const codigo = `${bruto.slice(0, 5)}-${bruto.slice(5, 10)}`;
    codigos.push(codigo);
    hashes.push(hashCodigoRecuperacion(codigo));
  }

  return { codigos, hashes };
};

/** Devuelve el índice del código usado, o -1 si no coincide. */
export const indiceCodigoRecuperacion = (codigo: unknown, hashes: string[] = []): number => {
  const hash = hashCodigoRecuperacion(codigo);
  return (hashes || []).findIndex((guardado) => compararSeguro(guardado, hash));
};

export default {
  base32Encode,
  base32Decode,
  generarSecreto,
  cifrarSecreto,
  descifrarSecreto,
  generarCodigo,
  codigoActual,
  verificarCodigo,
  otpauthUri,
  generarCodigosRecuperacion,
  indiceCodigoRecuperacion,
  hashCodigoRecuperacion,
  normalizarCodigoRecuperacion,
};
