# Aba Executadas — agrupamento visual de subdemandas

## O que mudou

- A aba **Executadas** em **Demandas (admin)** e na **tela inicial** mostra um único item com selo **"N SUBDEMANDAS"** quando há registros gerados pela divisão de uma mesma demanda.
- O grupo inicia recolhido. Ao clicar em **Ver subdemandas**, todas as execuções aparecem com acesso individual aos detalhes.
- A seleção em lote sobre o grupo alcança os IDs reais de todas as subdemandas; também é possível selecionar cada registro após expandir.
- O administrador pode **excluir demandas selecionadas em lote na aba Executadas do Dashboard**, mediante confirmação; o backend mantém a exclusão restrita a administradores.
- Um botão **Alterar data do grupo** muda a data de todas as subdemandas em uma transação única, com auditoria individual. A alteração executa somente `UPDATE` da data; não chama a lógica de divisão/baixa.
- As subdemandas permanecem editáveis uma por uma, acessando seus detalhes. Quando alguma tem data diferente, o grupo sinaliza **Datas diferentes**.
- O agrupamento depende dos sufixos de cópia criados pelo sistema (como "Segunda demanda para o mesmo local") e de dados coincidentes da demanda original. **Não basta o mesmo local ou título** para agrupar.
- Quando há mais de uma demanda original indistinguível, a interface mantém os registros separados para evitar agrupar serviços independentes por engano.

## O que não mudou

- Tabelas do PostgreSQL e migrações Prisma (foi acrescentado apenas o endpoint administrativo `PATCH /api/demands/batch-date`).
- Registro da baixa, divisão por repetição ou materiais exclusivos.
- Contagem de demandas executadas nos indicadores e relatórios: **10 execuções continuam contando como 10**.
- Estados **Pendentes** e **Em Aprovação**.

## Validação local

```bash
node --test tests/groupExecutedDemands.test.mjs
npm install
npm run lint
npm run build
```

Os testes automatizados verificam agrupamento de 10 execuções, descrições repetidas sem divisão, ambiguidade entre originais, dados divergentes, alteração individual de data, ordinais e ordem das subdemandas.

## Checklist manual após o deploy

1. Autentique-se como administrador e abra **Executadas** na tela inicial; selecione duas demandas, escolha **Excluir Selecionadas**, confira a contagem e cancele antes de executar em dados reais.
2. Abra um grupo de teste com três ou mais execuções e clique em **Alterar data do grupo**; informe uma nova data e confirme.
3. Confira que todas mantiveram status **CONCLUDED**, materiais e fotos, e que o número total de executadas não mudou.
4. Expanda o grupo e edite somente a data de uma subdemanda; confirme que ela continua agrupada e que o selo **Datas diferentes** aparece.
5. Teste também a função administrativa na página **Demandas → Executadas** e o acesso de eletricista, que não deve oferecer essas ações administrativas.

## Publicação

Publicar este código no repositório GitHub, gerar uma nova imagem GHCR pelo GitHub Actions e atualizar a imagem da aplicação no Portainer. **Nenhuma migration nova é necessária.**
