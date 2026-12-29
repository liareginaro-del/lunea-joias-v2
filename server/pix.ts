import QRCode from 'qrcode';
import type { PixKeyType, PixPayloadData, StoreSettings } from '../src/types';

function tlv(id: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  return `${id}${len}${value}`;
}

function normalizeAscii(input: string, maxLen: number): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, maxLen);
}

function normalizePixKey(key: string, type: PixKeyType): string {
  const trimmed = key.trim();
  if (type === 'cpf' || type === 'cnpj') {
    return trimmed.replace(/\D/g, '');
  }
  if (type === 'phone') {
    const digits = trimmed.replace(/\D/g, '');
    if (trimmed.startsWith('+')) return `+${digits}`;
    if (digits.startsWith('55') && digits.length >= 12) return `+${digits}`;
    return `+55${digits}`;
  }
  return trimmed;
}

function maskPixKey(key: string, type: PixKeyType): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (type === 'email') {
    const [user, domain] = trimmed.split('@');
    if (!domain) return trimmed;
    const prefix = user.slice(0, 2);
    return `${prefix}***@${domain}`;
  }
  if (trimmed.length <= 6) return '***';
  return `${trimmed.slice(0, 3)}***${trimmed.slice(-3)}`;
}

// Standard CRC16-CCITT (polynomial 0x1021, initial value 0xFFFF) per Banco Central BR Code spec
function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildPixBrCode(params: {
  pixKey: string;
  keyType: PixKeyType;
  merchantName: string;
  merchantCity: string;
  amount: number;
  txid: string;
}): string {
  const normalizedKey = normalizePixKey(params.pixKey, params.keyType);
  const merchantName = normalizeAscii(params.merchantName || 'LUNEA JOIAS', 25) || 'LUNEA JOIAS';
  const merchantCity = normalizeAscii(params.merchantCity || 'BRASIL', 15) || 'BRASIL';
  const cleanTxid = params.txid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 25) || '***';
  const formattedAmount = params.amount.toFixed(2);

  const gui = tlv('00', 'br.gov.bcb.pix');
  const keyField = tlv('01', normalizedKey);
  const merchantAccountInfo = tlv('26', `${gui}${keyField}`);

  const additionalData = tlv('62', tlv('05', cleanTxid));

  const payloadNoCrc = [
    tlv('00', '01'),
    merchantAccountInfo,
    tlv('52', '0000'),
    tlv('53', '986'),
    params.amount > 0 ? tlv('54', formattedAmount) : '',
    tlv('58', 'BR'),
    tlv('59', merchantName),
    tlv('60', merchantCity),
    additionalData,
    '6304',
  ].join('');

  const checksum = crc16Ccitt(payloadNoCrc);
  return `${payloadNoCrc}${checksum}`;
}

export async function generatePixDataForOrder(params: {
  settings: StoreSettings;
  amount: number;
  txid: string;
  orderCode: string;
}): Promise<PixPayloadData> {
  const envKey = (process.env.PIX_KEY_OVERRIDE || '').trim();
  const effectiveKey = envKey || params.settings.pixKey.trim();

  if (!effectiveKey) {
    return {
      configured: false,
      txid: params.txid,
      instructions:
        `Seu pedido ${params.orderCode} foi registrado. A chave PIX ainda não foi configurada no painel administrativo. ` +
        `Entre em contato pelo WhatsApp ou e-mail para receber os dados de pagamento e enviar o comprovante para confirmação manual.`,
    };
  }

  const keyType: PixKeyType = envKey ? 'random' : params.settings.pixKeyType || 'random';
  const merchantName = params.settings.pixMerchantName.trim() || params.settings.brandName || 'Lunéa Joias';
  const merchantCity = params.settings.pixMerchantCity.trim() || 'Brasil';

  const copyPasteCode = buildPixBrCode({
    pixKey: effectiveKey,
    keyType,
    merchantName,
    merchantCity,
    amount: params.amount,
    txid: params.txid,
  });

  const qrCodeDataUrl = await QRCode.toDataURL(copyPasteCode, {
    width: 280,
    margin: 2,
    color: {
      dark: '#242321',
      light: '#FFFFFF',
    },
    errorCorrectionLevel: 'M',
  });

  return {
    configured: true,
    copyPasteCode,
    qrCodeDataUrl,
    keyType,
    keyMasked: maskPixKey(effectiveKey, keyType),
    merchantName: normalizeAscii(merchantName, 25),
    merchantCity: normalizeAscii(merchantCity, 15),
    txid: params.txid,
    instructions:
      `Escaneie o QR Code ou copie o código PIX Copia e Cola no aplicativo do seu banco. ` +
      `Identifique o pedido ${params.orderCode}. A confirmação do pagamento é feita manualmente pela loja assim que identificarmos o recebimento.`,
  };
}
