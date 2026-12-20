-- Optional starter project records. Run after schema.sql if desired.
insert into public.projects(name,category,description,status,progress)
values
('RED LENS AI','AI Healthcare','Non-invasive optical anaemia screening research.','In Progress',65),
('NEUROVOICE AI','Assistive Technology','Brain-signal-based assistive communication research.','Planning',20),
('REHAVIOX','Rehabilitation','Smart rehabilitation glove development.','On Hold',35)
on conflict do nothing;

insert into public.company_settings(id,company_name,tagline)
values(1,'BioPulse','Innovation in Healthcare. Powered by Technology.')
on conflict(id) do nothing;
