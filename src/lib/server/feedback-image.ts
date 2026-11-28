import { MAX_FEEDBACK_IMAGE_BYTES } from '../feedback';

export function decodeFeedbackImage(dataUrl: string) {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw new Error('Formato do print inválido.');
  const bytes = Buffer.from(match[2], 'base64');
  const valid = match[1] === 'png'
    ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : match[1] === 'jpeg'
      ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!valid || bytes.length < 12 || bytes.length > MAX_FEEDBACK_IMAGE_BYTES)
    throw new Error('O print deve ser uma imagem PNG, JPG ou WebP válida de até 1 MB.');
  return { bytes, contentType: `image/${match[1]}` };
}
