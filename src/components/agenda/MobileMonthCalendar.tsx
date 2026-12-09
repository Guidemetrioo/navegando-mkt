'use client';

import { useState } from 'react';
import { useAgenda } from '@/context/AgendaContext';
import { MONTH_NAMES, formatTimeClean, todayInSaoPaulo } from '@/lib/date-utils';
import { EVENT_TYPE_LABELS } from '@/types/database';
import { Camera, Navigation, ChevronLeft, ChevronRight, Plus } from 'lucide-react';

export function MobileMonthCalendar({ selfOnly = false }: { selfOnly?: boolean }) {
  const { currentDate, filteredEvents, employees, loggedEmployeeId, setDate, openEditEventModal, openNewEventModal, openPontoModal, canManage } = useAgenda();
  const [selected, setSelected] = useState('');
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const today = todayInSaoPaulo();
  const chosen = selected.startsWith(prefix) ? selected : today.startsWith(prefix) ? today : `${prefix}-01`;
  const days = new Date(year, month + 1, 0).getDate();
  const offset = new Date(year, month, 1).getDay();
  const cells = Array.from({ length: Math.ceil((days + offset) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1;
    return day > 0 && day <= days ? day : null;
  });
  const events = filteredEvents.filter(event => event.status !== 'cancelado' && (!selfOnly || (event.assigned_employee_ids || []).includes(loggedEmployeeId)));
  const changeMonth = (delta: number) => setDate(new Date(year, month + delta, 1));
  const agenda = events.filter(event => event.data === chosen).sort((a,b) => a.hora_inicio.localeCompare(b.hora_inicio));
  const selectedLabel = new Intl.DateTimeFormat('pt-BR', { weekday:'long', day:'numeric', month:'long', timeZone:'America/Sao_Paulo' }).format(new Date(`${chosen}T12:00:00-03:00`));

  return (
    <section className="mobile-month mobile-month-minimal lg:hidden" aria-label="Calendário mensal no celular">
      <div className="mobile-month-heading">
        <div><h1>Agenda</h1><p>{MONTH_NAMES[month]} {year}</p></div>
        {canManage && <button type="button" className="mobile-month-create" onClick={() => openNewEventModal(chosen)} aria-label="Novo agendamento"><Plus size={23} /></button>}
      </div>
      <div className="mobile-month-navigation">
        <button type="button" onClick={() => changeMonth(-1)} aria-label="Mês anterior"><ChevronLeft size={18} /></button>
        <button type="button" onClick={() => changeMonth(1)} aria-label="Próximo mês"><ChevronRight size={18} /></button>
      </div>
      <div className="mobile-calendar-weekdays" aria-hidden="true">
        {['D','S','T','Q','Q','S','S'].map((day,index) => <span key={index}>{day}</span>)}
      </div>
      <div className="mobile-calendar-grid">
        {cells.map((day,index) => {
          if (!day) return <div className="mobile-calendar-blank" key={`blank-${index}`} aria-hidden="true" />;
          const iso = `${prefix}-${String(day).padStart(2,'0')}`;
          const dayEvents = events.filter(event => event.data === iso).sort((a,b) => a.hora_inicio.localeCompare(b.hora_inicio));
          const count = dayEvents.length;
          const first = dayEvents[0];
          return <button key={iso} type="button" className="mobile-calendar-day" data-today={iso===today} data-selected={iso===chosen} data-past={iso < today}
            aria-current={iso===today ? 'date' : undefined} aria-pressed={iso===chosen}
            aria-label={`${day} de ${MONTH_NAMES[month]}, ${count} compromissos${first ? `: ${dayEvents.map(e => e.client?.nome || e.local || 'Compromisso').join(', ')}` : ''}`} onClick={() => setSelected(iso)}>
            <span className="calendar-day-number">{day}</span>
            <span className="mobile-day-appointments">{dayEvents.map(event => <span className="mobile-day-preview" key={event.id} title={`${event.hora_inicio.slice(0,5)} - ${event.client?.nome || event.local || 'Compromisso'}`}>
              <time>{event.hora_inicio.slice(0,5)}</time><span>{event.client?.nome || event.local || 'Compromisso'}</span>
            </span>)}</span>
            <span className="mobile-calendar-markers" aria-hidden="true">{Array.from({length:Math.min(count,3)},(_,i)=><span key={i} />)}</span>
          </button>;
        })}
      </div>
      <section className="mobile-selected-agenda" aria-live="polite" aria-label="Compromissos do dia selecionado">
        <div className="mobile-selected-heading"><h2>{selectedLabel}</h2><span>{agenda.length} {agenda.length===1 ? 'compromisso' : 'compromissos'}</span></div>
        {agenda.length===0 && <p className="mobile-selected-empty">Sem compromissos neste dia.</p>}
        {agenda.map(event => {
          const names = (event.assigned_employee_ids || []).map(id => employees.find(employee => employee.id===id)?.nome).filter(Boolean);
          const briefingDone = Boolean(event.briefing_gravacao?.trim() || event.briefing_videos?.length);
          return <article key={event.id} className="mobile-agenda-appointment" data-type={event.tipo}>
            <button type="button" className="mobile-appointment-summary" onClick={() => openEditEventModal(event)}>
            <time>{formatTimeClean(event.hora_inicio)} – {formatTimeClean(event.hora_fim)}</time>
            <strong>{event.client?.nome || event.local || 'Compromisso'}</strong>
            <span>{EVENT_TYPE_LABELS[event.tipo] || 'Compromisso'}{event.local ? ` · ${event.local}` : ''}</span>
            <span className="mobile-appointment-team">{names.length ? names.join(' · ') : 'Equipe não definida'}</span>
            <small>{briefingDone ? 'Briefing disponível' : 'Briefing pendente'}</small>
            </button>
            <div className="mobile-appointment-actions">
              <button type="button" onClick={() => openPontoModal(event.client_id, event.id, 'entrada')} aria-label={`Check-in em ${event.client?.nome || event.local || 'compromisso'}`}>
                <Camera size={16} aria-hidden="true" /><span>Check-in Aqui</span>
              </button>
              {event.client?.endereco && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.client.endereco)}`} target="_blank" rel="noopener noreferrer" aria-label={`Como chegar a ${event.client.nome}`}>
                <Navigation size={16} aria-hidden="true" /><span>Como chegar</span>
              </a>}
            </div>
          </article>;
        })}
      </section>
    </section>
  );
}
