alter table public.iot_logs add column if not exists rssi integer;
alter table public.iot_logs enable row level security;

-- Dashboard publik: baca saja.
drop policy if exists "iot_logs_select_anon" on public.iot_logs;
create policy "iot_logs_select_anon" on public.iot_logs
  for select to anon, authenticated
  using (true);

-- ESP32 memakai key yang sama dengan browser, jadi insert dibatasi nilainya.
drop policy if exists "iot_logs_insert_anon" on public.iot_logs;
create policy "iot_logs_insert_anon" on public.iot_logs
  for insert to anon, authenticated
  with check (
    event_type in ('SYSTEM_START', 'MOTION_DETECTED', 'MODE_CHANGED', 'ACCESS_DENIED')
    and system_state in ('ARMED', 'DISARMED')
  );

grant select, insert on public.iot_logs to anon, authenticated;

-- Tidak ada policy UPDATE/DELETE => semua update/delete ditolak oleh RLS.
