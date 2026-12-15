'use client';

import { restoreFinancialFields } from '@/lib/financial-undo';
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Employee,
  Client,
  EventItem,
  TeamRole,
  UserRole,
  ConflictRecord,
  ReelMetric,
  ClientMention,
  ClientSocialAccount,
  PontoRegistro,
  PontoTipo,
  PontoStatus,
  AtestadoMedico,
  MediaDeliverable,
  DeliverableStatus,
  DeliverableFormat,
  RelatorioFilmmaker,
  DespesaGravacao,
  TransacaoFinanceira,
  TransacaoStatus,
  StatusDespesa,
  FuncionarioSalario,
  WhatsAppConfig,
  WhatsAppMessageLog,
} from '@/types/database';
import { INITIAL_EMPLOYEES } from '@/lib/supabase/mock-data';
import { whatsappConnection, normalizeWhatsAppPhone, validPairingCode } from '@/lib/whatsapp-connection';
import { INITIAL_WHATSAPP_CONFIG } from '@/lib/supabase/mock-whatsapp-data';
import { findEventConflicts } from '@/lib/conflicts';
import { createClient } from '@/lib/supabase/client';
import { useBrowserViewHistory } from '@/hooks/useBrowserViewHistory';
import { IS_DEMO } from '@/lib/app-mode';
import { FEEDBACK_REVIEWER_ID } from '@/lib/feedback';
import { buildDefaultSalario } from '@/lib/financial-insights';
import { enumerateIsoDates } from '@/lib/date-utils';
import { useCentralWorkspace, SyncStatus } from '@/hooks/useCentralWorkspace';
import { isFinanceMember, isManager, isSelfOnlyRole, isReadOnlyViewer, isEventAssignedToMember, Workspace, Member } from '@/lib/workspace';
import { formatDateIso, parseDateIso, todayInSaoPaulo } from '@/lib/date-utils';
import {
  STORAGE_KEYS,
  loadFromStorage,
  saveToStorage,
  downloadSystemBackup,
  parseBackupFile,
} from '@/lib/storage-backup';
import { ToastContainer, ToastItem, ToastType } from '@/components/ui/Toast';
import { verifyCredentials, canUserAccessView } from '@/lib/auth-users';
import { BancoHorasLancamento, generateBalancedMonthlyRoster } from '@/lib/clt-roster-engine';

export type AgendaView =
  | 'home'
  | 'dashboard'
  | 'mes'
  | 'semana'
  | 'escala'
  | 'minha-agenda'
  | 'ponto'
  | 'banco-horas'
  | 'relatorios'
  | 'arquivos'
  | 'clientes'
  | 'briefing'
  | 'reembolsos'
  | 'feedback'
  | 'controle-edicao'
  | 'metricas-reels'
  | 'mural-ugc'
  | 'backups'
  | 'financeiro'
  | 'whatsapp';

interface AgendaContextType {
  // Dados Agenda
  employees: Employee[];
  clients: Client[];
  events: EventItem[];
  filteredEvents: EventItem[];

  // Dados Ponto Eletrônico & Geolocalização
  pontos: PontoRegistro[];
  addPonto: (novo: Omit<PontoRegistro, 'id' | 'created_at'>) => PontoRegistro;
  atestados: AtestadoMedico[];
  addAtestado: (novo: Omit<AtestadoMedico, 'id' | 'created_at' | 'status'>) => AtestadoMedico;
  abonarAtestado: (id: string) => void;
  isPontoModalOpen: boolean;
  pontoModalConfig: { preselectedClientId?: string; preselectedEventId?: string; tipo?: PontoTipo } | null;
  openPontoModal: (preselectedClientId?: string, preselectedEventId?: string, tipo?: PontoTipo) => void;
  closePontoModal: () => void;

  // Central de Arquivos & Entregáveis (DAM)
  deliverables: MediaDeliverable[];
  addDeliverable: (item: Omit<MediaDeliverable, 'id' | 'created_at'>) => MediaDeliverable;
  updateDeliverable: (id: string, patch: Partial<MediaDeliverable>) => void;
  updateDeliverableStatus: (id: string, status: DeliverableStatus, observacao?: string) => void;
  deleteDeliverable: (id: string) => void;
  isDeliverableModalOpen: boolean;
  deliverableModalClientId: string | null;
  editingDeliverable: MediaDeliverable | null;
  openDeliverableModal: (clientId?: string) => void;
  openEditDeliverableModal: (deliverable: MediaDeliverable) => void;
  closeDeliverableModal: () => void;

  // Gestão de Clientes / Restaurantes
  addClient: (client: Omit<Client, 'id'>) => Client;
  updateClient: (id: string, clientData: Partial<Client>) => void;
  deleteClient: (id: string) => void;
  isClientModalOpen: boolean;
  editingClient: Client | null;
  openClientModal: (client?: Client) => void;
  closeClientModal: () => void;

  // Segurança, Persistência & Backup
  isDataSaved: boolean;
  syncStatus: SyncStatus;
  syncMessage: string;
  savedDraftsCount: number;
  retrySync: () => void;
  exportPendingDraft: () => void;
  reloadWorkspace: () => void;
  refreshWorkspace: () => Promise<void>;
  exportSystemBackup: () => void;
  restoreSystemBackup: (file: File) => Promise<boolean>;
  resetToInitialData: () => void;

  // Dados Social & Instagram
  reels: ReelMetric[];
  mentions: ClientMention[];
  socialAccounts: ClientSocialAccount[];
  selectedRestaurantId: string | null;
  setSelectedRestaurantId: (id: string | null) => void;
  toggleMentionReposted: (mentionId: string) => void;
  simulateNewMention: () => void;
  addReel: (reel: Omit<ReelMetric, 'id'>) => ReelMetric;
  deleteReel: (id: string) => void;
  addMention: (mention: Omit<ClientMention, 'id'>) => ClientMention;
  deleteMention: (id: string) => void;

  // Navegação
  currentDate: Date;
  currentView: AgendaView;
  setCurrentView: (view: AgendaView) => void;
  goBackView: () => void;
  canGoBackView: boolean;
  navigate: (direction: 'prev' | 'next' | 'today') => void;
  setDate: (date: Date) => void;

  // Filtros
  selectedEmployeeIds: string[];
  setSelectedEmployeeIds: (ids: string[]) => void;
  toggleEmployeeFilter: (id: string) => void;
  clearEmployeeFilter: () => void;
  isEmployeeSelected: (id: string) => boolean;
  agendaSearch: string;
  setAgendaSearch: (query: string) => void;

  // Modais de Agenda
  isEventModalOpen: boolean;
  editingEvent: EventItem | null;
  dayDetailDate: string | null;
  openNewEventModal: (defaultDate?: string) => void;
  openEditEventModal: (event: EventItem) => void;
  closeEventModal: () => void;
  openDayDetailModal: (dateIso: string) => void;
  closeDayDetailModal: () => void;

  // Ações CRUD Evento & Relatório do Filmmaker
  saveEvent: (eventData: Omit<EventItem, 'id'> & { id?: string; endDate?: string }, allowConflictOverride?: boolean) => { success: boolean; conflicts?: ConflictRecord[] };
  deleteEvent: (id: string) => void;
  saveEventReport: (eventId: string, report: RelatorioFilmmaker) => void;
  autoGenerateMonthlyRoster: (year: number, month: number, mode: 'only_incomplete' | 'rebalance_all') => { assignedCount: number; summaryMessage: string };
  updateEventTeamAssignment: (eventId: string, newEmployeeIds: string[]) => void;
  bancoHorasLancamentos: BancoHorasLancamento[];
  addBancoHorasLancamento: (novo: Omit<BancoHorasLancamento, 'id' | 'created_at'>) => BancoHorasLancamento;
  deleteBancoHorasLancamento: (id: string) => void;

  // Permissões e Autenticação
  userRole: UserRole;
  setUserRole: (role: UserRole) => void;
  loggedEmployeeId: string;
  setLoggedEmployeeId: (id: string) => void;
  isSupabaseConnected: boolean;
  theme: 'dark' | 'light';
  setTheme: (t: 'dark' | 'light') => void;
  toggleTheme: () => void;
  toast: (message: string, type?: ToastType) => void;
  isViewerOnly: boolean;

  // Autenticação & Ponto Obrigatório no Login
  isAuthenticated: boolean;
  setIsAuthenticated: (val: boolean) => void;
  lastLoginPonto: PontoRegistro | null;
  loginWithCheckIn: (
    employeeId: string,
    password: string,
    pontoData: {
      photoUrl?: string;
      lat?: number;
      lng?: number;
      address?: string;
      accuracy?: number;
      distancia_metros?: number;
      clientId?: string;
      status_localizacao?: PontoStatus;
      tipo?: PontoTipo;
      observacao?: string;
    }
  ) => { success: boolean; error?: string };
  loginDirect: (employeeId: string, password: string) => { success: boolean; error?: string };
  logout: () => void;
  canManage: boolean;
  canManageFinance: boolean;

  // Gestão Financeira (Acesso Exclusivo Gestores)
  transacoes: TransacaoFinanceira[];
  salarios: FuncionarioSalario[];
  allDespesasGravacao: DespesaGravacao[];
  addTransacao: (tr: Omit<TransacaoFinanceira, 'id' | 'created_at'>) => TransacaoFinanceira;
  updateTransacaoStatus: (id: string, status: TransacaoStatus, dataPagamento?: string) => void;
  deleteTransacao: (id: string) => void;
  addDespesaGravacao: (despesa: Omit<DespesaGravacao, 'id' | 'created_at'>, receiptId?: string) => DespesaGravacao;
  updateDespesaStatus: (id: string, status: StatusDespesa, obs?: string) => void;
  updateSalario: (employeeId: string, patch: Partial<FuncionarioSalario>) => void;
  markSalarioPago: (employeeId: string) => void;

  // WhatsApp & Automação de Confirmação
  whatsappConfig: WhatsAppConfig;
  whatsappLogs: WhatsAppMessageLog[];
  updateWhatsAppConfig: (patch: Partial<WhatsAppConfig>) => void;
  checkAndSendD1Reminders: () => Promise<{ sentCount: number; messages: string[] }>;
  sendManualWhatsAppConfirmation: (eventId: string) => Promise<boolean>;
  processClientWhatsAppReply: (eventId: string, replyText: string) => { status: 'confirmado' | 'remarcar' | 'outro'; message: string };
  connectWhatsApp: () => Promise<void>;
  requestWhatsAppPairingCode: (phoneNumber: string) => Promise<{ success: boolean; code?: string; error?: string }>;
  disconnectWhatsApp: () => void;
}

