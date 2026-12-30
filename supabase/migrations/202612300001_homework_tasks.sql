-- submit_type 复用已有的文本字段。原作业无须改写。
alter table public.homework add column if not exists task_meta jsonb;
notify pgrst, 'reload schema';
