import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupExecutedDemands } from '../src/presentation/utils/groupExecutedDemands.ts';

const makeDemand = (id, description, extra = {}) => ({
  id,
  date: '2026-11-10T12:00:00.000Z',
  location: 'Licurituba',
  description,
  photoUrl: 'https://example.com/foto.jpg',
  createdById: 'admin-1',
  status: 'CONCLUDED',
  ...extra
});

test('exibe dez execuções como um grupo de dez subdemandas sem perder registros', () => {
  const ordinal = ['Segunda', 'Terceira', 'Quarta', 'Quinta', 'Sexta', 'Sétima', 'Oitava', 'Nona', 'Décima'];
  const records = [
    makeDemand('original', 'Instalação de 10 braços'),
    ...ordinal.map((name, index) => makeDemand(`copia-${index + 2}`, `Instalação de 10 braços - ${name} demanda para o mesmo local`))
  ];
  const groups = groupExecutedDemands(records);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].primary.id, 'original');
  assert.equal(groups[0].demands.length, 10);
  assert.deepEqual(groups[0].demands.map(item => item.id), records.map(item => item.id));
});

test('demandas diferentes com local e título idênticos permanecem separadas', () => {
  const records = [makeDemand('a', 'Manutenção de braço'), makeDemand('b', 'Manutenção de braço')];
  assert.deepEqual(groupExecutedDemands(records).map(group => group.id), ['a', 'b']);
});

test('não atribui clones a uma original quando existem duas originais indistinguíveis', () => {
  const records = [
    makeDemand('a', 'Manutenção de braço'),
    makeDemand('b', 'Manutenção de braço'),
    makeDemand('c', 'Manutenção de braço - Segunda demanda para o mesmo local')
  ];
  assert.equal(groupExecutedDemands(records).length, 3);
});

test('foto diferente impede agrupar uma cópia indevida', () => {
  const records = [
    makeDemand('a', 'Manutenção de braço'),
    makeDemand('b', 'Manutenção de braço - Segunda demanda para o mesmo local', { photoUrl: 'https://example.com/outra.jpg' })
  ];
  assert.equal(groupExecutedDemands(records).length, 2);
});

test('a edição da data de uma única subdemanda não desfaz seu grupo', () => {
  const records = [
    makeDemand('a', 'Manutenção de braço'),
    makeDemand('b', 'Manutenção de braço - Segunda demanda para o mesmo local', { date: '2026-11-11T12:00:00.000Z' })
  ];
  assert.equal(groupExecutedDemands(records).length, 1);
  assert.equal(groupExecutedDemands(records)[0].demands.length, 2);
});

test('sem foto, datas diferentes permanecem separadas por segurança', () => {
  const records = [
    makeDemand('a', 'Manutenção de braço', { photoUrl: null }),
    makeDemand('b', 'Manutenção de braço - Segunda demanda para o mesmo local', { photoUrl: null, date: '2026-11-11T12:00:00.000Z' })
  ];
  assert.equal(groupExecutedDemands(records).length, 2);
});

test('suporta ordinais numéricos após a vigésima cópia e o marcador de foto', () => {
  const records = [
    makeDemand('a', 'Instalação###REF_PHOTO:img1'),
    makeDemand('b', 'Instalação - 21ª demanda para o mesmo local###REF_PHOTO:img1')
  ];
  assert.equal(groupExecutedDemands(records)[0].demands.length, 2);
});

test('mantém cópia isolada visível se a demanda original foi removida', () => {
  const records = [makeDemand('b', 'Instalação - Segunda demanda para o mesmo local')];
  assert.equal(groupExecutedDemands(records).length, 1);
  assert.equal(groupExecutedDemands(records)[0].primary.id, 'b');
});

test('mostra as subdemandas na ordem natural mesmo que a lista venha fora de ordem', () => {
  const records = [
    makeDemand('quarta', 'Instalação - Quarta demanda para o mesmo local'),
    makeDemand('primeira', 'Instalação'),
    makeDemand('segunda', 'Instalação - Segunda demanda para o mesmo local'),
    makeDemand('terceira', 'Instalação - Terceira demanda para o mesmo local')
  ];
  assert.deepEqual(groupExecutedDemands(records)[0].demands.map(d => d.id), ['primeira', 'segunda', 'terceira', 'quarta']);
});
