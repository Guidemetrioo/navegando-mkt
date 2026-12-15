'use client';

import dynamic from 'next/dynamic';
import React, { useState } from 'react';
import { isFinanceMember } from '@/lib/workspace';
import { canUserAccessView } from '@/lib/auth-users';
import { IS_DEMO } from '@/lib/app-mode';
import { ProductionLogin } from '@/components/auth/ProductionLogin';
import { WorkspaceStatus } from '@/components/layout/WorkspaceStatus';
import { DesignSelector } from '@/components/design/DesignSelector';
import { AgendaProvider, useAgenda } from '@/context/AgendaContext';
import { AppSidebar } from '@/components/layout/AppSidebar';
import { NavegandoLogo } from '@/components/brand/NavegandoLogo';
const EditingControlView = dynamic(() => import('@/components/editing/EditingControlView').then(module=>module.EditingControlView),{loading:()=> <p className="p-5 text-sm">Carregando controle de edição…</p>});
const ExecutiveDashboardView = dynamic(() => import('@/components/dashboard/ExecutiveDashboardView').then(module => module.ExecutiveDashboardView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const EmployeeWelcomeDashboard = dynamic(() => import('@/components/dashboard/ControlCenterDashboard').then(module => module.ControlCenterDashboard), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
import { LoginCheckInView } from '@/components/auth/LoginCheckInView';
const ProductionReportsView = dynamic(() => import('@/components/reports/ProductionReportsView').then(module => module.ProductionReportsView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const BriefingView = dynamic(() => import('@/components/briefing/BriefingView').then(module => module.BriefingView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const ReembolsosView = dynamic(() => import('@/components/reembolsos/ReembolsosView').then(module => module.ReembolsosView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const FeedbackView = dynamic(() => import('@/components/feedback/FeedbackView').then(module => module.FeedbackView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const ClientsView = dynamic(() => import('@/components/clients/ClientsView').then(module => module.ClientsView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const BackupSafetyView = dynamic(() => import('@/components/backup/BackupSafetyView').then(module => module.BackupSafetyView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const ContentAnalyticsView = dynamic(() => import('@/components/content/ContentAnalyticsView').then(module => module.ContentAnalyticsView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const MonthView = dynamic(() => import('@/components/agenda/MonthView').then(module => module.MonthView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const WeekView = dynamic(() => import('@/components/agenda/WeekView').then(module => module.WeekView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const RosterView = dynamic(() => import('@/components/agenda/RosterView').then(module => module.RosterView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const MyAgendaView = dynamic(() => import('@/components/agenda/MyAgendaView').then(module => module.MyAgendaView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const PontoView = dynamic(() => import('@/components/ponto/PontoView').then(module => module.PontoView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const BancoDeHorasView = dynamic(() => import('@/components/banco-horas/BancoDeHorasView').then(module => module.BancoDeHorasView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const FinancialControlView = dynamic(() => import('@/components/financial/FinancialControlView').then(module => module.FinancialControlView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
const WhatsAppAutomationView = dynamic(() => import('@/components/whatsapp/WhatsAppAutomationView').then(module => module.WhatsAppAutomationView), { loading: () => <p role="status" className="p-5 text-sm text-[var(--ui-muted)]">Carregando tela…</p> });
import { DateNavigator } from '@/components/agenda/DateNavigator';
import { EmployeeFilter } from '@/components/agenda/EmployeeFilter';
import { TypeLegend } from '@/components/agenda/TypeLegend';
const DayDetailModal = dynamic(() => import('@/components/modals/DayDetailModal').then(module => module.DayDetailModal), {});
const EventModal = dynamic(() => import('@/components/modals/EventModal').then(module => module.EventModal), {});
const PontoModal = dynamic(() => import('@/components/modals/PontoModal').then(module => module.PontoModal), {});
const DeliverableModal = dynamic(() => import('@/components/modals/DeliverableModal').then(module => module.DeliverableModal), {});
const ClientModal = dynamic(() => import('@/components/modals/ClientModal').then(module => module.ClientModal), {});
const CommandPaletteModal = dynamic(() => import('@/components/modals/CommandPaletteModal').then(module => module.CommandPaletteModal), {});
import { ArrowLeft, CheckCircle2, Calendar, Columns, Table2, UserCheck, Camera, Plus, Building, FolderOpen, ChevronDown, Search, X } from 'lucide-react';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { EmployeeBadge } from '@/components/agenda/EmployeeBadge';

function AgendaMainContent() {
  const {
    currentView,
    setCurrentView,
    goBackView,
    canGoBackView,
    isAuthenticated,
    syncStatus,
    syncMessage,
    retrySync,
    userRole,
    employees,
    loggedEmployeeId,
    openPontoModal,
    openNewEventModal,
    openClientModal,
    agendaSearch,
    setAgendaSearch,
    filteredEvents,
    dayDetailDate, isEventModalOpen, isPontoModalOpen, isDeliverableModalOpen, isClientModalOpen,
  } = useAgenda();
  const [showAgendaFilters, setShowAgendaFilters] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isQuickActionOpen, setIsQuickActionOpen] = useState(false);
  const menuTrigger = React.useRef<HTMLElement | null>(null);
  const workspaceScroll = React.useRef<HTMLDivElement | null>(null);
  const goHome = () => {
    setIsQuickActionOpen(false);
    setCurrentView(isFinanceMember(loggedEmployeeId) ? 'financeiro' : 'home');
    workspaceScroll.current?.scrollTo({ top: 0, behavior: 'instant' });
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openMobileMenu = () => {
    menuTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIsQuickActionOpen(false);
    setIsMobileNavOpen(true);
  };

  React.useEffect(() => {
    if (!isMobileNavOpen) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeMenu = () => setIsMobileNavOpen(false);
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
      if (event.key === 'Tab') {
        const panel = document.getElementById('workspace-navigation');
        const items = Array.from(panel?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled)') || []).filter(item => item.getClientRects().length > 0);
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && (document.activeElement === first || !panel?.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !panel?.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
      }
    };
    const handleResize = () => {
      if (desktop.matches) closeMenu();
    };
    const handleVisibility = () => { if (document.visibilityState === 'hidden') closeMenu(); };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.getElementById('workspace-navigation')?.querySelector('nav')?.scrollTo(0, 0);
    document.getElementById('close-workspace-navigation')?.focus();
    window.addEventListener('keydown', handleEscape);
    window.addEventListener('popstate', closeMenu);
    window.addEventListener('pageshow', closeMenu);
    document.addEventListener('visibilitychange', handleVisibility);
    desktop.addEventListener('change', handleResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('popstate', closeMenu);
      window.removeEventListener('pageshow', closeMenu);
      document.removeEventListener('visibilitychange', handleVisibility);
      desktop.removeEventListener('change', handleResize);
      if (!desktop.matches) menuTrigger.current?.focus();
    };
  }, [isMobileNavOpen]);

  React.useEffect(() => {
    if (window.matchMedia('(max-width: 1023.98px)').matches) window.scrollTo(0, 0);
  }, [currentView]);

  // Atalho global Ctrl+K / Cmd+K
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isMobileNavOpen && (e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileNavOpen]);

  const currentMember = employees.find((e) => e.id === loggedEmployeeId) || (IS_DEMO ? employees[0] : null);

  // Se não estiver autenticado, exige o Ponto Eletrônico de Entrada com Foto e GPS
  if (!isAuthenticated) {
    return IS_DEMO ? <LoginCheckInView /> : <ProductionLogin loading={syncStatus==='loading'} feedback={syncMessage} onRetry={retrySync} />;
  }

  const isCalendarView =
    currentView === 'mes' ||
    currentView === 'semana' ||
    currentView === 'minha-agenda';

  return (
    <div className="crm-shell min-h-screen flex w-full bg-[var(--ui-page)] text-zinc-100 selection:bg-[var(--ui-accent)]/30 relative overflow-x-hidden">
      {/* Luz ambiente dourada/laranja da marca Navegando */}
      <div className="fixed top-0 right-1/4 w-[480px] h-[480px] bg-[var(--ui-accent)]/10 rounded-full blur-[160px] pointer-events-none -z-0" />
      <div className="fixed bottom-0 left-1/3 w-[360px] h-[360px] bg-[var(--ui-accent)]/5 rounded-full blur-[140px] pointer-events-none -z-0" />

      {/* 1. Pro Sidebar Fixa / Navegação Principal */}
      <AppSidebar
        isMobileOpen={isMobileNavOpen}
        onCloseMobile={() => setIsMobileNavOpen(false)}
      />

      {/* 2. Área de Trabalho Principal */}
      <div ref={workspaceScroll} className="crm-content flex-1 flex flex-col min-w-0 overflow-y-auto relative z-10" inert={isMobileNavOpen}>
        {/* Barra Superior de Status & Breadcrumb com Glassmorphism */}
        <header className="crm-header h-14 border-b border-[var(--ui-border)] bg-[var(--ui-page)]/85 backdrop-blur-xl px-3 sm:px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="mobile-context-header lg:hidden">
            <button type="button" onClick={goBackView} disabled={!canGoBackView} aria-label="Voltar à tela anterior" className="mobile-context-back disabled:opacity-30"><ArrowLeft size={18} /><span>Voltar</span></button>
            <button type="button" onClick={goHome} className="mobile-context-brand" aria-label="Navegando marketing — início">Navegando marketing</button>
            <button type="button" onClick={goHome} className="mobile-context-logo" aria-label="Ir ao início"><NavegandoLogo variant="symbol" size="sm" /></button>
          </div>
          <div className="crm-breadcrumb hidden lg:flex items-center gap-2 text-xs min-w-0">
            {canGoBackView && <button type="button" onClick={goBackView} className="min-h-11 min-w-11 shrink-0 rounded-xl flex items-center justify-center text-[var(--ui-accent)] hover:bg-white/5" aria-label="Voltar à tela anterior" title="Voltar"><ArrowLeft size={18} /></button>}
            <button type="button" onClick={goHome} className="hidden -ml-1 min-h-11 min-w-11 shrink-0 rounded-xl px-2 text-xs font-semibold text-[var(--ui-accent)]" aria-label="Ir para o início">Início</button>
            <button type="button" onClick={goHome} className="lg:hidden min-h-11 text-sm font-bold whitespace-nowrap" aria-label="Navegando marketing — início">Navegando marketing</button>
            <NavegandoLogo className="crm-header-logo hidden lg:block" variant="symbol" size="sm" />
            <span className="font-extrabold text-[var(--ui-accent)] tracking-wider hidden sm:inline text-[11px]">NAVEGANDO MKT</span>
            <span className="text-zinc-700 hidden sm:inline">/</span>
            <span className="crm-current-view hidden lg:block font-bold text-foreground truncate text-xs sm:text-sm">
              {currentView === 'home' && 'Visão geral'}
              {currentView === 'dashboard' && 'Indicadores'}
              {currentView === 'mes' && 'Agenda Mensal'}
              {currentView === 'semana' && 'Agenda Semanal'}
              {currentView === 'escala' && 'Agenda da equipe'}
              {currentView === 'minha-agenda' && 'Minha Agenda'}
              {currentView === 'ponto' && 'Ponto & GPS'}
              {currentView === 'banco-horas' && 'Banco de Horas'}
              {currentView === 'relatorios' && 'Relatórios de Produção'}
              {currentView === 'briefing' && 'Briefing'}
              {currentView === 'reembolsos' && 'Reembolsos'}
              {currentView === 'feedback' && 'Feedback'}
              {currentView === 'clientes' && 'Restaurantes'}
              {currentView === 'metricas-reels' && 'Análise de Conteúdo'}
              {currentView === 'controle-edicao' && 'Controle de edição'}
              {currentView === 'financeiro' && 'Controle Financeiro'}
              {currentView === 'whatsapp' && 'Automação WhatsApp D-1'}
              {currentView === 'backups' && 'Segurança & Backup'}
            </span>
          </div>

          <div className="crm-header-actions hidden lg:flex items-center gap-2 sm:gap-3">
            <DesignSelector />
            {/* Menu de Ação Rápida: + Criar com gradiente Navegando */}
            <div className={userRole === 'admin' ? 'hidden lg:block relative' : 'hidden'}>
              <button
                type="button"
                onClick={() => userRole==='admin' ? setIsQuickActionOpen(!isQuickActionOpen) : openPontoModal()}
                aria-expanded={userRole === 'admin' ? isQuickActionOpen : undefined}
                className="gradient-cta flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-foreground font-bold text-xs shadow-md transition-all hover:scale-105 active:scale-95 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{userRole==='admin' ? 'Criar' : 'Bater ponto'}</span>
                <ChevronDown className="w-3 h-3 text-foreground/80" />
              </button>

              {isQuickActionOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setIsQuickActionOpen(false)}
                  />
                  <div className="absolute right-0 top-full mt-2 w-56 rounded-2xl bg-[var(--ui-surface)]/95 backdrop-blur-xl border border-[var(--ui-border)] p-1.5 shadow-2xl z-40 flex flex-col gap-1 text-xs animate-in fade-in zoom-in-95 duration-100">
                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickActionOpen(false);
                        openNewEventModal();
                      }}
                      className="flex items-center gap-2.5 p-2 rounded-xl text-zinc-300 hover:text-foreground hover:bg-white/5 transition-colors cursor-pointer text-left"
                    >
                      <Calendar className="w-4 h-4 text-[var(--ui-accent)]" />
                      <div>
                        <span className="font-bold block">Nova Gravação</span>
                        <span className="text-[10px] text-zinc-400">Escalar dupla e horário</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickActionOpen(false);
                        setCurrentView('briefing');
                      }}
                      className="flex items-center gap-2.5 p-2 rounded-xl text-zinc-300 hover:text-foreground hover:bg-[var(--ui-hover)] transition-colors cursor-pointer text-left"
                    >
                      <FolderOpen className="w-4 h-4 text-[#38bdf8]" />
                      <div>
                        <span className="font-bold block">Novo Briefing Criativo</span>
                        <span className="text-[10px] text-zinc-400">Gerar roteiro A4 & PDF</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickActionOpen(false);
                        openClientModal();
                      }}
                      className="flex items-center gap-2.5 p-2 rounded-xl text-zinc-300 hover:text-foreground hover:bg-[var(--ui-hover)] transition-colors cursor-pointer text-left"
                    >
                      <Building className="w-4 h-4 text-amber-400" />
                      <div>
                        <span className="font-bold block">Novo Restaurante</span>
                        <span className="text-[10px] text-zinc-400">Cadastrar restaurante</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickActionOpen(false);
                        openPontoModal();
                      }}
                      className="flex items-center gap-2.5 p-2 rounded-xl text-zinc-300 hover:text-foreground hover:bg-[var(--ui-hover)] transition-colors cursor-pointer text-left border-t border-[var(--ui-border)] pt-1.5"
                    >
                      <Camera className="w-4 h-4 text-emerald-400" />
                      <div>
                        <span className="font-bold block">Bater Ponto & GPS</span>
                        <span className="text-[10px] text-zinc-400">Registro presencial</span>
                      </div>
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Avatar do Usuário */}
            {currentMember && (
              <div className="flex items-center gap-1.5">
                <span className="hidden lg:inline-flex"><EmployeeBadge employee={currentMember} size="sm" showName={false} /></span>
              </div>
            )}

            {/* Indicador de Persistência Segura */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{syncStatus === 'saved' ? 'Sistema Operacional Ativo' : syncStatus === 'pending' ? 'Salvando alterações...' : syncStatus === 'loading' ? 'Conectando à base...' : 'Sincronização requer atenção'}</span>
            </div>
            <button type="button" onClick={goHome} className="lg:hidden flex min-h-11 min-w-11 items-center justify-center" aria-label="Ir ao início"><NavegandoLogo variant="symbol" size="sm" /></button>
          </div>
        </header>

        <WorkspaceStatus />
        {/* Conteúdo Central */}
        <main className="crm-workspace p-3 sm:p-6 md:p-8 pb-28 lg:pb-8 max-w-7xl w-full mx-auto flex flex-col gap-4 sm:gap-5 flex-1">

          {/* Sub-header de Navegação de Datas se estiver nas abas de agenda */}
          {isCalendarView && (
            <div className="flex flex-col gap-3">
              {/* Seletor de Visão de Agenda */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="inline-flex p-1 bg-[var(--ui-surface)] rounded-xl border border-[var(--ui-border)] gap-1 overflow-x-auto max-w-full">
                  <button
                    type="button"
                    onClick={() => setCurrentView('mes')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      currentView === 'mes'
                        ? 'bg-[var(--ui-border)] text-foreground shadow-sm'
                        : 'text-zinc-400 hover:text-foreground'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Mês</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentView('semana')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      currentView === 'semana'
                        ? 'bg-[var(--ui-border)] text-foreground shadow-sm'
                        : 'text-zinc-400 hover:text-foreground'
                    }`}
                  >
                    <Columns className="w-3.5 h-3.5" />
                    <span>Semana</span>
                  </button>
                  {canUserAccessView(currentMember?.funcao, 'escala', loggedEmployeeId) && (<button
                    type="button"
                    onClick={() => setCurrentView('escala')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap text-zinc-400 hover:text-foreground"
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Escala da Equipe</span>
                  </button>)}
                  <button
                    type="button"
                    onClick={() => setCurrentView('minha-agenda')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      currentView === 'minha-agenda'
                        ? 'bg-[var(--ui-border)] text-foreground shadow-sm'
                        : 'text-zinc-400 hover:text-foreground'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Minha Agenda</span>
                  </button>
                </div>

                <div className={currentView === 'mes' || currentView === 'minha-agenda' ? 'hidden lg:block' : ''}><DateNavigator /></div>
              </div>

              {/* Barra de Pesquisa + Filtro por Funcionário e Legenda */}
              <div className="pt-2 border-t border-[var(--ui-border)]/60 flex flex-col gap-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={agendaSearch}
                      onChange={(e) => setAgendaSearch(e.target.value)}
                      placeholder={
                        userRole === 'admin'
                          ? 'Pesquisar restaurante, local ou equipe...'
                          : 'Pesquisar restaurante ou local...'
                      }
                      aria-label="Pesquisar compromissos na agenda"
                      className="w-full pl-8 pr-8 py-1.5 rounded-xl bg-[var(--ui-surface)] border border-[var(--ui-border)] focus:border-[var(--ui-accent)] focus:outline-none text-xs text-foreground placeholder:text-zinc-500 transition-colors"
                    />
                    {agendaSearch && (
                      <button
                        type="button"
                        onClick={() => setAgendaSearch('')}
                        aria-label="Limpar pesquisa"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-foreground cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {agendaSearch.trim() && (
                    <span className="text-[11px] text-zinc-400">
                      {filteredEvents.length} {filteredEvents.length === 1 ? 'resultado' : 'resultados'}
                    </span>
                  )}
                </div>
                <button type="button" className="sm:hidden min-h-11 text-xs text-[var(--ui-accent)] text-left" aria-expanded={showAgendaFilters} aria-controls="agenda-team-filters" onClick={() => setShowAgendaFilters(value => !value)}>{showAgendaFilters ? 'Ocultar filtros' : 'Filtrar equipe e tipos'}</button>
                <div id="agenda-team-filters" className={`${showAgendaFilters ? 'flex' : 'hidden'} sm:flex flex-col gap-2`}><EmployeeFilter /><TypeLegend /></div>
              </div>
            </div>
          )}

          {/* Renderização da Visão Ativa */}
          <div className="flex-1">
            {currentView === 'home' && <EmployeeWelcomeDashboard />}
            {currentView === 'dashboard' && <ExecutiveDashboardView />}
            {currentView === 'mes' && <MonthView />}
            {currentView === 'semana' && <WeekView />}
            {currentView === 'escala' && <RosterView />}
            {currentView === 'minha-agenda' && <MyAgendaView />}
            {currentView === 'ponto' && <PontoView />}
            {currentView === 'banco-horas' && <BancoDeHorasView />}
            {currentView === 'relatorios' && <ProductionReportsView />}
            {currentView === 'briefing' && <BriefingView />}
            {currentView === 'controle-edicao' && canUserAccessView(currentMember?.funcao, currentView, loggedEmployeeId) && <EditingControlView />}
            {currentView === 'reembolsos' && <ReembolsosView />}
            {currentView === 'feedback' && <FeedbackView />}
            {currentView === 'clientes' && <ClientsView />}
            {currentView === 'metricas-reels' && canUserAccessView(currentMember?.funcao, currentView, loggedEmployeeId) && <ContentAnalyticsView />}
            {currentView === 'backups' && <BackupSafetyView />}
            {currentView === 'financeiro' && <FinancialControlView />}
            {currentView === 'whatsapp' && <WhatsAppAutomationView />}
          </div>
        </main>
      </div>

      {/* 3. Barra de Navegação Inferior Fixa para Mobile (polegar fácil) */}
      <MobileBottomNav onOpenMenu={openMobileMenu} menuOpen={isMobileNavOpen} />

      {/* Modais Globais do Sistema */}
      {dayDetailDate && <DayDetailModal />}
      {isEventModalOpen && <EventModal />}
      {isPontoModalOpen && <PontoModal />}
      {isDeliverableModalOpen && <DeliverableModal />}
      {isClientModalOpen && <ClientModal />}
      {isCommandPaletteOpen && <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
      />}
    </div>
  );
}

export default function Page() {
  return (
    <AgendaProvider>
      <AgendaMainContent />
    </AgendaProvider>
  );
}

