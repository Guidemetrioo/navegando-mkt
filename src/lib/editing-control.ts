export const EDITORS=[{id:'usr-guilherme-guimaraes',name:'Guilherme Guimarães'},{id:'usr-matheus-malheiro',name:'Mateus Maiellaro'},{id:'usr-carol',name:'Carol'}] as const;
export const EDITING_LEADER_ID=EDITORS[0].id;
export const isEditingTeam=(id?:string|null)=>EDITORS.some(editor=>editor.id===id);
export const canViewEditing=(role?:string,id?:string|null)=>Boolean(role&&(isEditingTeam(id)||role==='gerente'||role==='dono'));
export const EDITING_STATUS={pending:'Pendente',editing:'Em edição',done:'Editado'} as const;
export type EditingRow={event_id:string;video_key:string;video_index:number;title:string;briefing:string;reference_url:string;restaurant:string;date:string;editor_id:string|null;deadline:string|null;status:keyof typeof EDITING_STATUS;notes:string;delivery_url:string;revision:number;completed_at:string|null};
export type EditingSummary={total:number;done:number;editing:number;pending:number;unassigned:number;overdue:number;without_briefing:number;by_editor:{id:string;total:number;done:number;overdue:number}[]};
export type EditingBoard={can_edit:boolean;filtered_total:number;rows:EditingRow[];summary:EditingSummary;next_cursor:string|null};
export function editingProgress(summary:Pick<EditingSummary,'total'|'done'>){return summary.total?Math.round(summary.done*100/summary.total):0;}

export type EditingRestaurant={client_id:string;restaurant:string;events:number;videos:number;done:number;editor_id:string|null;revision:number};
export type RestaurantBoard={can_edit:boolean;rows:EditingRestaurant[];next_cursor:string|null;filtered_total:number;summary:{restaurants:number;videos:number;done:number;unassigned:number;by_editor:{id:string;restaurants:number;videos:number}[]}};
