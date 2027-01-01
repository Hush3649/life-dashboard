-- Lets the live links hold the smart meter sign-in (Bright) as well.
alter table private.links drop constraint links_service_check;
alter table private.links add constraint links_service_check check (service in ('google', 'garmin', 'monzo', 'bright'));
