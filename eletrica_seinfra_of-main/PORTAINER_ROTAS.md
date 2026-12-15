# Planejamento de rotas — implantação no Portainer

O backend principal e o serviço OR-Tools precisam estar na mesma rede overlay do Docker Swarm. O workflow do GitHub Actions publica o serviço auxiliar em `ghcr.io/silaspaixao/eletrica-seinfra-of:route-optimizer`.

Adicione ao Stack do Portainer um serviço como este, ajustando a rede externa para a mesma rede usada pelo backend:

```yaml
  route-optimizer:
    image: ghcr.io/silaspaixao/eletrica-seinfra-of:route-optimizer
    environment:
      OSRM_URL: https://router.project-osrm.org
      # Recomendado: informe as coordenadas exatas da garagem/Secretaria.
      # DEPOT_LAT: "-11.xxxxxx"
      # DEPOT_LNG: "-39.xxxxxx"
    networks:
      - SUA_REDE_OVERLAY
    deploy:
      replicas: 1
      restart_policy:
        condition: on-failure

```

No serviço principal, configure `ROUTE_OPTIMIZER_URL=http://route-optimizer:8000` e mantenha ambos na mesma rede overlay. Configure também `DEPOT_LAT` e `DEPOT_LNG` no serviço principal, com as coordenadas exatas da Secretaria. Se não forem informadas, o serviço auxiliar tenta localizar o endereço público da Prefeitura via Nominatim; confirme o ponto no mapa antes de usar em operação.

## Dados geográficos

- Links do Google Maps com coordenadas explícitas são aproveitados diretamente.
- Quando o link não contém coordenadas, o serviço tenta geocodificar o texto do campo Local em Serrinha/BA.
- Demandas sem local ou sem resultado geográfico permanecem sem grupo.
- A geocodificação pública do Nominatim tem limites de uso; para produção com volume maior, hospede um geocodificador próprio ou use serviço contratado.
- O OSRM público é apenas para testes. Para operação contínua, hospede uma instância OSRM própria com dados OSM atualizados da região ou contrate um provedor.

## Otimização

O OR-Tools distribui os pontos entre três veículos, com saída e retorno ao depósito, minimizando a distância rodoviária retornada pelo OSRM. Não considera tempo de atendimento, duração de expediente ou capacidade diária, conforme escopo inicial. Grupos definidos manualmente são fixados no veículo correspondente durante a otimização; demandas manualmente deixadas sem grupo continuam sem grupo.

## Migração

O `npm start` já executa `prisma migrate deploy` antes de iniciar o servidor. Após publicar a nova imagem do backend, o container aplicará a migration `20261215000000_add_demand_route_group` automaticamente.
