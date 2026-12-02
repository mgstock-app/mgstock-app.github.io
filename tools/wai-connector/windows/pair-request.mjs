// Validate the one-use pairing request before passing it to local-setup.
// No logging, persistence, or network activity in this parser.
export function parsePairRequest(input) {
 const raw=String(input??'');
 if(raw.length>256) throw new Error('Solicitud inválida');
 const match=/^gestlok-wai:\/\/vincular\/([PT]-[a-f0-9]{64})$/.exec(raw);
 if(!match) throw new Error('Solicitud inválida');
 return {codigo:match[1]};
}
