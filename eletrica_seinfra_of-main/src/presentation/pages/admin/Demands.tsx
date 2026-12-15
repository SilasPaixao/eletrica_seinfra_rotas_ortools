import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Layout from '../../components/Layout.tsx';
import Modal from '../../components/Modal.tsx';
import api from '../../services/api.ts';
import { Plus, Search, FileDown, Upload, X, Loader2, Calendar, CalendarDays, MapPin, User, ClipboardList, Trash2, Package, Pencil, ExternalLink, Camera, Clock, Star, AlertTriangle, Share2, RefreshCw, CheckSquare, CheckCircle2, ChevronDown, ChevronRight, Layers } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { parseUTCDate, formatLocalDate } from '../../utils/date.ts';

import ConfirmDialog from '../../components/ConfirmDialog.tsx';
import ShareOptionsModal from '../../components/ShareOptionsModal.tsx';
import BatchCompletionModal from '../../components/BatchCompletionModal.tsx';
import { useOffline } from '../../context/OfflineContext.tsx';
import { IndexedDbService } from '../../../infra/storage/indexedDbService.ts';
import { groupExecutedDemands } from '../../utils/groupExecutedDemands.ts';
import BatchExecutionDateModal, { type ExecutionDateGroup } from '../../components/BatchExecutionDateModal.tsx';

