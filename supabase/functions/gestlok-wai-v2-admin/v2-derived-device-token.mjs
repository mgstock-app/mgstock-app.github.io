import {Buffer} from 'node:buffer';
import{createHmac,createHash}from'node:crypto';const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function deriveDeviceToken(centralToken,scope){if(!/^[a-f0-9]{64}$/.test(centralToken||'')||!['sucursal','linea','equipo','instancia'].every(k=>uuid.test(scope?.[k]||'')))throw Error('Alcance inválido');return createHmac('sha256',Buffer.from(centralToken,'hex')).update(JSON.stringify(['wai-commercial-device-v1',scope.sucursal,scope.linea,scope.equipo,scope.instancia])).digest('hex')}
export const deviceDigest=token=>createHash('sha256').update(token,'utf8').digest('hex');
