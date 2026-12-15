/**
 * Agrupa somente na interface os registros que o backend criou como cópias.
 * Nenhum registro é removido ou alterado; a contagem continua usando a lista original.
 *
 * Não agrupamos apenas por local/descrição: demandas independentes podem ter
 * exatamente o mesmo serviço no mesmo endereço.
 */
export interface ExecutedDemand {
  id: string;
  date?: string | Date | null;
  location?: string | null;
  description?: string | null;
  photoUrl?: string | null;
  referencePhotoUrl?: string | null;
  createdById?: string | null;
}

export interface ExecutedDemandGroup<T extends ExecutedDemand> {
  id: string;
  primary: T;
  demands: T[];
}

// Mesmo sufixo gerado por appendOrdinalToDescription no DemandController.
const CLONE_SUFFIX = /\s+-\s+((?:segunda|terceira|quarta|quinta|sexta|s[eé]tima|oitava|nona|d[eé]cima(?:\s+(?:primeira|segunda|terceira|quarta|quinta|sexta|s[eé]tima|oitava|nona))?|vig[eé]sima|\d+ª))\s+demanda para o mesmo local\s*$/i;

const ORDINALS = [
  'primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'sétima', 'oitava', 'nona', 'décima',
  'décima primeira', 'décima segunda', 'décima terceira', 'décima quarta', 'décima quinta',
  'décima sexta', 'décima sétima', 'décima oitava', 'décima nona', 'vigésima'
];

const normalize = (value: string | null | undefined) => (value || '').trim().toLocaleLowerCase('pt-BR');

function getDescriptionParts(description: string | null | undefined) {
  const [text, ...photoReference] = (description || '').split('###REF_PHOTO:');
  const suffix = text.match(CLONE_SUFFIX);
  return {
    isClone: !!suffix,
    description: normalize(text.replace(CLONE_SUFFIX, '')),
    reference: photoReference.join('###REF_PHOTO:')
  };
}

function getCloneOrder(demand: ExecutedDemand): number {
  const text = (demand.description || '').split('###REF_PHOTO:')[0];
  const ordinal = text.match(CLONE_SUFFIX)?.[1].toLocaleLowerCase('pt-BR');
  if (!ordinal) return 1;
  if (/^\d+ª$/.test(ordinal)) return Number.parseInt(ordinal, 10);
  const position = ORDINALS.indexOf(ordinal);
  return position === -1 ? Number.MAX_SAFE_INTEGER : position + 1;
}

function groupSignature(demand: ExecutedDemand) {
  const parts = getDescriptionParts(demand.description);
  const date = demand.date instanceof Date ? demand.date.toISOString().slice(0, 10) : String(demand.date || '').slice(0, 10);
  const photoIdentity = demand.photoUrl || demand.referencePhotoUrl || parts.reference;
  return JSON.stringify([
    // Com fotos iguais, a ligação visual permanece mesmo após a edição
    // individual da data. Sem foto, a data participa da identificação.
    photoIdentity ? '' : date,
    normalize(demand.location),
    parts.description,
    photoIdentity,
    demand.createdById || '',
  ]);
}

export function groupExecutedDemands<T extends ExecutedDemand>(demands: T[]): ExecutedDemandGroup<T>[] {
  const bySignature = new Map<string, { originals: T[]; clones: T[] }>();

  for (const demand of demands) {
    const signature = groupSignature(demand);
    if (!bySignature.has(signature)) bySignature.set(signature, { originals: [], clones: [] });
    const bucket = bySignature.get(signature)!;
    (getDescriptionParts(demand.description).isClone ? bucket.clones : bucket.originals).push(demand);
  }

  const groupsById = new Map<string, ExecutedDemandGroup<T>>();
  const hiddenClones = new Set<string>();

  for (const bucket of bySignature.values()) {
    // Havendo mais de uma demanda original igual, não há como associar
    // os clones com segurança sem um ID de origem: mantemos todas visíveis.
    if (bucket.originals.length !== 1 || bucket.clones.length === 0) continue;
    const original = bucket.originals[0];
    groupsById.set(original.id, {
      id: original.id,
      primary: original,
      demands: [original, ...bucket.clones.sort((a, b) => getCloneOrder(a) - getCloneOrder(b))]
    });
    bucket.clones.forEach(clone => hiddenClones.add(clone.id));
  }

  // Mantém a ordenação anterior da tela sem alterar os dados recebidos.
  return demands.flatMap(demand => {
    if (hiddenClones.has(demand.id)) return [];
    return [groupsById.get(demand.id) || { id: demand.id, primary: demand, demands: [demand] }];
  });
}
