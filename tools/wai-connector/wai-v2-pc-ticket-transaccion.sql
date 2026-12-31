begin;
-- PostgREST uses read-write for the existing fail-closed locking check. No new writes or permissions.
alter function public.gestlok_chat_wai_v2_pc_ticket_local(uuid,uuid,uuid,text) volatile;
notify pgrst, 'reload schema';
commit;
