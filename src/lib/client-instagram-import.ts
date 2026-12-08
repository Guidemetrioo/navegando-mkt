export function normalizeClientName(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
}
export function parseInstagramClientList(text: string) {
  return text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.trim()).map(line=>{
    const match=line.match(/^\s*\d+\s*[-–]\s*(.*?)\s*[-–]\s*(.*)$/);
    if(!match) return {name:line.trim(),handle:null,reason:'Linha sem nome e link reconhecíveis'};
    const name=match[1].trim();
    try {
      const url=new URL(match[2].trim());
      const segments=url.pathname.split('/').filter(Boolean);
      if(!['instagram.com','www.instagram.com'].includes(url.hostname.toLowerCase()) || !['https:','http:'].includes(url.protocol) || segments.length!==1 || !/^[a-z0-9._]{1,30}$/i.test(segments[0]) || ['p','reel','reels','stories','explore'].includes(segments[0].toLowerCase())) throw new Error('Not a profile');
      return {name,handle:segments[0].toLowerCase(),reason:null};
    } catch {return {name,handle:null,reason:'Link de perfil não informado ou inválido'};}
  });
}
