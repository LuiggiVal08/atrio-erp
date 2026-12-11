import { unzipSync } from 'node:zlib';
import {
  zipSingleFile,
  zipSingleFileToBase64,
} from '@/modules/fiscal/infrastructure/drivers/dian/dian-zip';

describe('dian zip', () => {
  it('creates a zip buffer containing the file name and base64 roundtrips', () => {
    const zip = zipSingleFile('fv001.xml', '<Invoice/>');
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(zip.includes(Buffer.from('fv001.xml', 'utf8'))).toBe(true);
    const b64 = zipSingleFileToBase64('fv001.xml', '<Invoice/>');
    expect(Buffer.from(b64, 'base64').equals(zip)).toBe(true);
  });
});
