-- TAPIN 0104 · 内容资产登记（辞书 v1.0.0 种子）
-- 文件：public/data/dictionary-v1.json（200 词，N5–N4）
-- checksum 为发布文件的 SHA-256，前端启动时校验版本。

insert into public.content_datasets (
  id, kind, title, description, version, checksum, entry_count, status, published_at
)
values (
  'tapin-core-ja-zh',
  'dictionary',
  'TAPIN 日语核心词库 N5–N4',
  'TAPIN 自建种子词库，覆盖 JLPT N5–N4 高频词；后续版本通过 content_versions 递增发布。',
  '1.0.0',
  '0d914d3bb6c4ab886bca7f90d89d934d45bbadcb56d34c91c8b3ba5decd2f5b4',
  200,
  'published',
  now()
)
on conflict (id) do update
  set title = excluded.title,
      description = excluded.description,
      version = excluded.version,
      checksum = excluded.checksum,
      entry_count = excluded.entry_count,
      status = 'published',
      published_at = coalesce(public.content_datasets.published_at, now()),
      updated_at = now();

insert into public.content_versions (
  dataset_id, version, checksum, storage_path, entry_count, status, notes, released_at
)
values (
  'tapin-core-ja-zh',
  '1.0.0',
  '0d914d3bb6c4ab886bca7f90d89d934d45bbadcb56d34c91c8b3ba5decd2f5b4',
  '/data/dictionary-v1.json',
  200,
  'published',
  '首个种子版本：200 词，含 20 条例句。',
  now()
)
on conflict (dataset_id, version) do nothing;
