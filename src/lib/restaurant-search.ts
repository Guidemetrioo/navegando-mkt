import type {Client} from '@/types/database';
const normalize=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
export function filterRestaurants(clients:Client[],query:string){const terms=normalize(query).split(/\s+/).filter(Boolean);return clients.filter(c=>terms.every(term=>normalize(c.nome+' '+(c.endereco||'')).includes(term)));}
