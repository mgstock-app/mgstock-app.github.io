// Preparation check only. No socket, network or credentials. A future verified runtime
// will be distributed separately after server, provisioning and physical QA are complete.
export const WAI_V2_CENTRAL_STATE='QA_PREPARADO_NO_ACTIVO';
export function describePrepared(){return {estado:WAI_V2_CENTRAL_STATE,activo:false,consultas:0};}
