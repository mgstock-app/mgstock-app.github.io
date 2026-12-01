-- WAI no ofrece transferencia sin datos, pero conserva la selección de Ajustes.
create or replace function gestlok_chat_private.wai_pagos_ids(s gestlok_chat_private.sucursales, modalidad text)
returns text[] language sql stable set search_path='' as $$
 select coalesce(array_agg(v->>'id' order by ord) filter(where (v->>'activo')::boolean and (v->>'id'<>'transferencia' or nullif(btrim(s.datos_transferencia),'') is not null)),'{}'::text[]) from jsonb_array_elements(gestlok_chat_private.wai_pago_catalogo(s,modalidad)) with ordinality x(v,ord)
$$;
revoke all on function gestlok_chat_private.wai_pagos_ids(gestlok_chat_private.sucursales,text) from public,anon,authenticated;
