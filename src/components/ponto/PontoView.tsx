'use client';
import type { PontoRegistro } from '@/types/database';
import { PontoAdjustmentsPanel } from './PontoAdjustmentsPanel';
import { PontoAdjustmentModal } from './PontoAdjustmentModal';
import { PontoTypeBadge } from './PontoTypeBadge';
import { isAttendanceEditor, isFinanceMember } from '@/lib/workspace';
import { IS_DEMO } from '@/lib/app-mode';

import React, { useEffect, useRef, useState } from 'react';
import { pontoDateRange, type PontoPeriod } from '@/lib/ponto-date-range';
import {fetchJsonWithTimeout} from '@/lib/request-timeout';
import { todayInSaoPaulo } from '@/lib/date-utils';
import { useAgenda } from '@/context/AgendaContext';
import { filterPontoHistory, paginatePontoHistory } from '@/lib/ponto-history';
import { EmployeeBadge } from '../agenda/EmployeeBadge';
import { formatDistance, MAX_GEOFENCE_RADIUS_METERS } from '@/lib/geo-utils';
import { PontoStreet } from './PontoStreet';
import { TeamPontoOverview } from './TeamPontoOverview';
import { Camera, MapPin, Clock, CheckCircle2, AlertTriangle, Plus, Calendar, ExternalLink, ShieldCheck, FileText, Upload, Check } from 'lucide-react';

