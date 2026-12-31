-- 家长核对后的同一批新任务和附件关联一起提交，失败时整批回滚。
create or replace function public.publish_homework_links(p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  item jsonb;
  target public.homework%rowtype;
  batch text := p_rows->0->'task_meta'->>'batch';
  meta jsonb;
  incoming jsonb;
  files jsonb;
  f jsonb;
  added int := 0;
  linked int := 0;
  changed boolean;
begin
  perform pg_advisory_xact_lock(hashtext(batch));
  if exists (select 1 from public.homework h where h.task_meta->>'batch'=batch
    or h.task_meta->'links' @> jsonb_build_array(jsonb_build_object('batch',batch))) then
    return jsonb_build_object('duplicate',true,'count',0,'linked',0);
  end if;
  for item in select value from jsonb_array_elements(p_rows) order by value->>'linkTo', (value->'task_meta'->>'position')::int loop
    incoming := item->'task_meta';
    if not (item ? 'linkTo') then
      insert into public.homework(id,subject,content,submit_type,file_url,file_type,file_urls,task_meta,is_completed)
      values ((item->>'id')::uuid,item->>'subject',item->>'content',item->>'submit_type',
        item->>'file_url',item->>'file_type',item->>'file_urls',incoming,false);
      added := added + 1;
      continue;
    end if;
    select * into target from public.homework where id=(item->>'linkTo')::uuid for update;
    if not found or target.subject is distinct from item->>'subject' or target.submit_type in ('notice','relay','reference') then
      raise exception 'invalid homework target';
    end if;
    files := coalesce(nullif(target.file_urls,'')::jsonb,'[]'::jsonb);
    if jsonb_array_length(files)=0 and target.file_url is not null then
      files := jsonb_build_array(jsonb_build_object('url',target.file_url,'type',target.file_type));
    end if;
    changed := false;
    for f in select value from jsonb_array_elements((item->>'file_urls')::jsonb) loop
      if not exists(select 1 from jsonb_array_elements(files) oldfile
          where oldfile->>'url'=f->>'url' or oldfile->>'hash'=f->>'hash') then
        files := files || jsonb_build_array(f);
        changed := true;
      end if;
    end loop;
    if jsonb_array_length(files)=0 then raise exception 'missing material'; end if;
    if not changed and incoming->>'source'='' then continue; end if;
    meta := coalesce(target.task_meta,'{}'::jsonb);
    meta := meta || jsonb_build_object('links',coalesce(meta->'links','[]'::jsonb) ||
      jsonb_build_array(incoming || jsonb_build_object('title',item->>'content','kind',item->>'submit_type')));
    update public.homework set task_meta=meta, file_urls=files::text,
      file_url=files->0->>'url', file_type=files->0->>'type'
      where id=target.id;
    linked := linked + 1;
  end loop;
  return jsonb_build_object('duplicate',added+linked=0,'count',added,'linked',linked);
end $$;
revoke execute on function public.publish_homework_links(jsonb) from public, anon, authenticated;
grant execute on function public.publish_homework_links(jsonb) to service_role;
notify pgrst, 'reload schema';
