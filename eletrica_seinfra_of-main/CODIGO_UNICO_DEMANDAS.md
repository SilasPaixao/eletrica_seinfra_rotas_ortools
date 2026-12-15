# Código único das demandas

## Regra de geração e edição
- Cada demanda possui `codigo`, separado do UUID interno (`id`) e do `idReferencia` usado pela integração/importação.
- No formulário de nova demanda, a interface sugere o próximo código com base na demanda mais recentemente registrada que esteja com status `PENDING` ou `CONCLUDED`.
- O servidor recalcula o próximo código dentro de uma transação e usa um advisory lock do PostgreSQL para serializar a geração automática entre cadastros simultâneos.
- O usuário pode substituir o código sugerido no cadastro e também alterá-lo posteriormente na edição. Os códigos são normalizados para maiúsculas e aceitam até 100 caracteres alfanuméricos e os separadores `.`, `_`, `/` e `-`.
- Antes de enviar, a interface verifica a lista de demandas já carregada, inclusive as demandas offline pendentes, para dar retorno rápido. Essa checagem é apenas uma otimização de UX: a validação definitiva ocorre no servidor e a restrição `UNIQUE` do PostgreSQL impede duplicidade mesmo entre usuários simultâneos ou dados que não estejam no cache do navegador.
- Se outro usuário ocupar o código entre a verificação local e o salvamento, a API responde HTTP 409 e a interface informa o conflito.
- A geração automática também é usada em importações em lote e cópias/subdemandas.

## Banco de dados
- A coluna `codigo` é `NOT NULL` e possui índice `UNIQUE`.
- A migração atribui códigos às demandas existentes, sem alterar UUIDs, vínculos, fotos, materiais ou status.
- A sequence/default do PostgreSQL permanece como proteção/fallback para inserções que não passem pelos fluxos da aplicação.

## Aplicação em produção
Faça backup do PostgreSQL antes de aplicar. Com a nova versão do código no ambiente:

```bash
npx prisma migrate deploy
npx prisma generate
```

Depois publique/reinicie a aplicação. Não execute `migrate reset`.

## Observações
- `id` continua sendo a chave primária usada nos relacionamentos.
- `idReferencia` continua opcional e independente; não foi reaproveitado como código operacional.
- O filtro por código continua separado do filtro textual por local/descrição/eletricista, e ambos podem ser usados simultaneamente.


## Inicialização e compartilhamento

- O script `prestart` executa `prisma migrate deploy` automaticamente antes do servidor iniciar. Em produção, o container só inicia a API se as migrations forem aplicadas com sucesso.
- O cadastro agora possui `clientName` (nome do solicitante), opcional e compatível com demandas antigas.
- Demandas com status `PENDING` exibem a ação Compartilhar. O texto é preparado com código, localidade, nome, contato e descrição, cada campo em negrito do WhatsApp.

## Deploy pelo Portainer

O `package.json` contém `prestart: prisma migrate deploy`. Como o container inicia com `npm start` (Dockerfile), o npm aplica as migrations pendentes antes de executar `node dist/server.cjs`. Não é necessário executar a migration manualmente no terminal do Portainer. Se a migration falhar, o processo de inicialização falha e a API não é iniciada.

Antes de atualizar a Stack pela primeira vez, faça backup do PostgreSQL. Depois, publique a imagem atualizada e force a atualização/recriação do serviço no Portainer.
