import { useState, type FormEvent } from 'react';
import { CalendarDays, Loader2 } from 'lucide-react';
import Modal from './Modal.tsx';
import api from '../services/api.ts';
import { formatLocalDate } from '../utils/date.ts';

export interface ExecutionDateGroup {
  id: string;
  location: string;
  date: string;
  ids: string[];
}

interface Props {
  group: ExecutionDateGroup;
  onClose: () => void;
  onSuccess: (count: number) => void;
}

/**
 * Envia apenas IDs reais e data. O endpoint atualiza exclusivamente o campo date
 * de todas as execuções, de forma atômica, sem chamar a lógica de baixa/divisão.
 */
export default function BatchExecutionDateModal({ group, onClose, onSuccess }: Props) {
  const [date, setDate] = useState(() => formatLocalDate(group.date, 'yyyy-MM-dd'));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!date || saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await api.patch('/demands/batch-date', { ids: group.ids, date });
      onSuccess(response.data.count ?? group.ids.length);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Falha ao atualizar as datas. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={true} onClose={() => { if (!saving) onClose(); }} title="Alterar data das subdemandas">
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div className="rounded-xl bg-green-50 border border-green-200 p-4">
          <p className="text-sm font-bold text-green-900">{group.location}</p>
          <p className="text-sm text-green-800 mt-1">A nova data será aplicada às <strong>{group.ids.length} subdemandas</strong> deste grupo.</p>
        </div>
        <label className="block text-sm font-semibold text-gray-700">
          Nova data de execução
          <div className="relative mt-2">
            <CalendarDays className="absolute left-3 top-3 h-5 w-5 text-gray-500 pointer-events-none" />
            <input
              type="date"
              required
              value={date}
              onChange={event => setDate(event.target.value)}
              disabled={saving}
              className="w-full rounded-lg border border-gray-300 bg-white pl-10 pr-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-green-500"
            />
          </div>
        </label>
        <p className="text-xs text-gray-600">A alteração modifica a data de cada registro e pode afetar o período em que ele aparece nos relatórios. Materiais, contagem e status não serão alterados.</p>
        {error && <p role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex gap-3 justify-end">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">Cancelar</button>
          <button type="submit" disabled={saving || !date} className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-green-700 hover:bg-green-800 text-white font-semibold disabled:opacity-50">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar data das {group.ids.length} subdemandas
          </button>
        </div>
      </form>
    </Modal>
  );
}
