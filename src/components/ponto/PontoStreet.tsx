'use client';
import { useEffect, useState } from 'react';
import { lookupStreet } from '@/lib/street-lookup';
import type { PontoRegistro } from '@/types/database';

export function PontoStreet({ ponto }: { ponto: PontoRegistro }) {
  const key = `${ponto.latitude},${ponto.longitude}`;
  const [resolved, setResolved] = useState({ key: '', street: '' });
  useEffect(() => {
    if (ponto.rua || !Number.isFinite(ponto.latitude) || !Number.isFinite(ponto.longitude)) return;
    let active = true;
    void lookupStreet(ponto.latitude, ponto.longitude).then(street => { if (active) setResolved({ key, street }); });
    return () => { active = false; };
  }, [key, ponto.latitude, ponto.longitude, ponto.rua]);
  if (!Number.isFinite(ponto.latitude) || !Number.isFinite(ponto.longitude)) return <span>Inclusão manual · sem GPS capturado</span>;
  return <span>{ponto.rua || (resolved.key === key ? resolved.street : 'Consultando rua…')}</span>;
}