export function PontoView() {
  const {
    pontos,
    atestados,
    addAtestado,
    abonarAtestado,
    employees,
    clients,
    openPontoModal,
    loggedEmployeeId,
    refreshWorkspace,
    toast,
  } = useAgenda();

  const currentMember = employees.find((e) => e.id === loggedEmployeeId);
  const isManagerOrOwner = currentMember?.funcao === 'dono' || currentMember?.funcao === 'gerente' || isFinanceMember(loggedEmployeeId);

  const canAdjustPonto = isAttendanceEditor(loggedEmployeeId);
  const [adjustingPonto, setAdjustingPonto] = useState<PontoRegistro | null>(null);
  const adjustmentAction = (ponto: PontoRegistro) => canAdjustPonto ? <button type="button" onClick={() => setAdjustingPonto(ponto)}
    aria-label={`Ajustar ponto de ${ponto.employee?.nome || ponto.employee_id}, ${new Date(ponto.data_hora).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`}
    title="Ajustar este ponto" className="min-h-11 inline-flex items-center rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--ui-accent)]"><PontoTypeBadge tipo={ponto.tipo} /></button> : <PontoTypeBadge tipo={ponto.tipo} />;
  const openAdjustmentFromRecord = (event: React.MouseEvent<HTMLElement>, ponto: PontoRegistro) => {
    if (!canAdjustPonto || (event.target as Element).closest('button, a, input, select, textarea')) return;
    setAdjustingPonto(ponto);
  };

  // Estados do formulário de Upload de Atestado Médico
  const [atestadoData, setAtestadoData] = useState<string>(() => todayInSaoPaulo());
  const [atestadoMotivo, setAtestadoMotivo] = useState<string>('');
  const [atestadoArquivo, setAtestadoArquivo] = useState<string>('');
  const [atestadoNome, setAtestadoNome] = useState<string>('');

  const handleAtestadoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAtestadoArquivo(reader.result);
        setAtestadoNome(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleEnviarAtestado = (e: React.FormEvent) => {
    e.preventDefault();
    if (!atestadoArquivo) {
      alert('Por favor, selecione o arquivo do atestado (Foto ou PDF) para fazer o upload.');
      return;
    }
    const emp = currentMember || employees[0];
    addAtestado({
      employee_id: emp.id,
      employee_nome: emp.nome,
      data: atestadoData || todayInSaoPaulo(),
      motivo: atestadoMotivo.trim() || 'Atestado Médico',
      atestado_arquivo: atestadoArquivo,
      atestado_nome: atestadoNome || 'atestado-medico.pdf',
    });
    setAtestadoMotivo('');
    setAtestadoArquivo('');
    setAtestadoNome('');
  };

  const [selectedFilterEmpId, setSelectedFilterEmpId] = useState<string>('all');
  const [selectedFilterClientId, setSelectedFilterClientId] = useState<string>('all');
  const [selectedFilterTipo, setSelectedFilterTipo] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'cards' | 'tabela'>(isManagerOrOwner ? 'tabela' : 'cards');
  const [zoomPhoto, setZoomPhoto] = useState<{ url: string; nome: string; dataHora: string } | null>(null);

  const [dateOptionsOpen, setDateOptionsOpen] = useState(false);
  const applyPeriod = (period: PontoPeriod) => {
    const range = pontoDateRange(period, todayInSaoPaulo());
    setStartDate(range.start); setEndDate(range.end); setDateOptionsOpen(false);
  };
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  useEffect(() => {
    queueMicrotask(() => {
      const today = todayInSaoPaulo();
      setStartDate(today.slice(0,7)+'-01'); setEndDate(today);
    });
  }, []);
  const closePhotoRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!zoomPhoto) return;
    const previous = document.activeElement as HTMLElement | null;
    closePhotoRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoomPhoto(null);
      if (event.key === 'Tab') {
        const buttons = closePhotoRef.current?.closest('[role="dialog"]')?.querySelectorAll<HTMLButtonElement>('button');
        const first = buttons?.[0];
        const last = buttons?.[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [zoomPhoto]);

  const basePontos = !isManagerOrOwner
    ? pontos.filter(p => p.employee_id === loggedEmployeeId)
    : pontos;
  const invalidPeriod = Boolean(startDate && endDate && startDate > endDate);
  const filteredPontos = filterPontoHistory(pontos, isFinanceMember(loggedEmployeeId) ? 'gerente' : currentMember?.funcao, loggedEmployeeId, {
    employeeId: isManagerOrOwner ? selectedFilterEmpId : 'all',
    clientId: selectedFilterClientId, tipo: selectedFilterTipo, startDate, endDate,
  });
  const clearFilters = () => {
    setSelectedFilterEmpId('all'); setSelectedFilterClientId('all');
    setSelectedFilterTipo('all'); const today=todayInSaoPaulo();setStartDate(today.slice(0,7)+'-01');setEndDate(today);
  };

  const [historyPage,setHistoryPage] = useState({ key:'',page:0 });
  const filtersKey = JSON.stringify([selectedFilterEmpId,selectedFilterClientId,selectedFilterTipo,startDate,endDate,loggedEmployeeId]);
  const page=historyPage.key===filtersKey?historyPage.page:0;
  const [remoteHistory,setRemoteHistory]=useState<{key:string;page:number;total:number;items:PontoRegistro[];compatibility:boolean}|null>(null);
  const [historyError,setHistoryError]=useState('');const [historyLoading,setHistoryLoading]=useState(false);const [historyRefresh,setHistoryRefresh]=useState(0);
  useEffect(()=>{const changed=()=>setHistoryRefresh(i=>i+1);window.addEventListener('navegando-attendance-confirmed',changed);return()=>window.removeEventListener('navegando-attendance-confirmed',changed);},[]);
  useEffect(()=>{
    if(IS_DEMO||!startDate||!endDate||invalidPeriod)return;let active=true;
    queueMicrotask(()=>{if(active){setHistoryLoading(true);setHistoryError('');}});
    const q=new URLSearchParams({start:startDate,end:endDate,page:String(page)});
    if(isManagerOrOwner&&selectedFilterEmpId!=='all')q.set('employee',selectedFilterEmpId);
    if(selectedFilterClientId!=='all')q.set('client',selectedFilterClientId);
    if(selectedFilterTipo!=='all')q.set('type',selectedFilterTipo);
    void fetchJsonWithTimeout('/api/ponto/history?'+q).then(({response,data})=>{if(!active)return;if(!response.ok)throw new Error(data.error||'Histórico indisponível.');
      const lastPage=Math.max(0,Math.ceil(data.total/25)-1);if(page>lastPage){setHistoryPage({key:filtersKey,page:lastPage});return;}
      setRemoteHistory({key:filtersKey,page,total:data.total,compatibility:data.compatibility,items:data.records.map((r:{data:PontoRegistro})=>({...r.data,employee:employees.find(e=>e.id===r.data.employee_id),client:clients.find(c=>c.id===r.data.client_id)}))});
    }).catch(error=>{if(active)setHistoryError(error instanceof Error?error.message:'Histórico indisponível.');}).finally(()=>{if(active)setHistoryLoading(false);});return()=>{active=false;};
  },[filtersKey,page,historyRefresh,startDate,endDate,invalidPeriod,isManagerOrOwner,selectedFilterEmpId,selectedFilterClientId,selectedFilterTipo,employees,clients]);
  const localHistory=paginatePontoHistory(filteredPontos,page);
  const remote=remoteHistory?.key===filtersKey&&remoteHistory.page===page?remoteHistory:null;
  const history=remote?{...localHistory,page,total:remote.total,pageCount:Math.max(1,Math.ceil(remote.total/25)),start:page*25,items:remote.items}:localHistory;
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const changeHistoryPage = (page:number) => {
    setHistoryPage({key:filtersKey,page});
    historyHeading.current?.scrollIntoView({block:'start',behavior:'smooth'});
  };

  // KPIs
  const totalPontos = basePontos.length;
  const entradasNoLocal = basePontos.filter(
    (p) => p.tipo === 'entrada' && p.status_localizacao === 'no_local'
  ).length;
  const pontosHoje = basePontos.filter((p) => todayInSaoPaulo(new Date(p.data_hora))===todayInSaoPaulo()).length;
  const foraDoRaio = basePontos.filter((p) => p.status_localizacao === 'fora_do_raio').length;

  return (
    <div className="w-full flex flex-col gap-6">
      {!isManagerOrOwner ? (
        <section aria-label="Registrar ponto" className="ponto-primary-action rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 text-center">
          <h1 className="text-lg font-bold">Meu ponto</h1>
          <button type="button" onClick={() => openPontoModal()} className="gradient-cta mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-xl px-5 text-base font-bold">
            <Camera className="h-5 w-5" /> Bater ponto
          </button>
        </section>
      ) : <h2 className="text-xl font-bold">Pontos da equipe</h2>}

      {/* 1. Header com KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* KPI 1 */}
        <div className="p-4 rounded-2xl bg-[var(--ui-surface)] dark:bg-[var(--ui-surface)] bg-white border border-[var(--ui-border)] dark:border-[var(--ui-border)] border-slate-200 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-400">
            <span>Pontos Registrados</span>
            <Clock className="w-4 h-4 text-[var(--ui-accent)]" />
          </div>
          <div className="text-2xl font-bold text-foreground dark:text-foreground text-zinc-900 font-heading mt-1">
            {totalPontos}
          </div>
          <span className="text-[11px] text-zinc-500">{isManagerOrOwner ? 'Histórico de toda a equipe' : 'Seu histórico de pontos'}</span>
        </div>

        {/* KPI 2 */}
        <div className="p-4 rounded-2xl bg-[var(--ui-surface)] dark:bg-[var(--ui-surface)] bg-white border border-[var(--ui-border)] dark:border-[var(--ui-border)] border-slate-200 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-400">
            <span>Validados no Local</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-foreground dark:text-foreground text-zinc-900 font-heading mt-1">
            {entradasNoLocal}
          </div>
          <span className="text-[11px] text-zinc-500">&lt; {MAX_GEOFENCE_RADIUS_METERS}m do restaurante</span>
        </div>

        {/* KPI 3 */}
        <div className="p-4 rounded-2xl bg-[var(--ui-surface)] dark:bg-[var(--ui-surface)] bg-white border border-[var(--ui-border)] dark:border-[var(--ui-border)] border-slate-200 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs font-semibold text-[#38bdf8]">
            <span>Registros Hoje</span>
            <Calendar className="w-4 h-4 text-[#38bdf8]" />
          </div>
          <div className="text-2xl font-bold text-foreground dark:text-foreground text-zinc-900 font-heading mt-1">
            {pontosHoje}
          </div>
          <span className="text-[11px] text-zinc-500">Equipe interna e externa</span>
        </div>

        {/* KPI 4 */}
        <div className="p-4 rounded-2xl bg-[var(--ui-surface)] dark:bg-[var(--ui-surface)] bg-white border border-[var(--ui-border)] dark:border-[var(--ui-border)] border-slate-200 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-400">
            <span>Fora do Raio</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-foreground dark:text-foreground text-zinc-900 font-heading mt-1">
            {foraDoRaio}
          </div>
          <span className="text-[11px] text-zinc-500">Alertas de auditoria</span>
        </div>
      </div>

      <PontoAdjustmentsPanel canEdit={canAdjustPonto} />

      {/* 1.5 CAMPO DE ATESTADO MÉDICO: UPLOAD DE ARQUIVO DO ATESTADO */}
      {!IS_DEMO ? (
        <p role="status" className="rounded-xl border border-[var(--ui-border)] p-4 text-sm text-[var(--ui-muted)]">
          O envio de atestados está indisponível até a ativação do armazenamento central desses documentos. Entregue-os pelo canal definido pela agência.
        </p>
      ) : (
      <section
        aria-label="Envio de Atestado Médico"
        className="p-4 sm:p-5 rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] flex flex-col gap-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--ui-border)] pb-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--ui-accent)]">
              <FileText className="w-4 h-4" />
              <span>Atestado Médico & Justificativa de Ponto</span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-foreground mt-0.5">
              Subir Upload de Arquivo de Atestado
            </h3>
            <p className="text-xs text-zinc-400">
              Envie o arquivo do seu atestado médico (foto JPG/PNG ou documento PDF) para registro e abono no ponto.
            </p>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 self-start sm:self-center">
            {atestados.length} {atestados.length === 1 ? 'atestado enviado' : 'atestados enviados'}
          </span>
        </div>

        <form onSubmit={handleEnviarAtestado} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Data do Atestado *
            </label>
            <input
              type="date"
              required
              value={atestadoData}
              onChange={(e) => setAtestadoData(e.target.value)}
              className="w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-[var(--ui-accent)]"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Motivo / Observação do Atestado
            </label>
            <input
              type="text"
              placeholder="Ex: Consulta médica, Exame laboratorial, Atestado odontológico..."
              value={atestadoMotivo}
              onChange={(e) => setAtestadoMotivo(e.target.value)}
              className="w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-[var(--ui-accent)]"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Arquivo do Atestado (Foto ou PDF) *
            </label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={handleAtestadoFileChange}
              className="w-full rounded-xl border border-dashed border-[var(--ui-border)] bg-[var(--ui-raised)] px-2.5 py-1.5 text-xs text-zinc-300 file:mr-2.5 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[var(--ui-accent)] file:text-foreground cursor-pointer"
            />
            {atestadoNome && (
              <span className="text-[10px] text-emerald-400 font-semibold mt-1 block truncate">
                Arquivo selecionado: {atestadoNome}
              </span>
            )}
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full py-2.5 px-3 rounded-xl gradient-cta text-foreground font-bold text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Enviar Atestado</span>
            </button>
          </div>
        </form>

        {/* Lista de Atestados Enviados */}
        {atestados.length > 0 && (
          <div className="pt-2 border-t border-[var(--ui-border)] space-y-2">
            <span className="text-xs font-bold text-zinc-300 block">
              {isManagerOrOwner
                ? `Atestados Enviados pela Equipe (${atestados.length})`
                : `Meus Atestados Enviados (${atestados.length})`}
            </span>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {atestados.map((at) => {
                const emp = employees.find((e) => e.id === at.employee_id);
                return (
                  <div
                    key={at.id}
                    className="p-3 rounded-xl bg-[var(--ui-raised)] border border-[var(--ui-border)] flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {emp ? <EmployeeBadge employee={emp} size="sm" /> : <strong className="text-foreground">{at.employee_nome}</strong>}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            at.status === 'abonado'
                              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {at.status === 'abonado' ? 'Abonado' : 'Atestado Enviado'}
                        </span>
                      </div>
                      <div className="font-semibold text-foreground truncate">{at.motivo}</div>
                      <div className="text-[11px] text-zinc-400">
                        Data: {new Date(`${at.data}T12:00:00`).toLocaleDateString('pt-BR')} • Arquivo: {at.atestado_nome}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <a
                        href={at.atestado_arquivo}
                        download={at.atestado_nome || 'atestado-medico'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-[#38bdf8]/15 hover:bg-[#38bdf8]/25 text-[#38bdf8] border border-[#38bdf8]/30 text-[11px] font-bold flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Ver Atestado</span>
                      </a>

                      {isManagerOrOwner && at.status !== 'abonado' && (
                        <button
                          type="button"
                          onClick={() => abonarAtestado(at.id)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Abonar Ponto</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
      )}

      {/* Mobile: equal-width pairs; wider screens place all filters in one row. */}
      <section aria-label="Filtros do ponto" className="flex min-w-0 flex-col gap-4 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4">
        <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-6">
          {isManagerOrOwner && (
            <label className="col-span-2 flex min-w-0 flex-col gap-1.5 text-xs text-zinc-400">
              Funcionário
              <select aria-label="Funcionário" value={selectedFilterEmpId} onChange={e => setSelectedFilterEmpId(e.target.value)}
                className="h-12 w-full min-w-0 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 text-base text-foreground focus:outline-none focus:ring-1 focus:ring-[var(--ui-accent)]">
                <option value="all">Toda a equipe ({employees.length})</option>
                {[...employees].sort((a,b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(emp => <option key={emp.id} value={emp.id}>{emp.nome}</option>)}
              </select>
            </label>
          )}
          <div className="relative flex min-w-0 flex-col gap-1.5 text-xs text-zinc-400">
            <span>Data inicial</span>
            <button type="button" aria-label="Data inicial: escolher período" aria-expanded={dateOptionsOpen} onClick={() => setDateOptionsOpen(!dateOptionsOpen)} className="h-12 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 text-left text-base text-foreground">{startDate ? startDate.split('-').reverse().join('/') : 'Escolher período'} ▾</button>
            {dateOptionsOpen && <div className="absolute left-0 top-full z-20 mt-2 w-64 max-w-[80vw] space-y-2 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3 shadow-xl" onKeyDown={event => { if (event.key === 'Escape') setDateOptionsOpen(false); }}>
              {([['month', 'Este mês'], ['last-month', 'Último mês'], ['three-months', 'Últimos 3 meses']] as const).map(([period, label]) => <button key={period} type="button" onClick={() => applyPeriod(period)} className="block min-h-10 w-full rounded-lg px-3 text-left text-foreground hover:bg-[var(--ui-raised)]">{label}</button>)}
              <label className="flex flex-col gap-2">Data personalizada
            <input type="date" aria-label="Data inicial" value={startDate} max={endDate || undefined}
              onChange={e => setStartDate(e.target.value)}
              className="h-12 w-full min-w-0 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 text-base text-foreground focus:outline-none focus:ring-1 focus:ring-[var(--ui-accent)]" />
              </label>
              <button type="button" onClick={() => setDateOptionsOpen(false)} className="min-h-10 w-full text-center text-foreground">Fechar</button>
            </div>}
          </div>
          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-zinc-400">
            Data final
            <input type="date" aria-label="Data final" value={endDate} min={startDate || undefined}
              onChange={e => setEndDate(e.target.value)}
              className="h-12 w-full min-w-0 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 text-base text-foreground focus:outline-none focus:ring-1 focus:ring-[var(--ui-accent)]" />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-zinc-400">
            Local
            <select aria-label="Local" value={selectedFilterClientId} onChange={e => setSelectedFilterClientId(e.target.value)}
              className="h-12 w-full min-w-0 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 text-base text-foreground focus:outline-none focus:ring-1 focus:ring-[var(--ui-accent)]">
              <option value="all">Todos os locais</option>
              <option value="internal">Sem restaurante</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-zinc-400">
            Tipo de batida
            <select aria-label="Tipo de batida" value={selectedFilterTipo} onChange={e => setSelectedFilterTipo(e.target.value)}
              className="h-12 w-full min-w-0 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 text-base text-foreground focus:outline-none focus:ring-1 focus:ring-[var(--ui-accent)]">
              <option value="all">Todas as batidas</option>
              <option value="entrada">Entrada</option>
              <option value="almoco">Início do almoço</option>
              <option value="retorno_almoco">Término do almoço</option>
              <option value="saida">Saída</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3 border-t border-[var(--ui-border)] pt-4 lg:grid-cols-[1fr_1fr_1.4fr]">
          <div className="col-span-2 grid grid-cols-2 gap-3 lg:col-span-1">
            <button type="button" onClick={() => {const today=todayInSaoPaulo();setStartDate(today);setEndDate(today);}}
              className="h-12 rounded-xl border border-[var(--ui-border)] px-3 text-sm font-semibold text-[var(--ui-accent)] hover:bg-[var(--ui-hover)]">Hoje</button>
            <button type="button" onClick={clearFilters}
              className="h-12 rounded-xl border border-[var(--ui-border)] px-3 text-sm font-semibold text-zinc-300 hover:bg-[var(--ui-hover)]">Limpar filtros</button>
          </div>
          <div className="col-span-2 grid h-12 grid-cols-2 gap-1 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] p-1 lg:col-span-1" role="group" aria-label="Visualização dos pontos">
            <button type="button" onClick={() => setActiveTab('cards')} aria-pressed={activeTab === 'cards'}
              className={`min-w-0 rounded-lg text-sm font-semibold transition-colors ${activeTab === 'cards' ? 'brand-solid bg-[var(--ui-accent)] text-foreground' : 'text-zinc-400 hover:text-foreground'}`}>Cards</button>
            <button type="button" onClick={() => setActiveTab('tabela')} aria-pressed={activeTab === 'tabela'}
              className={`min-w-0 rounded-lg text-sm font-semibold transition-colors ${activeTab === 'tabela' ? 'brand-solid bg-[var(--ui-accent)] text-foreground' : 'text-zinc-400 hover:text-foreground'}`}>Tabela</button>
          </div>
          {isManagerOrOwner && (<button type="button" onClick={() => openPontoModal()}
            className="gradient-cta col-span-2 flex h-12 min-w-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-foreground transition-colors lg:col-span-1">
            <Plus className="h-4 w-4 shrink-0" /><span>Bater Ponto Agora</span>
          </button>)}
        </div>
      </section>

      <div className="text-xs text-zinc-400" role="status" aria-live="polite">
        {invalidPeriod ? 'A data final deve ser igual ou posterior à data inicial.' : `${history.total} registro(s) encontrado(s)`}
        <span className="block mt-1">{isManagerOrOwner ? 'Pontos de toda a equipe' : 'Seus pontos'} · Mais recentes primeiro · Horário de Brasília (São Paulo)</span>
        {canAdjustPonto && <span className="block mt-1 text-[var(--ui-accent)]">Toque no registro para ajustar o ponto.</span>}
      </div>

      <h3 ref={historyHeading} className="scroll-mt-20 text-base font-semibold text-foreground">Histórico de batidas</h3>
      {/* 3. CONTEÚDO PRINCIPAL (Cards ou Tabela) */}
      {history.total === 0 ? (
        <div className="py-16 text-center rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-8 flex flex-col items-center gap-3">
          <Camera className="w-10 h-10 text-zinc-500 animate-pulse" />
          <h4 className="text-base font-bold text-zinc-200">Nenhum registro de ponto encontrado</h4>
          <p className="text-xs text-zinc-500 max-w-sm">
            Nenhum ponto registrado para os filtros selecionados. Ajuste o funcionário ou o período para consultar o histórico.
          </p>
          {isManagerOrOwner && (<button
            type="button"
            onClick={() => openPontoModal()}
            className="mt-2 text-xs font-bold text-[var(--ui-accent)] hover:underline"
          >
            Registrar ponto agora
          </button>)}
        </div>
      ) : activeTab === 'cards' ? (
        /* VISUALIZAÇÃO EM CARDS / COMPROVANTES SIMÉTRICOS */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
          {history.items.map((p) => {
            const isInside = p.status_localizacao === 'no_local';
            const dateObj = new Date(p.data_hora);
            const dateFormatted = dateObj.toLocaleDateString('pt-BR', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              timeZone: 'America/Sao_Paulo',
            });
            const timeFormatted = dateObj.toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              timeZone: 'America/Sao_Paulo',
            });

            return (
              <div
                key={p.id}
                data-attendance-adjustable={canAdjustPonto || undefined}
                onClick={event => openAdjustmentFromRecord(event, p)}
                className="bg-[var(--ui-surface)] dark:bg-[var(--ui-surface)] bg-white rounded-2xl border border-[var(--ui-border)] dark:border-[var(--ui-border)] border-slate-200 overflow-hidden shadow-sm hover:border-[var(--ui-accent)]/40 hover:shadow-md transition-all flex flex-col justify-between h-full min-h-[290px]"
              >
                {/* Header do Cartão */}
                <div className="p-4 pb-3 flex items-start justify-between border-b border-[var(--ui-border)] dark:border-[var(--ui-border)] border-slate-100 min-h-[56px]">
                  <div className="flex items-center gap-2.5">
                    {p.employee ? <EmployeeBadge employee={p.employee} size="md" showRole /> : <span>{p.employee_id}</span>}
                  </div>

                  {adjustmentAction(p)}
                  {p.ajustes?.length ? <span className="block text-xs text-amber-300">Ponto ajustado</span> : null}
                </div>

                {/* Corpo: Foto e Detalhes */}
                <div className="p-4 flex gap-3.5 items-start">
                  {/* Foto / Selfie clicável OU Espaço para foto da pessoa */}
                  {p.foto_url ? (
                    <button
                      type="button"
                      aria-label={`Ampliar foto de ${p.employee?.nome || p.employee_id}`}
                      className="relative w-24 h-28 rounded-xl overflow-hidden shrink-0 cursor-pointer border border-[var(--ui-border)] group shadow-sm"
                      onClick={() =>
                        setZoomPhoto({
                          url: p.foto_url,
                          nome: p.employee?.nome || 'Membro da Equipe',
                          dataHora: `${dateFormatted} às ${timeFormatted}`,
                        })
                      }
                      title="Clique para ampliar a foto"
                    >
                      <img loading="lazy" decoding="async"
                        src={p.thumbnail_url || p.foto_url}
                        alt="Foto do colaborador"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-foreground text-[10px] font-bold">
                        Ampliar Foto
                      </div>
                    </button>
                  ) : (
                    <div
                      className="relative w-24 h-28 rounded-xl border-2 border-dashed border-[var(--ui-border)] bg-[var(--ui-raised)]/60 flex flex-col items-center justify-center text-center p-2 shrink-0 group hover:border-[var(--ui-accent)]/50 transition-colors"
                      title="Foto não disponível"
                    >

                      <span className="text-[9px] font-medium text-zinc-400 leading-tight">
                        {p.origem === 'ajuste_manual' ? 'Inclusão manual · sem foto' : 'Foto não disponível'}
                      </span>
                    </div>
                  )}

                  {/* Detalhes do Restaurante e Horário */}
                  <div className="flex flex-col justify-between flex-1 min-w-0">
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 font-medium font-mono">
                        <Clock className="w-3.5 h-3.5 text-[var(--ui-accent)] shrink-0" />
                        <span>
                          {dateFormatted} às <strong className="text-foreground">{timeFormatted}</strong>
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-foreground dark:text-foreground text-zinc-900 truncate mt-1.5" title={p.client?.nome || 'Sede Agência'}>
                        {p.client?.nome || 'Local do ponto'}
                      </h4>

                      <div className="text-[11px] text-zinc-400 flex items-center gap-1 mt-1">
                        <MapPin className="w-3 h-3 shrink-0" /><PontoStreet ponto={p} />
                      </div>
                    </div>

                    {/* Badge de Validação de Geolocalização */}
                    <div className="mt-2.5">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-lg border ${
                          isInside
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                        }`}
                      >
                        {isInside ? (
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                        )}
                        <span>
                          {isInside
                            ? `No local (${formatDistance(p.distancia_metros)})`
                            : p.status_localizacao === 'manual' ? 'Sem validação de raio' : `Fora do raio (${formatDistance(p.distancia_metros)})`}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Observação (se houver) ou Espaço Simétrico */}
                <div className="px-4 pb-3 flex-1 flex flex-col justify-end">
                  {p.observacao ? (
                    <p className="text-[11px] text-zinc-300 dark:text-zinc-300 text-zinc-600 bg-[var(--ui-raised)] dark:bg-[var(--ui-raised)] bg-slate-50 p-2.5 rounded-xl border border-[var(--ui-border)] italic leading-relaxed line-clamp-2">
                      &quot;{p.observacao}&quot;
                    </p>
                  ) : (
                    <div className="text-[11px] text-zinc-500 bg-[var(--ui-raised)]/40 p-2.5 rounded-xl border border-dashed border-[var(--ui-border)]/50 italic text-center">
                      Sem observações adicionais
                    </div>
                  )}
                </div>

                {/* Rodapé: Link Mapa e Hash de Segurança */}
                <div className="px-4 py-2.5 bg-[var(--ui-surface)] dark:bg-[var(--ui-surface)] bg-slate-50 border-t border-[var(--ui-border)] dark:border-[var(--ui-border)] border-slate-100 flex items-center justify-between text-[10px] text-zinc-500 font-mono">
                  <span className="truncate"><PontoStreet ponto={p} /></span>
                  <a
                    href={Number.isFinite(p.latitude) && Number.isFinite(p.longitude) ? `https://www.google.com/maps?q=${p.latitude},${p.longitude}` : undefined}
                    aria-disabled={!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#38bdf8] hover:underline flex items-center gap-1 font-sans font-semibold"
                  >
                    <span>Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* VISUALIZAÇÃO EM TABELA DE AUDITORIA */
        <div className="w-full bg-[var(--ui-surface)] dark:bg-[var(--ui-surface)] bg-white rounded-2xl border border-[var(--ui-border)] dark:border-[var(--ui-border)] border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs min-w-[800px]">
              <thead>
                <tr className="border-b border-[var(--ui-border)] dark:border-[var(--ui-border)] border-slate-200 bg-[var(--ui-surface)] dark:bg-[var(--ui-surface)] bg-slate-50 text-zinc-400 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Foto</th>
                  <th className="py-3 px-4">Colaborador</th>
                  <th className="py-3 px-4">Batida</th>
                  <th className="py-3 px-4">Horário Exato</th>
                  <th className="py-3 px-4">Restaurante / Local</th>
                  <th className="py-3 px-4">Geolocalização (GPS)</th>
                  <th className="py-3 px-4">Mapa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ui-border)] dark:divide-[var(--ui-border)] divide-slate-100">
                {history.items.map((p) => {
                  const isInside = p.status_localizacao === 'no_local';
                  const dateObj = new Date(p.data_hora);
                  const dateStr = dateObj.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
                  const timeStr = dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/Sao_Paulo' });

                  return (
                    <tr key={p.id} data-attendance-adjustable={canAdjustPonto || undefined} onClick={event => openAdjustmentFromRecord(event, p)} className="hover:bg-[var(--ui-raised)] transition-colors">
                      <td className="py-2.5 px-4">
                        {p.foto_url ? (
                          <button type="button" aria-label={`Ampliar foto de ${p.employee?.nome || p.employee_id}`}
                            onClick={() =>
                              setZoomPhoto({
                                url: p.foto_url,
                                nome: p.employee?.nome || 'Membro',
                                dataHora: `${dateStr} às ${timeStr}`,
                              })
                            }
                            className="rounded-xl cursor-pointer">
                            <img loading="lazy" decoding="async" src={p.thumbnail_url || p.foto_url} alt={`Foto do ponto de ${p.employee?.nome || p.employee_id}`}
                              className="w-14 h-14 rounded-xl object-cover border border-[var(--ui-border)]" />
                          </button>
                        ) : (
                          null
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-foreground">
                        <div className="flex items-center gap-1.5">{p.employee ? <EmployeeBadge employee={p.employee} size="sm" showRole /> : <span>{p.employee_id}</span>}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        {adjustmentAction(p)}
                  {p.ajustes?.length ? <span className="block text-xs text-amber-300">Ponto ajustado</span> : null}
                      </td>
                      <td className="py-2.5 px-4 text-zinc-300">
                        <div className="font-medium text-foreground">{dateStr}</div>
                        <div className="text-[11px] text-emerald-400 font-mono font-bold">{timeStr}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-bold text-foreground truncate max-w-[180px]">
                          {p.client?.nome || 'Local do ponto'}
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate max-w-[180px]">
                          <PontoStreet ponto={p} />
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-lg border ${
                            isInside
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                              : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                          }`}
                        >
                          {isInside ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                          )}
                          <span>
                            {isInside
                              ? `No local (${formatDistance(p.distancia_metros)})`
                              : p.status_localizacao === 'manual' ? 'Sem validação de raio' : `Fora do raio (${formatDistance(p.distancia_metros)})`}
                          </span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <a
                          href={Number.isFinite(p.latitude) && Number.isFinite(p.longitude) ? `https://www.google.com/maps?q=${p.latitude},${p.longitude}` : undefined}
                    aria-disabled={!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#38bdf8] hover:underline"
                        >
                          <PontoStreet ponto={p} />
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {historyLoading&&<p role="status" className="text-xs text-[var(--ui-muted)]">Consultando histórico…</p>}
      {historyError&&<div role="alert" className="text-sm text-amber-300">{historyError} <button type="button" className="underline min-h-11" onClick={()=>setHistoryRefresh(i=>i+1)}>Tentar novamente</button></div>}
      {history.total > 0 && <nav aria-label="Páginas do histórico de ponto" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4">
        <span className="text-xs text-zinc-400">{history.start+1}–{history.start+history.items.length} de {history.total} registros · Página {history.page+1} de {history.pageCount}</span>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={history.page===0} onClick={()=>changeHistoryPage(history.page-1)} className="min-h-11 rounded-xl border border-[var(--ui-border)] px-4 text-sm disabled:opacity-40">Anterior</button>
          <button type="button" disabled={history.page+1>=history.pageCount} onClick={()=>changeHistoryPage(history.page+1)} className="min-h-11 rounded-xl border border-[var(--ui-border)] px-4 text-sm disabled:opacity-40">Próxima</button>
        </div>
      </nav>}

      {isManagerOrOwner && <TeamPontoOverview employees={employees} pontos={filteredPontos} employeeId={selectedFilterEmpId} onPhoto={setZoomPhoto} />}

      {/* 4. MODAL DE ZOOM DE FOTO */}
      {zoomPhoto && (
        <div
          role="dialog" aria-modal="true" aria-labelledby="ponto-photo-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in"
          onClick={() => setZoomPhoto(null)}
        >
          <div
            className="relative max-w-md w-full bg-[var(--ui-surface)] rounded-3xl border border-[var(--ui-border)] p-5 flex flex-col gap-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h4 id="ponto-photo-title" className="text-base font-bold text-foreground font-heading">{zoomPhoto.nome}</h4>
                <p className="text-xs text-zinc-400">{zoomPhoto.dataHora}</p>
              </div>
              <button
                type="button"
                ref={closePhotoRef}
                aria-label="Fechar foto"
                onClick={() => setZoomPhoto(null)}
                className="p-1 rounded-xl text-zinc-400 hover:text-foreground transition-colors cursor-pointer"
               data-text-action="true"><span className="text-action-label">{"Fechar"}</span></button>
            </div>

            <div className="rounded-2xl overflow-hidden border border-[var(--ui-border)] shadow-inner bg-black">
              <img loading="lazy" decoding="async"
                src={zoomPhoto.url}
                alt="Zoom Selfie"
                className="w-full h-auto max-h-[70vh] object-contain mx-auto"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-zinc-400 pt-1">
              <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                <ShieldCheck className="w-4 h-4" />
                Foto registrada no ponto
              </span>
              <button
                type="button"
                onClick={() => setZoomPhoto(null)}
                className="text-xs font-semibold text-zinc-400 hover:text-foreground"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
      {adjustingPonto && <PontoAdjustmentModal key={adjustingPonto.id} ponto={adjustingPonto} onClose={() => setAdjustingPonto(null)} onSaved={async () => { await refreshWorkspace(); toast('Ajuste confirmado na base central, com histórico preservado.', 'success'); }} />}

    </div>
  );
}
