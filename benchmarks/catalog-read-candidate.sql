-- Lab only. Use with catalog-local-pg.cjs --compare on a disposable database.
-- Keep packed bytes in one local variable before reading 2-4 bytes per item.
create or replace function public.wave_ids(data bytea) returns integer[]
language plpgsql immutable strict security invoker set search_path = '' as $$
declare
  buf bytea := data || ''::bytea;
  width integer := get_byte(buf,0);
begin
  return (select coalesce(array_agg(
    (get_byte(buf,i+width-1) | (get_byte(buf,i+width-2)<<8)
      | case when width>=3 then get_byte(buf,i+width-3)<<16 else 0 end
      | case when width=4 then get_byte(buf,i)<<24 else 0 end) order by i),'{}')
  from generate_series(1,octet_length(buf)-1,width) i);
end
$$;