export default function Demands() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { isOnline, saveOfflineDemand, pendingOfflineDemands } = useOffline();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDemand, setEditingDemand] = useState<any | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [codeSearchTerm, setCodeSearchTerm] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error', message: string } | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [activeShareData, setActiveShareData] = useState<{ title: string; text: string; photos: string[] } | null>(null);

  const [isReprocessing, setIsReprocessing] = useState(false);
  const [isOptimizingRoutes, setIsOptimizingRoutes] = useState(false);
  const [demandSort, setDemandSort] = useState<'route' | 'date'>('route');

  const handleReprocessDemands = async () => {
    setIsReprocessing(true);
    try {
      const res = await api.post('/demands/reprocess-exclusive');
      const { healedCount, splitCount } = res.data;
      showFeedback('success', `Demandas atualizadas! Clones unificados: ${healedCount}. Novos splits: ${splitCount}.`);
      queryClient.invalidateQueries({ queryKey: ['demands'] });
    } catch (err) {
      console.error('Error reprocessing demands:', err);
      showFeedback('error', 'Erro ao atualizar demandas. Tente novamente.');
    } finally {
      setIsReprocessing(false);
    }
  };
  
  const handleOptimizeRoutes = async () => {
    setIsOptimizingRoutes(true);
    try {
      const result = await api.post('/demands/optimize-routes');
      queryClient.invalidateQueries({ queryKey: ['demands'] });
      const distanceText = (result.data.routes || []).map((r: any, i: number) => `Rota ${i + 1}: ${(Number(r.distanceMeters || 0) / 1000).toFixed(1).replace('.', ',')} km`).join(' · ');
      showFeedback('success', `Rotas atualizadas: ${result.data.assigned || 0} demandas agrupadas. ${(result.data.skipped || 0) + (result.data.unlocated || 0)} sem localização aproveitável. ${distanceText}`);
    } catch (err: any) {
      showFeedback('error', err?.response?.data?.error || 'Não foi possível otimizar as rotas.');
    } finally { setIsOptimizingRoutes(false); }
  };

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 4000);
  };
  
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {}
  });
  
  const [formData, setFormData] = useState({
    date: formatLocalDate(new Date(), 'yyyy-MM-dd'),
    codigo: '',
    idReferencia: '',
    location: '',
    googleMapsUrl: '',
    description: '',
    clientName: '',
    clientNumber: '',
    electricianIds: [] as string[],
    materials: [] as { materialId: string; quantity: number; borrowed?: boolean; borrowedDeadline?: string }[],
    isPriority: false,
    priorityExecutionDate: '',
    repetition: 1,
    routeGroup: '',
    routeGroupChanged: false
  });

  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoCleared, setPhotoCleared] = useState(false);

  const buildMultipartFormData = () => {
    const data = new FormData();
    data.append('date', formData.date);
    if (formData.codigo) data.append('codigo', formData.codigo);
    if (formData.idReferencia) data.append('idReferencia', formData.idReferencia);
    data.append('location', formData.location);
    data.append('googleMapsUrl', formData.googleMapsUrl || '');
    data.append('description', formData.description);
    data.append('clientName', formData.clientName || '');
    data.append('clientNumber', formData.clientNumber || '');
    data.append('electricianIds', JSON.stringify(formData.electricianIds));
    data.append('materials', JSON.stringify(formData.materials));
    data.append('isPriority', String(formData.isPriority));
    data.append('priorityExecutionDate', formData.priorityExecutionDate || '');
    data.append('repetition', String(formData.repetition || 1));
    if (formData.routeGroupChanged) data.append('routeGroup', formData.routeGroup);
    
    if (selectedPhoto) {
      data.append('photo', selectedPhoto);
    } else if (photoCleared) {
      data.append('photoUrl', 'null');
    }
    return data;
  };

  const [materialSearch, setMaterialSearch] = useState('');
  const [showMaterialResults, setShowMaterialResults] = useState(false);

  const { data: demands, isLoading } = useQuery({
    queryKey: ['demands'],
    queryFn: async () => {
      try {
        const data = (await api.get('/demands')).data;
        await IndexedDbService.saveCachedDemands(data);
        return data;
      } catch (err) {
        console.warn('Demands list: Failed to fetch online. Loading cached demands...', err);
        return await IndexedDbService.getAllCachedDemands();
      }
    }
  });

  const getSuggestedDemandCode = () => {
    const activeDemands = (Array.isArray(demands) ? demands : [])
      .filter((d: any) => d.status === 'PENDING' || d.status === 'CONCLUDED')
      .sort((a: any, b: any) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime());
    const lastCode = String(activeDemands[0]?.codigo || '');
    const suffix = lastCode.match(/(\d+)$/);
    const next = suffix ? Number(suffix[1]) + 1 : 1;
    return `DEM-${new Date().getFullYear()}-${String(next).padStart(6, '0')}`;
  };

  const openNewDemandModal = () => {
    resetForm();
    setFormData(prev => ({ ...prev, codigo: getSuggestedDemandCode() }));
    setIsModalOpen(true);
  };

  const { data: materials } = useQuery({
    queryKey: ['materials'],
    queryFn: async () => {
      try {
        const data = (await api.get('/materials')).data;
        await IndexedDbService.saveMetadata('materials', data);
        return data;
      } catch (err) {
        console.warn('Demands list: Failed to fetch materials. Loading cached materials...', err);
        return (await IndexedDbService.getMetadata('materials')) || [];
      }
    }
  });

  const filteredMaterials = Array.isArray(materials)
    ? materials.filter((m: any) => m.name.toLowerCase().includes(materialSearch.toLowerCase()))
    : [];

  const { data: electricians } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      try {
        const resp = await api.get('/users');
        const list = resp.data.filter((u: any) => u.role === 'ELECTRICIAN' && u.status === 'APPROVED');
        await IndexedDbService.saveMetadata('electricians', list);
        return list;
      } catch (err) {
        console.warn('Demands list: Failed to fetch electricians. Loading cached electricians...', err);
        return (await IndexedDbService.getMetadata('electricians')) || [];
      }
    }
  });

  const createMutation = useMutation({
    mutationFn: async (data: any) => await api.post('/demands', data),
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ['demands'] });
      setIsModalOpen(false);
      resetForm();
      if (isOnline) {
        try { await api.post('/demands/optimize-routes'); queryClient.invalidateQueries({ queryKey: ['demands'] }); }
        catch (error) { console.info('Recomendação automática de rota indisponível; poderá ser executada pelo botão Otimizar rotas.', error); }
      }
    },
    onError: (error: any) => showFeedback('error', error?.response?.data?.error || 'Não foi possível cadastrar a demanda.'),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => await api.put(`/demands/${id}`, data),
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ['demands'] });
      setIsModalOpen(false);
      resetForm();
      if (isOnline) {
        try { await api.post('/demands/optimize-routes'); queryClient.invalidateQueries({ queryKey: ['demands'] }); }
        catch (error) { console.info('Recomendação de rota não recalculada automaticamente.', error); }
      }
    },
    onError: (error: any) => showFeedback('error', error?.response?.data?.error || 'Não foi possível atualizar a demanda.'),
  });

  const createMaterialMutation = useMutation({
    mutationFn: async (name: string) => (await api.post('/materials', { name })).data,
    onSuccess: (newMaterial) => {
      queryClient.invalidateQueries({ queryKey: ['materials'] });
      handleAddMaterial(newMaterial.id);
      setMaterialSearch('');
      setShowMaterialResults(false);
    }
  });

  const resetForm = () => {
    setEditingDemand(null);
    setSelectedPhoto(null);
    setPhotoPreview(null);
    setPhotoCleared(false);
    setFormData({
      date: formatLocalDate(new Date(), 'yyyy-MM-dd'),
      codigo: '',
      idReferencia: '',
      location: '',
      googleMapsUrl: '',
      description: '',
      clientName: '',
      clientNumber: '',
      electricianIds: [],
      materials: [],
      isPriority: false,
      priorityExecutionDate: '',
      repetition: 1,
      routeGroup: '',
      routeGroupChanged: false
    });
  };

  const handleWhatsAppShare = async (demand: any) => {
    if (!demand) return;

    try {
      const photosList = demand.photoUrl ? demand.photoUrl.split(',') : [];

      let message = `*DEMANDA EXECUTADA E APROVADA* ✅\n\n`;
      message += `📍 *Local:* ${demand.location || 'Não informado'}\n`;
      if (demand.description) {
        message += `📝 *Descrição:* ${demand.description}\n`;
      }

      if (photosList.length > 0) {
        message += `📸 *Fotos:* ${photosList.length} foto(s) em anexo\n`;
      } else {
        message += `⚠️ Nenhuma foto registrada.\n`;
      }

      setActiveShareData({
        title: demand.location || 'Demanda Executada e Aprovada',
        text: message,
        photos: photosList
      });
    } catch (err) {
      console.error('Error sharing demand:', err);
    }
  };

  const handlePendingWhatsAppShare = (demand: any) => {
    if (!demand) return;
    const fields = [
      ['CÓDIGO DA DEMANDA', demand.codigo || 'Código não informado'],
      ['LOCALIDADE', demand.location || 'Localidade não informada'],
      ['NOME DO SOLICITANTE', demand.clientName || 'Nome não informado'],
      ['CONTATO DO SOLICITANTE', demand.clientNumber || 'Contato não informado'],
      ['DESCRIÇÃO DA DEMANDA', demand.description || 'Descrição não informada']
    ];
    const message = fields.map(([label, value]) => `*${label}*\n${String(value).trim()}`).join('\n\n');
    setActiveShareData({
      title: `Demanda ${demand.codigo || ''}`.trim(),
      text: message,
      photos: []
    });
  };

  const handleEditDemand = (demand: any) => {
    setEditingDemand(demand);
    setPhotoPreview(demand.photoUrl || null);
    setSelectedPhoto(null);
    setPhotoCleared(false);
    setFormData({
      date: formatLocalDate(demand.date, 'yyyy-MM-dd'),
      codigo: demand.codigo || '',
      idReferencia: demand.idReferencia || '',
      location: demand.location,
      googleMapsUrl: demand.googleMapsUrl || '',
      description: demand.description,
      clientName: demand.clientName || '',
      clientNumber: demand.clientNumber || '',
      electricianIds: demand.electricians?.map((e: any) => e.id) || [],
      isPriority: demand.isPriority || false,
      priorityExecutionDate: demand.priorityExecutionDate ? formatLocalDate(demand.priorityExecutionDate, 'yyyy-MM-dd') : '',
      repetition: demand.repetition || 1,
      routeGroup: demand.routeGroup || '',
      routeGroupChanged: false,
      materials: demand.plannedMaterials?.map((pm: any) => ({
        materialId: pm.materialId,
        quantity: pm.quantity,
        borrowed: pm.borrowed || false,
        borrowedDeadline: pm.borrowedDeadline ? formatLocalDate(pm.borrowedDeadline, 'yyyy-MM-dd') : ''
      })) || []
    });
    setIsModalOpen(true);
  };

  const handleAddMaterial = (materialId: string) => {
    if (!materialId) return;
    if (formData.materials.find(m => m.materialId === materialId)) return;
    setFormData({
      ...formData,
      materials: [...formData.materials, { materialId, quantity: 1 }]
    });
  };

  const updateMaterialQty = (materialId: string, quantity: number) => {
    setFormData({
      ...formData,
      materials: formData.materials.map(m => m.materialId === materialId ? { ...m, quantity } : m)
    });
  };

  const removeMaterial = (materialId: string) => {
    setFormData({
      ...formData,
      materials: formData.materials.filter(m => m.materialId !== materialId)
    });
  };

  const { data: users } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      try {
        const data = (await api.get('/users')).data;
        await IndexedDbService.saveMetadata('users', data);
        return data;
      } catch (err) {
        console.warn('Demands list: Failed to fetch users. Loading cached users...', err);
        return (await IndexedDbService.getMetadata('users')) || [];
      }
    }
  });

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const text = evt.target?.result as string;
        let data = JSON.parse(text);
        if (!Array.isArray(data)) {
          data = Array.isArray(data?.demandas) ? data.demandas : (Array.isArray(data?.demands) ? data.demands : [data]);
        }

        const mappedDemands: any[] = [];

        for (let i = 0; i < data.length; i++) {
          const item = data[i];
          
          // Must have: data, local, descrição (or descricao)
          const dateVal = item['data'] || item['date'];
          const locationVal = item['local'] || item['location'];
          const descriptionVal = item['descrição'] || item['descricao'] || item['description'];

          if (!dateVal || !locationVal || !descriptionVal) {
            showFeedback('error', `Erro no item ${i + 1}: Chaves obrigatórias 'data', 'local' e 'descrição' precisam estar preenchidas.`);
            return;
          }

          // Optional: eletricistas
          const electriciansInput = item['eletricistas'];
          const electricianIds: string[] = [];
          if (electriciansInput) {
            const namesToMatch = Array.isArray(electriciansInput) 
              ? electriciansInput 
              : typeof electriciansInput === 'string' 
                ? [electriciansInput] 
                : [];
                
            namesToMatch.forEach((nameStr: any) => {
              if (!nameStr) return;
              const foundUser = users?.find((u: any) => 
                u.name.toLowerCase() === nameStr.toString().trim().toLowerCase() ||
                u.username.toLowerCase() === nameStr.toString().trim().toLowerCase()
              );
              if (foundUser) {
                electricianIds.push(foundUser.id);
              }
            });
          }

          // Optional: contato (maps to clientNumber)
          const contactVal = item['contato']?.toString() || '';

          // Optional: materiais planejados
          const materialsInput = item['materiais planejados'] || item['materiais_planejados'] || item['materiaisPlanejados'] || item['materials'];
          const plannedMatus: any[] = [];
          if (materialsInput && Array.isArray(materialsInput)) {
            materialsInput.forEach((matItem: any) => {
              const itemMatName = matItem['material'] || matItem['nome'] || matItem['name'];
              const itemMatQty = matItem['quantidade'] || matItem['quantity'] || matItem['qtd'] || matItem['qty'] || 1;
              if (matItem.materialId) {
                if (materials?.some((m: any) => m.id === matItem.materialId)) plannedMatus.push({ materialId: matItem.materialId, quantity: Number(itemMatQty) || 1 });
              } else if (itemMatName) {
                const matchedMaterial = materials?.find((m: any) => 
                  m.name.toLowerCase() === itemMatName.toString().trim().toLowerCase()
                );
                if (matchedMaterial) {
                  plannedMatus.push({
                    materialId: matchedMaterial.id,
                    quantity: Number(itemMatQty) || 1
                  });
                }
              }
            });
          }

          mappedDemands.push({
            idReferencia: item.idReferencia ?? item.id_referencia ?? null,
            date: dateVal,
            location: locationVal,
            description: descriptionVal,
            clientName: (item['nome do solicitante'] ?? item['nome_solicitante'] ?? item['solicitante'] ?? '').toString(),
            clientNumber: contactVal,
            electricianIds: electricianIds,
            materials: plannedMatus
          });
        }

        if (mappedDemands.length === 0) {
          showFeedback('error', 'Nenhuma demanda válida encontrada no arquivo JSON.');
          return;
        }

        setConfirmDialog({
          isOpen: true,
          title: 'Confirmar Importação',
          message: `Deseja importar ${mappedDemands.length} demandas do arquivo JSON?`,
          onConfirm: async () => {
            try {
              await api.post('/demands/bulk', { demands: mappedDemands });
              queryClient.invalidateQueries({ queryKey: ['demands'] });
              showFeedback('success', 'Importação JSON concluída com sucesso!');
            } catch (error) {
              console.error('Import error:', error);
              showFeedback('error', 'Erro ao enviar dados da importação.');
            }
          }
        });
      } catch (error) {
        console.error('Import error:', error);
        showFeedback('error', 'Erro ao ler ou processar arquivo JSON. Verifique a sintaxe.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const [activeTab, setActiveTab] = useState<'PENDING' | 'PENDING_APPROVAL' | 'CONCLUDED'>('PENDING');
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedDemandIds, setSelectedDemandIds] = useState<string[]>([]);
  const [expandedExecutedGroups, setExpandedExecutedGroups] = useState<string[]>([]);
  const [dateEditGroup, setDateEditGroup] = useState<ExecutionDateGroup | null>(null);
  const [isBatchCompletionOpen, setIsBatchCompletionOpen] = useState(false);

  const batchDeleteDemandsMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const offlineIds = ids.filter(id => id.startsWith('offline-'));
      const onlineIds = ids.filter(id => !id.startsWith('offline-'));

      for (const id of offlineIds) {
        await IndexedDbService.deleteDemand(id);
      }

      if (onlineIds.length > 0) {
        await api.post('/demands/batch-delete', { ids: onlineIds });
      }
      return ids.length;
    },
    onSuccess: (count, variables) => {
      queryClient.invalidateQueries({ queryKey: ['demands'] });
      setSelectedDemandIds([]);
      setIsSelectMode(false);
      const total = count || variables.length;
      showFeedback('success', `${total} ${total === 1 ? 'demanda foi excluída' : 'demandas foram excluídas'} com sucesso.`);
    },
    onError: () => {
      showFeedback('error', 'Erro ao excluir demandas selecionadas.');
    }
  });

  const batchApproveDemandsMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const onlineIds = ids.filter(id => !id.startsWith('offline-'));
      if (onlineIds.length > 0) {
        await api.post('/demands/batch-approve', { ids: onlineIds });
      }
      return ids.length;
    },
    onSuccess: (count, variables) => {
      queryClient.invalidateQueries({ queryKey: ['demands'] });
      setSelectedDemandIds([]);
      setIsSelectMode(false);
      const total = count || variables.length;
      showFeedback('success', `${total} ${total === 1 ? 'demanda foi aprovada' : 'demandas foram aprovadas'} com sucesso.`);
    },
    onError: () => {
      showFeedback('error', 'Erro ao aprovar demandas selecionadas.');
    }
  });

  const handleBatchApprove = () => {
    if (selectedDemandIds.length === 0) return;
    setConfirmDialog({
      isOpen: true,
      title: 'Aprovar Demandas em Lote',
      message: `Tem certeza que deseja aprovar as ${selectedDemandIds.length} demanda(s) selecionada(s)? Elas serão marcadas como concluídas e movidas para o histórico.`,
      onConfirm: () => batchApproveDemandsMutation.mutate(selectedDemandIds)
    });
  };

  const deleteDemandMutation = useMutation({
    mutationFn: async (id: string) => {
      if (id.startsWith('offline-')) {
        await IndexedDbService.deleteDemand(id);
      } else {
        await api.delete(`/demands/${id}`);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['demands'] });
      // The context listener updates pendingOfflineDemands automatically
      showFeedback('success', 'Registro removido com sucesso.');
    }
  });

  const deliverDemandMutation = useMutation({
    mutationFn: (id: string) => api.put(`/demands/${id}/deliver-materials`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['demands'] });
      showFeedback('success', 'Materiais entregues ao eletricista! Demanda pronta para execução.');
    },
    onError: () => {
      showFeedback('error', 'Erro ao registrar entrega dos materiais.');
    }
  });

  const mappedOfflineDemands = (pendingOfflineDemands || []).map((od: any) => {
    const matchedElectricians = (users || []).filter((u: any) => od.formData.electricianIds?.includes(u.id));

    return {
      id: od.id,
      date: od.formData.date,
      codigo: od.formData.codigo || '',
      location: od.formData.location,
      googleMapsUrl: od.formData.googleMapsUrl || '',
      description: od.formData.description || '',
      clientName: od.formData.clientName || '',
      clientNumber: od.formData.clientNumber || '',
      electricians: matchedElectricians,
      status: 'PENDING',
      routeGroup: '',
      isOfflinePending: true,
      createdAt: od.createdAt,
      plannedMaterials: od.formData.materials?.map((m: any) => {
        const mat = materials?.find((x: any) => x.id === m.materialId);
        return {
          id: `offline-pm-${m.materialId}`,
          materialId: m.materialId,
          quantity: m.quantity,
          material: mat ? { id: mat.id, name: mat.name, unit: mat.unit } : { id: m.materialId, name: 'Material', unit: 'Un' }
        };
      }) || [],
      photoUrl: od.photoBlob ? URL.createObjectURL(od.photoBlob) : null
    };
  });

  const combinedDemands = [
    ...mappedOfflineDemands,
    ...(demands || [])
  ];

  const currentYear = new Date().getFullYear();
  const yearDemands = combinedDemands.filter((d: any) => {
    if (!d.date) return false;
    return parseUTCDate(d.date).getFullYear() === currentYear;
  });

  const tabDemands = yearDemands.filter((d: any) => d.status === activeTab);

  if (activeTab === 'CONCLUDED') {
    tabDemands.sort((a: any, b: any) => {
      const dateA = parseUTCDate(a.date).getTime();
      const dateB = parseUTCDate(b.date).getTime();
      if (dateB !== dateA) {
        return dateB - dateA;
      }
      const nameA = a.location || '';
      const nameB = b.location || '';
      const comp = nameA.localeCompare(nameB);
      if (comp !== 0) return comp;
      const descA = a.description || '';
      const descB = b.description || '';
      return descA.localeCompare(descB);
    });
  }

  if (activeTab !== 'CONCLUDED') {
    const groupOrder: Record<string, number> = { ROUTE_1: 0, ROUTE_2: 1, ROUTE_3: 2 };
    tabDemands.sort((a: any, b: any) => {
      if (demandSort === 'date') return parseUTCDate(b.date).getTime() - parseUTCDate(a.date).getTime();
      const ga = a.routeGroup || 'ZZZ'; const gb = b.routeGroup || 'ZZZ';
      const groupDiff = (groupOrder[ga] ?? 99) - (groupOrder[gb] ?? 99);
      if (groupDiff) return groupDiff;
      if (ga !== 'ZZZ' && gb !== 'ZZZ' && a.routeOrder != null && b.routeOrder != null && a.routeOrder !== b.routeOrder) return a.routeOrder - b.routeOrder;
      return parseUTCDate(a.date).getTime() - parseUTCDate(b.date).getTime();
    });
  }

  const allGroups = activeTab === 'CONCLUDED'
    ? groupExecutedDemands(tabDemands)
    : tabDemands.map((demand: any) => ({ id: demand.id, primary: demand, demands: [demand] }));

  const matchesSearch = (demand: any) => {
    const text = searchTerm.trim().toLowerCase();
    const code = codeSearchTerm.trim().toLowerCase();
    const matchesText = !text || demand.location?.toLowerCase().includes(text) ||
      demand.description?.toLowerCase().includes(text) ||
      demand.electricians?.some((e: any) => e.name.toLowerCase().includes(text));
    const matchesCode = !code || String(demand.codigo || '').toLowerCase().includes(code);
    return matchesText && matchesCode;
  };

  const visibleGroups = allGroups.filter(group => group.demands.some(matchesSearch));
  // As ações em lote continuam trabalhando com os IDs reais, inclusive os ocultos na lista.
  const filteredDemands = visibleGroups.flatMap(group => group.demands);
  const displayRows = visibleGroups.flatMap(group => {
    if (group.demands.length === 1) {
      return [{ demand: group.primary, group, isSummary: false, subIndex: 0 }];
    }
    return [
      { demand: group.primary, group, isSummary: true, subIndex: 0 },
      ...(expandedExecutedGroups.includes(group.id)
        ? group.demands.map((demand: any, index: number) => ({ demand, group, isSummary: false, subIndex: index + 1 }))
        : [])
    ];
  });

  const toggleSelectDemand = (id: string) => {
    setSelectedDemandIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const toggleSelectGroup = (ids: string[]) => {
    setSelectedDemandIds(prev => ids.every(id => prev.includes(id))
      ? prev.filter(id => !ids.includes(id))
      : [...new Set([...prev, ...ids])]);
  };

  const toggleExpandedGroup = (id: string) => {
    setExpandedExecutedGroups(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
  };

  const isAllSelected = filteredDemands.length > 0 && filteredDemands.every((d: any) => selectedDemandIds.includes(d.id));

  const handleSelectAll = () => {
    if (isAllSelected) {
      setSelectedDemandIds([]);
    } else {
      setSelectedDemandIds(filteredDemands.map((d: any) => d.id));
    }
  };

  const handleBatchDelete = () => {
    if (selectedDemandIds.length === 0) return;
    setConfirmDialog({
      isOpen: true,
      title: 'Excluir Demandas Selecionadas',
      message: `Tem certeza que deseja excluir as ${selectedDemandIds.length} demanda(s) selecionada(s)? Esta ação é definitiva e não pode ser desfeita.`,
      onConfirm: () => batchDeleteDemandsMutation.mutate(selectedDemandIds)
    });
  };

  return (
    <Layout>
      {/* Feedback Message */}
      {feedback && (
        <div className={`fixed top-4 right-4 z-[100] p-4 rounded-lg shadow-lg flex items-center gap-3 animate-in fade-in slide-in-from-top-4 duration-300 ${
          feedback.type === 'success' ? 'bg-green-50 border border-green-200 text-green-800' : 'bg-red-50 border border-red-200 text-red-800'
        }`}>
          {feedback.type === 'success' ? <CheckCircle className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
          <span className="font-medium">{feedback.message}</span>
        </div>
      )}

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Demandas</h1>
          <p className="text-gray-600">Gestão de ordens de serviço e tarefas.</p>
        </div>
        <div className="flex gap-2 w-full md:w-auto flex-wrap md:flex-nowrap">
          <button onClick={handleOptimizeRoutes} disabled={isOptimizingRoutes || !isOnline} className="flex-1 md:flex-none bg-emerald-600 text-white px-4 py-2 rounded-lg flex items-center justify-center hover:bg-emerald-700 disabled:opacity-50">
            {isOptimizingRoutes ? <Loader2 className="h-5 w-5 mr-2 animate-spin" /> : <MapPin className="h-5 w-5 mr-2" />}
            <span className="text-sm font-medium">Otimizar rotas</span>
          </button>
          <button
            onClick={handleReprocessDemands}
            disabled={isReprocessing}
            className="flex-1 md:flex-none bg-amber-600 text-white px-4 py-2 rounded-lg flex items-center justify-center hover:bg-amber-700 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isReprocessing ? (
              <Loader2 className="h-5 w-5 mr-2 animate-spin" />
            ) : (
              <RefreshCw className="h-5 w-5 mr-2" />
            )}
            <span className="text-sm font-medium">Atualizar Demandas</span>
          </button>
          <label className="flex-1 md:flex-none bg-white border border-gray-300 rounded-lg px-4 py-2 flex items-center cursor-pointer hover:bg-gray-50 transition-colors">
            <Upload className="h-5 w-5 mr-2 text-gray-500" />
            <span className="text-sm font-medium text-gray-700">Importar JSON</span>
            <input type="file" className="hidden" accept=".json" onChange={handleImportJSON} />
          </label>
          <button
            onClick={openNewDemandModal}
            className="flex-1 md:flex-none bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center justify-center hover:bg-blue-700 transition-colors"
          >
            <Plus className="h-5 w-5 mr-2" /> Nova Demanda
          </button>
        </div>
      </div>

      <div className="flex gap-4 mb-6 border-b border-gray-200">
        <button
          onClick={() => { setActiveTab('PENDING'); setIsSelectMode(false); setSelectedDemandIds([]); }}
          className={`pb-2 px-1 text-sm font-bold uppercase tracking-wider transition-colors ${
            activeTab === 'PENDING' ? 'border-b-2 border-yellow-500 text-yellow-600' : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          Pendentes
        </button>
        <button
          onClick={() => { setActiveTab('PENDING_APPROVAL'); setIsSelectMode(false); setSelectedDemandIds([]); }}
          className={`pb-2 px-1 text-sm font-bold uppercase tracking-wider transition-colors ${
            activeTab === 'PENDING_APPROVAL' ? 'border-b-2 border-blue-600 text-blue-600' : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          Em Aprovação
        </button>
        <button
          onClick={() => { setActiveTab('CONCLUDED'); setIsSelectMode(false); setSelectedDemandIds([]); }}
          className={`pb-2 px-1 text-sm font-bold uppercase tracking-wider transition-colors ${
            activeTab === 'CONCLUDED' ? 'border-b-2 border-green-600 text-green-600' : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          Executadas
        </button>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-6 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="flex items-center min-w-0">
          <Search className="h-5 w-5 text-gray-400 mr-2 shrink-0" />
          <input type="text" placeholder="Buscar por local, descrição ou eletricista..." className="w-full outline-none text-sm" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
        </div>
        <div className="flex items-center min-w-0 md:border-l md:pl-4 border-gray-200">
          <ClipboardList className="h-5 w-5 text-gray-400 mr-2 shrink-0" />
          <input type="text" placeholder="Buscar pelo código (ex.: DEM-2026-000123)..." className="w-full outline-none text-sm" value={codeSearchTerm} onChange={(e) => setCodeSearchTerm(e.target.value)} />
        </div>
        {activeTab !== 'CONCLUDED' && <div className="flex items-center gap-2 md:border-l md:pl-4 border-gray-200">
          <label className="text-xs font-semibold text-gray-500 whitespace-nowrap">Ordenar por</label>
          <select className="w-full text-sm border border-gray-200 rounded-lg p-2 bg-white" value={demandSort} onChange={e => setDemandSort(e.target.value as 'route' | 'date')}>
            <option value="route">Rota recomendada</option><option value="date">Data (mais recentes)</option>
          </select>
        </div>}
      </div>

      {isLoading ? (
        <div className="text-center py-12">Carregando demandas...</div>
      ) : (
        <>
        {activeTab === 'PENDING' && <div className="flex flex-wrap items-center gap-4 text-xs text-gray-600 mb-3 px-1">
          <span className="font-bold text-gray-700">Grupos de rota:</span>
          <span className="inline-flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-emerald-500" /> Rota 1</span>
          <span className="inline-flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-sky-500" /> Rota 2</span>
          <span className="inline-flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-amber-500" /> Rota 3</span>
          <span className="inline-flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-gray-300" /> Sem grupo</span>
        </div>}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead className="bg-gray-50 text-xs font-bold uppercase text-gray-500 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3">Data</th>
                <th className="px-6 py-3">Local</th>
                <th className="px-6 py-3">Responsável</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">
                  {!isSelectMode ? (
                    <div className="flex items-center justify-end gap-2">
                      <span>Ações</span>
                      <button
                        onClick={() => {
                          setIsSelectMode(true);
                          setSelectedDemandIds([]);
                        }}
                        className="text-xs bg-blue-50 text-blue-600 hover:bg-blue-100 px-2 py-0.5 rounded font-bold transition-colors cursor-pointer flex items-center gap-1 border border-blue-200"
                        title="Selecionar múltiplas demandas"
                      >
                        <CheckSquare className="h-3.5 w-3.5" /> Selecionar
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-end gap-3">
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-gray-700 select-none bg-gray-100 px-2 py-0.5 rounded border border-gray-200 hover:bg-gray-200 transition-colors">
                        <input
                          type="checkbox"
                          checked={isAllSelected}
                          onChange={handleSelectAll}
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 h-3.5 w-3.5 cursor-pointer"
                        />
                        <span>Selecionar tudo</span>
                      </label>
                      {activeTab === 'PENDING_APPROVAL' ? (
                        <button
                          onClick={handleBatchApprove}
                          disabled={selectedDemandIds.length === 0 || batchApproveDemandsMutation.isPending}
                          className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 text-white px-2.5 py-0.5 rounded text-xs font-bold transition-colors flex items-center gap-1 shadow-sm cursor-pointer disabled:cursor-not-allowed"
                          title="Aprovar em lote as demandas selecionadas"
                        >
                          {batchApproveDemandsMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Aprovar Selecionadas ({selectedDemandIds.length})
                        </button>
                      ) : activeTab === 'PENDING' ? (
                        <button
                          onClick={() => setIsBatchCompletionOpen(true)}
                          disabled={selectedDemandIds.length === 0}
                          className="bg-green-600 hover:bg-green-700 disabled:bg-gray-300 text-white px-2.5 py-0.5 rounded text-xs font-bold transition-colors flex items-center gap-1 shadow-sm cursor-pointer disabled:cursor-not-allowed"
                          title="Dar baixa em lote nas demandas selecionadas"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Dar Baixa em Lote ({selectedDemandIds.length})
                        </button>
                      ) : null}
                      <button
                        onClick={handleBatchDelete}
                        disabled={selectedDemandIds.length === 0 || batchDeleteDemandsMutation.isPending}
                        className="bg-red-600 hover:bg-red-700 disabled:bg-gray-300 text-white px-2.5 py-0.5 rounded text-xs font-bold transition-colors flex items-center gap-1 shadow-sm cursor-pointer disabled:cursor-not-allowed"
                      >
                        {batchDeleteDemandsMutation.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Excluir ({selectedDemandIds.length})
                      </button>
                      <button
                        onClick={() => {
                          setIsSelectMode(false);
                          setSelectedDemandIds([]);
                        }}
                        className="bg-gray-200 hover:bg-gray-300 text-gray-700 px-2 py-0.5 rounded text-xs font-bold transition-colors cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {displayRows.map(({ demand, group, isSummary, subIndex }) => isSummary ? (
                <tr
                  key={`grupo-${group.id}`}
                  className={`bg-green-50/40 hover:bg-green-50 cursor-pointer transition-colors ${isSelectMode && group.demands.every(item => selectedDemandIds.includes(item.id)) ? 'bg-blue-50/60' : ''}`}
                  onClick={() => isSelectMode
                    ? toggleSelectGroup(group.demands.map(item => item.id))
                    : toggleExpandedGroup(group.id)}
                >
                  <td className="px-6 py-4 text-sm text-gray-900 font-medium">
                    {formatLocalDate(demand.date, 'dd/MM/yyyy')}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2 flex-wrap">
                      {expandedExecutedGroups.includes(group.id) ? <ChevronDown className="h-4 w-4 text-green-700" /> : <ChevronRight className="h-4 w-4 text-green-700" />}
                      <span className="text-sm font-bold text-gray-900">{demand.location}</span>
                      <span className="inline-flex items-center gap-1 bg-green-100 text-green-800 border border-green-200 px-2 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide">
                        <Layers className="h-3 w-3" /> {group.demands.length} SUBDEMANDAS
                      </span>
                      {group.demands.some(item => String(item.date).slice(0, 10) !== String(demand.date).slice(0, 10)) && (
                        <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">Datas diferentes</span>
                      )}
                    </div>
                    <div className="text-[10px] font-bold tracking-wide text-blue-700">{demand.codigo || 'Código legado pendente'}</div>
                    <div className="text-xs text-gray-500 truncate max-w-xs">{demand.description}</div>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">
                    <div className="flex flex-wrap gap-1">
                      {demand.electricians?.length ? demand.electricians.map((e: any) => (
                        <span key={e.id} className="bg-gray-100 px-2 py-0.5 rounded text-xs">{e.name}</span>
                      )) : <span className="text-xs text-gray-500">Não atribuída</span>}
                    </div>
                  </td>
                  <td className="px-6 py-4"><StatusBadge status={demand.status} /></td>
                  <td className="px-6 py-4 text-right" onClick={e => e.stopPropagation()}>
                    {isSelectMode ? (
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={group.demands.every(item => selectedDemandIds.includes(item.id))}
                          onChange={() => toggleSelectGroup(group.demands.map(item => item.id))}
                          className="h-5 w-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          aria-label={`Selecionar todas as ${group.demands.length} subdemandas`}
                        />
                      </label>
                    ) : (
                      <div className="flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => setDateEditGroup({
                            id: group.id,
                            location: demand.location,
                            date: demand.date,
                            ids: group.demands.map(item => item.id)
                          })}
                          className="inline-flex items-center gap-1 rounded-lg border border-green-200 bg-green-50 px-2 py-1 text-xs font-bold text-green-800 hover:bg-green-100"
                        >
                          <CalendarDays className="h-4 w-4" /> Alterar data do grupo
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleExpandedGroup(group.id)}
                          aria-expanded={expandedExecutedGroups.includes(group.id)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-green-700 hover:text-green-900"
                        >
                          {expandedExecutedGroups.includes(group.id) ? 'Ocultar' : 'Ver subdemandas'}
                          {expandedExecutedGroups.includes(group.id) ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                <tr 
                  key={`${group.id}-${demand.id}`}
                  className={`hover:brightness-95 transition-colors cursor-pointer group ${demand.routeGroup === 'ROUTE_1' ? 'bg-emerald-50/70 border-l-4 border-l-emerald-500' : demand.routeGroup === 'ROUTE_2' ? 'bg-sky-50/70 border-l-4 border-l-sky-500' : demand.routeGroup === 'ROUTE_3' ? 'bg-amber-50/70 border-l-4 border-l-amber-500' : 'bg-white'} ${subIndex ? 'bg-gray-50/40' : ''} ${demand.isOfflinePending ? 'bg-amber-50/25 border-l-4 border-l-amber-500' : ''} ${isSelectMode && selectedDemandIds.includes(demand.id) ? 'bg-blue-50/50' : ''}`}
                  onClick={() => {
                    if (isSelectMode) {
                      toggleSelectDemand(demand.id);
                      return;
                    }
                    if (demand.isOfflinePending) {
                      handleEditDemand(demand);
                    } else {
                      navigate(`/demands/${demand.id}`);
                    }
                  }}
                >
                  <td className="px-6 py-4 text-sm text-gray-900 font-medium group-hover:text-blue-600 transition-colors">
                    {formatLocalDate(demand.date, 'dd/MM/yyyy')}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2 flex-wrap group-hover:text-blue-600 transition-colors">
                      <span className={`text-sm font-bold text-gray-900 ${subIndex ? 'pl-4' : ''}`}>{demand.location}</span>
                      {demand.routeGroup && <span className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full ${demand.routeGroup === 'ROUTE_1' ? 'bg-emerald-100 text-emerald-800' : demand.routeGroup === 'ROUTE_2' ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800'}`}>{demand.routeGroup === 'ROUTE_1' ? 'Rota 1' : demand.routeGroup === 'ROUTE_2' ? 'Rota 2' : 'Rota 3'}</span>}
                      {subIndex > 0 && <span className="text-[10px] font-semibold text-gray-600 bg-gray-100 rounded px-2 py-0.5">Subdemanda {subIndex}/{group.demands.length}</span>}
                      {demand.isPriority && (
                        <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full text-[9px] font-black uppercase flex items-center gap-1 border border-amber-200 shrink-0 select-none">
                          <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                          Prioridade ({demand.priorityExecutionDate ? formatLocalDate(demand.priorityExecutionDate, 'dd/MM/yyyy') : ''})
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-bold tracking-wide text-blue-700">{demand.codigo || 'Código legado pendente'}</div>
                    <div className="text-xs text-gray-500 truncate max-w-xs">{demand.description}</div>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">
                    <div className="flex flex-wrap gap-1">
                      {demand.electricians && demand.electricians.length > 0 ? (
                        demand.electricians.map((e: any) => (
                           <span key={e.id} className="bg-gray-100 px-2 py-0.5 rounded text-xs">
                             {e.name}
                           </span>
                        ))
                      ) : (
                        <span className="bg-red-50 text-red-600 px-2 py-0.5 rounded text-[10px] font-bold uppercase animate-pulse border border-red-100">
                          Não atribuída!
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <StatusBadge status={demand.status} isOfflinePending={demand.isOfflinePending} />
                  </td>
                  <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                    {isSelectMode ? (
                      <div 
                        className="flex justify-end items-center py-1 px-2 cursor-pointer"
                        onClick={() => toggleSelectDemand(demand.id)}
                      >
                        <input
                          type="checkbox"
                          checked={selectedDemandIds.includes(demand.id)}
                          onChange={() => {}}
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 h-5 w-5 cursor-pointer pointer-events-none"
                        />
                      </div>
                    ) : (
                      <div className="flex justify-end gap-3 items-center">
                        {!demand.isOfflinePending && demand.status === 'PENDING' && !demand.materialsDelivered && demand.plannedMaterials?.length > 0 && (
                          <button 
                            onClick={() => {
                              setConfirmDialog({
                                isOpen: true,
                                title: 'Entregar Materiais',
                                message: `Deseja registrar a entrega física de todos os materiais separados para esta demanda em "${demand.location}"?`,
                                onConfirm: () => deliverDemandMutation.mutate(demand.id)
                              });
                            }}
                            className="text-amber-600 hover:text-amber-800 flex items-center gap-1 text-xs font-bold"
                            title="Entregar Materiais (Indicar que o kit foi retirado)"
                          >
                            <Package className="h-4 w-4 text-amber-500" />
                            <span className="hidden md:inline">Entregar</span>
                          </button>
                        )}
                        {demand.status === 'PENDING' && (
                          <button
                            onClick={() => handlePendingWhatsAppShare(demand)}
                            className="text-emerald-600 hover:text-emerald-800 flex items-center gap-1 text-xs font-bold"
                            title="Compartilhar demanda pendente no WhatsApp"
                          >
                            <Share2 className="h-4 w-4" />
                            <span className="hidden lg:inline">Compartilhar</span>
                          </button>
                        )}
                        {((demand.status === 'CONCLUDED' || demand.status === 'PENDING_APPROVAL') && demand.photoUrl) && (
                          <button
                            onClick={() => handleWhatsAppShare(demand)}
                            className="text-emerald-600 hover:text-emerald-800 flex items-center gap-1 text-xs font-bold"
                            title="Compartilhar no WhatsApp"
                          >
                            <Share2 className="h-4 w-4" />
                            <span className="hidden lg:inline">Compartilhar</span>
                          </button>
                        )}
                        <button 
                          onClick={() => handleEditDemand(demand)}
                          className="text-blue-600 hover:text-blue-800"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button 
                          onClick={() => {
                            setConfirmDialog({
                              isOpen: true,
                              title: demand.isOfflinePending ? 'Excluir Demanda Local' : 'Excluir Demanda',
                              message: demand.isOfflinePending 
                                ? 'Deseja excluir esta demanda offline pendente? Esta ação é definitiva.'
                                : 'Tem certeza que deseja excluir esta demanda definitivamente?',
                              onConfirm: () => deleteDemandMutation.mutate(demand.id)
                            });
                          }}
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); resetForm(); }}
        title={editingDemand ? "Editar Demanda" : "Nova Demanda"}
        maxWidth="max-w-2xl"
      >
        <form 
          onSubmit={async (e) => { 
            e.preventDefault();
            const normalizedCode = formData.codigo.trim().toUpperCase();
            const duplicateInLoadedDemands = (Array.isArray(combinedDemands) ? combinedDemands : []).some((d: any) =>
              String(d.codigo || '').trim().toUpperCase() === normalizedCode && d.id !== editingDemand?.id
            );
            if (duplicateInLoadedDemands) {
              showFeedback('error', `O código ${normalizedCode} já está sendo utilizado por outra demanda.`);
              return;
            }
            if (editingDemand) {
              if (editingDemand.isOfflinePending) {
                try {
                  const photoBlob = selectedPhoto ? (selectedPhoto as Blob) : (editingDemand.photoBlob || null);
                  const photoName = selectedPhoto ? selectedPhoto.name : (editingDemand.photoName || null);
                  const photoType = selectedPhoto ? selectedPhoto.type : (editingDemand.photoType || null);

                  await IndexedDbService.saveDemand({
                    id: editingDemand.id,
                    formData: {
                      date: formData.date,
                      codigo: formData.codigo,
                      location: formData.location,
                      googleMapsUrl: formData.googleMapsUrl || '',
                      description: formData.description || '',
                      clientName: formData.clientName || '',
                      clientNumber: formData.clientNumber || '',
                      electricianIds: formData.electricianIds || [],
                      materials: formData.materials || []
                    },
                    photoBlob,
                    photoName,
                    photoType,
                    createdAt: editingDemand.createdAt || Date.now()
                  });
                  showFeedback('success', 'Alterações na demanda offline salvas localmente!');
                  setIsModalOpen(false);
                  resetForm();
                  // Trigger direct storage read automatically handled by the hook
                } catch (err) {
                  showFeedback('error', 'Erro ao salvar alterações da demanda offline.');
                }
              } else {
                const data = buildMultipartFormData();
                updateMutation.mutate({ id: editingDemand.id, data });
              }
            } else {
              if (!isOnline) {
                try {
                  await saveOfflineDemand(formData, selectedPhoto);
                  showFeedback('success', 'Conexão indisponível! Demanda salva localmente de forma segura. Sincronização automática quando a internet retornar.');
                  setIsModalOpen(false);
                  resetForm();
                } catch (err) {
                  showFeedback('error', 'Erro ao registrar nova demanda offline.');
                }
              } else {
                const data = buildMultipartFormData();
                createMutation.mutate(data);
              }
            }
          }} 
          className="p-6 space-y-6"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Código da demanda</label>
              <input
                type="text"
                required
                maxLength={100}
                pattern="[A-Za-z0-9._/-]+"
                title="Use letras, números, ponto, hífen, barra ou underline."
                className="w-full p-2 border border-gray-300 rounded-lg text-sm font-semibold uppercase"
                placeholder="DEM-2026-000001"
                value={formData.codigo}
                onChange={(e) => setFormData({...formData, codigo: e.target.value.toUpperCase()})}
              />
              <p className="text-xs text-gray-500 mt-1">Gerado automaticamente. Você pode alterá-lo; o sistema impedirá códigos duplicados.</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Data</label>
              <div className="relative">
                <Calendar className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                <input
                  type="date"
                  required
                  className="w-full pl-10 p-2 border border-gray-300 rounded-lg text-sm"
                  value={formData.date}
                  onChange={(e) => setFormData({...formData, date: e.target.value})}
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">ID de referência (opcional)</label>
              <input type="text" maxLength={100} pattern="[A-Za-z0-9_-]+" readOnly={Boolean(editingDemand)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm disabled:bg-gray-100"
                placeholder="MYEA-2026-000001" value={formData.idReferencia}
                onChange={(e) => setFormData({...formData, idReferencia: e.target.value})} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Local</label>
              <div className="relative">
                <MapPin className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  required
                  placeholder="Ex: Praça Matriz"
                  className="w-full pl-10 p-2 border border-gray-300 rounded-lg text-sm"
                  value={formData.location}
                  onChange={(e) => setFormData({...formData, location: e.target.value})}
                />
              </div>
            </div>
          </div>

          {editingDemand && <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Grupo de rota recomendado</label>
            <select value={formData.routeGroup} onChange={e => setFormData({...formData, routeGroup: e.target.value, routeGroupChanged: true})} className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white">
              <option value="">Sem grupo (sem destaque)</option><option value="ROUTE_1">Rota 1 — Verde</option><option value="ROUTE_2">Rota 2 — Azul</option><option value="ROUTE_3">Rota 3 — Amarela</option>
            </select>
            <p className="text-xs text-gray-500 mt-1">A alteração manual será preservada nos próximos cálculos de rota.</p>
          </div>}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Localização (Link do Google Maps / WhatsApp)</label>
            <div className="relative">
              <ExternalLink className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Cole o link de localização compartilhado (Ex: https://maps.google.com/?q=...)"
                className="w-full pl-10 p-2 border border-gray-300 rounded-lg text-sm"
                value={formData.googleMapsUrl}
                onChange={(e) => setFormData({...formData, googleMapsUrl: e.target.value})}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Descrição</label>
            <textarea
              required
              rows={2}
              className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              value={formData.description}
              onChange={(e) => setFormData({...formData, description: e.target.value})}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-2">Eletricistas Responsáveis</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 border border-gray-300 rounded-lg max-h-40 overflow-y-auto">
                {electricians?.map((e: any) => (
                  <label key={e.id} className="flex items-center gap-2 p-2 hover:bg-gray-50 rounded cursor-pointer border border-transparent hover:border-gray-100">
                    <input
                      type="checkbox"
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      checked={formData.electricianIds.includes(e.id)}
                      onChange={(evt) => {
                        const newIds = evt.target.checked
                          ? [...formData.electricianIds, e.id]
                          : formData.electricianIds.filter(id => id !== e.id);
                        setFormData({...formData, electricianIds: newIds});
                      }}
                    />
                    <span className="text-xs text-gray-700 truncate" title={e.name}>{e.name}</span>
                  </label>
                ))}
              </div>
              {formData.electricianIds.length === 0 && (
                <p className="text-blue-500 text-[10px] mt-1 font-medium italic">Opcional: Você pode atribuir eletricistas agora ou depois.</p>
              )}
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nome do Solicitante</label>
              <input
                type="text"
                maxLength={150}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                value={formData.clientName}
                onChange={(e) => setFormData({...formData, clientName: e.target.value})}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Contato do Solicitante</label>
              <input
                type="text"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                value={formData.clientNumber}
                onChange={(e) => setFormData({...formData, clientNumber: e.target.value})}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Repetição / Divisão de Demanda</label>
              <input
                type="number"
                min="1"
                max="100"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                value={formData.repetition}
                onChange={(e) => setFormData({...formData, repetition: Math.max(1, parseInt(e.target.value) || 1)})}
              />
              <p className="text-[10px] text-gray-500 mt-1">
                A demanda continua única em "Pendentes" e "Em Aprovação". Ao ser aprovada, serão contabilizadas <span className="font-bold text-blue-600">{formData.repetition}</span> execuções individuais, exibidas em um único grupo de subdemandas na aba "Executadas". O relatório mantém a contagem individual.
              </p>
            </div>

            <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200 space-y-3 sm:col-span-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded border-gray-300 text-amber-600 focus:ring-amber-500 h-4 w-4 cursor-pointer"
                  checked={formData.isPriority}
                  onChange={(e) => setFormData({...formData, isPriority: e.target.checked, priorityExecutionDate: e.target.checked ? formData.priorityExecutionDate : ''})}
                />
                <span className="text-sm font-bold text-amber-900 select-none flex items-center gap-1.5">
                  <Star className={`h-4 w-4 text-amber-500 ${formData.isPriority ? 'fill-amber-500 animate-pulse' : ''}`} />
                  Definir Demanda como Prioridade
                </span>
              </label>

              {formData.isPriority && (
                <div className="pl-6 space-y-2 animate-in fade-in slide-in-from-top-1">
                  <label className="block text-xs font-semibold text-amber-800 mb-1">
                    Data Programada para Execução <span className="text-red-600 font-bold">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    className="p-2 border border-amber-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    value={formData.priorityExecutionDate}
                    onChange={(e) => setFormData({...formData, priorityExecutionDate: e.target.value})}
                  />
                  <p className="text-[10px] text-amber-700 font-medium">
                    * Alertas de atenção serão exibidos no painel um dia antes e no mesmo dia da data programada.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="border-t pt-4">
            <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center">
              <Camera className="h-4 w-4 mr-2 text-blue-600" /> Foto de Referência (Opcional)
            </h3>
            
            <div className="flex flex-col sm:flex-row items-center gap-4">
              {photoPreview ? (
                <div className="relative w-full sm:w-40 h-40 bg-gray-100 rounded-lg overflow-hidden border border-gray-200 shadow-sm shrink-0">
                  <img src={photoPreview} alt="Preview" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPhoto(null);
                      setPhotoPreview(null);
                      setPhotoCleared(true);
                    }}
                    className="absolute top-1.5 right-1.5 p-1 bg-red-600 hover:bg-red-700 text-white rounded-full transition-colors shadow-sm"
                    title="Remover foto"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center w-full sm:w-40 h-40 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 hover:border-blue-500 transition-colors shrink-0">
                  <div className="flex flex-col items-center justify-center pt-5 pb-6 text-center px-4">
                    <Camera className="h-8 w-8 text-gray-400 mb-2" />
                    <p className="text-xs font-semibold text-gray-500">Adicionar Foto</p>
                    <p className="text-[10px] text-gray-400 mt-1">PNG, JPG, GIF</p>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setSelectedPhoto(file);
                        setPhotoPreview(URL.createObjectURL(file));
                      }
                    }}
                  />
                </label>
              )}
              
              <div className="text-xs text-gray-500 flex-1">
                <p className="font-semibold mb-1">Anexe uma foto ou imagem explicativa à demanda</p>
                <p>Anexe imagens de postes, fiação, transformadores ou qualquer detalhe visual para auxiliar a equipe de campo.</p>
              </div>
            </div>
          </div>

          <div className="border-t pt-4">
            <h3 className="text-sm font-bold text-gray-800 mb-4 flex items-center">
              <Package className="h-4 w-4 mr-2" /> Materiais Planejados
            </h3>
            
            <div className="relative">
              <div className="flex gap-2 mb-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    className="w-full pl-10 p-2 border border-gray-300 rounded-lg text-sm"
                    placeholder="Pesquisar material planejado..."
                    value={materialSearch}
                    onChange={(e) => {
                      setMaterialSearch(e.target.value);
                      setShowMaterialResults(true);
                    }}
                    onFocus={() => setShowMaterialResults(true)}
                  />
                </div>
              </div>

              {showMaterialResults && materialSearch && (
                <div className="absolute z-10 w-full -mt-3 mb-4 bg-white border border-gray-200 rounded-lg shadow-xl max-h-60 overflow-y-auto">
                  {filteredMaterials?.map((m: any) => (
                    <button
                      key={m.id}
                      type="button"
                      className="w-full text-left p-3 hover:bg-gray-50 flex items-center justify-between border-b border-gray-50 last:border-0"
                      onClick={() => {
                        handleAddMaterial(m.id);
                        setMaterialSearch('');
                        setShowMaterialResults(false);
                      }}
                    >
                      <span className="text-sm text-gray-700">{m.name}</span>
                      <Plus className="h-4 w-4 text-gray-400" />
                    </button>
                  ))}
                  
                  {!materials?.find((m: any) => m.name.toLowerCase() === materialSearch.toLowerCase()) && (
                    <button
                      type="button"
                      className="w-full text-left p-3 hover:bg-blue-50 text-blue-600 flex items-center border-t border-blue-100"
                      onClick={() => createMaterialMutation.mutate(materialSearch)}
                      disabled={createMaterialMutation.isPending}
                    >
                      {createMaterialMutation.isPending ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <Plus className="h-4 w-4 mr-2" />
                      )}
                      <div className="flex flex-col">
                        <span className="text-xs font-bold uppercase tracking-wider">Novo Material</span>
                        <span className="text-sm">Registrar "{materialSearch}"</span>
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              {formData.materials.map((m) => {
                const material = materials?.find((mat: any) => mat.id === m.materialId);
                return (
                  <div key={m.materialId} className="flex items-center justify-between bg-gray-50 p-3 rounded-lg border border-gray-200 gap-4">
                    <span className="text-sm font-medium text-gray-700">{material?.name}</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setFormData({
                            ...formData,
                            materials: formData.materials.map(mat => 
                              mat.materialId === m.materialId 
                                ? { ...mat, borrowed: !mat.borrowed } 
                                : mat
                            )
                          });
                        }}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1 shrink-0 cursor-pointer ${
                          m.borrowed 
                            ? 'bg-amber-100 border-amber-300 text-amber-800' 
                            : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-700'
                        }`}
                        title="Marcar material como emprestado"
                      >
                        <Clock className="h-3 w-3" />
                        <span>{m.borrowed ? 'Emprestado' : 'Empréstimo?'}</span>
                      </button>
                      <input
                        type="number"
                        min="1"
                        className="w-16 p-1 border border-gray-300 rounded text-center text-sm"
                        value={m.quantity}
                        onChange={(e) => updateMaterialQty(m.materialId, parseInt(e.target.value))}
                      />
                      <button 
                        type="button"
                        onClick={() => removeMaterial(m.materialId)}
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {formData.materials.length === 0 && (
                <p className="text-center text-xs text-gray-500 py-4 italic">Nenhum material adicionado.</p>
              )}
            </div>
          </div>

          <div className="flex gap-4 pt-4 sticky bottom-0 bg-white pb-2">
            <button
              type="button"
              onClick={() => { setIsModalOpen(false); resetForm(); }}
              className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending || updateMutation.isPending}
              className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 flex items-center justify-center disabled:opacity-50"
            >
              {(createMutation.isPending || updateMutation.isPending) ? (
                <Loader2 className="animate-spin h-5 w-5" />
              ) : (
                editingDemand ? 'Salvar Alterações' : 'Criar Demanda'
              )}
            </button>
          </div>
        </form>
      </Modal>

      {dateEditGroup && (
        <BatchExecutionDateModal
          key={dateEditGroup.id}
          group={dateEditGroup}
          onClose={() => setDateEditGroup(null)}
          onSuccess={count => {
            setDateEditGroup(null);
            queryClient.invalidateQueries({ queryKey: ['demands'] });
            showFeedback('success', `Data atualizada nas ${count} subdemandas.`);
          }}
        />
      )}

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        onClose={() => setConfirmDialog({ ...confirmDialog, isOpen: false })}
        onConfirm={confirmDialog.onConfirm}
      />

      <ShareOptionsModal
        isOpen={!!activeShareData}
        onClose={() => setActiveShareData(null)}
        title={activeShareData?.title || ''}
        text={activeShareData?.text || ''}
        photos={activeShareData?.photos || []}
      />

      <BatchCompletionModal
        isOpen={isBatchCompletionOpen}
        onClose={() => setIsBatchCompletionOpen(false)}
        selectedDemandIds={selectedDemandIds}
        allDemands={combinedDemands}
        onSuccess={() => {
          setIsBatchCompletionOpen(false);
          setIsSelectMode(false);
          setSelectedDemandIds([]);
          setFeedback({ type: 'success', message: 'Baixa em lote processada com sucesso!' });
          setTimeout(() => setFeedback(null), 3000);
        }}
      />
    </Layout>
  );
}

function StatusBadge({ status, isOfflinePending }: { status: string; isOfflinePending?: boolean }) {
  if (isOfflinePending) {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200 animate-pulse">
        Offline (Pendente)
      </span>
    );
  }

  const configs: any = {
    PENDING: { color: 'bg-yellow-100 text-yellow-800', label: 'Pendente' },
    PENDING_APPROVAL: { color: 'bg-blue-100 text-blue-800', label: 'Em Aprovação' },
    CONCLUDED: { color: 'bg-green-100 text-green-800', label: 'Executada' },
  };

  const config = configs[status] || { color: 'bg-gray-100 text-gray-800', label: status };

  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${config.color}`}>
      {config.label}
    </span>
  );
}