const AgendaContext = createContext<AgendaContextType | null>(null);

export function AgendaProvider({ children }: { children: React.ReactNode }) {
  // Theme
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('theme-dark', next === 'dark');
      document.documentElement.classList.toggle('theme-light', next === 'light');
      return next;
    });
  };

  // State principal Agenda
  const [employees, setEmployees] = useState<Employee[]>(IS_DEMO ? INITIAL_EMPLOYEES : []);
  const [clients, setClients] = useState<Client[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [agendaSearch, setAgendaSearch] = useState<string>('');

  // State Central de Arquivos & Entregáveis (DAM)
  const [deliverables, setDeliverables] = useState<MediaDeliverable[]>([]);
  const [isDeliverableModalOpen, setIsDeliverableModalOpen] = useState(false);
  const [deliverableModalClientId, setDeliverableModalClientId] = useState<string | null>(null);
  const [editingDeliverable, setEditingDeliverable] = useState<MediaDeliverable | null>(null);

  // Sistema de Notificações Toast
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, type: ToastType = 'success', action?: ToastItem['action']) => {
    if (!IS_DEMO && type === 'success' && /salv|registrad|atualizad|adicionad|removid/i.test(message)) { message += ' Aguarde a confirmação da base central.'; type = 'info'; }
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type, action }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, action ? 15000 : 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // State Modal de Clientes
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);

  // Status de Persistência
  const [isDataSaved, setIsDataSaved] = useState<boolean>(true);

  // State principal Social / Instagram
  const [reels, setReels] = useState<ReelMetric[]>([]);
  const [mentions, setMentions] = useState<ClientMention[]>([]);
  const [socialAccounts, setSocialAccounts] = useState<ClientSocialAccount[]>([]);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);

  // Estado de Autenticação & Sessão com Ponto Obrigatório
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [lastLoginPonto, setLastLoginPonto] = useState<PontoRegistro | null>(null);

  // Visão e Data (Inicia na Central de Boas-Vindas)
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date(0));
  useEffect(() => { queueMicrotask(() => setCurrentDate(parseDateIso(todayInSaoPaulo()))); }, []);
  const [viewHistory, setViewHistory] = useState<AgendaView[]>(['home']);
  const currentView = viewHistory[viewHistory.length - 1];

  // Papel e usuário atual
  const [loggedEmployeeId, setLoggedEmployeeId] = useState<string>('usr-felipe');
  const [cloudMemberRole, setCloudMemberRole] = useState<TeamRole | undefined>(undefined);

  // Modais de Agenda
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [dayDetailDate, setDayDetailDate] = useState<string | null>(null);

  // State Ponto Eletrônico & Geolocalização
  const [pontos, setPontos] = useState<PontoRegistro[]>([]);
  // Confirmed independent attendance is a UI overlay, never a queued workspace mutation.
  const [directPoints,setDirectPoints]=useState<PontoRegistro[]>([]);
  useEffect(()=>{
    queueMicrotask(()=>setDirectPoints([]));
    const confirmed=(event:Event)=>{const point=(event as CustomEvent<PontoRegistro>).detail;if(point?.employee_id===loggedEmployeeId&&point.photo_storage_path)setDirectPoints(rows=>[point,...rows.filter(p=>p.id!==point.id)]);};
    window.addEventListener('navegando-attendance-confirmed',confirmed);
    return()=>window.removeEventListener('navegando-attendance-confirmed',confirmed);
  },[loggedEmployeeId]);

  const [atestados, setAtestados] = useState<AtestadoMedico[]>([]);
  const [isPontoModalOpen, setIsPontoModalOpen] = useState(false);
  const [pontoModalConfig, setPontoModalConfig] = useState<{
    preselectedClientId?: string;
    preselectedEventId?: string;
    tipo?: PontoTipo;
  } | null>(null);

  // Gestão Financeira (Apenas Gestores)
  const [transacoes, setTransacoes] = useState<TransacaoFinanceira[]>([]);
  const [salarios, setSalarios] = useState<FuncionarioSalario[]>([]);
  const [extraDespesas, setExtraDespesas] = useState<DespesaGravacao[]>([]);

  // WhatsApp Bot & Automação de Confirmação
  const [whatsappConfig, setWhatsappConfig] = useState<WhatsAppConfig>(INITIAL_WHATSAPP_CONFIG);
  const [whatsappLogs, setWhatsappLogs] = useState<WhatsAppMessageLog[]>([]);
  const [bancoHorasLancamentos, setBancoHorasLancamentos] = useState<BancoHorasLancamento[]>([]);

  const [localHydrated, setLocalHydrated] = useState(false);
  const localWorkspace = useMemo<Workspace>(() => ({ employees, clients, events, pontos, deliverables, reels, mentions, despesas: extraDespesas, transacoes, salarios: salarios.map(s => ({ ...s, id: s.employee_id })), banco_horas: bancoHorasLancamentos }), [employees, clients, events, pontos, deliverables, reels, mentions, extraDespesas, transacoes, salarios, bancoHorasLancamentos]);
  const applyCloud = useCallback((data: Workspace, member: Member | null) => {
    setEmployees(data.employees.filter((e) => e.id !== FEEDBACK_REVIEWER_ID || e.id === member?.employee_id));
    setClients(data.clients); setEvents(data.events); setPontos(data.pontos);
    setDeliverables(data.deliverables); setReels(data.reels); setMentions(data.mentions);
    setExtraDespesas(data.despesas); setTransacoes(data.transacoes); setSalarios(data.salarios);
    setBancoHorasLancamentos(data.banco_horas);
    setIsAuthenticated(Boolean(member)); setCloudMemberRole(member?.role);
    if (member) setLoggedEmployeeId(member.employee_id);
  }, []);
  const cloud=useCentralWorkspace(localWorkspace,applyCloud);
  const memberRole=IS_DEMO ? employees.find(e=>e.id===loggedEmployeeId)?.funcao : cloudMemberRole;
  const backBrowserView = useBrowserViewHistory(isAuthenticated, loggedEmployeeId, viewHistory, setViewHistory,
    view => canUserAccessView(memberRole, view, loggedEmployeeId));
  const isViewerOnly=isReadOnlyViewer(loggedEmployeeId);
  const canManage=isManager(memberRole) && !isViewerOnly;
  const canManageFinance=canManage || isFinanceMember(loggedEmployeeId);
  const restrictToSelf=isSelfOnlyRole(memberRole);
  const isModelMember=memberRole === 'modelo' || memberRole === 'criadora';
  const userRole:UserRole=canManage ? 'admin' : 'funcionario';
  const writable=IS_DEMO || !['conflict','recovery','loading','signed-out','setup'].includes(cloud.status);
  const allowed=(condition:boolean)=>{
    if(!condition) {
      toast('Sem permissão para esta ação com o seu perfil atual.','error');
      return false;
    }
    if(!writable) {
      toast(cloud.message || 'Há uma pendência de sincronização a resolver. Recarregue a base no topo da tela.','error');
      return false;
    }
    return true;
  };
  useEffect(()=>{
    if(!IS_DEMO) return;
    queueMicrotask(()=>{
    try {
      // Limpa chaves legadas de demonstração que continham dados hipotéticos ou auto-login
      localStorage.removeItem('navegando_mkt_workspace_v3');
      localStorage.removeItem('navegando_mkt_auth_session');
      for(const key of Object.values(STORAGE_KEYS)) localStorage.removeItem(key);

        const ensureOfficial = (list: Employee[]): Employee[] => {
          const byId = new Map((list || []).map((e) => [e.id, e]));
          return INITIAL_EMPLOYEES.map((off) => (byId.has(off.id) ? { ...byId.get(off.id)!, ...off } : off));
        };

        const snapshot = localStorage.getItem('navegando_mkt_workspace_real_v1');
        if (snapshot) {
          const saved = JSON.parse(snapshot) as Workspace;
          for (const key of ['employees', 'clients', 'events', 'pontos', 'deliverables', 'reels', 'mentions'] as const) if (!Array.isArray(saved[key])) throw new Error('Cópia local inválida.');
          const sanitizePontos = (list: PontoRegistro[]): PontoRegistro[] =>
            (list || []).map((p) => (p.foto_url && p.foto_url.includes('unsplash.com') ? { ...p, foto_url: '' } : p));
          setEmployees(ensureOfficial(saved.employees)); setClients(saved.clients); setEvents(saved.events); setPontos(sanitizePontos(saved.pontos)); setDeliverables(saved.deliverables); setReels(saved.reels); setMentions(saved.mentions);
        }

        const savedFin = localStorage.getItem('navegando_mkt_financial_real_v1');
        if (savedFin) {
          const parsedFin = JSON.parse(savedFin);
          if (Array.isArray(parsedFin.transacoes)) setTransacoes(parsedFin.transacoes);
          if (Array.isArray(parsedFin.salarios)) setSalarios(parsedFin.salarios);
          if (Array.isArray(parsedFin.extraDespesas)) setExtraDespesas(parsedFin.extraDespesas);
        }

        const savedWpp = localStorage.getItem('navegando_mkt_whatsapp_real_v1');
        if (savedWpp) {
          const parsedWpp = JSON.parse(savedWpp);
          if (parsedWpp.config) setWhatsappConfig({ ...parsedWpp.config, ...whatsappConnection({}) });
          if (Array.isArray(parsedWpp.logs)) setWhatsappLogs(parsedWpp.logs);
        }

        const savedBh = localStorage.getItem('navegando_mkt_banco_horas_real_v1');
        if (savedBh) {
          const parsedBh = JSON.parse(savedBh);
          if (Array.isArray(parsedBh)) setBancoHorasLancamentos(parsedBh);
        }
        setLocalHydrated(true);
      } catch { setIsDataSaved(false); toast('Não foi possível ler a cópia local. Ela foi preservada. Exporte os dados antes de restaurar um backup.', 'error'); }
    });
  }, [toast]);
  useEffect(() => {
    if (!IS_DEMO || !localHydrated) return;
    const saved = saveToStorage('navegando_mkt_workspace_real_v1', localWorkspace);
    saveToStorage('navegando_mkt_financial_real_v1', { transacoes, salarios, extraDespesas });
    saveToStorage('navegando_mkt_whatsapp_real_v1', { config: whatsappConfig, logs: whatsappLogs });
    saveToStorage('navegando_mkt_banco_horas_real_v1', bancoHorasLancamentos);
    queueMicrotask(() => setIsDataSaved(saved));
  }, [localWorkspace, transacoes, salarios, extraDespesas, whatsappConfig, whatsappLogs, bancoHorasLancamentos, localHydrated]);

  const autoGenerateMonthlyRoster = useCallback(
    (year: number, month: number, mode: 'only_incomplete' | 'rebalance_all') => {
      const result = generateBalancedMonthlyRoster({ year, month, events, employees, mode });
      setEvents(result.updatedEvents);
      toast(result.summaryMessage, result.assignedCount > 0 ? 'success' : 'info');
      return { assignedCount: result.assignedCount, summaryMessage: result.summaryMessage };
    },
    [events, employees, toast]
  );

  const updateEventTeamAssignment = useCallback(
    (eventId: string, newEmployeeIds: string[]) => {
      setEvents((prev) =>
        prev.map((ev) => (ev.id === eventId ? { ...ev, assigned_employee_ids: newEmployeeIds } : ev))
      );
      toast('Escala da gravação atualizada manualmente!', 'success');
    },
    [toast]
  );

  const addBancoHorasLancamento = useCallback(
    (novo: Omit<BancoHorasLancamento, 'id' | 'created_at'>): BancoHorasLancamento => {
      const item: BancoHorasLancamento = {
        ...novo,
        id: `bh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        created_at: new Date().toISOString(),
      };
      setBancoHorasLancamentos((prev) => [item, ...prev]);
      toast(`Compensação/ajuste no Banco de Horas de ${item.employee_nome} adicionado. Aguarde a confirmação da sincronização.`, 'success');
      return item;
    },
    [toast]
  );

  const deleteBancoHorasLancamento = useCallback(
    (id: string) => {
      setBancoHorasLancamentos((prev) => prev.filter((item) => item.id !== id));
      toast('Registro de ajuste removido do Banco de Horas.', 'info');
    },
    [toast]
  );

  // Legacy local attachments remain untouched; never read them as company records in production.
  useEffect(() => {
    if (!IS_DEMO) return;
    try {
      const savedAtestados = localStorage.getItem('navegando_mkt_atestados_real_v1');
      if (savedAtestados) {
        const parsed = JSON.parse(savedAtestados);
        if (Array.isArray(parsed)) queueMicrotask(() => setAtestados(parsed));
      }
    } catch {
      // ignora erro de leitura local
    }
  }, []);

  const addAtestado = useCallback(
    (novo: Omit<AtestadoMedico, 'id' | 'created_at' | 'status'>): AtestadoMedico => {
      const item: AtestadoMedico = {
        ...novo,
        id: `atest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        status: 'enviado',
        created_at: new Date().toISOString(),
      };
      setAtestados((prev) => {
        const next = [item, ...prev];
        saveToStorage('navegando_mkt_atestados_real_v1', next);
        return next;
      });
      toast(`Arquivo de atestado de ${item.employee_nome} enviado com sucesso!`, 'success');
      return item;
    },
    [toast]
  );

  const abonarAtestado = useCallback(
    (id: string) => {
      const target = atestados.find((a) => a.id === id);
      if (!target) return;
      setAtestados((prev) => {
        const next = prev.map((a) => (a.id === id ? { ...a, status: 'abonado' as const } : a));
        saveToStorage('navegando_mkt_atestados_real_v1', next);
        return next;
      });
      if (canManage) {
        addBancoHorasLancamento({
          employee_id: target.employee_id,
          employee_nome: target.employee_nome,
          data: target.data,
          tipo: 'abono_horas',
          minutos: 480,
          motivo: `Abono por Atestado Médico: ${target.motivo} (${target.atestado_nome})`,
          registrado_por: loggedEmployeeId,
        });
      }
      toast('Atestado médico abonado com sucesso!', 'success');
    },
    [atestados, canManage, addBancoHorasLancamento, loggedEmployeeId, toast]
  );

  const openPontoModal = useCallback(
    (preselectedClientId?: string, preselectedEventId?: string, tipo?: PontoTipo) => {
      setPontoModalConfig({ preselectedClientId, preselectedEventId, tipo });
      setIsPontoModalOpen(true);
    },
    []
  );

  const closePontoModal = useCallback(() => {
    setIsPontoModalOpen(false);
    setPontoModalConfig(null);
  }, []);

  const addPonto = useCallback(
    (novo: Omit<PontoRegistro, 'id' | 'created_at'>) => {
      const nowIso = novo.data_hora || new Date().toISOString();
      const registro: PontoRegistro = {
        ...novo,
        id: `ponto-${crypto.randomUUID()}`,
        data_hora: nowIso,
        created_at: nowIso,
      };
      setPontos((prev) => [registro, ...prev]);
      const exactTimeStr = new Date(nowIso).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      toast(IS_DEMO ? `Ponto salvo neste navegador às ${exactTimeStr}.` : 'Ponto enviado. Aguarde a confirmação da base central.', IS_DEMO ? 'info' : 'success');
      return registro;
    },
    [toast]
  );

  // Ações de Autenticação & Ponto Obrigatório no Login
  const loginWithCheckIn = useCallback(
    (
      employeeId: string,
      password: string,
      pontoData: {
        photoUrl?: string;
        lat?: number;
        lng?: number;
        address?: string;
        accuracy?: number;
        distancia_metros?: number;
        clientId?: string;
        status_localizacao?: PontoStatus;
        tipo?: PontoTipo;
        observacao?: string;
      }
    ) => {
      if (!IS_DEMO) return { success: false, error: 'Use o login individual da base central.' };
      const check = verifyCredentials(employeeId, password);
      if (!check.valid) {
        return { success: false, error: check.error };
      }

      if (!pontoData.photoUrl || !Number.isFinite(pontoData.lat) || !Number.isFinite(pontoData.lng) || !pontoData.accuracy) return { success: false, error: 'Foto e localização reais são obrigatórias.' };
      const emp = employees.find((e) => e.id === employeeId);
      const nowIso = new Date().toISOString();
      const tipo = pontoData.tipo || 'entrada';
      const isInterno = emp?.regime === 'interno' || emp?.funcao === 'interno';

      const defaultAddress = pontoData.address || '';

      const defaultObs = pontoData.observacao || (
        isInterno
          ? `Ponto CLT (${tipo.toUpperCase()}) registrado no escritório interno.`
          : `Check-in de ${tipo.toUpperCase()} no restaurante parceiro com GPS e foto.`
      );

      const novoPonto: PontoRegistro = {
        id: `ponto-login-${Date.now()}`,
        employee_id: employeeId,
        tipo,
        data_hora: nowIso,
        foto_url: pontoData.photoUrl || '',
        latitude: pontoData.lat!,
        longitude: pontoData.lng!,
        precisao_metros: pontoData.accuracy!,
        distancia_metros: pontoData.distancia_metros,
        endereco: defaultAddress,
        client_id: pontoData.clientId || null,
        status_localizacao: pontoData.status_localizacao || 'no_local',
        observacao: defaultObs,
        created_at: nowIso,
      };

      setPontos((prev) => [novoPonto, ...prev]);
      setLastLoginPonto(novoPonto);
      setLoggedEmployeeId(employeeId);
      setIsAuthenticated(true);
      setViewHistory(['home']);

      saveToStorage('navegando_mkt_auth_session', {
        isAuth: true,
        employeeId,
        lastPonto: novoPonto ? { ...novoPonto, foto_url: '' } : null,
      });

      toast(`Bem-vindo, ${emp?.nome || 'Equipe'}! Ponto (${tipo.toUpperCase()}) registrado com sucesso.`, 'success');
      return { success: true };
    },
    [employees, toast]
  );

  const loginDirect = useCallback(
    (employeeId: string, password: string) => {
      if (!IS_DEMO) return { success: false, error: 'Use o login individual da base central.' };
      const check = verifyCredentials(employeeId, password);
      if (!check.valid) {
        return { success: false, error: check.error };
      }

      setLoggedEmployeeId(employeeId);
      setIsAuthenticated(true);
      setViewHistory(['home']);
      saveToStorage('navegando_mkt_auth_session', {
        isAuth: true,
        employeeId,
        lastPonto: lastLoginPonto,
      });
      toast('Login efetuado com sucesso!', 'success');
      return { success: true };
    },
    [lastLoginPonto, toast]
  );

  const logout = useCallback(() => {
    if (!IS_DEMO) {
      void Promise.all([
        fetch('/api/auth/team-session', { method: 'DELETE' }).catch(() => { }),
        createClient().auth.signOut().catch(() => { }),
      ]).finally(() => {
        window.location.assign('/login');
      });
      return;
    }
    setIsAuthenticated(false);
    saveToStorage('navegando_mkt_auth_session', {
      isAuth: false,
      employeeId: loggedEmployeeId,
      lastPonto: null,
    });
    toast('Sessão encerrada com segurança.', 'info');
  }, [loggedEmployeeId, toast]);

  // Modais de Entregáveis / Arquivos
  const openDeliverableModal = useCallback((clientId?: string) => {
    setEditingDeliverable(null);
    setDeliverableModalClientId(clientId || null);
    setIsDeliverableModalOpen(true);
  }, []);

  const openEditDeliverableModal = useCallback((deliverable: MediaDeliverable) => {
    setEditingDeliverable(deliverable);
    setDeliverableModalClientId(deliverable.client_id || null);
    setIsDeliverableModalOpen(true);
  }, []);

  const closeDeliverableModal = useCallback(() => {
    setIsDeliverableModalOpen(false);
    setDeliverableModalClientId(null);
    setEditingDeliverable(null);
  }, []);

  // Modais de Clientes
  const openClientModal = useCallback((client?: Client) => {
    setEditingClient(client || null);
    setIsClientModalOpen(true);
  }, []);

  const closeClientModal = useCallback(() => {
    setIsClientModalOpen(false);
    setEditingClient(null);
  }, []);

  // Ações de Entregáveis / Arquivos
  const addDeliverable = useCallback(
    (novo: Omit<MediaDeliverable, 'id' | 'created_at'>): MediaDeliverable => {
      const item: MediaDeliverable = {
        ...novo,
        id: `deliv-${crypto.randomUUID()}`,
        created_at: new Date().toISOString(),
      };
      setDeliverables((prev) => [item, ...prev]);
      toast(`Arquivo "${item.titulo}" adicionado; confira o status de salvamento.`, 'success');
      return item;
    },
    [toast]
  );

  const updateDeliverable = useCallback(
    (id: string, patch: Partial<MediaDeliverable>) => {
      setDeliverables((prev) =>
        prev.map((d) => (d.id === id ? { ...d, ...patch } : d))
      );
      toast('Arquivo atualizado com sucesso!', 'success');
      closeDeliverableModal();
    },
    [closeDeliverableModal, toast]
  );

  const updateDeliverableStatus = useCallback(
    (id: string, status: DeliverableStatus, observacao?: string) => {
      setDeliverables((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
              ...d,
              status,
              observacoes_ajuste: observacao !== undefined ? observacao : d.observacoes_ajuste,
              versao: status === 'ajustes_solicitados' ? d.versao + 1 : d.versao,
            }
            : d
        )
      );

      const statusLabels: Record<DeliverableStatus, string> = {
        captado_raw: 'Bruto RAW',
        em_edicao: 'Em Edição',
        aguardando_aprovacao: 'Aguardando Cliente',
        ajustes_solicitados: 'Ajustes Solicitados',
        aprovado: 'Aprovado',
        publicado: 'Publicado',
      };
      toast(`Status alterado para "${statusLabels[status]}"`, 'info');
    },
    [toast]
  );

  const deleteDeliverable = useCallback(
    (id: string) => {
      setDeliverables((prev) => prev.filter((d) => d.id !== id));
      toast('Arquivo removido do catálogo.', 'info');
    },
    [toast]
  );

  // Ações de Clientes / Restaurantes
  const updateClient = useCallback(
    (id: string, patch: Partial<Client>) => {
      setClients((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      toast('Dados do restaurante parceiro atualizados!', 'success');
      closeClientModal();
    },
    [closeClientModal, toast]
  );

  const deleteClient = useCallback(
    (id: string) => {
      const hasLinkedHistory =
        events.some((e) => e.client_id === id) ||
        deliverables.some((d) => d.client_id === id) ||
        reels.some((r) => r.client_id === id) ||
        mentions.some((m) => m.client_id === id) ||
        pontos.some((p) => p.client_id === id) ||
        transacoes.some((t) => t.client_id === id);

      if (hasLinkedHistory) {
        setClients((prev) =>
          prev.map((c) => (c.id === id ? { ...c, status: 'pausado' } : c))
        );
        toast(
          'Este restaurante já possui gravações ou histórico vinculado; o contrato foi marcado como Pausado para não perder os registros.',
          'info'
        );
        closeClientModal();
        return;
      }

      setClients((prev) => prev.filter((c) => c.id !== id));
      toast('Restaurante removido dos parceiros.', 'info');
      closeClientModal();
    },
    [closeClientModal, deliverables, events, mentions, pontos, reels, toast, transacoes]
  );

  // Ações de Backup do Sistema
  const exportSystemBackup = () => {
    if (!canManage || !IS_DEMO && cloud.status !== 'saved') { toast('A exportação exige gestão e dados confirmados.', 'error'); return; }
    const exported = downloadSystemBackup({
      version: '2.4.0',
      exportedAt: new Date().toISOString(),
      agencyName: 'Navegando MKT',
      data: {
        employees,
        clients,
        events,
        pontos,
        deliverables,
        reels,
        mentions, despesas: extraDespesas, transacoes, salarios: salarios.map(s => ({ ...s, id: s.employee_id })), banco_horas: bancoHorasLancamentos,
      },
    });
    if (exported) toast('Dados operacionais exportados. Esta exportação não substitui o backup do banco e dos arquivos privados.', 'info');
  };

  const restoreSystemBackup = async (file: File): Promise<boolean> => {
    if (!IS_DEMO || !canManage) { toast('Restauração central deve ser feita em ambiente separado pelo responsável técnico.', 'error'); return false; }
    try {
      const backup = await parseBackupFile(file);
      if (!backup || !backup.data) return false;
      if (Array.isArray(backup.data.events)) setEvents(backup.data.events);
      if (Array.isArray(backup.data.clients)) setClients(backup.data.clients);
      if (Array.isArray(backup.data.employees)) setEmployees(backup.data.employees);
      if (Array.isArray(backup.data.pontos)) setPontos(backup.data.pontos);
      if (Array.isArray(backup.data.deliverables)) setDeliverables(backup.data.deliverables);
      if (Array.isArray(backup.data.reels)) setReels(backup.data.reels);
      if (Array.isArray(backup.data.mentions)) setMentions(backup.data.mentions);
      setExtraDespesas(backup.data.despesas); setTransacoes(backup.data.transacoes); setSalarios(backup.data.salarios);
      toast('Backup restaurado com sucesso! Todos os dados e arquivos foram recarregados.', 'success');
      return true;
    } catch (e) {
      console.error('Falha ao restaurar backup:', e);
      toast('Falha ao ler arquivo de backup. Verifique o formato do arquivo.', 'error');
      return false;
    }
  };

  const resetToInitialData = () => {
    if (!IS_DEMO || !canManage) { toast('Reinicialização indisponível na base central.', 'error'); return; }
    if (confirm('Tem certeza de que deseja limpar todos os cadastros? Isso deixará o sistema zerado (mantendo apenas os 20 membros da equipe).')) {
      setEmployees(INITIAL_EMPLOYEES);
      setClients([]);
      setEvents([]);
      setPontos([]);
      setDeliverables([]);
      setReels([]);
      setMentions([]);
      setTransacoes([]);
      setSalarios([]);
      setExtraDespesas([]);
      setWhatsappLogs([]);
      if (typeof window !== 'undefined') {
        for (const key of Object.values(STORAGE_KEYS)) localStorage.removeItem(key);
        localStorage.removeItem('navegando_mkt_workspace_v3');
        localStorage.removeItem('navegando_mkt_workspace_real_v1');
        localStorage.removeItem('navegando_mkt_financial_real_v1');
        localStorage.removeItem('navegando_mkt_whatsapp_real_v1');
      }
      toast('Sistema limpo com sucesso! Pronto para receber novos cadastros.', 'info');
    }
  };

  // Navegação de Datas
  const navigate = useCallback((direction: 'prev' | 'next' | 'today') => {
    if (direction === 'today') {
      setCurrentDate(parseDateIso(todayInSaoPaulo()));
      return;
    }

    setCurrentDate((prev) => {
      const next = new Date(prev);
      if (currentView === 'mes') {
        next.setMonth(next.getMonth() + (direction === 'next' ? 1 : -1));
      } else {
        next.setDate(next.getDate() + (direction === 'next' ? 7 : -7));
      }
      return next;
    });
  }, [currentView]);

  // Filtro de funcionários
  const toggleEmployeeFilter = useCallback((id: string) => {
    setSelectedEmployeeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const clearEmployeeFilter = useCallback(() => {
    setSelectedEmployeeIds([]);
  }, []);

  const isEmployeeSelected = useCallback(
    (id: string) => selectedEmployeeIds.length === 0 || selectedEmployeeIds.includes(id),
    [selectedEmployeeIds]
  );

  // Eventos enriquecidos e filtrados:
  // - Todos os funcionários enxergam todas as gravações na agenda;
  // - Modelos/criadoras não enxergam quem está escalado nas gravações em que não participam.
  const enrichedEvents = useMemo(() => {
    return events.map((ev) => {
      const client = clients.find((c) => c.id === ev.client_id);
      const isAssignedToSelf = isEventAssignedToMember(
        ev as unknown as Record<string, unknown>,
        loggedEmployeeId
      );
      if (isModelMember && !isAssignedToSelf) {
        return {
          ...ev,
          assigned_employee_ids: [],
          client,
          employees: [],
        };
      }
      const assigned = employees.filter((emp) =>
        (ev.assigned_employee_ids || []).includes(emp.id)
      );
      return {
        ...ev,
        client,
        employees: assigned,
      };
    });
  }, [events, clients, employees, isModelMember, loggedEmployeeId]);

  const filteredEvents = useMemo(() => {
    const byEmployee =
      restrictToSelf || selectedEmployeeIds.length === 0
        ? enrichedEvents
        : enrichedEvents.filter((ev) =>
            (ev.assigned_employee_ids || []).some((id) => selectedEmployeeIds.includes(id))
          );

    const query = agendaSearch.trim().toLowerCase();
    if (!query) return byEmployee;

    return byEmployee.filter((ev) => {
      const clientName = (ev.client?.nome || '').toLowerCase();
      const localName = (ev.local || '').toLowerCase();
      const obs = (ev.observacoes || '').toLowerCase();
      const tipo = (ev.tipo || '').toLowerCase();
      const teamNames = (ev.employees || []).map((emp) => emp.nome.toLowerCase()).join(' ');
      return (
        clientName.includes(query) ||
        localName.includes(query) ||
        obs.includes(query) ||
        tipo.includes(query) ||
        teamNames.includes(query)
      );
    });
  }, [restrictToSelf, enrichedEvents, selectedEmployeeIds, agendaSearch]);

  // Reels e Menções enriquecidos com dados dos clientes
  const enrichedReels = useMemo(() => {
    return reels.map((r) => ({
      ...r,
      client: clients.find((c) => c.id === r.client_id),
      event: events.find((e) => e.id === r.event_id),
    }));
  }, [reels, clients, events]);

  const enrichedMentions = useMemo(() => {
    return mentions.map((m) => ({
      ...m,
      client: clients.find((c) => c.id === m.client_id),
    }));
  }, [mentions, clients]);

  // Pontos enriquecidos com equipe, restaurante e gravação
  const enrichedPontos = useMemo(() => {
    return pontos.map((p) => ({
      ...p,
      employee: employees.find((e) => e.id === p.employee_id),
      client: clients.find((c) => c.id === p.client_id),
      event: events.find((ev) => ev.id === p.event_id),
    }));
  }, [pontos, employees, clients, events]);

  // Alternar status de repostagem do UGC
  const toggleMentionReposted = useCallback((mentionId: string) => {
    setMentions((prev) =>
      prev.map((m) =>
        m.id === mentionId
          ? {
            ...m,
            reposted: !m.reposted,
            reposted_at: !m.reposted ? new Date().toISOString() : null,
          }
          : m
      )
    );
  }, []);

  // Adicionar e remover Reels reais
  const addReel = useCallback(
    (reelData: Omit<ReelMetric, 'id'>): ReelMetric => {
      const item: ReelMetric = {
        ...reelData,
        id: `reel-${crypto.randomUUID()}`,
      };
      setReels((prev) => [item, ...prev]);
      toast('Métrica de Reel registrada com sucesso!', 'success');
      return item;
    },
    [toast]
  );

  const deleteReel = useCallback(
    (id: string) => {
      setReels((prev) => prev.filter((r) => r.id !== id));
      toast('Métrica de Reel removida.', 'info');
    },
    [toast]
  );

  // Adicionar e remover Menções / UGC reais
  const addMention = useCallback(
    (mentionData: Omit<ClientMention, 'id'>): ClientMention => {
      const item: ClientMention = {
        ...mentionData,
        id: `men-${crypto.randomUUID()}`,
      };
      setMentions((prev) => [item, ...prev]);
      toast(`Marcação de @${item.author_username} registrada com sucesso!`, 'success');
      return item;
    },
    [toast]
  );

  const deleteMention = useCallback(
    (id: string) => {
      setMentions((prev) => prev.filter((m) => m.id !== id));
      toast('Marcação removida do mural.', 'info');
    },
    [toast]
  );

  // Atualizar salário da equipe e marcar pagamento mensal
  const updateSalario = useCallback(
    (employeeId: string, patch: Partial<FuncionarioSalario>) => {
      const emp = employees.find((e) => e.id === employeeId);
      setSalarios((prev) => {
        if (prev.some((s) => s.employee_id === employeeId)) {
          return prev.map((s) => (s.employee_id === employeeId ? { ...s, ...patch } : s));
        }
        return [...prev, { ...buildDefaultSalario(employeeId, emp), ...patch }];
      });
      toast('Dados salariais atualizados com sucesso!', 'success');
    },
    [employees, toast]
  );

  const markSalarioPago = useCallback(
    (employeeId: string) => {
      const emp = employees.find((e) => e.id === employeeId);
      const sal = salarios.find((s) => s.employee_id === employeeId) || buildDefaultSalario(employeeId, emp);
      const todayIso = new Date().toISOString().slice(0, 10);
      setSalarios((prev) => {
        if (prev.some((s) => s.employee_id === employeeId)) {
          return prev.map((s) =>
            s.employee_id === employeeId
              ? { ...s, status_mes_atual: 'pago', data_ultimo_pagamento: todayIso }
              : s
          );
        }
        return [...prev, { ...sal, status_mes_atual: 'pago', data_ultimo_pagamento: todayIso }];
      });
      if (sal.valor_base > 0) {
        const novoLancamento: TransacaoFinanceira = {
          id: `tr-sal-${Date.now()}`,
          tipo: 'despesa',
          categoria: 'salario_equipe',
          descricao: `Pagamento de Folha / Contrato: ${sal.nome} (${sal.cargo})`,
          valor: sal.valor_base,
          data_vencimento: todayIso,
          data_pagamento: todayIso,
          status: 'pago',
          employee_id: sal.employee_id,
          employee_nome: sal.nome,
          forma_pagamento: 'pix',
          created_at: new Date().toISOString(),
        };
        setTransacoes((prev) => [novoLancamento, ...prev]);
      }
      toast(`Pagamento de ${sal.nome} registrado!`, 'success');
    },
    [salarios, toast]
  );

  const simulateNewMention = useCallback(() => {
    toast('Para registrar uma nova marcação real, use o botão "+ Registrar Marcação" no topo da página.', 'info');
  }, [toast]);

  // Modais
  const openNewEventModal = useCallback((defaultDate?: string) => {
    setEditingEvent({
      id: '',
      client_id: clients[0]?.id || '',
      tipo: 'gravacao',
      data: defaultDate || formatDateIso(currentDate),
      hora_inicio: '09:00',
      hora_fim: '12:00',
      local: '',
      observacoes: '',
      status: 'agendado',
      assigned_employee_ids: [],
    });
    setIsEventModalOpen(true);
  }, [clients, currentDate]);

  const openEditEventModal = useCallback((event: EventItem) => {
    setEditingEvent(event);
    setIsEventModalOpen(true);
  }, []);

  const closeEventModal = useCallback(() => {
    setIsEventModalOpen(false);
    setEditingEvent(null);
  }, []);

  const openDayDetailModal = useCallback((dateIso: string) => {
    setDayDetailDate(dateIso);
  }, []);

  const closeDayDetailModal = useCallback(() => {
    setDayDetailDate(null);
  }, []);

  // CRUD
  const saveEvent = useCallback(
    (
      eventData: Omit<EventItem, 'id'> & { id?: string; endDate?: string },
      allowConflictOverride = false
    ): { success: boolean; conflicts?: ConflictRecord[] } => {
      const { endDate, ...baseEvent } = eventData;
      const dates = enumerateIsoDates(baseEvent.data, endDate);
      const targetDates = dates.length > 0 ? dates : [baseEvent.data];

      const conflicts = targetDates.flatMap((dayIso, idx) =>
        findEventConflicts({
          date: dayIso,
          startTime: baseEvent.hora_inicio,
          endTime: baseEvent.hora_fim,
          employeeIds: baseEvent.assigned_employee_ids || [],
          excludeEventId: idx === 0 ? baseEvent.id : undefined,
          allEvents: events,
          allEmployees: employees,
          allClients: clients,
        }).map((conflict) => ({ ...conflict, data: dayIso }))
      );

      if (conflicts.length > 0 && !allowConflictOverride) {
        return { success: false, conflicts };
      }

      if (baseEvent.id) {
        const extraEvents: EventItem[] = targetDates.slice(1).map((dayIso) => ({
          ...baseEvent,
          id: `evt-${crypto.randomUUID()}`,
          data: dayIso,
        }));
        setEvents((prev) => [
          ...prev.map((e) => (e.id === baseEvent.id ? ({ ...e, ...baseEvent } as EventItem) : e)),
          ...extraEvents,
        ]);
      } else {
        const createdEvents: EventItem[] = targetDates.map((dayIso) => ({
          ...baseEvent,
          id: `evt-${crypto.randomUUID()}`,
          data: dayIso,
        }));
        setEvents((prev) => [...prev, ...createdEvents]);
      }

      toast(
        baseEvent.id
          ? targetDates.length > 1
            ? `Gravação atualizada e estendida para ${targetDates.length} dias!`
            : 'Gravação atualizada com sucesso!'
          : targetDates.length > 1
            ? `Viagem/gravação de ${targetDates.length} dias adicionada à agenda com sucesso!`
            : 'Gravação adicionada à agenda com sucesso!',
        'success'
      );
      closeEventModal();
      return { success: true };
    },
    [events, employees, clients, closeEventModal, toast]
  );

  const deleteEvent = useCallback(
    (id: string) => {
      setEvents((prev) => prev.filter((e) => e.id !== id));
      toast(IS_DEMO?'Gravação removida da agenda.':'Exclusão solicitada. Aguardando confirmação da base central.', 'info');
      closeEventModal();
    },
    [closeEventModal, toast]
  );

  const saveEventReport = useCallback(
    (eventId: string, report: RelatorioFilmmaker) => {
      setEvents((prev) =>
        prev.map((e) => {
          if (e.id === eventId) {
            return {
              ...e,
              relatorio_filmmaker: {
                ...report,
                preenchido: true,
                preenchido_em: report.preenchido_em || new Date().toISOString(),
              },
            };
          }
          return e;
        })
      );
      toast('Relatório do Filmmaker salvo com sucesso!', 'success');
    },
    [toast]
  );

  const addClient = useCallback(
    (clientData: Omit<Client, 'id'>): Client => {
      const newClient: Client = {
        ...clientData,
        id: `cli-${crypto.randomUUID()}`,
      };
      setClients((prev) => [...prev, newClient]);
      toast(`Restaurante "${newClient.nome}" cadastrado com sucesso!`, 'success');
      return newClient;
    },
    [toast]
  );

  // Despesas de Gravação consolidadas
  const allDespesasGravacao = useMemo(() => {
    const fromEvents = events.flatMap((ev) =>
      (ev.despesas || []).map((d) => ({
        ...d,
        client_nome: clients.find((c) => c.id === ev.client_id)?.nome,
      }))
    );
    const existingIds = new Set(fromEvents.map((d) => d.id));
    const extras = extraDespesas
      .filter((d) => !existingIds.has(d.id))
      .map((d) => {
        const ev = events.find((e) => e.id === d.event_id);
        return {
          ...d,
          client_nome: d.client_nome || clients.find((c) => c.id === ev?.client_id)?.nome,
        };
      });
    return [...fromEvents, ...extras];
  }, [events, clients, extraDespesas]);

  const financialUndoState = useRef({ expenses: allDespesasGravacao, transactions: transacoes, canManageFinance, isViewerOnly, employeeId: loggedEmployeeId, status: cloud.status });
  useEffect(() => {
    financialUndoState.current = { expenses: allDespesasGravacao, transactions: transacoes, canManageFinance, isViewerOnly, employeeId: loggedEmployeeId, status: cloud.status };
  }, [allDespesasGravacao, transacoes, canManageFinance, isViewerOnly, loggedEmployeeId, cloud.status]);

  // Transações Financeiras (Contas a pagar / receber)
  const addTransacao = useCallback(
    (tr: Omit<TransacaoFinanceira, 'id' | 'created_at'>): TransacaoFinanceira => {
      const item: TransacaoFinanceira = {
        ...tr,
        id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        created_at: new Date().toISOString(),
      };
      setTransacoes((prev) => [item, ...prev]);
      toast(`Lançamento financeiro "${item.descricao}" registrado.`, 'success');
      return item;
    },
    [toast]
  );

  const updateTransacaoStatus = useCallback(
    (id: string, status: TransacaoStatus, dataPagamento?: string) => {
      setTransacoes((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
              ...t,
              status,
              data_pagamento:
                status === 'pago'
                  ? dataPagamento || new Date().toISOString().slice(0, 10)
                  : t.data_pagamento,
            }
            : t
        )
      );
      toast(`Status da transação alterado para "${status}".`, 'info');
    },
    [toast]
  );

  const deleteTransacao = useCallback(
    (id: string) => {
      setTransacoes((prev) => prev.filter((t) => t.id !== id));
      toast('Transação removida do controle financeiro.', 'info');
    },
    [toast]
  );

  // Registro de Despesa da Gravação (Qualquer Colaborador pode cadastrar na gravação)
  const addDespesaGravacao = useCallback(
    (despesa: Omit<DespesaGravacao, 'id' | 'created_at'>, receiptId?: string): DespesaGravacao => {
      const item: DespesaGravacao = {
        ...despesa,
        id: receiptId || `desp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        created_at: new Date().toISOString(),
      };

      // No modo central cada reembolso tem seu próprio registro e permissão.
      if (IS_DEMO) setEvents((prev) =>
        prev.map((ev) =>
          ev.id === item.event_id
            ? {
              ...ev,
              despesas: [...(ev.despesas || []), item],
            }
            : ev
        )
      );

      // Salva também nas extraDespesas locais
      setExtraDespesas((prev) => [item, ...prev]);

      // Gera automaticamente a transação de despesa pendente no controle financeiro
      const ev = events.find((e) => e.id === item.event_id);
      const client = clients.find((c) => c.id === ev?.client_id);
      addTransacao({
        tipo: 'despesa',
        categoria: 'custo_gravacao',
        descricao: `Reembolso ${item.categoria.toUpperCase()}: ${item.descricao} (${item.employee_nome})`,
        valor: item.valor,
        data_vencimento: item.data,
        data_pagamento: null,
        status: 'pendente',
        client_id: ev?.client_id || null,
        employee_id: item.employee_id,
        event_id: item.event_id,
        despesa_gravacao_id: item.id,
        forma_pagamento: 'pix',
        cliente_nome: client?.nome,
        employee_nome: item.employee_nome,
      });

      toast(IS_DEMO ? 'Reembolso salvo apenas neste navegador.' : 'Reembolso enviado. Aguarde a confirmação da base central.', 'info');
      return item;
    },
    [events, clients, addTransacao, toast]
  );

  const updateDespesaStatus = useCallback(
    (id: string, status: StatusDespesa, obs?: string) => {
      const before = allDespesasGravacao.find(d => d.id === id);
      if (!before) throw new Error('Reembolso não encontrado.');
      const after = { ...before, status, observacao_gestor: obs || before.observacao_gestor };
      const linkedBefore = transacoes.filter(tr => tr.despesa_gravacao_id === id);
      const linkedAfter = linkedBefore.map(tr => status === 'reembolsado' || status === 'aprovado' ? {
        ...tr,
        status: status === 'reembolsado' ? 'pago' as const : 'pendente' as const,
        data_pagamento: status === 'reembolsado' ? todayInSaoPaulo() : tr.data_pagamento,
      } : tr);
      if (IS_DEMO) setEvents(prev => prev.map(ev => ({ ...ev, despesas: (ev.despesas || []).map(d => d.id === id ? { ...d, status: after.status, observacao_gestor: after.observacao_gestor } : d) })));
      setExtraDespesas(prev => prev.map(d => d.id === id ? { ...d, status: after.status, observacao_gestor: after.observacao_gestor } : d));
      setTransacoes(prev => prev.map(tr => linkedAfter.find(next => next.id === tr.id) || tr));
      let used = false;
      toast('Status do reembolso atualizado.', 'info', { label: 'Desfazer', run: () => {
        const latest = financialUndoState.current;
        if (used || latest.employeeId !== loggedEmployeeId || !latest.canManageFinance || latest.isViewerOnly) return false;
        if (!IS_DEMO && latest.status !== 'saved') {
          toast('Aguarde a confirmação da base central para desfazer.', 'warning');
          return false;
        }
        try {
          const restored = restoreFinancialFields(latest.expenses.find(d => d.id === id), before, after, ['status', 'observacao_gestor']);
          const linkedNow = latest.transactions.filter(tr => tr.despesa_gravacao_id === id);
          if (linkedNow.length !== linkedBefore.length) throw new Error('Os lançamentos vinculados mudaram. Atualize os dados antes de corrigir.');
          const restoredTransactions = linkedBefore.map((tr, index) => restoreFinancialFields(latest.transactions.find(row => row.id === tr.id), tr, linkedAfter[index], ['status', 'data_pagamento']));
          used = true;
          if (IS_DEMO) setEvents(prev => prev.map(ev => ({ ...ev, despesas: (ev.despesas || []).map(d => d.id === id ? { ...d, status: restored.status, observacao_gestor: restored.observacao_gestor } : d) })));
          setExtraDespesas(prev => prev.map(d => d.id === id ? { ...d, status: restored.status, observacao_gestor: restored.observacao_gestor } : d));
          setTransacoes(prev => prev.map(tr => restoredTransactions.find(row => row.id === tr.id) || tr));
          toast('Status anterior restaurado. Aguarde a confirmação da base central.', 'info');
          return Boolean(restored);
        } catch (error) {
          toast(error instanceof Error ? error.message : 'Não foi possível desfazer.', 'warning');
          return false;
        }
      } });
    },
    [allDespesasGravacao, transacoes, loggedEmployeeId, toast]
  );

  // WhatsApp Config & Actions
  const updateWhatsAppConfig = useCallback(
    (patch: Partial<WhatsAppConfig>) => {
      if (patch.auto_confirmacao_d1 && !IS_DEMO) { toast('O agendamento automático precisa de um processo central no servidor. Use o envio manual por enquanto.', 'error'); return; }
      setWhatsappConfig((prev) => ({ ...prev, ...patch }));
      toast(IS_DEMO ? 'Configurações atualizadas nesta demonstração.' : 'Preferências aplicadas somente nesta sessão. Ainda não há salvamento central dessas configurações.', 'info');
    },
    [toast]
  );

  const connectWhatsApp = useCallback(async () => {
    setWhatsappConfig(prev => ({ ...prev, ...whatsappConnection({}), status: 'gerando_qrcode' }));
    try {
      const response = await fetch('/api/whatsapp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'connect' }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível conectar o serviço WhatsApp.');
      setWhatsappConfig(prev => ({ ...prev, ...whatsappConnection(data) }));
      toast(data.conectado ? 'WhatsApp conectado.' : data.qrCode ? 'QR Code recebido. Escaneie em Aparelhos conectados.' : 'Serviço acessível. Aguardando o WhatsApp emitir um QR Code.', 'info');
    } catch (error) {
      setWhatsappConfig(prev => ({ ...prev, ...whatsappConnection({}) }));
      toast(error instanceof Error ? error.message : 'Serviço WhatsApp indisponível.', 'error');
    }
  }, [toast]);

  const requestWhatsAppPairingCode = useCallback(async (phoneNumber: string): Promise<{ success: boolean; code?: string; error?: string }> => {
    const phone = normalizeWhatsAppPhone(phoneNumber);
    if (!phone) return { success: false, error: 'Informe um número válido com país e DDD.' };
    setWhatsappConfig(prev => ({ ...prev, pairing_code: undefined, qr_code: undefined, conectado: false, status: 'gerando_qrcode' }));
    try {
      const response = await fetch('/api/whatsapp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'request-code', phoneNumber: phone }) });
      const data = await response.json();
      if (!response.ok || !validPairingCode(data.pairingCode)) throw new Error(data.error || 'O WhatsApp não emitiu um código válido.');
      setWhatsappConfig(prev => ({ ...prev, pairing_code: data.pairingCode, qr_code: undefined, conectado: false, status: 'gerando_qrcode' }));
      toast('Código recebido do WhatsApp. Confirme no celular para concluir a conexão.', 'info');
      return { success: true, code: data.pairingCode };
    } catch (error) {
      setWhatsappConfig(prev => ({ ...prev, ...whatsappConnection({}) }));
      return { success: false, error: error instanceof Error ? error.message : 'Não foi possível solicitar o código.' };
    }
  }, [toast]);

  const disconnectWhatsApp = useCallback(async () => {
    try {
      const response = await fetch('/api/whatsapp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) });
      const data = await response.json();
      if (!response.ok || data.success !== true) throw new Error(data.error || 'Desconexão não confirmada.');
      setWhatsappConfig(prev => ({ ...prev, ...whatsappConnection({}) }));
      toast('WhatsApp desconectado.', 'info');
    } catch (error) { toast(error instanceof Error ? error.message : 'Não foi possível desconectar.', 'error'); }
  }, [toast]);

  // Envio de mensagem de confirmação para um evento
  const sendingWhatsApp = useRef(new Set<string>());
  const dispatchConfirmationMessage = useCallback(
    async (event: EventItem, client: Client | undefined) => {
      const equipeNomes =
        (event.assigned_employee_ids || [])
          .map((id) => employees.find((e) => e.id === id)?.nome)
          .filter(Boolean)
          .join(' & ') || 'Equipe Navegando MKT';

      const dateParts = event.data.split('-');
      const dateFormatted = `${dateParts[2]}/${dateParts[1]}`;

      const msg = whatsappConfig.template_mensagem
        .replace(/{{responsavel}}/g, client?.responsavel || client?.nome || 'Responsável')
        .replace(/{{data}}/g, dateFormatted)
        .replace(/{{hora_inicio}}/g, event.hora_inicio.slice(0, 5))
        .replace(/{{hora_fim}}/g, event.hora_fim.slice(0, 5))
        .replace(/{{restaurante}}/g, client?.nome || 'Restaurante')
        .replace(/{{equipe}}/g, equipeNomes);

      const phone = normalizeWhatsAppPhone(client?.telefone || client?.contato || '');
      if (!phone) { toast('Cadastre um telefone válido para o restaurante.', 'error'); return null; }
      if (sendingWhatsApp.current.has(event.id)) return null;
      sendingWhatsApp.current.add(event.id);
      try {
        const response = await fetch('/api/whatsapp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'send', phone, message: msg }) });
        const result = await response.json();
        if (!response.ok || result.success !== true) throw new Error(result.error || 'O WhatsApp não confirmou o envio.');
      } catch (error) { toast(error instanceof Error ? error.message : 'Envio não confirmado.', 'error'); return null; }
      finally { sendingWhatsApp.current.delete(event.id); }

      const logItem: WhatsAppMessageLog = {
        id: `wpp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        event_id: event.id,
        client_id: client?.id,
        cliente_nome: client?.nome || 'Restaurante',
        numero_destino: client?.telefone || client?.contato || 'Telefone não cadastrado',
        tipo: 'envio_confirmacao',
        mensagem: msg,
        status: 'enviada',
        data_hora: new Date().toISOString(),
      };

      setWhatsappLogs((prev) => [logItem, ...prev]);

      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === event.id
            ? {
              ...ev,
              confirmacao_whatsapp: {
                enviado: true,
                enviado_em: new Date().toISOString(),
                telefone_destino: client?.telefone,
                status_resposta: 'pendente',
                ultima_mensagem: msg,
              },
            }
            : ev
        )
      );

      return msg;
    },
    [employees, whatsappConfig.template_mensagem, toast]
  );

  const sendManualWhatsAppConfirmation = useCallback(async (eventId: string): Promise<boolean> => {
    const event = events.find(e => e.id === eventId);
    if (!event) return false;
    const client = clients.find(c => c.id === event.client_id);
    const sent = await dispatchConfirmationMessage(event, client);
    if (!sent) return false;
    toast('Mensagem enviada pelo serviço WhatsApp.', 'success'); return true;
  }, [events, clients, dispatchConfirmationMessage, toast]);

  const checkAndSendD1Reminders = useCallback(async () => {
    const today = parseDateIso(todayInSaoPaulo());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowIso = formatDateIso(tomorrow);

    const eligible = events.filter((e) => e.data === tomorrowIso && e.status !== 'cancelado');



    const messages: string[] = [];
    for (const ev of eligible) {
      const client = clients.find((c) => c.id === ev.client_id);
      const text = await dispatchConfirmationMessage(ev, client);
      if (text) messages.push(`${client?.nome}: ${text}`);
    }

    setWhatsappConfig((prev) => ({
      ...prev,
      ultima_verificacao: new Date().toISOString(),
    }));

    toast(`Disparo D-1 executado: ${messages.length} confirmação(ões) enviada(s)!`, 'success');
    return { sentCount: messages.length, messages };
  }, [events, clients, dispatchConfirmationMessage, toast]);

  const processClientWhatsAppReply = useCallback(
    (eventId: string, replyText: string) => {
      const clean = replyText.toLowerCase().trim();
      const event = events.find((e) => e.id === eventId);
      const client = clients.find((c) => c.id === event?.client_id);

      const isConfirm = ['1', 'sim', 'confirmado', 'confirmar', 'ok', 'pode vir', 'combinado', 'certo', 'perfeito'].some((w) =>
        clean.includes(w)
      );
      const isRemarcar = ['2', 'nao', 'não', 'remarcar', 'cancelar', 'outro dia', 'adiar', 'imprevisto'].some((w) =>
        clean.includes(w)
      );

      let detected: 'confirmado' | 'remarcar' | 'outro' = 'outro';
      if (isConfirm) detected = 'confirmado';
      else if (isRemarcar) detected = 'remarcar';

      const logItem: WhatsAppMessageLog = {
        id: `wpp-resp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        event_id: eventId,
        client_id: client?.id,
        cliente_nome: client?.nome || 'Restaurante',
        numero_destino: client?.telefone || '(11) 99999-0000',
        tipo: 'resposta_cliente',
        mensagem: replyText,
        status: 'respondida',
        resposta_detectada: detected,
        data_hora: new Date().toISOString(),
      };

      setWhatsappLogs((prev) => [logItem, ...prev]);

      if (detected === 'confirmado') {
        setEvents((prev) =>
          prev.map((ev) =>
            ev.id === eventId
              ? {
                ...ev,
                status: ev.status === 'cancelado' ? 'agendado' : ev.status,
                confirmacao_whatsapp: {
                  enviado: true,
                  enviado_em: ev.confirmacao_whatsapp?.enviado_em || new Date().toISOString(),
                  telefone_destino: client?.telefone,
                  status_resposta: 'confirmado',
                  resposta_recebida_em: new Date().toISOString(),
                  ultima_mensagem: replyText,
                },
              }
              : ev
          )
        );
        toast(`Gravação no ${client?.nome || 'restaurante'} CONFIRMADA automaticamente na agenda!`, 'success');
      } else if (detected === 'remarcar') {
        setEvents((prev) =>
          prev.map((ev) =>
            ev.id === eventId
              ? {
                ...ev,
                status: 'cancelado',
                observacoes: `${ev.observacoes ? ev.observacoes + ' | ' : ''}Remarcação solicitada pelo cliente via WhatsApp: "${replyText}"`,
                confirmacao_whatsapp: {
                  enviado: true,
                  enviado_em: ev.confirmacao_whatsapp?.enviado_em || new Date().toISOString(),
                  telefone_destino: client?.telefone,
                  status_resposta: 'remarcar',
                  resposta_recebida_em: new Date().toISOString(),
                  ultima_mensagem: replyText,
                },
              }
              : ev
          )
        );
        toast(`Cliente ${client?.nome || ''} solicitou remarcação. Status atualizado na agenda!`, 'info');
      } else {
        toast(`Resposta do cliente recebida: "${replyText}".`, 'info');
      }

      return {
        status: detected,
        message:
          detected === 'confirmado'
            ? 'Gravação confirmada com sucesso na agenda!'
            : detected === 'remarcar'
              ? 'Remarcação solicitada. A equipe e o gestor foram alertados.'
              : 'Mensagem recebida e registrada no log.',
      };
    },
    [events, clients, toast]
  );

  // Connection state is always read from the authenticated server, never from browser localhost.
  useEffect(() => {
    if (currentView !== 'whatsapp' || !canManage) return;
    let active = true;
    let pending = false;
    const sync = async () => {
      if (pending) return; pending = true;
      try {
        const response = await fetch('/api/whatsapp', { cache: 'no-store' });
        const data = await response.json();
        if (active) setWhatsappConfig(prev => ({ ...prev, ...whatsappConnection(response.ok ? data : {}) }));
      } catch { if (active) setWhatsappConfig(prev => ({ ...prev, ...whatsappConnection({}) })); }
      finally { pending = false; }
    };
    void sync(); const timer = setInterval(() => { void sync(); }, 3500);
    return () => { active = false; clearInterval(timer); };
  }, [currentView, canManage]);

  // Agendador automático: envia mensagem de confirmação no tempo escolhido para cada horário marcado
  useEffect(() => {
    if (!IS_DEMO || !canManage || !whatsappConfig.conectado || !whatsappConfig.auto_confirmacao_d1) return;

    const checkScheduledDispatches = () => {
      const now = new Date();
      events.forEach((ev) => {
        if (ev.status !== 'agendado' || ev.confirmacao_whatsapp?.enviado) return;
        const antecedenciaMin =
          ev.tempo_antecedencia_minutos !== undefined && ev.tempo_antecedencia_minutos !== null
            ? ev.tempo_antecedencia_minutos
            : whatsappConfig.tempo_antecedencia_minutos ?? 1440;
        if (antecedenciaMin < 0) return;

        const client = clients.find((c) => c.id === ev.client_id);
        if (antecedenciaMin === 0) {
          dispatchConfirmationMessage(ev, client);
          toast(`Confirmação enviada automaticamente via WhatsApp para ${client?.nome || 'o cliente'}!`, 'success');
          return;
        }

        const timePart = (ev.hora_inicio || '09:00').slice(0, 5);
        const eventStart = new Date(`${ev.data}T${timePart}:00`);
        if (Number.isNaN(eventStart.getTime())) return;

        const diffMinutes = (eventStart.getTime() - now.getTime()) / 60000;
        if (diffMinutes <= antecedenciaMin && diffMinutes >= -60) {
          dispatchConfirmationMessage(ev, client);
          toast(
            `Confirmação automática (${antecedenciaMin >= 60 ? `${Math.round(antecedenciaMin / 60)}h` : `${antecedenciaMin}min`} antes) enviada para ${client?.nome || 'o cliente'}!`,
            'success'
          );
        }
      });
    };

    checkScheduledDispatches();
    const timer = setInterval(checkScheduledDispatches, 15000);
    return () => clearInterval(timer);
  }, [events, clients, canManage, whatsappConfig.conectado, whatsappConfig.auto_confirmacao_d1, whatsappConfig.tempo_antecedencia_minutos, dispatchConfirmationMessage, toast]);

  // Enriquecer entregáveis com relacionamentos
  const enrichedDeliverables = useMemo(() => {
    return deliverables.map((d) => ({
      ...d,
      client: clients.find((c) => c.id === d.client_id),
      event: events.find((e) => e.id === d.event_id),
      filmmaker: employees.find((emp) => emp.id === d.filmmaker_id),
      criadora: employees.find((emp) => emp.id === d.criadora_id),
    }));
  }, [deliverables, clients, events, employees]);

  const guarded = <A extends unknown[], R,>(condition: boolean, fn: (...args: A) => R) => (...args: A): R => {
    if (!allowed(condition && !isViewerOnly)) throw new Error('Operação não permitida para este perfil ou estado de sincronização.');
    return fn(...args);
  };
  return (
    <AgendaContext.Provider
      value={{
        employees,
        clients,
        events: enrichedEvents,
        filteredEvents,
        selectedEmployeeIds: restrictToSelf ? [] : selectedEmployeeIds,
        setSelectedEmployeeIds: restrictToSelf ? () => {} : setSelectedEmployeeIds,
        agendaSearch,
        setAgendaSearch,
        // Central de Arquivos & Entregáveis (DAM)
        deliverables: enrichedDeliverables,
        addDeliverable: guarded(canUserAccessView(memberRole, 'arquivos', loggedEmployeeId), addDeliverable),
        updateDeliverable: guarded(canUserAccessView(memberRole, 'arquivos', loggedEmployeeId), updateDeliverable),
        updateDeliverableStatus: (id, status, obs) => guarded(canUserAccessView(memberRole, 'arquivos', loggedEmployeeId) && (canManage || !['aprovado', 'publicado', 'ajustes_solicitados'].includes(status)), updateDeliverableStatus)(id, status, obs),
        deleteDeliverable: guarded(canManage, deleteDeliverable),
        isDeliverableModalOpen,
        deliverableModalClientId,
        editingDeliverable,
        openDeliverableModal,
        openEditDeliverableModal,
        closeDeliverableModal,
        // Clientes
        addClient: guarded(canManage, addClient),
        updateClient: guarded(canManage, updateClient),
        deleteClient: guarded(canManage, deleteClient),
        isClientModalOpen,
        editingClient,
        openClientModal: guarded(canManage, openClientModal),
        closeClientModal,
        // Segurança & Backup
        isDataSaved: IS_DEMO ? isDataSaved : cloud.status === 'saved',
        syncStatus: cloud.status,
        syncMessage: cloud.message,
        savedDraftsCount: cloud.savedDraftsCount,
        retrySync: cloud.retry,
        exportPendingDraft: cloud.exportDraft,
        reloadWorkspace: cloud.reload,
        refreshWorkspace: cloud.refresh,
        exportSystemBackup,
        restoreSystemBackup,
        resetToInitialData,
        // Social & Reels
        reels: enrichedReels,
        mentions: enrichedMentions,
        socialAccounts,
        pontos: [...directPoints.filter(p=>p.employee_id===loggedEmployeeId&&!enrichedPontos.some(row=>row.id===p.id)),...(canManageFinance || isViewerOnly ? enrichedPontos : enrichedPontos.filter(p => p.employee_id === loggedEmployeeId))],
        addPonto: (entry) => {
          if (!allowed(entry.employee_id === loggedEmployeeId)) throw new Error('Operação não permitida para este perfil ou estado de sincronização.');
          return addPonto(entry);
        },
        atestados: canManage ? atestados : atestados.filter((a) => a.employee_id === loggedEmployeeId),
        addAtestado: guarded(IS_DEMO, addAtestado),
        abonarAtestado: guarded(IS_DEMO && canManage, abonarAtestado),
        isPontoModalOpen,
        pontoModalConfig,
        openPontoModal,
        closePontoModal,
        selectedRestaurantId,
        setSelectedRestaurantId,
        toggleMentionReposted,
        simulateNewMention,
        addReel: guarded(canManage, addReel),
        deleteReel: guarded(canManage, deleteReel),
        addMention: guarded(canManage, addMention),
        deleteMention: guarded(canManage, deleteMention),
        currentDate,
        currentView: canUserAccessView(memberRole, currentView, loggedEmployeeId) ? currentView : isFinanceMember(loggedEmployeeId) ? 'financeiro' : 'home',
        setCurrentView: (view) => {
          if (!canUserAccessView(memberRole, view, loggedEmployeeId)) {
            toast('Módulo não permitido para seu perfil.', 'error');
            return;
          }
          setViewHistory(history => history[history.length - 1] === view ? history : [...history, view]);
        },
        canGoBackView: viewHistory.length > 1,
        goBackView: backBrowserView,
        navigate,
        setDate: setCurrentDate,
        toggleEmployeeFilter: restrictToSelf ? () => {} : toggleEmployeeFilter,
        clearEmployeeFilter,
        isEmployeeSelected: restrictToSelf ? (id) => id === loggedEmployeeId : isEmployeeSelected,
        isEventModalOpen,
        editingEvent,
        dayDetailDate,
        openNewEventModal: guarded(canManage, openNewEventModal),
        openEditEventModal,
        closeEventModal,
        openDayDetailModal,
        closeDayDetailModal,
        saveEvent: (eventData, allowConflictOverride) => {
          if (isViewerOnly) {
            return guarded(false, saveEvent)(eventData, allowConflictOverride);
          }
          if (canManage) {
            return guarded(true, saveEvent)(eventData, allowConflictOverride);
          }
          const existing = eventData.id ? events.find((e) => e.id === eventData.id) : undefined;
          const canEditBriefing = Boolean(
            existing &&
              canUserAccessView(memberRole, 'briefing', loggedEmployeeId)
          );
          if (!canEditBriefing || !existing) {
            return guarded(false, saveEvent)(eventData, allowConflictOverride);
          }
          // Não-gestores (videomakers, modelos, criadoras e equipe interna) podem alterar briefings, sem mudar campos da agenda.
          const safePatch: EventItem = {
            ...existing,
            briefing_gravacao: eventData.briefing_gravacao,
            briefing_videos: eventData.briefing_videos,
            briefing_edicao: eventData.briefing_edicao,
            briefing_edicao_videos: eventData.briefing_edicao_videos,
            briefing_editado_por: eventData.briefing_editado_por ?? existing.briefing_editado_por,
            briefing_editado_em: eventData.briefing_editado_em ?? existing.briefing_editado_em,
            briefing_edicao_editado_por: eventData.briefing_edicao_editado_por ?? existing.briefing_edicao_editado_por,
            briefing_edicao_editado_em: eventData.briefing_edicao_editado_em ?? existing.briefing_edicao_editado_em,
            briefing_ajuste_solicitado:
              eventData.briefing_ajuste_solicitado !== undefined
                ? eventData.briefing_ajuste_solicitado
                : existing.briefing_ajuste_solicitado,
            briefing_ajuste_texto:
              eventData.briefing_ajuste_texto !== undefined
                ? eventData.briefing_ajuste_texto
                : existing.briefing_ajuste_texto,
            briefing_ajuste_por:
              eventData.briefing_ajuste_por !== undefined
                ? eventData.briefing_ajuste_por
                : existing.briefing_ajuste_por,
            briefing_ajuste_em:
              eventData.briefing_ajuste_em !== undefined
                ? eventData.briefing_ajuste_em
                : existing.briefing_ajuste_em,
            briefing_edicao_ajuste_solicitado:
              eventData.briefing_edicao_ajuste_solicitado !== undefined
                ? eventData.briefing_edicao_ajuste_solicitado
                : existing.briefing_edicao_ajuste_solicitado,
            briefing_edicao_ajuste_texto:
              eventData.briefing_edicao_ajuste_texto !== undefined
                ? eventData.briefing_edicao_ajuste_texto
                : existing.briefing_edicao_ajuste_texto,
            briefing_edicao_ajuste_por:
              eventData.briefing_edicao_ajuste_por !== undefined
                ? eventData.briefing_edicao_ajuste_por
                : existing.briefing_edicao_ajuste_por,
            briefing_edicao_ajuste_em:
              eventData.briefing_edicao_ajuste_em !== undefined
                ? eventData.briefing_edicao_ajuste_em
                : existing.briefing_edicao_ajuste_em,
            briefing_aprovado: eventData.briefing_aprovado === false ? false : existing.briefing_aprovado,
            briefing_aprovado_por: eventData.briefing_aprovado === false ? null : existing.briefing_aprovado_por,
            briefing_aprovado_em: eventData.briefing_aprovado === false ? null : existing.briefing_aprovado_em,
            briefing_edicao_aprovado:
              eventData.briefing_edicao_aprovado === false ? false : existing.briefing_edicao_aprovado,
            modelo_editora_id: isModelMember ? existing.modelo_editora_id : eventData.modelo_editora_id ?? existing.modelo_editora_id,
          };
          return guarded(true, saveEvent)(safePatch, true);
        },
        deleteEvent: guarded(canManage, deleteEvent),
        saveEventReport: (id, report) => guarded(canManage || memberRole === 'filmmaker' && Boolean(events.find(e => e.id === id)?.assigned_employee_ids?.includes(loggedEmployeeId)), saveEventReport)(id, report),
        autoGenerateMonthlyRoster: guarded(canManage, autoGenerateMonthlyRoster),
        updateEventTeamAssignment: guarded(canManage, updateEventTeamAssignment),
        bancoHorasLancamentos: canManage || isViewerOnly ? bancoHorasLancamentos : bancoHorasLancamentos.filter(b => b.employee_id === loggedEmployeeId),
        addBancoHorasLancamento: guarded(canManage, addBancoHorasLancamento),
        deleteBancoHorasLancamento: guarded(canManage, deleteBancoHorasLancamento),
        userRole,
        setUserRole: () => { toast('As permissões são definidas pelo cargo do membro.', 'info'); },
        loggedEmployeeId,
        setLoggedEmployeeId: (id) => { if (IS_DEMO) { setLoggedEmployeeId(id); saveToStorage('navegando_mkt_auth_session', { isAuth: true, employeeId: id, lastPonto: lastLoginPonto }); } },
        isSupabaseConnected: !IS_DEMO && isAuthenticated && cloud.status === 'saved',
        theme,
        setTheme,
        toggleTheme,
        toast,
        // Autenticação & Ponto Obrigatório no Login
        isAuthenticated,
        setIsAuthenticated: (value) => { if (IS_DEMO) setIsAuthenticated(value); },
        lastLoginPonto,
        loginWithCheckIn,
        loginDirect,
        logout,
        canManage,
        canManageFinance,
        isViewerOnly,
        // Gestão Financeira
        transacoes,
        salarios,
        allDespesasGravacao: canManageFinance || isViewerOnly ? allDespesasGravacao : allDespesasGravacao.filter(d => d.employee_id === loggedEmployeeId),
        addTransacao: guarded(canManageFinance, addTransacao),
        updateTransacaoStatus: guarded(canManageFinance, updateTransacaoStatus),
        deleteTransacao: guarded(canManageFinance, deleteTransacao),
        addDespesaGravacao: (d, id) => guarded(d.employee_id === loggedEmployeeId && d.status === 'pendente', addDespesaGravacao)(d, id),
        updateDespesaStatus: (id, status, obs) => guarded(canManageFinance, updateDespesaStatus)(id, status, obs),
        updateSalario: guarded(canManageFinance, updateSalario),
        markSalarioPago: guarded(canManageFinance, markSalarioPago),
        // WhatsApp Bot & Automação de Confirmação
        whatsappConfig,
        whatsappLogs,
        updateWhatsAppConfig: guarded(canManage, updateWhatsAppConfig),
        checkAndSendD1Reminders: () => guarded(canManage, checkAndSendD1Reminders)(),
        sendManualWhatsAppConfirmation: (id) => guarded(canManage, sendManualWhatsAppConfirmation)(id),
        processClientWhatsAppReply: guarded(canManage, processClientWhatsAppReply),
        connectWhatsApp: guarded(canManage, connectWhatsApp),
        requestWhatsAppPairingCode: guarded(canManage, requestWhatsAppPairingCode),
        disconnectWhatsApp: guarded(canManage, disconnectWhatsApp),
      }}
    >
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </AgendaContext.Provider>
  );
}

export function useAgenda() {
  const context = useContext(AgendaContext);
  if (!context) {
    throw new Error('useAgenda deve ser usado dentro de um AgendaProvider');
  }
  return context;
}
