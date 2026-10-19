-- Storage resolves an authenticated download through object.get_authenticated_info
-- before streaming it. Both operations only expose readable care backups.
drop policy care_file_read on storage.objects;
create policy care_file_read on storage.objects for select to authenticated
 using(bucket_id='care-instruction-files' and storage.allow_any_operation(array['storage.object.get_authenticated','storage.object.get_authenticated_info']) and public.care_attachment_allowed(name,'read'));
