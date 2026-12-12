-- Missing restaurant coordinates must not discard a punch with valid device GPS.
-- Does not modify existing records or weaken identity, evidence or sequence checks.
begin;
do $migration$
declare source text; needle text; replacement text;
begin
  source:=replace(pg_get_functiondef('public.agency_commit(jsonb,uuid)'::regprocedure),chr(13),'');
  if position('ATTENDANCE_OPTIONAL_RADIUS_V1' in source)>0 then return; end if;
  needle:=$old$        if v_client is null or v_client->>'latitude' is null or v_client->>'longitude' is null then raise exception 'Cadastre as coordenadas reais do restaurante antes do ponto externo.'; end if;
        distance_m:=6371000*2*asin(least(1.0,sqrt(power(sin(radians(((d->>'latitude')::double precision-(v_client->>'latitude')::double precision)/2)),2)+cos(radians((d->>'latitude')::double precision))*cos(radians((v_client->>'latitude')::double precision))*power(sin(radians(((d->>'longitude')::double precision-(v_client->>'longitude')::double precision)/2)),2))));
        d:=d||jsonb_build_object('distancia_metros',round(distance_m::numeric,2),'status_localizacao',case when distance_m<=300 and (d->>'precisao_metros')::numeric<=100 then 'no_local' else 'fora_do_raio' end);$old$;
  replacement:=$new$        -- ATTENDANCE_OPTIONAL_RADIUS_V1: device GPS remains mandatory above.
        if v_client is null then raise exception 'Restaurante selecionado não encontrado.'; end if;
        if jsonb_typeof(v_client->'latitude')='number' and jsonb_typeof(v_client->'longitude')='number' then
          if (v_client->>'latitude')::numeric between -90 and 90 and (v_client->>'longitude')::numeric between -180 and 180 then
            distance_m:=6371000*2*asin(least(1.0,sqrt(power(sin(radians(((d->>'latitude')::double precision-(v_client->>'latitude')::double precision)/2)),2)+cos(radians((d->>'latitude')::double precision))*cos(radians((v_client->>'latitude')::double precision))*power(sin(radians(((d->>'longitude')::double precision-(v_client->>'longitude')::double precision)/2)),2))));
            d:=d||jsonb_build_object('distancia_metros',round(distance_m::numeric,2),'status_localizacao',case when distance_m<=300 and (d->>'precisao_metros')::numeric<=100 then 'no_local' else 'fora_do_raio' end);
          else
            d:=(d-'distancia_metros')||jsonb_build_object('status_localizacao','manual');
          end if;
        else
          d:=(d-'distancia_metros')||jsonb_build_object('status_localizacao','manual');
        end if;$new$;
  needle:=replace(needle,chr(13),''); replacement:=replace(replacement,chr(13),'');
  if position(needle in source)=0 then raise exception 'Attendance validation format changed; migration not applied.'; end if;
  execute replace(source,needle,replacement);
end $migration$;
commit;
