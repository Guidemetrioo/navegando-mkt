'use client';
import { useAgenda, type AgendaView } from '@/context/AgendaContext';
import { isFinanceMember } from '@/lib/workspace';
import { canUserAccessView } from '@/lib/auth-users';
import { MobileNavIcon, type MobileNavIconName } from './MobileNavIcon';

export function MobileBottomNav({ onOpenMenu, menuOpen }: { onOpenMenu: () => void; menuOpen: boolean }) {
  const { currentView, setCurrentView, canManage, employees, loggedEmployeeId } = useAgenda();
  const role = employees.find(employee => employee.id === loggedEmployeeId)?.funcao;
  const agendaView = canManage ? 'mes' : 'minha-agenda';
  const shortcuts: { view: AgendaView; label: string; icon: MobileNavIconName; active: boolean }[] = [
    { view: 'relatorios', label: 'Relatórios', icon: 'relatorios', active: currentView === 'relatorios' },
    { view: agendaView, label: 'Agenda', icon: 'agenda', active: ['mes', 'semana', 'escala', 'minha-agenda'].includes(currentView) },
    { view: 'ponto', label: 'Ponto', icon: 'ponto', active: currentView === 'ponto' },
    { view: 'reembolsos', label: 'Reembolsos', icon: 'reembolsos', active: currentView === 'reembolsos' },
  ];
  if (isFinanceMember(loggedEmployeeId)) shortcuts.push({view:'financeiro',label:'Financeiro',icon:'reembolsos',active:currentView==='financeiro'});
  const allowed = shortcuts.filter(item => canUserAccessView(role, item.view, loggedEmployeeId));

  return (
    <nav
      aria-label="Navegação no celular"
      className="text-mobile-nav lg:hidden"
      style={{ backgroundColor: '#101f2c', color: '#eef7fa', borderTop: '1px solid #244052' }}
      inert={menuOpen}
    >
      {allowed.map(item => (
        <button
          key={item.view}
          type="button"
          aria-current={item.active ? 'page' : undefined}
          onClick={() => setCurrentView(item.view)}
          style={{
            backgroundColor: item.active ? '#182b3a' : 'transparent',
            color: item.active ? '#55c4d5' : '#eef7fa',
            WebkitTextFillColor: item.active ? '#55c4d5' : '#eef7fa',
          }}
        >
          <MobileNavIcon name={item.icon} active={item.active} className="mobile-nav-icon" />
          <span className="mobile-nav-label">{item.label}</span>
        </button>
      ))}
      <button
        type="button"
        aria-controls="workspace-navigation"
        aria-expanded={menuOpen}
        onClick={onOpenMenu}
        style={{
          backgroundColor: menuOpen ? '#182b3a' : 'transparent',
          color: menuOpen ? '#55c4d5' : '#eef7fa',
          WebkitTextFillColor: menuOpen ? '#55c4d5' : '#eef7fa',
        }}
      >
        <MobileNavIcon name="menu" active={menuOpen} className="mobile-nav-icon" />
        <span className="mobile-nav-label">Menu</span>
      </button>
    </nav>
  );
}
