create table if not exists products_cache (
  barcode text primary key, product jsonb not null, fetched_at timestamptz not null
);
create table if not exists ingredient_flags (
  name text primary key, category text not null, note text not null
);
create table if not exists avoid_lists (
  owner text primary key, categories text[] not null default '{}'
);
create table if not exists routine_items (
  owner text not null, slot text not null check(slot in ('Morning','Evening')),
  barcode text references products_cache(barcode), primary key(owner,slot,barcode)
);
alter table products_cache enable row level security;
alter table ingredient_flags enable row level security;
alter table avoid_lists enable row level security;
alter table routine_items enable row level security;
revoke all on products_cache, ingredient_flags, avoid_lists, routine_items from anon, authenticated;
grant select, insert, update, delete on products_cache, ingredient_flags, avoid_lists, routine_items to service_role;
insert into ingredient_flags(name,category,note) values
('Parfum','Fragrance','A label name for added scent.'),
('Fragrance','Fragrance','Added scent.'),
('Alcohol Denat.','Drying alcohols','Denatured alcohol on the label.'),
('SD Alcohol 40-B','Drying alcohols','A form of denatured alcohol.'),
('Lavender Oil','Essential oils','An oil obtained from lavender.'),
('Lavandula Angustifolia Oil','Essential oils','Lavender essential oil.'),
('Mentha Piperita Oil','Essential oils','Peppermint essential oil.'),
('Sodium Lauryl Sulfate','Sulfates','A cleansing ingredient.'),
('Sodium Laureth Sulfate','Sulfates','A cleansing ingredient.')
on conflict (name) do update set category=excluded.category,note=excluded.note;
