// Validate the private JSON pairing payload, never a URL.
export function parsePairRequest(input,environment){
 if(!['P','T'].includes(environment)||typeof input!=='string'||input.length!==66||!new RegExp('^'+environment+'-[a-f0-9]{64}$').test(input))throw Error('Solicitud inválida');
 return {codigo:input};
}
